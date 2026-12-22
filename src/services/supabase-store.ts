// Third store engine: the same Store interface, local first, synced to the
// Supabase daybench schema in the background.
//
// Reads and writes always hit the local engine (SqliteStore in the app,
// MemoryStore in tests). Every write also records a per-record stamp and an
// outbox entry. Sync runs in the background when the user is signed in and
// online. It pushes the outbox, then pulls remote changes.
//
// Conflicts are resolved last write wins per record, by updated_at. Removes
// are tombstones, so a delete competes on the same clock as an edit.
//
// item_events is append only: pushed with ignore duplicates, never
// tombstoned, never overwritten, so the event log is preserved.
//
// Remote table contract (decision 0001, ACCEPTED: envelope plus payload,
// client generated UUID ids, hybrid last write wins, tombstones). Each of
// trips, days, branches, items, checks, item_events:
//   id uuid primary key  the envelope id: the local string id mapped
//     through services/id-map.ts (toRemoteId). The local model is never
//     rewritten; the mapping lives only at this boundary.
//   trip_id uuid not null  the trip's envelope id (a trip's own id)
//   payload jsonb not null  the full record as in core/types.ts, local
//     string ids included, verbatim. A tombstone push carries only
//     { id: <local id> } as its payload marker.
//   updated_at timestamptz not null  hybrid client stamp, the last write
//     wins clock: issued monotonically by this store against every stamp
//     it has issued or seen, and clamped server side (see schema.sql)
//   updated_by uuid  auth.uid() of the writer; the account identity lives
//     in the envelope, never in the payload's createdBy display string
//   deleted boolean not null default false  the tombstone flag; a
//     tombstone wins over a concurrent edit at the same stamp
//   synced_at timestamptz not null default now(), maintained by a
//     trigger; used only as the pull cursor
// RLS limits rows to trips where auth.uid() is in trip_members (see
// supabase/schema.sql, applied to the shared project Nov 28, 2026).
// members and documents are part of the schema but not CollectionName in
// store.ts, so they are outside this engine.
//
// trip_members is likewise never synced as a collection: membership
// changes are server authoritative commands (the addTripMember,
// addTripMemberByEmail, removeTripMember and leaveTrip rpc commands
// at the bottom of this file), and clients hold no insert, update or
// delete privilege on the table once the membership migration in
// schema.sql is applied live (recorded there as not yet applied).
//
// share_links is the one table this engine never syncs. Decision 0001
// makes share links server authoritative commands, so the collection is
// absent from SYNC_ORDER and writes go through the createShareLink and
// revokeShareLink rpc commands at the bottom of this file instead.
// Clients hold no insert or update privilege on the table at all, so
// the envelope path could not write it even if it tried.
//
// Fixture and sample trips are likewise never synced, by record
// rather than by collection: their fixed literal ids map to the same
// remote id for every account, so a second account's push would fail
// the server write check and wedge the outbox. See
// services/fixture-trips.ts for the rule and its backstop.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { CollectionName, Store } from './store';
import { COLLECTIONS } from './store';
import type { AuthService } from './auth';
import type { ShareLink } from '../core/types';
import { toRemoteId } from './id-map';
import { isFixtureTripRecord, KNOWN_FIXTURE_TRIP_IDS } from './fixture-trips';
import { RelationalSync, SupabaseRelationalDb } from './relational-sync';
import { isSyncedCollection, encodeRecord, decodeRow, type ColumnRow, type IdSeam, type SyncedCollection, COLUMN_MAP } from './sync-columns';

const TABLES: Record<CollectionName, string> = {
  trips: 'trips',
  days: 'days',
  branches: 'branches',
  items: 'items',
  checks: 'checks',
  // Share links are server authoritative commands (decision 0001), not
  // a synced collection: absent from SYNC_ORDER, and this mapping is
  // never used by the sync loops. The table is written only through
  // the create_share_link / revoke_share_link rpc commands below.
  shareLinks: 'share_links',
  events: 'item_events',
  // Photo index records are local only for now (the blobs live in the
  // vault, never in Postgres), so photos is deliberately absent from
  // SYNC_ORDER below and this mapping is never used by the sync loops.
  photos: 'photos',
  // App settings (for example just in time card dismissals) are device
  // local by nature, so settings is likewise absent from SYNC_ORDER and
  // this mapping is never used by the sync loops.
  settings: 'settings',
  // Companions, votes and cost splits sync with the trip (envelope tables from
  // supabase/migrations/2026-12-07-sync-group-records.sql). The shared expense
  // ledger stays local only for now.
  companions: 'companions',
  votes: 'votes',
  costSplits: 'cost_splits',
  // Handwriting, stickers, stamps and tape sync with the trip (owner ruling Dec 21, 2026), envelope
  // payload only, no column map: supabase/migrations/2026-12-21-sync-annotations.sql.
  annotations: 'annotations',
  // The shared expense ledger rides along with cost splits: local
  // only, absent from SYNC_ORDER, this mapping never used by the
  // sync loops.
  expenses: 'expenses',
  // Emergency contacts are local only, like companions: a contact is
  // third party personal data (someone else's phone and email), there
  // is no server table for the collection, and the editions that carry
  // contacts are built on this device. Absent from SYNC_ORDER and this
  // mapping is never used by the sync loops.
  emergencyContacts: 'emergency_contacts',
  // The packing checklist is a device local template surface (see
  // core/packing.ts), so packingItems is likewise absent from
  // SYNC_ORDER and this mapping is never used by the sync loops.
  packingItems: 'packing_items',
  // Guide notes can hold policy and phone numbers: local only, never synced.
  guideNotes: 'guide_notes',
  // Evening recap records (journal line and recap photo pick) are local
  // only for now, like the packing checklist: absent from SYNC_ORDER and
  // this mapping is never used by the sync loops.
  recaps: 'day_recaps',
  // Unified undo entries and per field confirmations (core/undo.ts,
  // core/field-confirmations.ts) are local only for now: their remote
  // tables (daybench.undo_entries, daybench.field_confirmations) are
  // recorded in the migration at the end of supabase/schema.sql
  // (applied to the live project Dec 4, 2026), so both are absent
  // from SYNC_ORDER and these mappings are never used by the sync
  // loops until sync is wired deliberately.
  undoEntries: 'undo_entries',
  fieldConfirmations: 'field_confirmations',
};

const SYNC_ORDER: CollectionName[] = [
  'trips',
  'days',
  'branches',
  'items',
  'checks',
  'companions',
  'votes',
  'costSplits',
  'annotations',
  'events',
];

/** The collections the envelope sync carries, exported so the
 *  account sync gate can journal local writes to exactly these
 *  (slice 15 completion, G2). */
export const SYNCED_COLLECTIONS: ReadonlySet<CollectionName> = new Set(SYNC_ORDER);

// Collections the envelope sync must never carry. Writes to these are
// local only through this store; the server copy is owned by server
// commands (share links) whose results are stored locally on return.
const COMMAND_ONLY: ReadonlySet<CollectionName> = new Set<CollectionName>(['shareLinks']);

// Collections that are local only (absent from SYNC_ORDER, see the
// TABLES notes): writes and removes stay on this device and must never
// create outbox entries. Before this set existed, put('recaps') called
// track() and left entries the sync loops (which iterate SYNC_ORDER
// only) could never flush, inflating pendingOutboxCount forever.
export const LOCAL_ONLY: ReadonlySet<CollectionName> = new Set<CollectionName>([
  'photos',
  'settings',
  'expenses',
  'emergencyContacts',
  'packingItems',
  'guideNotes',
  'recaps',
  'undoEntries',
  'fieldConfirmations',
]);

/** Local-only for the envelope engine, but synced by RelationalSync (services/relational-sync.ts). */
const RELATIONAL_COLLECTIONS: ReadonlySet<CollectionName> = new Set<CollectionName>(['undoEntries', 'fieldConfirmations']);

const APPEND_ONLY: ReadonlySet<CollectionName> = new Set<CollectionName>(['events']);

/** Append only collections, exported for the account sync gate's
 *  journal (slice 15 completion, G2): a remove through this store is
 *  a no op for them, so a gate routed remove is never journaled as a
 *  tombstone either. */
export const APPEND_ONLY_COLLECTIONS: ReadonlySet<CollectionName> = APPEND_ONLY;

const ENVELOPE_COLUMNS = 'id,trip_id,payload,updated_at,updated_by,deleted,synced_at';

/** Phase C: per-table select columns. PostgREST rejects a column name
 *  that does not exist on the table, so we must name each table's own
 *  columns only, not a union of all nine tables' columns. The envelope
 *  columns are shared; the codec columns come from COLUMN_MAP; and
 *  client_id plus extras are on every table after the additive migration.
 *  When the migration has not been applied yet, every new column returns
 *  null and the pull falls back to payload. */
function syncColumnsFor(collection: CollectionName): string {
  if (!isSyncedCollection(collection)) return ENVELOPE_COLUMNS;
  const codecCols = COLUMN_MAP[collection].map((s) => s.col);
  return ENVELOPE_COLUMNS + ',client_id,extras,' + codecCols.join(',');
}

/** A select or upsert that names a column the table does not have is
 *  refused whole by PostgREST (42703 from Postgres, PGRST204 from the
 *  schema cache). Collections that hit it fall back to the envelope
 *  columns alone for the rest of the session, so a codec column that
 *  ships ahead of its migration degrades to payload only sync. */
function isMissingColumnError(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  return code === '42703' || code === 'PGRST204';
}

const PAGE_SIZE = 500;
const PUSH_BATCH = 200;
/** The trip visibility reconcile lists the account's trips in one
 *  query of this size. A result at the limit may be truncated, so
 *  absence from it proves nothing (completion addendum, C6/G16). */
const VISIBILITY_LIMIT = 1000;

// How far ahead of this device's own clock a stamp may sit before
// it is treated as a glitched clock rather than a peer to defer to
// (code review pass 3, slice 18, finding 5). Real skew between a
// phone and the server is seconds; a stamp hours ahead is a device
// whose clock jumped, and adopting it would ratchet this store's
// hybrid clock into the future, where every stamp it issued would
// keep winning last write wins against every other device until
// real time caught up.
const MAX_STAMP_SKEW_MS = 60 * 60_000;
/** Hard bound on the pages one pull of a collection may page
 *  through (completion addendum, C5 residual): a server that keeps
 *  answering full pages forever terminates the pull in an error
 *  instead of an unbounded chain of pages. */
export const MAX_PULL_PAGES = 200;

export type SyncStatus = 'idle' | 'syncing' | 'error';
export type SyncStatusListener = (status: SyncStatus) => void;

interface RecordMeta {
  updatedAt: string;
  deleted: boolean;
  // The record's local trip id, remembered so a later tombstone push
  // (when the record itself is already gone locally) can still fill the
  // envelope trip_id.
  tripId?: string;
}

interface OutboxEntry {
  collection: CollectionName;
  id: string;
  updatedAt: string;
  deleted: boolean;
  tripId?: string;
}

/** An outbox entry that failed permanently (sync lifecycle audit,
 *  finding 5). It is out of the push queue, so it can no longer block
 *  other records or the pull, but it is kept and reported through the
 *  sync status instead of being silently dropped. Editing the record
 *  again clears the quarantine and gives the new write a fresh chance. */
export interface QuarantinedEntry extends OutboxEntry {
  reason: string;
  failedAt: string;
  attempts: number;
}

/** One entry in the local change journal the account sync gate keeps
 *  in the local store's settings collection (slice 15 completion,
 *  G2). While sync is off or signed out, the gate routes writes to
 *  the local store alone; a write to a record that already carries
 *  sync meta is then invisible to this store's adoption pass, which
 *  skips any record that has meta, and a delete leaves nothing
 *  behind to discover at all. The journal is the durable signal that
 *  closes the hole: the gate writes one entry per changed record
 *  (the latest state wins), and the adoption pass in this store
 *  validates each entry against the local store and tracks exactly
 *  what changed, deletions included. The settings collection is
 *  device local by nature, so the journal itself never syncs. */
export interface SyncJournalEntry {
  id: string;
  collection: CollectionName;
  recordId: string;
  deleted: boolean;
  // The record's local trip id where the gate could read it, so a
  // tombstone adopted later still fills the envelope trip_id after
  // the record itself is gone.
  tripId?: string;
}

export const SYNC_JOURNAL_PREFIX = 'sync-journal:';

export function syncJournalId(collection: CollectionName, recordId: string): string {
  return SYNC_JOURNAL_PREFIX + collection + ':' + recordId;
}

interface Cursor {
  syncedAt: string | null;
  id: string | null;
}

/** Whether this device currently believes the signed in account is a
 *  member of a trip (sync lifecycle audit, finding 8). 'lost' trips
 *  are no longer tracked or pushed; their local copies stay readable
 *  as local only data, matching the app's local first pattern. */
export type TripVisibility = 'member' | 'lost';

/** The sync state that belongs to one account (audit findings 1 and
 *  2): its pending outbox, its pull cursors, its quarantined entries,
 *  and its trip membership view. When another account signs in, the
 *  active partition is parked under the old account's id and the new
 *  account starts from its own parked partition or a fresh one, so no
 *  account inherits or uploads another account's pending work and no
 *  cursor skips rows the new account has never seen. Record meta and
 *  the id map stay global: they describe the local records themselves,
 *  and the local record database is still shared (see the report). */
interface AccountPartition {
  outbox: Record<string, OutboxEntry>;
  cursors: Record<CollectionName, Cursor>;
  quarantined: Record<string, QuarantinedEntry>;
  tripVisibility: Record<string, TripVisibility>;
}

export interface SyncState {
  meta: Record<string, RecordMeta>;
  // The active account's partition fields, mirrored at the top level
  // so the sync loops keep reading them exactly as before.
  outbox: Record<string, OutboxEntry>;
  cursors: Record<CollectionName, Cursor>;
  quarantined: Record<string, QuarantinedEntry>;
  tripVisibility: Record<string, TripVisibility>;
  lastPulledAt: Record<string, string>;
  // Reverse of the id seam: remote envelope UUID to local string id.
  // Needed to apply tombstone rows, whose payload is only a marker.
  idMap: Record<string, string>;
  // The account that owns the active partition, and the most recent
  // account seen on this device (used to attribute local records that
  // were left untracked when that account signed out).
  accountId: string | null;
  lastAccountId: string | null;
  // Parked partitions for accounts that are not currently active.
  partitions: Record<string, AccountPartition>;
  // Local records with no sync meta, attributed to the account that
  // was active when they were left behind (audit finding 1). Another
  // account's sign in must not adopt them; their owner's next sign in
  // adopts them as before.
  detachedLocal: Record<string, string>;
  // Deletions made while a trip's membership was lost (code review
  // pass 3, slice 18, finding 13). A lost trip's delete is never
  // tracked (it could never push), but a record that was synced
  // before the loss would otherwise resurrect on regain, when the
  // re read delivers the server's copy of a record the traveler
  // deleted. The deletion is journaled here and replayed as a
  // tombstone if membership returns. Keyed by keyOf(collection, id).
  lostDeletions: Record<string, LostDeletion>;
  // Pulled rows that could not be resolved to a local id yet (audit
  // finding 18), retried on every pull of their collection.
  deferred: Record<string, RemoteRow[]>;
  // Ids on both sides after the last relational sync (undo entries and field
  // confirmations), keyed account|trip|collection. Drives the delete rule.
  relationalKnown?: Record<string, string[]>;
}

interface RemoteRow {
  id: string;
  trip_id: string;
  payload: unknown;
  updated_at: string;
  updated_by: string | null;
  deleted: boolean;
  synced_at: string;
  // Phase C columns (present after the additive migration; null or absent
  // on pre-migration rows and tombstones). The codec reads them through
  // the ColumnRow interface cast; listing them here documents the wire shape.
  client_id?: string | null;
  extras?: Record<string, unknown> | null;
  [column: string]: unknown;
}

/** A deletion journaled while its trip's membership was lost. */
export interface LostDeletion {
  collection: CollectionName;
  id: string;
  tripId: string;
}

/** Roles a trip_members row can carry. 'owner' is fixed to the
 *  trip's owner server side; commands can only grant the other two. */
export type TripMemberRole = 'owner' | 'editor' | 'viewer';

/** One trip_members row, in the client's id space: tripId is the
 *  local trip id the caller passed in, userId is the member's auth
 *  account UUID (account identity lives in the envelope, decision
 *  0001, never in a payload display string). */
export interface TripMember {
  tripId: string;
  userId: string;
  role: TripMemberRole;
}

interface RemoteMemberRow {
  trip_id: string;
  user_id: string;
  role: string;
}

interface RemoteStamp {
  updated_at: string;
  deleted: boolean;
}

export interface SyncStatePersistence {
  load(): Promise<SyncState | null>;
  save(state: SyncState): Promise<void>;
}

export class LocalStorageSyncState implements SyncStatePersistence {
  constructor(private readonly key = 'daybench.sync-state.v1') {}

  async load(): Promise<SyncState | null> {
    try {
      const raw = localStorage.getItem(this.key);
      if (!raw) return null;
      return JSON.parse(raw) as SyncState;
    } catch {
      return null;
    }
  }

  async save(state: SyncState): Promise<void> {
    try {
      localStorage.setItem(this.key, JSON.stringify(state));
    } catch {
      // Quota or private mode; sync state is best effort.
    }
  }
}

export class MemorySyncState implements SyncStatePersistence {
  private state: SyncState | null = null;

  async load(): Promise<SyncState | null> {
    return this.state;
  }

  async save(state: SyncState): Promise<void> {
    this.state = state;
  }
}

function emptyCursors(): Record<CollectionName, Cursor> {
  const cursors = {} as Record<CollectionName, Cursor>;
  for (const collection of COLLECTIONS) {
    cursors[collection] = { syncedAt: null, id: null };
  }
  return cursors;
}

function emptyState(): SyncState {
  return {
    meta: {},
    outbox: {},
    cursors: emptyCursors(),
    quarantined: {},
    tripVisibility: {},
    lastPulledAt: {},
    idMap: {},
    accountId: null,
    lastAccountId: null,
    partitions: {},
    detachedLocal: {},
    lostDeletions: {},
    deferred: {},
  };
}

/** Internal control flow: a sync run whose account or enabled state
 *  changed underneath it stops quietly instead of finishing another
 *  account's work (audit finding 14). Never surfaces as an error. */
class SyncAbortedError extends Error {
  constructor() {
    super('sync run superseded');
  }
}

/** How many permanent failures a single outbox entry gets before it
 *  is quarantined (audit finding 5). */
const MAX_PUSH_ATTEMPTS = 3;

/** Coded errors that are the database asking for a retry, never a
 *  verdict on the row (slice 15 completion, G24): 40001 is both the
 *  serialization failure class and the errcode the envelope guard
 *  raises for a stale write, and 40P01 is a deadlock. A stale write
 *  rejection in particular means a newer version already landed;
 *  the entry is retired by the next run's preflight, so counting it
 *  toward quarantine only marches a healthy entry out of the queue. */
const RETRYABLE_SYNC_ERROR_CODES: ReadonlySet<string> = new Set(['40001', '40P01']);

/** Whether a coded error is a permanent rejection: Postgres class
 *  22 (data exception) and class 23 (integrity constraint
 *  violation), 42501 (insufficient privilege: the RLS and envelope
 *  guard rejections), and PGRST204 (the schema cache does not know
 *  the column). The row as written can never be accepted under any
 *  of these, so retrying only delays the quarantine. Any other
 *  coded error (connection classes, resource classes, other
 *  PostgREST codes) is treated as transient: an unknown code must
 *  not be what condemns an entry. */
function isPermanentSyncErrorCode(code: string): boolean {
  return (
    code.startsWith('22') ||
    code.startsWith('23') ||
    code === '42501' ||
    code === 'PGRST204'
  );
}

/** Whether a push failure should count toward quarantine. Permanent
 *  server rejections (see isPermanentSyncErrorCode) will not fix
 *  themselves; network failures carry no code and are treated as
 *  transient, so a long outage retries instead of quarantining the
 *  whole outbox. */
function isPermanentSyncError(error: unknown): boolean {
  const e = error as { code?: unknown; message?: unknown } | null;
  const message = e && typeof e.message === 'string' ? e.message : '';
  // The stale write rejection is retryable whatever shape it
  // surfaces in (its errcode is 40001; see above).
  if (/stale write/i.test(message)) return false;
  if (e && typeof e.code === 'string' && e.code.length > 0) {
    if (RETRYABLE_SYNC_ERROR_CODES.has(e.code)) return false;
    return isPermanentSyncErrorCode(e.code);
  }
  return /row-level security|violates|permission denied|foreign key/i.test(message);
}

function syncErrorMessage(error: unknown): string {
  const e = error as { message?: unknown } | null;
  return e && typeof e.message === 'string' && e.message ? e.message : 'push failed';
}

/** Deterministic JSON with sorted keys, for comparing a pulled
 *  payload against the local record (audit finding 9). */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
}

function keyOf(collection: CollectionName, id: string): string {
  return `${collection}:${id}`;
}

function recordTripId(record: Record<string, unknown>): string {
  return typeof record.tripId === 'string'
    ? record.tripId
    : typeof record.trip_id === 'string'
      ? record.trip_id
      : '';
}

function toMs(value: string): number {
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? 0 : ms;
}

function compareStamp(a: string, b: string): number {
  const am = Date.parse(a);
  const bm = Date.parse(b);
  // An unparseable stamp orders against nothing (code review pass
  // 3, slice 18, finding 14). The old mapping of a bad stamp to
  // epoch 0 made two garbage stamps compare equal, which fed the
  // equal stamp tiebreaks (tombstone wins, payload comparison) a
  // temporal claim nobody made. NaN propagates as "unordered" at
  // every call site: it is neither greater, equal, nor less, so a
  // bad stamp never retires an outbox entry and never ties.
  if (Number.isNaN(am) || Number.isNaN(bm)) return Number.NaN;
  return am - bm;
}

function normalizeStamp(value: string): string {
  const ms = toMs(value);
  return ms ? new Date(ms).toISOString() : value;
}

function decodePayload(payload: unknown): Record<string, unknown> | null {
  if (!payload || typeof payload !== 'object') return null;
  return payload as Record<string, unknown>;
}

export interface SupabaseStoreOptions {
  local: Store;
  client: SupabaseClient | null;
  auth: AuthService;
  schemaName?: string;
  debounceMs?: number;
  retryMs?: number;
  persistence?: SyncStatePersistence;
}

export class SupabaseStore implements Store {
  private readonly local: Store;
  private readonly client: SupabaseClient | null;
  private readonly auth: AuthService;
  private readonly schemaName: string;
  private readonly debounceMs: number;
  private readonly retryMs: number;
  private readonly persistence: SyncStatePersistence;
  private state: SyncState;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  // The account sync toggle, mirrored into the engine (audit finding
  // 6): while false, no path in this store may start or continue a
  // sync run, even if the store was initialized while the toggle was
  // on. The AccountSyncController owns the setting and pushes it in;
  // standalone store use defaults to enabled, as before.
  private syncEnabled = true;
  // Per entry permanent failure counts, keyed like the outbox. Only
  // the exact entry object that failed is counted, so a newer edit
  // starts its own count.
  private pushFailures = new Map<string, { entry: OutboxEntry; attempts: number }>();
  /** Synced collections whose table refused a codec column: envelope only for this session (see isMissingColumnError). */
  private envelopeOnly = new Set<CollectionName>();
  // Set when the persisted state predates account partitions: its
  // outbox and cursors are attributed, once, to the first account
  // that signs in after the upgrade.
  private legacyAttributionPending = false;
  // Adoption stamps (audit finding 11): records adopted with no sync
  // history get stamps at the start of the clock, not "now", so a
  // server copy written by any device always outranks an adopted
  // snapshot of unknown provenance instead of being overwritten by
  // it. A record the server has never seen still inserts normally.
  private adoptCounter = 0;
  private rerun = false;
  private status: SyncStatus = 'idle';
  private statusListeners = new Set<SyncStatusListener>();
  private closed = false;
  // Keep it simple pause (ideal form round 2, item 6): while paused,
  // no sync is attempted at all. Local writes still land in the local
  // store and are still tracked into the outbox; they simply are not
  // pushed, and nothing is pulled, until the pause lifts, when a sync
  // is scheduled so the queued work flushes. Nothing is dropped.
  private syncPaused = false;
  private initialized = false;
  private detach: (() => void) | null = null;
  // Hybrid last write wins clock (decision 0001): stamps issued by this
  // store are monotonic against every stamp it has issued or pulled, so
  // a fast sequence of local writes can never tie or go backwards even
  // within one millisecond or across a device clock step.
  private lastStampMs = 0;
  // Fixture and sample trips never sync (services/fixture-trips.ts):
  // their fixed literal ids map to the same remote id for every
  // account, so a push from a second account fails the server write
  // check and wedges the whole outbox. The set starts from the ids
  // that shipped before the fixture marker existed and grows with
  // every marked trip this store sees, locally or on the wire. Ids
  // are never removed during the store's lifetime: a fixture trip
  // deleted locally must keep excluding its children's tombstones,
  // which name records that were never pushed.
  private readonly fixtureTripIds = new Set<string>(KNOWN_FIXTURE_TRIP_IDS);

  /** True when a record belongs to a fixture trip: the trip itself,
   *  or a child record whose tripId names one. */
  private isFixtureBound(collection: CollectionName, id: string, tripId?: string): boolean {
    if (collection === 'trips') return this.fixtureTripIds.has(id);
    return !!tripId && this.fixtureTripIds.has(tripId);
  }

  private readonly onOnline = () => {
    this.scheduleSync();
  };

  constructor(options: SupabaseStoreOptions) {
    this.local = options.local;
    this.client = options.client;
    this.auth = options.auth;
    this.schemaName = options.schemaName ?? 'daybench';
    this.debounceMs = options.debounceMs ?? 250;
    this.retryMs = options.retryMs ?? 15000;
    this.persistence = options.persistence ?? new LocalStorageSyncState();
    this.state = emptyState();
  }

  async init(): Promise<void> {
    if (this.closed) throw new Error('SupabaseStore is closed');
    if (this.initialized) return;
    this.initialized = true;
    try {
      await this.initInner();
    } catch (err) {
      // A failed start can be retried: undo what it registered (debug pass M12).
      this.initialized = false;
      this.detach?.();
      this.detach = null;
      if (typeof window !== 'undefined') window.removeEventListener('online', this.onOnline);
      throw err;
    }
  }

  private async initInner(): Promise<void> {
    await this.local.init();
    const loaded = await this.persistence.load();
    this.state = loaded ?? emptyState();
    // States persisted before the id seam lack the reverse map.
    this.state.idMap = this.state.idMap ?? {};
    // States persisted before account partitions lack the lifecycle
    // fields. Their outbox and cursors stay in the active view and are
    // attributed to the first account that signs in (see handleUser).
    if (!loaded || !('partitions' in loaded)) {
      this.legacyAttributionPending = loaded !== null && loaded !== undefined;
    }
    this.state.quarantined = this.state.quarantined ?? {};
    this.state.tripVisibility = this.state.tripVisibility ?? {};
    // A persisted cursor record can predate a collection; every
    // collection gets a cursor entry before the sync loops read it.
    this.state.cursors = this.state.cursors ?? emptyCursors();
    for (const collection of COLLECTIONS) {
      this.state.cursors[collection] = this.state.cursors[collection] ?? {
        syncedAt: null,
        id: null,
      };
    }
    this.state.accountId = this.state.accountId ?? null;
    this.state.lastAccountId = this.state.lastAccountId ?? null;
    this.state.partitions = this.state.partitions ?? {};
    this.state.detachedLocal = this.state.detachedLocal ?? {};
    this.state.lostDeletions = this.state.lostDeletions ?? {};
    this.state.deferred = this.state.deferred ?? {};
    // States persisted while share links were still a synced collection
    // can hold outbox entries for them. Those entries must never flush:
    // the server accepts share writes only through its commands now.
    for (const key of Object.keys(this.state.outbox)) {
      const collection = this.state.outbox[key].collection;
      // Likewise, states persisted while local only collections were
      // still tracked can hold outbox entries for them. Those entries
      // can never flush (the sync loops iterate SYNC_ORDER only), so
      // they are dropped here rather than counted forever.
      if (collection === 'shareLinks' || LOCAL_ONLY.has(collection)) {
        delete this.state.outbox[key];
      }
    }
    // Fixture trips never sync (services/fixture-trips.ts). Register
    // every fixture trip held locally, then drop any outbox entries
    // an older version tracked for one: those entries can never
    // flush (the server write check rejects them for every account
    // but the first), and trips being first in SYNC_ORDER wedges the
    // whole sync behind them. Dropping them here unwedges installs
    // that already imported a fixture with sync on.
    const localTrips = await this.local.all<{ id: string; fixture?: boolean }>('trips');
    for (const trip of localTrips) {
      if (isFixtureTripRecord(trip)) this.fixtureTripIds.add(trip.id);
    }
    for (const key of Object.keys(this.state.outbox)) {
      const entry = this.state.outbox[key];
      if (this.isFixtureBound(entry.collection, entry.id, entry.tripId)) {
        delete this.state.outbox[key];
      }
    }
    for (const key of Object.keys(this.state.meta)) {
      const ms = toMs(this.state.meta[key].updatedAt);
      if (ms > this.lastStampMs) this.lastStampMs = ms;
    }
    this.detach = this.auth.onAuthStateChange((user) => {
      void this.handleUser(user);
    });
    await this.auth.init();
    await this.handleUser(this.auth.currentUser());
    if (typeof window !== 'undefined') window.addEventListener('online', this.onOnline);
    if (this.auth.currentUser()) await this.syncNow();
  }

  async put<T extends { id: string }>(collection: CollectionName, record: T): Promise<void> {
    if (this.closed) throw new Error('SupabaseStore is closed');
    await this.local.put(collection, record);
    if (COMMAND_ONLY.has(collection)) return;
    if (RELATIONAL_COLLECTIONS.has(collection)) this.scheduleSync();
    if (LOCAL_ONLY.has(collection)) return;
    // Fixture trips and everything under them stay on this device
    // (services/fixture-trips.ts). A marked trip registers its id so
    // its children, which carry no marker of their own, are excluded
    // by tripId from here on.
    if (collection === 'trips') {
      if (isFixtureTripRecord(record as { id: string; fixture?: boolean })) {
        this.fixtureTripIds.add(record.id);
        return;
      }
    } else if (
      this.isFixtureBound(
        collection,
        record.id,
        recordTripId(record as unknown as Record<string, unknown>) || undefined,
      )
    ) {
      return;
    }
    const tripId =
      collection === 'trips'
        ? record.id
        : recordTripId(record as unknown as Record<string, unknown>) || undefined;
    // A trip whose membership is lost stays local only (audit finding
    // 8): the write lands on this device but is never tracked, so it
    // can never be pushed without membership.
    if (tripId && this.state.tripVisibility[tripId] === 'lost') {
      // A record written again after being deleted during the loss
      // cancels its journaled deletion (pass 3, slice 18, finding
      // 13): it lives, and the regain paths treat it as any other
      // gap edit.
      const key = keyOf(collection, record.id);
      if (this.state.lostDeletions[key]) {
        delete this.state.lostDeletions[key];
        void this.save();
      }
      return;
    }
    this.track(collection, record.id, false, tripId);
    this.scheduleSync();
  }

  async get<T extends { id: string }>(collection: CollectionName, id: string): Promise<T | null> {
    if (this.closed) throw new Error('SupabaseStore is closed');
    return this.local.get<T>(collection, id);
  }

  async all<T extends { id: string }>(collection: CollectionName): Promise<T[]> {
    if (this.closed) throw new Error('SupabaseStore is closed');
    return this.local.all<T>(collection);
  }

  async allByTrip<T extends { id: string }>(collection: CollectionName, tripId: string): Promise<T[]> {
    if (this.closed) throw new Error('SupabaseStore is closed');
    return this.local.allByTrip<T>(collection, tripId);
  }

  async remove(collection: CollectionName, id: string): Promise<void> {
    if (this.closed) throw new Error('SupabaseStore is closed');
    if (APPEND_ONLY.has(collection)) return;
    // Read the record before it goes: a fixture record's tombstone
    // must not be tracked either (the record was never pushed), and
    // fixture children were never tracked, so their tripId cannot be
    // recovered from meta once the record is gone.
    const existing = await this.local.get<{ id: string } & Record<string, unknown>>(collection, id);
    await this.local.remove(collection, id);
    if (COMMAND_ONLY.has(collection)) return;
    if (RELATIONAL_COLLECTIONS.has(collection)) this.scheduleSync();
    if (LOCAL_ONLY.has(collection)) return;
    const tripId =
      collection === 'trips'
        ? id
        : existing
          ? recordTripId(existing) || undefined
          : this.state.meta[keyOf(collection, id)]?.tripId;
    if (this.isFixtureBound(collection, id, tripId)) return;
    // Same lost membership rule as put: a local delete of a lost
    // trip's record is never turned into a tombstone push.
    if (tripId && this.state.tripVisibility[tripId] === 'lost') {
      // But a record that was synced before the loss would
      // otherwise resurrect on regain, when the re read delivers
      // the server's copy of a record the traveler deleted. Journal
      // the deletion; reconcileTripVisibility replays it as a
      // tombstone if membership returns (pass 3, slice 18, finding
      // 13). A record with no meta was never synced, so there is
      // nothing on the server to resurrect and nothing to journal.
      const key = keyOf(collection, id);
      const meta = this.state.meta[key];
      if (meta && !meta.deleted) {
        this.state.lostDeletions[key] = { collection, id, tripId };
        void this.save();
      }
      return;
    }
    // The tombstone is tracked under the trip association computed
    // above (from the record itself, falling back to meta), not
    // meta's stored value alone (slice 15 completion, G10): a record
    // that exists without meta would otherwise get a tombstone with
    // no trip id, and its push would file the envelope under the
    // record's own id as trip_id.
    this.track(collection, id, true, tripId);
    this.scheduleSync();
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.clearRetry();
    // Flush pending sync state before the local store closes, so an
    // async persistence implementation cannot lose state updated just
    // before close (slice 06, Bug 3 hygiene).
    await this.save();
    await (this.local as Store & { close?: () => Promise<void> }).close?.();
    this.detach?.();
    if (typeof window !== 'undefined') window.removeEventListener('online', this.onOnline);
    this.statusListeners.clear();
  }

  /**
   * Pause or resume sync attempts (Keep it simple). Pausing cancels
   * a pending debounced sync; resuming schedules one, so outbox work
   * queued during the pause flushes instead of waiting for the next
   * local write.
   */
  setSyncPaused(paused: boolean): void {
    this.syncPaused = paused;
    if (paused) {
      if (this.timer) clearTimeout(this.timer);
      this.timer = null;
      this.clearRetry();
    } else {
      this.scheduleSync();
    }
  }

  isSyncPaused(): boolean {
    return this.syncPaused;
  }

  /**
   * Mirror of the account sync toggle (audit finding 6). Turning sync
   * off stops this engine in the current session, not just at the
   * next app start: pending debounce and retry timers are cancelled,
   * and every scheduling and run path checks the flag, so an already
   * initialized store makes no further network calls while off.
   */
  setSyncEnabled(enabled: boolean): void {
    this.syncEnabled = enabled;
    if (!enabled) {
      if (this.timer) clearTimeout(this.timer);
      this.timer = null;
      this.clearRetry();
    } else if (this.initialized) {
      this.scheduleSync();
    }
  }

  isSyncEnabled(): boolean {
    return this.syncEnabled;
  }

  private scheduleSync(): void {
    if (this.closed || this.syncPaused || !this.syncEnabled || this.timer || !this.auth.currentUser()) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.syncNow();
    }, this.debounceMs);
  }

  // Retry scheduling keeps its timer handle (audit finding 16), so a
  // pause, a toggle off, or a close can cancel it, and repeated
  // failures never stack up duplicate wake ups.
  private scheduleRetry(): void {
    if (this.closed || this.retryTimer) return;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (!this.closed) void this.syncNow();
    }, this.retryMs);
  }

  private clearRetry(): void {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
  }

  async syncNow(): Promise<void> {
    if (this.closed || this.syncPaused || !this.syncEnabled) return;
    if (this.running) {
      this.rerun = true;
      return;
    }
    this.running = true;
    try {
      await this.runSync();
      if (this.rerun) {
        this.rerun = false;
        await this.runSync();
      }
    } finally {
      this.running = false;
    }
  }

  /** The most recent sync status. */
  currentStatus(): SyncStatus {
    return this.status;
  }

  /** Outbox entries not yet pushed. Used by Settings and by tests. */
  pendingOutboxCount(): number {
    return Object.keys(this.state.outbox).length;
  }

  /** Entries quarantined after permanent push failures (audit
   *  finding 5). While this is non zero the sync status reports an
   *  error even when everything else is flowing, so the stuck records
   *  are visible instead of silently dropped. */
  quarantinedOutboxCount(): number {
    return Object.keys(this.state.quarantined).length;
  }

  quarantinedEntries(): QuarantinedEntry[] {
    // Copies, like every other read path in the layer (slice 15,
    // claim 5 residual): the entries are flat records, so a spread
    // is a complete copy, and a caller mutating a returned entry
    // cannot rewrite the store's own quarantine state.
    return Object.values(this.state.quarantined).map((entry) => ({ ...entry }));
  }

  /** Local trip ids whose server membership this device has lost
   *  (audit finding 8). Their local copies are local only data now:
   *  readable, but no longer tracked or pushed. */
  lostMembershipTripIds(): string[] {
    return Object.entries(this.state.tripVisibility)
      .filter(([, status]) => status === 'lost')
      .map(([tripId]) => tripId);
  }

  onSyncStatusChange(listener: SyncStatusListener): () => void {    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  // -----------------------------------------------------------------
  // Share commands (decision 0001: server authoritative, never synced
  // edits). The server checks trip membership, writes the share_links
  // row itself, and returns it; the returned payload is stored locally
  // verbatim, with no outbox entry, so the envelope sync can neither
  // re-push it nor overwrite it. Revocation is a server tombstone
  // (deleted = true, payload.revoked = true): a pull by any client
  // still carrying the old synced collection applies the tombstone,
  // and clients hold no insert or update privilege on the table, so a
  // stale local copy can never resurrect a revoked link.
  // -----------------------------------------------------------------

  /** Create a share link through the server command. Returns the
   *  record exactly as the server stored it. */
  async createShareLink(link: ShareLink): Promise<ShareLink> {
    const row = await this.shareCommand('create_share_link', {
      p_id: toRemoteId(link.id),
      p_trip_id: toRemoteId(link.tripId),
      // The payload is the record the client already builds; the share
      // sanitizer's rules are unchanged and live in core/share.ts.
      p_payload: link,
    });
    return this.storeShareResult(row);
  }

  /** Revoke a share link through the server command. The returned
   *  record carries revoked: true, as the server wrote it. */
  async revokeShareLink(link: ShareLink): Promise<ShareLink> {
    const row = await this.shareCommand('revoke_share_link', {
      p_id: toRemoteId(link.id),
    });
    return this.storeShareResult(row);
  }

  private async shareCommand(
    fn: 'create_share_link' | 'revoke_share_link',
    args: Record<string, unknown>,
  ): Promise<RemoteRow> {
    const client = this.client;
    if (!client) throw new Error('Share commands need a configured Supabase client');
    if (!this.auth.currentUser()) throw new Error('Share commands need a signed in user');
    const { data, error } = await client.rpc(fn, args);
    if (error) throw error;
    return data as RemoteRow;
  }

  // -----------------------------------------------------------------
  // Membership commands (decision 0001: server authoritative, never
  // synced edits, exactly like the share commands above). The server
  // checks the caller server side (trip owner to add or remove
  // others, own membership to leave, the owner can neither be removed
  // nor leave) and writes the trip_members row itself. Membership is
  // not a local collection, so there is nothing to store on return:
  // the command runs first, and only its returned row is reported.
  // A failed command therefore writes nothing locally at all: no
  // local record, no outbox entry, and this store never attempts a
  // direct table write on trip_members. The local companions, votes
  // and costSplits collections are deliberately untouched by these
  // commands; they stay local only.
  // -----------------------------------------------------------------

  /** Add (or re role) a member by auth account UUID, through the
   *  server command. Only the trip owner may call this successfully;
   *  the server enforces that, not the client. */
  async addTripMember(
    tripId: string,
    userId: string,
    role: 'editor' | 'viewer' = 'viewer',
  ): Promise<TripMember> {
    const row = await this.memberCommand('add_trip_member', {
      p_trip_id: toRemoteId(tripId),
      p_user_id: userId,
      p_role: role,
    });
    return this.toTripMember(tripId, row);
  }

  /** Add a member by the email of an existing account, through the
   *  server command. The schema has no pending invitation table, so
   *  the server fails when no account holds that address. */
  async addTripMemberByEmail(
    tripId: string,
    email: string,
    role: 'editor' | 'viewer' = 'viewer',
  ): Promise<TripMember> {
    const row = await this.memberCommand('add_trip_member_by_email', {
      p_trip_id: toRemoteId(tripId),
      p_email: email,
      p_role: role,
    });
    return this.toTripMember(tripId, row);
  }

  /** Remove another member, through the server command. Owner only,
   *  enforced server side; the trip owner cannot be removed. */
  async removeTripMember(tripId: string, userId: string): Promise<TripMember> {
    const row = await this.memberCommand('remove_trip_member', {
      p_trip_id: toRemoteId(tripId),
      p_user_id: userId,
    });
    return this.toTripMember(tripId, row);
  }

  /** The trip's members, read directly: trip_members carries a
   *  member select policy, so a member may list the roster (the push
   *  and share build uses it to offer the safety buddy pick). Reads
   *  are not commands; nothing is written. */
  async listTripMembers(tripId: string): Promise<TripMember[]> {
    const client = this.client;
    if (!client) throw new Error('Listing members needs a configured Supabase client');
    const { data, error } = await client
      .from('trip_members')
      .select('trip_id, user_id, role')
      .eq('trip_id', toRemoteId(tripId));
    if (error) throw error;
    const rows = (data ?? []) as RemoteMemberRow[];
    return rows.map((row) => this.toTripMember(tripId, row));
  }

  /** Leave a trip, through the server command. Removes the caller's
   *  own membership row; the trip owner cannot leave. */
  async leaveTrip(tripId: string): Promise<TripMember> {
    const row = await this.memberCommand('leave_trip', {
      p_trip_id: toRemoteId(tripId),
    });
    const member = this.toTripMember(tripId, row);
    // The leave is already effective on the server, so the local
    // lifecycle follows immediately (audit finding 8): the trip stops
    // being tracked, its pending work is dropped, and its local copy
    // becomes local only data instead of waiting for a pull to notice
    // the absence.
    this.state.tripVisibility[tripId] = 'lost';
    this.dropTripWork(tripId);
    await this.save();
    return member;
  }

  /** Drop every queued or quarantined push that belongs to a trip.
   *  Used when membership is lost: those writes can never succeed
   *  without membership and would otherwise poison the outbox. */
  private dropTripWork(tripId: string): void {
    for (const [key, entry] of Object.entries(this.state.outbox)) {
      if (entry.id === tripId || entry.tripId === tripId) {
        delete this.state.outbox[key];
        this.pushFailures.delete(key);
      }
    }
    for (const [key, entry] of Object.entries(this.state.quarantined)) {
      if (entry.id === tripId || entry.tripId === tripId) {
        delete this.state.quarantined[key];
      }
    }
  }

  /** Reset the child collection cursors so the next pull re reads
   *  them from the start. Used when a trip becomes visible again
   *  after a membership gap (audit finding 2): rows written while
   *  the trip was invisible sit behind the advanced cursors and only
   *  a re read can deliver them. Trips themselves are not reset;
   *  the trips pull is what observes membership. */
  private resetChildCursors(): void {
    for (const collection of SYNC_ORDER) {
      if (collection === 'trips') continue;
      this.state.cursors[collection] = { syncedAt: null, id: null };
    }
  }

  private async memberCommand(
    fn: 'add_trip_member' | 'add_trip_member_by_email' | 'remove_trip_member' | 'leave_trip',
    args: Record<string, unknown>,
  ): Promise<RemoteMemberRow> {
    const client = this.client;
    if (!client) throw new Error('Membership commands need a configured Supabase client');
    if (!this.auth.currentUser()) throw new Error('Membership commands need a signed in user');
    const { data, error } = await client.rpc(fn, args);
    if (error) throw error;
    return data as RemoteMemberRow;
  }

  private toTripMember(tripId: string, row: RemoteMemberRow): TripMember {
    if (
      !row ||
      typeof row.trip_id !== 'string' ||
      typeof row.user_id !== 'string' ||
      (row.role !== 'owner' && row.role !== 'editor' && row.role !== 'viewer')
    ) {
      throw new Error('Membership command returned no record');
    }
    if (row.trip_id !== toRemoteId(tripId)) {
      throw new Error('Membership command returned a record for a different trip');
    }
    return { tripId, userId: row.user_id, role: row.role };
  }

  private async storeShareResult(row: RemoteRow): Promise<ShareLink> {
    const payload = decodePayload(row.payload);
    if (!payload || typeof payload.id !== 'string') {
      throw new Error('Share command returned no record');
    }
    const record = payload as unknown as ShareLink;
    await this.local.put('shareLinks', record);
    this.state.idMap[toRemoteId(record.id)] = record.id;
    await this.save();
    return record;
  }

  private table(collection: CollectionName): string {
    return TABLES[collection];
  }

  private async save(): Promise<void> {
    await this.persistence.save(this.state);
  }

  private setStatus(status: SyncStatus): void {
    this.status = status;
    // Guarded exactly like applySession in auth.ts: one throwing
    // listener must not kill the sync run that called setStatus (its
    // first call sits before runSync's try block) or mask the error
    // the run is reporting (slice 06, Anything Else 2).
    for (const listener of this.statusListeners) {
      try {
        listener(status);
      } catch {
        // The store's own state is already updated above.
      }
    }
  }

  // Issue the next hybrid stamp: never at or below any stamp this store
  // has issued or seen from the server.
  private nextStamp(): string {
    const now = Date.now();
    // A store whose clock was poisoned before this run (a past clock
    // jump on this device, or a far future meta stamp seeded at
    // init) re anchors instead of issuing stamps in the far future
    // forever (pass 3, slice 18, finding 5): the poisoned range is
    // abandoned, and stamps already pushed in it keep whatever
    // effect they had server side.
    if (this.lastStampMs > now + MAX_STAMP_SKEW_MS) this.lastStampMs = now;
    this.lastStampMs = Math.max(now, this.lastStampMs + 1);
    return new Date(this.lastStampMs).toISOString();
  }

  private seeStamp(stamp: string): void {
    const ms = toMs(stamp);
    // A stamp far ahead of this device's clock is a glitched peer,
    // not a peer to defer to: adopting it would poison this store's
    // clock the same way (pass 3, slice 18, finding 5).
    if (ms > Date.now() + MAX_STAMP_SKEW_MS) return;
    if (ms > this.lastStampMs) this.lastStampMs = ms;
  }

  private track(
    collection: CollectionName,
    id: string,
    deleted: boolean,
    tripId?: string,
  ): void {
    const stamp = this.nextStamp();
    const key = keyOf(collection, id);
    const knownTripId = tripId ?? this.state.meta[key]?.tripId;
    this.state.meta[key] = { updatedAt: stamp, deleted, tripId: knownTripId };
    this.state.outbox[key] = { collection, id, updatedAt: stamp, deleted, tripId: knownTripId };
    this.state.idMap[toRemoteId(id)] = id;
    // A fresh write to a quarantined record clears the quarantine:
    // the new entry deserves its own attempts (audit finding 5).
    if (this.state.quarantined[key]) delete this.state.quarantined[key];
    this.pushFailures.delete(key);
    void this.save();
  }

  /** Build an IdSeam for the codec, backed by this store's id map. */
  private codecIds(): IdSeam {
    return {
      toRemote: (local: string) => {
        const r = toRemoteId(local);
        this.state.idMap[r] = local;
        return r;
      },
      fromRemote: (remote: string) => this.state.idMap[remote] ?? null,
    };
  }

  // -----------------------------------------------------------------
  // Account partitions (audit findings 1 and 2). The active account's
  // outbox, cursors, quarantine, and trip visibility live at the top
  // of the state; every other account's sit parked under its id.
  // -----------------------------------------------------------------

  private parkActivePartition(): void {
    const accountId = this.state.accountId;
    if (!accountId) return;
    this.state.partitions[accountId] = {
      outbox: this.state.outbox,
      cursors: this.state.cursors,
      quarantined: this.state.quarantined,
      tripVisibility: this.state.tripVisibility,
    };
  }

  private activatePartition(userId: string): void {
    const parked = this.state.partitions[userId];
    if (parked) {
      this.state.outbox = parked.outbox;
      this.state.cursors = parked.cursors;
      this.state.quarantined = parked.quarantined;
      this.state.tripVisibility = parked.tripVisibility;
      delete this.state.partitions[userId];
    } else {
      this.state.outbox = {};
      this.state.cursors = emptyCursors();
      this.state.quarantined = {};
      this.state.tripVisibility = {};
    }
    this.state.accountId = userId;
    this.state.lastAccountId = userId;
  }

  private detachActivePartition(): void {
    this.parkActivePartition();
    this.state.accountId = null;
    this.state.outbox = {};
    this.state.cursors = emptyCursors();
    this.state.quarantined = {};
    this.state.tripVisibility = {};
  }

  /** Attribute every untracked local record to the account that is
   *  leaving, so a different account's later sign in does not adopt
   *  (and upload) work that is not theirs (audit finding 1). Records
   *  the leaving account itself created while signed out are covered
   *  the next time it signs out; records created in a signed out gap
   *  with no account history stay unattributed and are adopted by the
   *  next sign in, as documented in the fix report. */
  private async markDetachedLocal(accountId: string): Promise<void> {
    for (const collection of SYNC_ORDER) {
      const records = await this.local.all<{ id: string }>(collection);
      for (const record of records) {
        const key = keyOf(collection, record.id);
        if (this.state.meta[key] || this.state.outbox[key]) continue;
        this.state.detachedLocal[key] = this.state.detachedLocal[key] ?? accountId;
      }
    }
  }

  private async handleUser(user: { id: string } | null): Promise<void> {
    if (!user) {
      if (this.state.accountId) {
        await this.markDetachedLocal(this.state.accountId);
        this.detachActivePartition();
        await this.save();
      }
      return;
    }
    if (this.state.accountId !== user.id) {
      if (this.legacyAttributionPending) {
        // One time upgrade path: sync state persisted before account
        // partitions existed is attributed to the first account that
        // signs in, since it was accumulated under that account's use
        // of this device in practice.
        this.legacyAttributionPending = false;
        this.state.accountId = user.id;
        this.state.lastAccountId = user.id;
      } else {
        if (this.state.accountId) {
          await this.markDetachedLocal(this.state.accountId);
        }
        this.parkActivePartition();
        this.activatePartition(user.id);
      }
      await this.save();
    }
    await this.adoptUntracked(user.id);
    // Then the gate's journal of changes made while sync was off or
    // signed out (slice 15 completion, G2): adoptUntracked cannot
    // see them, since a record with meta is skipped there by design.
    await this.adoptJournal(user.id);
    if (!this.closed) this.scheduleSync();
  }

  /** The next adoption stamp: the start of the clock, raised only
   *  above other adoption stamps (audit finding 11). */
  private adoptStamp(): string {
    this.adoptCounter += 1;
    return new Date(Date.UTC(2000, 0, 1) + this.adoptCounter).toISOString();
  }

  private async adoptUntracked(userId: string): Promise<void> {
    const client = this.client;
    if (!client) return;
    for (const collection of SYNC_ORDER) {
      const records = await this.local.all<{ id: string } & Record<string, unknown>>(collection);
      for (const record of records) {
        const key = keyOf(collection, record.id as string);
        if (this.state.meta[key]) continue;
        // Fixture trips and their records are never adopted into the
        // outbox (services/fixture-trips.ts). SYNC_ORDER visits trips
        // first, so a marked trip registers here before its children
        // are examined.
        if (collection === 'trips' && isFixtureTripRecord(record)) {
          this.fixtureTripIds.add(record.id as string);
          continue;
        }
        if (
          this.isFixtureBound(
            collection,
            record.id as string,
            recordTripId(record) || undefined,
          )
        ) {
          continue;
        }
        // A record another account left behind is not this account's
        // to upload (audit finding 1). Its owner adopts it on their
        // own next sign in, which also clears the attribution.
        const detached = this.state.detachedLocal[key];
        if (detached && detached !== userId) continue;
        const tripId =
          collection === 'trips' ? (record.id as string) : recordTripId(record) || undefined;
        // Records of a trip whose membership is lost stay untracked
        // (audit finding 8).
        if (tripId && this.state.tripVisibility[tripId] === 'lost') continue;
        const stamp = this.adoptStamp();
        this.state.meta[key] = { updatedAt: stamp, deleted: false, tripId };
        this.state.outbox[key] = {
          collection,
          id: record.id as string,
          updatedAt: stamp,
          deleted: false,
          tripId,
        };
        this.state.idMap[toRemoteId(record.id as string)] = record.id as string;
        if (detached === userId) delete this.state.detachedLocal[key];
        void this.save();
      }
    }
  }

  /** Adopt the gate's local change journal (slice 15 completion,
   *  G2). Called on the toggle on path by the account sync
   *  controller, which is neither a sign in nor a store init, so
   *  handleUser never fires for it. The sign in and init paths adopt
   *  through handleUser itself. */
  async adoptLocalChanges(): Promise<void> {
    if (!this.initialized || !this.client) return;
    const user = this.auth.currentUser();
    if (!user) return;
    await this.adoptJournal(user.id);
  }

  /** Track exactly what the journal says changed while the gate
   *  routed to the local store alone. Every entry is validated
   *  against the local store before it is believed: an edit entry
   *  whose record is gone (a pulled tombstone landed first) and a
   *  delete entry whose record is still there (the journal write
   *  landed, the remove did not) are both dropped, so the journal
   *  can never resurrect or delete against the local truth. Entries
   *  are consumed as they are adopted; the one exception is work
   *  attributed to another account (audit finding 1), which stays
   *  for its owner's next adoption. */
  private async adoptJournal(userId: string): Promise<void> {
    const settings = await this.local.all<SyncJournalEntry>('settings');
    const entries = settings.filter(
      (entry) =>
        entry &&
        typeof entry.id === 'string' &&
        entry.id.startsWith(SYNC_JOURNAL_PREFIX) &&
        typeof entry.recordId === 'string',
    );
    let tracked = false;
    for (const entry of entries) {
      const { collection, recordId } = entry;
      if (!SYNCED_COLLECTIONS.has(collection)) {
        await this.local.remove('settings', entry.id);
        continue;
      }
      const key = keyOf(collection, recordId);
      // A record another account left behind is not this account's
      // to upload (audit finding 1). Its owner adopts it on their
      // own next sign in, which also clears the attribution.
      const detached = this.state.detachedLocal[key];
      if (detached && detached !== userId) continue;
      const meta = this.state.meta[key];
      if (entry.deleted) {
        const existing = await this.local.get<{ id: string }>(collection, recordId);
        if (!existing && meta && !meta.deleted) {
          // The record is gone locally and the server still holds
          // it live: queue its tombstone, under the same fixture
          // and lost membership exclusions a remove through this
          // store applies.
          const tripId = entry.tripId ?? meta.tripId;
          if (
            !this.isFixtureBound(collection, recordId, tripId) &&
            !(tripId && this.state.tripVisibility[tripId] === 'lost')
          ) {
            this.track(collection, recordId, true, tripId);
            tracked = true;
          }
        }
        // No live meta means the record never reached the server:
        // nothing to tombstone, nothing to queue.
        await this.local.remove('settings', entry.id);
        continue;
      }
      const record = await this.local.get<{ id: string } & Record<string, unknown>>(
        collection,
        recordId,
      );
      if (!record) {
        await this.local.remove('settings', entry.id);
        continue;
      }
      // Fixture trips and their records are never adopted into the
      // outbox (services/fixture-trips.ts), same as adoptUntracked.
      if (collection === 'trips' && isFixtureTripRecord(record)) {
        this.fixtureTripIds.add(recordId);
        await this.local.remove('settings', entry.id);
        continue;
      }
      const tripId =
        collection === 'trips'
          ? recordId
          : recordTripId(record) || entry.tripId || undefined;
      if (
        this.isFixtureBound(collection, recordId, tripId) ||
        (tripId && this.state.tripVisibility[tripId] === 'lost')
      ) {
        await this.local.remove('settings', entry.id);
        continue;
      }
      // A journaled edit is real local work, written after the
      // record's last synced state, so it is tracked with a fresh
      // stamp from the hybrid clock, exactly as if it had been
      // written through this store while offline: it competes in
      // last write wins as the latest local state of the record.
      this.track(collection, recordId, false, tripId);
      tracked = true;
      if (detached === userId) delete this.state.detachedLocal[key];
      await this.local.remove('settings', entry.id);
    }
    if (tracked) await this.save();
  }

  /** True only while a run still belongs to the account that started
   *  it and sync is still on (audit findings 6 and 14). Checked
   *  between phases, batches, and entries; a run that fails the check
   *  aborts quietly instead of writing under the wrong session. The
   *  pause is part of the check (slice 15 completion, G20): pausing
   *  promises no sync attempts at all, and without the pause here a
   *  run already in flight sailed through every checkpoint and kept
   *  pushing and pulling to completion. Now it aborts at its next
   *  checkpoint, and the queued work flushes when the pause lifts. */
  private isRunCurrent(userId: string): boolean {
    return (
      !this.closed &&
      this.syncEnabled &&
      !this.syncPaused &&
      this.auth.currentUser()?.id === userId
    );
  }

  private async runSync(): Promise<void> {
    const user = this.auth.currentUser();
    if (!user || !this.client || !this.syncEnabled) return;
    const userId = user.id;
    this.setStatus('syncing');
    let failures = 0;
    try {
      failures += await this.push(userId);
      if (!this.isRunCurrent(userId)) throw new SyncAbortedError();
      // The pull runs even when some pushes failed (audit finding 5):
      // one bad record must not freeze both directions.
      failures += await this.pull(userId);
      if (!this.isRunCurrent(userId)) throw new SyncAbortedError();
      // Undo entries and confirmations are a secondary channel: their failures are
      // counted and shown (relationalFailureCount) but never mark the trip sync as failed.
      this.relationalFailures = await this.syncRelational(userId);
    } catch (error) {
      if (error instanceof SyncAbortedError) {
        this.setStatus('idle');
        return;
      }
      this.setStatus('error');
      this.scheduleRetry();
      return;
    }
    if (failures > 0) {
      this.setStatus('error');
      this.scheduleRetry();
    } else if (this.quarantinedOutboxCount() > 0) {
      // Everything flowed, but quarantined records are still stuck:
      // report that honestly rather than claiming a clean sync.
      this.setStatus('error');
    } else {
      this.setStatus('idle');
    }
  }

  /** True while the server's undo and confirmation tables lack the columns this client needs. */
  private relationalPending = false;
  private relationalFailures = 0;
  /** Trip and collection syncs of undo entries and confirmations that failed in the last run. */
  relationalFailureCount(): number {
    return this.relationalFailures;
  }
  relationalSchemaPending(): boolean {
    return this.relationalPending;
  }

  /** Undo entries and field confirmations for every trip this account is a member of. */
  private async syncRelational(userId: string): Promise<number> {
    const client = this.client;
    if (!client) return 0;
    const known = (this.state.relationalKnown ??= {});
    const runner = new RelationalSync(
      this.local,
      new SupabaseRelationalDb(client),
      { get: (k) => known[k] ?? [], set: (k, ids) => void (known[k] = ids) },
    );
    const tripIds = Object.entries(this.state.tripVisibility)
      .filter(([id, v]) => v === 'member' && !this.fixtureTripIds.has(id))
      .map(([id]) => id);
    const res = await runner.run(userId, tripIds);
    this.relationalPending = res.pending;
    await this.settle();
    return res.failures;
  }

  private async settle(): Promise<void> {
    await this.save();
  }

  /** Push the active account's outbox. Returns the number of entries
   *  that failed this run; failures are isolated per entry (audit
   *  finding 5), so one bad record never blocks the rest. */
  private async push(userId: string): Promise<number> {
    const client = this.client;
    if (!client) return 0;
    // Last line of defence: no fixture entry is ever pushed, however
    // it reached the outbox (services/fixture-trips.ts).
    for (const key of Object.keys(this.state.outbox)) {
      const entry = this.state.outbox[key];
      if (this.isFixtureBound(entry.collection, entry.id, entry.tripId)) {
        delete this.state.outbox[key];
      }
    }
    let failures = 0;
    const entries = Object.values(this.state.outbox);
    for (const collection of SYNC_ORDER) {
      if (!this.isRunCurrent(userId)) throw new SyncAbortedError();
      const pending = entries.filter((entry) => entry.collection === collection);
      for (let i = 0; i < pending.length; i += PUSH_BATCH) {
        failures += await this.pushBatch(
          client,
          collection,
          pending.slice(i, i + PUSH_BATCH),
          userId,
        );
      }
    }
    await this.settle();
    return failures;
  }

  private async pushBatch(
    client: SupabaseClient,
    collection: CollectionName,
    pending: OutboxEntry[],
    userId: string,
  ): Promise<number> {
    const remoteStamps = new Map<string, RemoteStamp>();
    // The wire speaks envelope UUIDs only; local ids never leave the
    // device except inside the verbatim payload.
    const remoteIds = pending.map((entry) => toRemoteId(entry.id));
    if (remoteIds.length > 0) {
      const { data, error } = await client
        .from(this.table(collection))
        .select('id,updated_at,deleted')
        .in('id', remoteIds);
      if (error) {
        if (!this.isRunCurrent(userId)) throw new SyncAbortedError();
        // A failed preflight is a batch level transient failure: the
        // entries stay queued and the run reports the failure, but no
        // entry is blamed (and none counts toward quarantine).
        return pending.length;
      }
      for (const row of (data ?? []) as Array<{ id: string; updated_at: string; deleted: boolean }>) {
        remoteStamps.set(row.id, { updated_at: row.updated_at, deleted: row.deleted });
        this.seeStamp(row.updated_at);
      }
    }
    let failures = 0;
    for (const entry of pending) {
      if (!this.isRunCurrent(userId)) throw new SyncAbortedError();
      const key = keyOf(entry.collection, entry.id);
      // The entry may have been replaced by a newer edit, retired by
      // a pull, or dropped with a lost trip since the snapshot was
      // taken. Only the exact entry object this batch set out to push
      // is ever acted on (audit finding 3).
      if (this.state.outbox[key] !== entry) continue;
      try {
        await this.pushEntry(client, entry, userId, remoteStamps);
      } catch (error) {
        if (error instanceof SyncAbortedError) throw error;
        failures += 1;
        this.notePushFailure(key, entry, error);
      }
    }
    await this.settle();
    return failures;
  }

  /** Count a push failure against the exact entry that failed.
   *  Transient failures never count. After MAX_PUSH_ATTEMPTS
   *  permanent failures the entry leaves the queue for quarantine, so
   *  the rest of the queue and the pull keep flowing (audit finding
   *  5). */
  private notePushFailure(key: string, entry: OutboxEntry, error: unknown): void {
    if (this.state.outbox[key] !== entry) return;
    if (!isPermanentSyncError(error)) return;
    const previous = this.pushFailures.get(key);
    const attempts = (previous?.entry === entry ? previous.attempts : 0) + 1;
    if (attempts < MAX_PUSH_ATTEMPTS) {
      this.pushFailures.set(key, { entry, attempts });
      return;
    }
    this.pushFailures.delete(key);
    delete this.state.outbox[key];
    this.state.quarantined[key] = {
      ...entry,
      reason: syncErrorMessage(error),
      failedAt: new Date().toISOString(),
      attempts,
    };
    void this.save();
  }

  /** Retire an outbox entry without ever touching a newer
   *  replacement that may have taken its place (audit finding 3). */
  private retireEntry(key: string, entry: OutboxEntry): void {
    if (this.state.outbox[key] === entry) delete this.state.outbox[key];
    if (this.pushFailures.get(key)?.entry === entry) this.pushFailures.delete(key);
  }

  private async pushEntry(
    client: SupabaseClient,
    entry: OutboxEntry,
    userId: string,
    remoteStamps: Map<string, RemoteStamp>,
  ): Promise<void> {
    const key = keyOf(entry.collection, entry.id);
    const remoteId = toRemoteId(entry.id);
    const remote = remoteStamps.get(remoteId);
    if (remote && compareStamp(remote.updated_at, entry.updatedAt) > 0) {
      this.retireEntry(key, entry);
      return;
    }
    // Delete wins on a tie (decision 0001): a remote tombstone at the
    // same stamp as our pending edit retires the edit.
    if (remote?.deleted && compareStamp(remote.updated_at, entry.updatedAt) === 0 && !entry.deleted) {
      this.retireEntry(key, entry);
      return;
    }
    if (entry.deleted && !APPEND_ONLY.has(entry.collection)) {
      // Tombstones get a fresh preflight of their own (audit finding
      // 10): the batch snapshot can be stale by the time this entry
      // is reached, and the server accepts a tombstone even when it
      // is older than the stored row, so re read the row's stamp now
      // and let a newer live version retire the delete instead. A
      // request time gap remains; closing it fully needs the server
      // guard to order tombstones by stamp too.
      const fresh = await this.remoteStamp(client, entry.collection, remoteId);
      if (fresh) {
        this.seeStamp(fresh.updated_at);
        if (compareStamp(fresh.updated_at, entry.updatedAt) > 0) {
          this.retireEntry(key, entry);
          return;
        }
        if (fresh.deleted && compareStamp(fresh.updated_at, entry.updatedAt) === 0) {
          this.retireEntry(key, entry);
          return;
        }
      }
    }
    const record = await this.local.get<{ id: string } & Record<string, unknown>>(
      entry.collection,
      entry.id,
    );
    if (!record && !entry.deleted) {
      this.retireEntry(key, entry);
      return;
    }
    const stamp = entry.updatedAt;
    const localTripId = record
      ? entry.collection === 'trips'
        ? record.id
        : recordTripId(record)
      : (entry.tripId ?? '');
    // Phase C dual write: push columns and extras from the codec alongside
    // the full payload (unchanged). Old clients and pre-migration rows keep
    // working on payload alone. Tombstones have no record, so their columns
    // stay null and their payload marker stays { id } only.
    const payloadValue = record ?? { id: entry.id };
    let body: Record<string, unknown> = {
      id: remoteId,
      trip_id: localTripId ? toRemoteId(localTripId) : remoteId,
      payload: payloadValue,
      updated_at: stamp,
      updated_by: userId,
      deleted: entry.deleted,
    };
    const envelopeBody = body;
    if (record && !entry.deleted && isSyncedCollection(entry.collection) && !this.envelopeOnly.has(entry.collection)) {
      const ids = this.codecIds();
      const encoded = encodeRecord(entry.collection, record as Record<string, unknown>, ids);
      // Merge the codec's column values into the body. The codec produces
      // client_id, trip_id (which we already have), extras, and every
      // typed column. We spread them so PostgREST sees the column values.
      // trip_id from the codec is the same as the one we computed above.
      const { trip_id: _codecTripId, ...columnValues } = encoded;
      body = { ...body, ...columnValues };
    }
    const send = (b: Record<string, unknown>) =>
      APPEND_ONLY.has(entry.collection)
        ? client.from(this.table(entry.collection)).upsert(b, { onConflict: 'id', ignoreDuplicates: true })
        : client.from(this.table(entry.collection)).upsert(b, { onConflict: 'id' });
    let { error } = await send(body);
    if (error && isMissingColumnError(error) && body !== envelopeBody && isSyncedCollection(entry.collection)) {
      this.envelopeOnly.add(entry.collection);
      ({ error } = await send(envelopeBody));
    }
    if (error) throw error;
    if (this.pushFailures.get(key)?.entry === entry) this.pushFailures.delete(key);
    if (entry.collection === 'trips' && !entry.deleted) {
      this.state.tripVisibility[entry.id] = 'member';
    }
    // Clear only the exact entry that was pushed (audit finding 3).
    // If a newer edit or delete replaced it while the request was in
    // flight, the replacement stays queued and the meta already
    // carries its stamp; nothing here may touch either.
    if (this.state.outbox[key] === entry) {
      delete this.state.outbox[key];
      this.state.meta[key] = {
        updatedAt: stamp,
        deleted: entry.deleted,
        tripId: this.state.meta[key]?.tripId ?? entry.tripId,
      };
    }
  }

  private async remoteStamp(
    client: SupabaseClient,
    collection: CollectionName,
    remoteId: string,
  ): Promise<RemoteStamp | null> {
    const { data, error } = await client
      .from(this.table(collection))
      .select('id,updated_at,deleted')
      .in('id', [remoteId]);
    if (error) throw error;
    const row = (data ?? [])[0] as
      | { id: string; updated_at: string; deleted: boolean }
      | undefined;
    return row ? { updated_at: row.updated_at, deleted: row.deleted } : null;
  }

  /** Pull remote changes for the active account. A failure in one
   *  collection is isolated (audit finding 18): it is counted and
   *  reported, and the remaining collections still pull. Returns the
   *  number of collections that failed. */
  private async pull(userId: string): Promise<number> {
    const client = this.client;
    if (!client) return 0;
    let failures = 0;
    try {
      await this.reconcileTripVisibility(client);
    } catch {
      if (!this.isRunCurrent(userId)) throw new SyncAbortedError();
      failures += 1;
    }
    for (const collection of SYNC_ORDER) {
      if (!this.isRunCurrent(userId)) throw new SyncAbortedError();
      try {
        await this.pullCollection(client, collection, userId);
      } catch (error) {
        if (error instanceof SyncAbortedError) throw error;
        failures += 1;
      }
    }
    await this.settle();
    return failures;
  }

  /** Compare the trips this device believes the account belongs to
   *  against the trips the server currently returns (audit findings
   *  2 and 8). Membership is not a synced collection, so absence is
   *  the only signal: a trip that vanishes has been left, revoked, or
   *  hard deleted, and a trip that reappears after being lost was
   *  regained, in which case the child cursors reset so edits made
   *  during the gap are delivered, and deletions journaled during
   *  the gap replay as tombstones. One id only query per pull. */
  private async reconcileTripVisibility(client: SupabaseClient): Promise<void> {
    const known = Object.entries(this.state.tripVisibility);
    if (known.length === 0) return;
    const { data, error } = await client
      .from(this.table('trips'))
      .select('id')
      .limit(VISIBILITY_LIMIT);
    if (error) throw error;
    const visible = new Set(((data ?? []) as Array<{ id: string }>).map((row) => row.id));
    // A result at the limit may be a truncated page, and absence
    // from a truncated page is indistinguishable from absence from
    // the server (completion addendum, C6/G16): never infer loss
    // from it. Trips the page does show are genuinely visible, so
    // regains still register on a truncated pass.
    const truncated = visible.size >= VISIBILITY_LIMIT;
    let changed = false;
    for (const [localId, status] of known) {
      const remoteId = toRemoteId(localId);
      if (status === 'member' && !visible.has(remoteId)) {
        if (truncated) continue;
        this.state.tripVisibility[localId] = 'lost';
        this.dropTripWork(localId);
        changed = true;
      } else if (status === 'lost' && visible.has(remoteId)) {
        this.state.tripVisibility[localId] = 'member';
        this.resetChildCursors();
        // Replay the deletions journaled while this trip was lost
        // (pass 3, slice 18, finding 13): each becomes a tracked
        // tombstone now, ahead of the re read, so the pulled server
        // copies retire against it instead of resurrecting records
        // the traveler deleted during the gap.
        let replayed = false;
        for (const [key, entry] of Object.entries(this.state.lostDeletions)) {
          if (entry.tripId !== localId) continue;
          delete this.state.lostDeletions[key];
          this.track(entry.collection, entry.id, true, entry.tripId);
          replayed = true;
        }
        // The tombstones were queued during this run's pull, after
        // its push phase: schedule the follow up run that flushes
        // them instead of waiting for an unrelated trigger.
        if (replayed) this.scheduleSync();
        changed = true;
      }
    }
    if (changed) await this.settle();
  }

  private async pullCollection(
    client: SupabaseClient,
    collection: CollectionName,
    userId: string,
  ): Promise<void> {
    // Paged iteratively rather than by recursion (completion
    // addendum, C5 residual), with two bounds the recursive shape
    // lacked: a page cap, and a check that the cursor actually
    // advanced across a full page. A server that keeps answering
    // full pages forever (a pathological result set, or one that
    // ignores the cursor filter) ends the pull in an error the run
    // reports, instead of an unbounded chain.
    for (let page = 0; ; page += 1) {
      // Rows that could not be resolved on an earlier pass are
      // retried first (audit finding 18): a tombstone whose id only
      // becomes resolvable once its trip is known must still land
      // eventually.
      const deferred = this.state.deferred[collection] ?? [];
      if (deferred.length > 0) {
        const remaining: RemoteRow[] = [];
        for (const row of deferred) {
          const outcome = await this.applyRemote(collection, row);
          if (outcome === 'unresolvable') remaining.push(row);
        }
        this.state.deferred[collection] = remaining;
      }
      const cursor = this.state.cursors[collection];
      let query = client
        .from(this.table(collection))
        .select((this.envelopeOnly.has(collection) ? ENVELOPE_COLUMNS : syncColumnsFor(collection)) as '*')
        .order('synced_at', { ascending: true })
        .order('id', { ascending: true })
        .limit(PAGE_SIZE);
      if (cursor.syncedAt) {
        query = query.or(
          `synced_at.gt.${cursor.syncedAt},and(synced_at.eq.${cursor.syncedAt},id.gt.${cursor.id ?? ''})`,
        );
      }
      let { data, error } = await query;
      if (error && isMissingColumnError(error) && isSyncedCollection(collection) && !this.envelopeOnly.has(collection)) {
        this.envelopeOnly.add(collection);
        page -= 1;
        continue;
      }
      if (error) throw error;
      const rows = (data ?? []) as RemoteRow[];
      for (const row of rows) {
        if (!this.isRunCurrent(userId)) throw new SyncAbortedError();
        // If applying a row throws, the error propagates and the
        // cursor stays behind this row, so it is retried on the next
        // run; the caller isolates the failure to this collection
        // (finding 18).
        const outcome = await this.applyRemote(collection, row);
        if (outcome === 'unresolvable') this.deferRow(collection, row);
        this.state.cursors[collection] = { syncedAt: row.synced_at, id: row.id };
      }
      await this.settle();
      if (rows.length < PAGE_SIZE) return;
      if (page + 1 >= MAX_PULL_PAGES) {
        throw new Error(
          'Pull of ' + collection + ' exceeded ' + MAX_PULL_PAGES + ' full pages',
        );
      }
      const advanced = this.state.cursors[collection];
      if (advanced.syncedAt === cursor.syncedAt && advanced.id === cursor.id) {
        throw new Error('Pull cursor did not advance for ' + collection);
      }
    }
  }

  private deferRow(collection: CollectionName, row: RemoteRow): void {
    const list = this.state.deferred[collection] ?? [];
    if (list.some((existing) => existing.id === row.id)) return;
    list.push(row);
    // Bounded: a permanently unresolvable row is retried while it is
    // remembered, but the list can never grow without limit.
    this.state.deferred[collection] = list.slice(-200);
  }

  /** Apply one pulled row. Returns 'applied' when the row was written
   *  or retired the local state, 'stale' when the local state already
   *  covers it, and 'unresolvable' when no local id can be determined
   *  yet (the caller defers the row instead of losing it). */
  private async applyRemote(
    collection: CollectionName,
    row: RemoteRow,
    restarted = 0,
  ): Promise<'applied' | 'stale' | 'unresolvable'> {
    const payload = decodePayload(row.payload);
    // Phase C id resolution: when the payload lacks an id (a tombstone
    // from a peer whose reverse map we do not hold), the codec's
    // client_id column is a second source of the local id. The columns
    // record is NEVER used as the applied record: during the transition
    // an older client may update the payload without touching the
    // columns, so the payload is always the authoritative wire record.
    // The codec is tried only for id resolution, and only when the
    // payload path cannot supply one.
    const rawRow = row as unknown as Record<string, unknown>;
    if (
      typeof rawRow.client_id === 'string' &&
      rawRow.client_id !== ''
    ) {
      // Seed the id map from client_id so the reverse lookup below
      // (and future pulls of child rows that reference this row's
      // envelope id) can resolve it.
      this.state.idMap[row.id] = rawRow.client_id as string;
    }
    // The envelope id is a UUID; the local id comes from the reverse map
    // (records we pushed, or seeded from client_id above), from the
    // verbatim payload (records a peer pushed), or as a last resort from
    // the client_id column itself. A tombstone we can resolve none of
    // these ways cannot be applied; it is deferred rather than guessed at.
    const localId =
      this.state.idMap[row.id] ??
      (payload && typeof payload.id === 'string' ? payload.id : null);
    if (!localId) return 'unresolvable';
    // Fixture rows never land locally (services/fixture-trips.ts). A
    // row like this can only exist if a client from before the
    // exclusion pushed one; applying it would hand this device a
    // copy whose own writes could never sync back. The pull cursor
    // still advances past the row in pullCollection, so the skip
    // reports 'stale' rather than 'unresolvable'.
    if (collection === 'trips') {
      if (payload && isFixtureTripRecord(payload as { id: string; fixture?: boolean })) {
        this.fixtureTripIds.add(localId);
      }
      if (this.fixtureTripIds.has(localId)) return 'stale';
    } else {
      const payloadTripId = payload ? recordTripId(payload) : '';
      const envelopeTripId = this.state.idMap[row.trip_id];
      const metaTripId = this.state.meta[keyOf(collection, localId)]?.tripId;
      if (
        (payloadTripId && this.fixtureTripIds.has(payloadTripId)) ||
        (envelopeTripId && this.fixtureTripIds.has(envelopeTripId)) ||
        (metaTripId && this.fixtureTripIds.has(metaTripId))
      ) {
        return 'stale';
      }
    }
    const key = keyOf(collection, localId);
    const stamp = normalizeStamp(row.updated_at);
    this.seeStamp(stamp);
    const localMeta = this.state.meta[key];
    const order = localMeta ? compareStamp(localMeta.updatedAt, stamp) : -1;
    // An undatable row cannot displace local state (pass 3, slice
    // 18, finding 14): with no parseable stamp on one side there is
    // no ordering to decide by, so the row retires as stale and the
    // local record stands.
    if (localMeta && Number.isNaN(order)) return 'stale';
    // The decision below rests on localMeta and on no local write
    // newer than the pulled row existing. Both are re read after
    // every await that follows (completion addendum, G4): a local
    // edit landing while this apply is suspended goes through
    // put/remove, whose track replaces the meta object and queues
    // an outbox entry under a fresh stamp (newer than the pulled
    // stamp, which seeStamp just registered). If either has moved,
    // the decision restarts against the new local state instead of
    // completing over the edit: the restarted pass sees the edit's
    // newer stamp and retires as 'stale', leaving the edit's
    // record, meta, and outbox entry exactly as the edit left them.
    const supersededByLocalWrite = (): boolean => {
      if (this.state.meta[key] !== localMeta) return true;
      const pendingNow = this.state.outbox[key];
      return pendingNow !== undefined && compareStamp(pendingNow.updatedAt, stamp) > 0;
    };
    const restartIfSuperseded = (): Promise<'applied' | 'stale' | 'unresolvable'> | null => {
      if (!supersededByLocalWrite()) return null;
      // The bound is a formality: a restarted pass reaches its
      // stamp comparison without awaiting, and the edit's stamp is
      // strictly newer, so it retires there. Past the bound the
      // local state is newer than this row by construction, and
      // 'stale' is the honest answer.
      return restarted < 3
        ? this.applyRemote(collection, row, restarted + 1)
        : Promise.resolve('stale' as const);
    };
    if (localMeta && order > 0) return 'stale';
    if (localMeta && order === 0) {
      if (localMeta.deleted === row.deleted) {
        if (row.deleted) return 'stale'; // The same tombstone state.
        // Equal stamp, both live: this is our own echo only if the
        // payloads actually agree (audit finding 9). When two devices
        // issued the same stamp for different payloads, comparing the
        // payloads is the only way to notice, and a deterministic
        // tiebreak (the lexicographically larger stable payload wins)
        // makes every replica converge on the same winner: the loser
        // applies the winner here, the winner re stamps and re pushes
        // its payload so the server and the loser converge on it.
        if (!payload) return 'unresolvable';
        const local = await this.local.get<{ id: string }>(collection, localId);
        if (local) {
          const localJson = stableStringify(local);
          const remoteJson = stableStringify(payload);
          if (localJson === remoteJson) return 'stale'; // Our own write echoed back.
          if (localJson > remoteJson) {
            const tripId =
              recordTripId(payload) || this.state.idMap[row.trip_id] || localMeta.tripId;
            this.track(collection, localId, false, tripId);
            return 'applied';
          }
        }
        // Otherwise the remote payload wins the tie: fall through
        // and apply it.
      } else if (!row.deleted) {
        return 'stale'; // Delete wins on a tie.
      }
      // A remote tombstone at our stamp falls through and applies.
    }
    // Recheck before the write (G4): the equal stamp branch above
    // awaited a local read, and a local edit may have landed in it.
    const supersededBeforeWrite = restartIfSuperseded();
    if (supersededBeforeWrite) return supersededBeforeWrite;
    if (row.deleted) {
      await this.local.remove(collection, localId);
    } else {
      if (!payload) return 'unresolvable';
      await this.local.put(collection, payload as { id: string });
    }
    // Recheck before the meta write (G4): the write above awaited
    // the local store, and a local edit may have landed in it. The
    // meta write and the cleanup below are synchronous, so a pass
    // here makes the check and the write one atomic step: the
    // pulled stamp is recorded only if the decision's basis still
    // stands.
    const supersededBeforeMeta = restartIfSuperseded();
    if (supersededBeforeMeta) return supersededBeforeMeta;
    // Preserve the record's trip association (audit finding 4): the
    // envelope and the verbatim payload both carry it, so a record
    // first received from a peer still builds a correct tombstone
    // when it is deleted locally later.
    const tripId =
      collection === 'trips'
        ? localId
        : (payload ? recordTripId(payload) : '') ||
          this.state.idMap[row.trip_id] ||
          localMeta?.tripId;
    this.state.meta[key] = {
      updatedAt: stamp,
      deleted: row.deleted,
      tripId,
    };
    this.state.idMap[row.id] = localId;
    if (collection === 'trips') {
      if (row.deleted) {
        delete this.state.tripVisibility[localId];
      } else {
        this.state.tripVisibility[localId] = 'member';
      }
    }
    const pending = this.state.outbox[key];
    if (pending && compareStamp(pending.updatedAt, stamp) <= 0) delete this.state.outbox[key];
    const quarantined = this.state.quarantined[key];
    if (quarantined && compareStamp(quarantined.updatedAt, stamp) <= 0) {
      delete this.state.quarantined[key];
    }
    return 'applied';
  }
}

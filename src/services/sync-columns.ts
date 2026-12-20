// Row codec for synced records (decision 0004: real columns, jsonb only for extras).
//
// Pure and schema free: it turns a record from core/types.ts into a row of typed columns plus an
// `extras` object, and back. The column map below is the single place the split is decided
// (docs/sync-columns-map.md). Nothing here talks to the network, and nothing here adds a model field:
// a key not in the map rides in extras unchanged, so a newer client's field survives an older one.
//
// References (dayId, itemId, branchId, companion ids) are stored as uuid columns through the id seam
// (`toRemote`), and read back through `fromRemote`, because the hashed uuid cannot be reversed. The
// row's own `client_id` column carries its local string id for that reason.
import type { CollectionName } from './store';

export type ColKind = 'text' | 'int' | 'num' | 'bool' | 'date' | 'ts' | 'json' | 'ref' | 'refs' | 'texts';

export interface ColSpec {
  /** Record key. */
  key: string;
  /** Column name. */
  col: string;
  kind: ColKind;
  /** The type says `key?:` : decoding a null column omits the key. */
  optional?: boolean;
}

export interface IdSeam {
  toRemote(local: string): string;
  /** The local id for a remote uuid, or null when unknown. */
  fromRemote(remote: string): string | null;
}

const t = (key: string, col: string, optional?: boolean): ColSpec => ({ key, col, kind: 'text', optional });
const i = (key: string, col: string, optional?: boolean): ColSpec => ({ key, col, kind: 'int', optional });
const n = (key: string, col: string, optional?: boolean): ColSpec => ({ key, col, kind: 'num', optional });
const b = (key: string, col: string, optional?: boolean): ColSpec => ({ key, col, kind: 'bool', optional });
const d = (key: string, col: string, optional?: boolean): ColSpec => ({ key, col, kind: 'date', optional });
const ts = (key: string, col: string, optional?: boolean): ColSpec => ({ key, col, kind: 'ts', optional });
const j = (key: string, col: string, optional?: boolean): ColSpec => ({ key, col, kind: 'json', optional });
const r = (key: string, col: string, optional?: boolean): ColSpec => ({ key, col, kind: 'ref', optional });
const rs = (key: string, col: string): ColSpec => ({ key, col, kind: 'refs' });
const ta = (key: string, col: string): ColSpec => ({ key, col, kind: 'texts' });

/** Keys that are envelope, not columns of the map: id (client_id) and tripId (trip_id). */
const ENVELOPE_KEYS = new Set(['id', 'tripId']);

export type SyncedCollection = 'trips' | 'days' | 'branches' | 'items' | 'checks' | 'events' | 'companions' | 'votes' | 'costSplits';

export const COLUMN_MAP: Record<SyncedCollection, ColSpec[]> = {
  trips: [t('title', 'title'), d('startDate', 'start_date'), d('endDate', 'end_date'), ta('destinations', 'destinations'), t('createdBy', 'created_by_name'), ts('createdAtISO', 'created_at')],
  days: [d('date', 'date'), t('title', 'title'), t('note', 'note'), j('protectedGaps', 'protected_gaps', true), j('cutOrder', 'cut_order', true)],
  branches: [r('dayId', 'day_id'), t('label', 'label'), t('scope', 'scope'), j('options', 'options'), t('selectedOptionId', 'selected_option_id'), t('createdBy', 'created_by_name'), t('origin', 'origin', true)],
  items: [
    r('dayId', 'day_id'), t('kind', 'kind'), t('title', 'title'), t('notes', 'notes'), r('forCheckId', 'for_check_id', true), { key: 'substituteForIds', col: 'substitute_for_ids', kind: 'refs', optional: true }, t('gloss', 'gloss', true),
    i('startMin', 'start_min'), i('endMin', 'end_min'), i('durationMin', 'duration_min'), t('daypart', 'daypart', true), j('suggest', 'suggest', true),
    j('coords', 'coords', true), t('timeFlex', 'time_flex', true), t('importance', 'importance', true), t('category', 'category', true), i('leaveByBufferMin', 'leave_by_buffer_min'),
    j('conditions', 'conditions'), j('booking', 'booking'), r('branchId', 'branch_id'), t('branchOptionId', 'branch_option_id'), t('status', 'status'),
    i('sortOrder', 'sort_order'), n('costAmount', 'cost_amount'), n('costMaxAmount', 'cost_max_amount', true), t('costCurrency', 'cost_currency'),
    t('createdBy', 'created_by_name'), t('visibility', 'visibility'), ts('createdAtISO', 'created_at'),
  ],
  checks: [
    r('dayId', 'day_id'), r('itemId', 'item_id'), t('title', 'title'), t('notes', 'notes', true), d('deadline', 'deadline'), j('deadlineAnchor', 'deadline_anchor', true),
    j('recurrence', 'recurrence', true), r('recurrenceOf', 'recurrence_of', true), j('itemSnapshot', 'item_snapshot', true), r('reservedItemId', 'reserved_item_id', true),
    i('deadlineTimeMin', 'deadline_time_min', true), b('done', 'done'), t('status', 'status', true), t('assignee', 'assignee', true), t('completedBy', 'completed_by', true),
    ts('completedAtISO', 'completed_at', true), t('createdBy', 'created_by_name'), ts('createdAtISO', 'created_at'), b('generated', 'generated', true),
    t('sourceRef', 'source_ref', true), t('country', 'country', true),
  ],
  events: [r('itemId', 'item_id'), t('type', 'type'), ts('atISO', 'at'), t('detail', 'detail')],
  companions: [t('name', 'name'), t('createdBy', 'created_by_name')],
  votes: [t('subjectKind', 'subject_kind'), t('subjectId', 'subject_id'), r('companionId', 'companion_id'), t('choice', 'choice'), ts('atISO', 'at')],
  costSplits: [r('itemId', 'item_id'), rs('companionIds', 'companion_ids'), rs('settledCompanionIds', 'settled_companion_ids')],
};

export interface ColumnRow {
  client_id: string;
  trip_id: string;
  extras: Record<string, unknown>;
  [col: string]: unknown;
}

const NULL_KEYS = '__nullKeys';

export function isSyncedCollection(c: CollectionName): c is SyncedCollection {
  return Object.prototype.hasOwnProperty.call(COLUMN_MAP, c);
}

/** Record to row. `tripLocalId` is the record's trip (tripId, or its own id for a trip). */
export function encodeRecord(collection: SyncedCollection, rec: Record<string, unknown>, ids: IdSeam): ColumnRow {
  const known = new Set(ENVELOPE_KEYS);
  const row: ColumnRow = { client_id: String(rec.id), trip_id: ids.toRemote(String(collection === 'trips' ? rec.id : rec.tripId)), extras: {} };
  const nullKeys: string[] = [];
  for (const s of COLUMN_MAP[collection]) {
    known.add(s.key);
    const v = rec[s.key];
    if (v === undefined) { row[s.col] = null; continue; }
    if (v === null) {
      row[s.col] = null;
      if (s.optional) nullKeys.push(s.key);
      continue;
    }
    if (s.kind === 'ref') row[s.col] = ids.toRemote(String(v));
    else if (s.kind === 'refs') row[s.col] = (v as string[]).map((x) => ids.toRemote(x));
    else row[s.col] = v;
  }
  for (const k of Object.keys(rec)) if (!known.has(k)) row.extras[k] = rec[k];
  if (nullKeys.length) row.extras[NULL_KEYS] = nullKeys;
  return row;
}

/** Row to record; null when a reference cannot be resolved (the caller leaves the row for a later pull). */
export function decodeRow(collection: SyncedCollection, row: ColumnRow, ids: IdSeam): Record<string, unknown> | null {
  const rec: Record<string, unknown> = { id: row.client_id };
  if (collection !== 'trips') {
    const trip = ids.fromRemote(row.trip_id);
    if (trip === null) return null;
    rec.tripId = trip;
  }
  const extras = { ...(row.extras ?? {}) };
  const nullKeys = new Set<string>(Array.isArray(extras[NULL_KEYS]) ? (extras[NULL_KEYS] as string[]) : []);
  delete extras[NULL_KEYS];
  for (const s of COLUMN_MAP[collection]) {
    const v = row[s.col];
    if (v === null || v === undefined) {
      if (s.optional) { if (nullKeys.has(s.key)) rec[s.key] = null; } else rec[s.key] = s.kind === 'texts' || s.kind === 'refs' ? [] : null;
      continue;
    }
    if (s.kind === 'ref') {
      const local = ids.fromRemote(String(v));
      if (local === null) return null;
      rec[s.key] = local;
    } else if (s.kind === 'refs') {
      const out: string[] = [];
      for (const x of v as string[]) {
        const local = ids.fromRemote(x);
        if (local === null) return null;
        out.push(local);
      }
      rec[s.key] = out;
    } else if (s.kind === 'ts') rec[s.key] = new Date(String(v)).toISOString();
    else if (s.kind === 'num' || s.kind === 'int') rec[s.key] = Number(v);
    else rec[s.key] = v;
  }
  for (const k of Object.keys(extras)) rec[k] = extras[k];
  return rec;
}

/** Every record key a collection's map accounts for, plus the envelope keys. Used by the coverage test. */
export function mappedKeys(collection: SyncedCollection): Set<string> {
  return new Set([...ENVELOPE_KEYS, ...COLUMN_MAP[collection].map((s) => s.key)]);
}

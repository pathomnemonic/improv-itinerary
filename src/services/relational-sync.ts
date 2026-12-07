// Sync for the two relational collections, daybench.undo_entries and
// daybench.field_confirmations. They are not envelope tables (no payload
// stamp, tombstone or pull cursor), so they do not ride the envelope engine.
// Each sync run diffs this device's rows for a trip against the server's rows
// and applies conflict rules. Pure planning here; supabase-store.ts runs it.
//
// Identity: the server id is toRemoteId(local id) for undo entries, and a
// deterministic id from the natural key (trip, item, field) for field
// confirmations, so two devices confirming the same field converge on one row
// instead of tripping the table's unique constraint. A row pulled from the
// server takes the server uuid as its local id.
//
// Deletion rule (no tombstone column): a "known" set records ids that were on
// both sides at the end of the last run. Missing locally and known => deleted
// here, delete there. Missing remotely and known => deleted there, delete here.
// Not known => new, copy across. Delete beats edit.
//
// Conflict rules
//   undo entries: immutable once written (consumption deletes the row), so a
//     row on both sides is left alone. Only the writer's own entries are
//     pulled (created_by = me): a collaborator's undo stack is never mine to
//     replay. Entries of kind 'edit' stay on the device until the server's kind
//     check admits them. Pulled payloads pass the strict parser or are dropped.
//   field confirmations: unique per (trip, item, field). On both sides, the
//     later confirmed_at wins and the older side is rewritten; a tie keeps the
//     server row. A confirmation binds to a value (value column); a pulled row
//     without one never confers certainty, as for any old record.

import { toRemoteId } from './id-map';
import type { UnifiedUndoEntry } from '../core/undo';
import { parseUnifiedUndoEntry } from '../core/undo';
import type { FieldConfirmation } from '../core/field-confirmations';
import { parseFieldConfirmation } from '../core/field-confirmations';

export const REMOTE_UNDO_KINDS: readonly string[] = ['reflow', 'disruption', 'branch', 'generic'] // add 'edit' once the server check admits it;

export interface Plan<T> {
  pushLocal: T[]; // write these to the server
  pullRemote: T[]; // write these locally
  removeLocal: string[]; // local ids
  removeRemote: string[]; // remote ids
  /** Remote ids present on both sides once the plan succeeds. */
  nextKnown: string[];
}

interface Side<T> {
  rec: T;
  remoteId: string;
}

export function planReconcile<T>(
  local: Side<T>[],
  remote: Side<T>[],
  known: ReadonlySet<string>,
  localIdOf: (t: T) => string,
  /** For records on both sides: which side wins. 'same' leaves both alone. */
  compare: (l: T, r: T) => 'local' | 'remote' | 'same',
): Plan<T> {
  const L = new Map(local.map((s) => [s.remoteId, s]));
  const R = new Map(remote.map((s) => [s.remoteId, s]));
  const plan: Plan<T> = { pushLocal: [], pullRemote: [], removeLocal: [], removeRemote: [], nextKnown: [] };
  for (const id of new Set([...L.keys(), ...R.keys()])) {
    const l = L.get(id);
    const r = R.get(id);
    if (l && r) {
      const w = compare(l.rec, r.rec);
      if (w === 'local') plan.pushLocal.push(l.rec);
      else if (w === 'remote') plan.pullRemote.push(r.rec);
      plan.nextKnown.push(id);
    } else if (l) {
      if (known.has(id)) plan.removeLocal.push(localIdOf(l.rec));
      else {
        plan.pushLocal.push(l.rec);
        plan.nextKnown.push(id);
      }
    } else if (r) {
      if (known.has(id)) plan.removeRemote.push(id);
      else {
        plan.pullRemote.push(r.rec);
        plan.nextKnown.push(id);
      }
    }
  }
  return plan;
}

// ---- undo entries ---------------------------------------------------------

export function undoRemoteId(e: { id: string }): string {
  return toRemoteId(e.id);
}

export function undoToRow(e: UnifiedUndoEntry): Record<string, unknown> {
  return {
    id: toRemoteId(e.id),
    trip_id: toRemoteId(e.tripId),
    kind: e.kind,
    day_id: e.dayId,
    label: e.label,
    created_at: e.createdAtISO,
    undone_at: e.undoneAtISO,
    payload: e.payload,
  };
}

/** A server row as a local entry, or null when it does not pass the strict parser. */
export function undoFromRow(row: Record<string, unknown>, localTripId: string): UnifiedUndoEntry | null {
  return parseUnifiedUndoEntry({
    id: row.id,
    tripId: localTripId,
    dayId: row.day_id,
    kind: row.kind,
    label: row.label,
    createdAtISO: row.created_at,
    undoneAtISO: row.undone_at ?? null,
    payload: row.payload,
  });
}

export function undoPushable(e: UnifiedUndoEntry): boolean {
  return REMOTE_UNDO_KINDS.includes(e.kind) && e.undoneAtISO === null;
}

// ---- field confirmations --------------------------------------------------

export function confirmationRemoteId(c: { tripId: string; itemId: string; field: string }): string {
  return toRemoteId('fc|' + c.tripId + '|' + c.itemId + '|' + c.field);
}

export function confirmationToRow(c: FieldConfirmation): Record<string, unknown> {
  return {
    id: confirmationRemoteId(c),
    trip_id: toRemoteId(c.tripId),
    item_id: c.itemId,
    field: c.field,
    certainty: c.certainty,
    confirmed_by: c.confirmedBy,
    confirmed_at: c.confirmedAtISO,
    value: c.value,
  };
}

export function confirmationFromRow(row: Record<string, unknown>, localTripId: string): FieldConfirmation | null {
  return parseFieldConfirmation({
    id: row.id,
    tripId: localTripId,
    itemId: row.item_id,
    field: row.field,
    certainty: row.certainty ?? 'certain',
    confirmedBy: row.confirmed_by,
    confirmedAtISO: row.confirmed_at,
    value: typeof row.value === 'string' ? row.value : null,
  });
}

export function compareConfirmations(l: FieldConfirmation, r: FieldConfirmation): 'local' | 'remote' | 'same' {
  if (l.confirmedAtISO === r.confirmedAtISO && l.value === r.value) return 'same';
  return Date.parse(l.confirmedAtISO) > Date.parse(r.confirmedAtISO) ? 'local' : 'remote';
}

/** Postgres/PostgREST codes that mean the server table is not in the shape this client needs yet. */
export function schemaNotReady(error: { code?: string; message?: string } | null | undefined): boolean {
  const c = error?.code ?? '';
  const m = error?.message ?? '';
  return c === '42703' || c === 'PGRST204' || c === 'PGRST200' || c === '42P01' || /column .* does not exist|could not find the .* column/i.test(m);
}

// ---- the runner -----------------------------------------------------------

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Store } from './store';

export interface RelationalDb {
  /** Rows of a table for one trip (remote trip id). onlyUserId limits to rows that user created. Throws {code, message} on error. */
  select(table: string, remoteTripId: string, onlyUserId: string | null): Promise<Array<Record<string, unknown>>>;
  upsert(table: string, rows: Record<string, unknown>[], onConflict: string): Promise<void>;
  remove(table: string, remoteIds: string[]): Promise<void>;
}

export interface KnownIds {
  get(key: string): string[];
  set(key: string, ids: string[]): void;
}

export interface RelationalResult {
  /** Real failures (network, rejected rows). */
  failures: number;
  /** The server tables are not in the shape this client needs yet; nothing was changed there. */
  pending: boolean;
}

export class SupabaseRelationalDb implements RelationalDb {
  constructor(private readonly client: SupabaseClient) {}
  async select(table: string, remoteTripId: string, onlyUserId: string | null): Promise<Array<Record<string, unknown>>> {
    let q = this.client.from(table).select('*').eq('trip_id', remoteTripId);
    if (onlyUserId) q = q.eq('created_by', onlyUserId);
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []) as Array<Record<string, unknown>>;
  }
  async upsert(table: string, rows: Record<string, unknown>[], onConflict: string): Promise<void> {
    if (rows.length === 0) return;
    const { error } = await this.client.from(table).upsert(rows, { onConflict });
    if (error) throw error;
  }
  async remove(table: string, remoteIds: string[]): Promise<void> {
    if (remoteIds.length === 0) return;
    const { error } = await this.client.from(table).delete().in('id', remoteIds);
    if (error) throw error;
  }
}

export class RelationalSync {
  constructor(
    private readonly local: Pick<Store, 'allByTrip' | 'put' | 'remove'>,
    private readonly db: RelationalDb,
    private readonly known: KnownIds,
  ) {}

  /** Sync both collections for each trip (local ids). Per trip and collection failures are isolated. */
  async run(userId: string, tripIds: readonly string[]): Promise<RelationalResult> {
    const out: RelationalResult = { failures: 0, pending: false };
    for (const tripId of tripIds) {
      for (const which of ['undo', 'confirm'] as const) {
        try {
          await (which === 'undo' ? this.undo(userId, tripId) : this.confirmations(userId, tripId));
        } catch (e) {
          if (schemaNotReady(e as { code?: string; message?: string })) out.pending = true;
          else out.failures += 1;
        }
      }
    }
    return out;
  }

  private async undo(userId: string, tripId: string): Promise<void> {
    const table = 'undo_entries';
    const key = userId + '|' + tripId + '|undoEntries';
    const rows = await this.db.select(table, toRemoteId(tripId), userId);
    const unparsable = new Set<string>();
    const remote: { rec: UnifiedUndoEntry; remoteId: string }[] = [];
    for (const row of rows) {
      const rec = undoFromRow(row, tripId);
      if (rec) remote.push({ rec, remoteId: String(row.id) });
      else unparsable.add(String(row.id));
    }
    const all = await this.local.allByTrip<UnifiedUndoEntry>('undoEntries', tripId);
    const local = all.filter(undoPushable).map((rec) => ({ rec, remoteId: undoRemoteId(rec) }));
    const plan = planReconcile(local, remote, new Set(this.known.get(key)), (e) => e.id, () => 'same');
    await this.db.upsert(table, plan.pushLocal.map(undoToRow), 'id');
    await this.db.remove(table, plan.removeRemote.filter((id) => !unparsable.has(id)));
    for (const rec of plan.pullRemote) await this.local.put('undoEntries', rec);
    for (const id of plan.removeLocal) await this.local.remove('undoEntries', id);
    this.known.set(key, [...plan.nextKnown, ...unparsable].filter((id, i, a) => a.indexOf(id) === i));
  }

  private async confirmations(userId: string, tripId: string): Promise<void> {
    const table = 'field_confirmations';
    const key = userId + '|' + tripId + '|fieldConfirmations';
    const rows = await this.db.select(table, toRemoteId(tripId), null);
    const unparsable = new Set<string>();
    const remote: { rec: FieldConfirmation; remoteId: string }[] = [];
    // The server row's real id, by natural key id: another client may have minted its own.
    const serverId = new Map<string, string>();
    for (const row of rows) {
      const rec = confirmationFromRow(row, tripId);
      if (rec) {
        remote.push({ rec, remoteId: confirmationRemoteId(rec) });
        serverId.set(confirmationRemoteId(rec), String(row.id));
      }
      else unparsable.add(String(row.id));
    }
    const all = await this.local.allByTrip<FieldConfirmation>('fieldConfirmations', tripId);
    const local = all.map((rec) => ({ rec, remoteId: confirmationRemoteId(rec) }));
    const localByRemote = new Map(local.map((s) => [s.remoteId, s.rec]));
    const plan = planReconcile(local, remote, new Set(this.known.get(key)), (c) => c.id, compareConfirmations);
    await this.db.upsert(table, plan.pushLocal.map(confirmationToRow), 'trip_id,item_id,field');
    await this.db.remove(table, plan.removeRemote.map((id) => serverId.get(id) ?? id));
    for (const rec of plan.pullRemote) {
      const existing = localByRemote.get(confirmationRemoteId(rec));
      await this.local.put('fieldConfirmations', { ...rec, id: existing?.id ?? rec.id });
    }
    for (const id of plan.removeLocal) await this.local.remove('fieldConfirmations', id);
    this.known.set(key, [...plan.nextKnown, ...unparsable].filter((id, i, a) => a.indexOf(id) === i));
  }
}

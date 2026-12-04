// Unified undo (owner ruling, Nov 29, 2026).
//
// Undo used to be fragmented and session only: reflow and disruption
// undo (core/reflow.ts ReflowUndo, services/apply-disruption.ts),
// branch resolution undo (core/branches.ts BranchResolutionUndo,
// whose WeakSet provenance could not survive a reload), and fork
// undo (core/daypart.ts), each held in a memory field on the app
// shell. This module is the one serializable envelope every kind
// rides in, so a persistent history (services/undo-history.ts) can
// store them all the same way:
//
//   UnifiedUndoEntry { id, tripId, dayId, kind, label, createdAtISO,
//                      payload }
//
// payload holds the EXISTING undo record for the kind, as plain
// JSON: a ReflowUndo for 'reflow' and 'disruption' (a disruption's
// undo IS a ReflowUndo), a BranchResolutionUndo for 'branch', an
// EditUndoPayload for 'edit' (core/edit-undo.ts: before and after
// snapshots of every record a hand edit touched, the one shape the
// trip, day, item, check, and field confirmation surfaces share),
// and any plain record for 'generic'. Nothing in the envelope depends on
// object identity or module state, so an entry survives a JSON
// round trip; branch payloads are re registered after a reload only
// through branches.ts registerBranchUndoRecord (see
// reflowUndoFromEntry / branchUndoFromEntry). What re registration
// proves is stated there and on BranchResolutionUndo, exactly:
// strict parse plus replay validation shows the record is well
// formed and consistent with the branch's current state, NOT that
// its baseline snapshot is untampered. A tampered baseline value in
// a field the recorded resolution's patches overwrite validates and
// would be restored by a swap. That tradeoff is accepted because
// this history is local only, single user, and never synced: the
// device owner is the only possible forger.
//
// The remote shape is daybench.undo_entries (real columns for the
// envelope fields, payload jsonb for the snapshot extras) in the NOT
// APPLIED migration at the end of supabase/schema.sql. That
// migration's kind check predates the 'edit' kind and does not admit
// it; widening the check is part of the schema decision recorded in
// the goal files (unified-undo-schema-decision-2026-12-01.md). Until
// then this history is local only, exactly as services/supabase-store.ts
// marks the collection.
//
// Purity: parsing never mutates its input.

import { newId } from './types';
import type { ItemStatus } from './types';
import type { ReflowUndo, ReflowUndoKind } from './reflow';
import {
  parseBranchUndo,
  registerBranchUndoRecord,
  type BranchResolutionUndo,
} from './branches';
import { parseEditUndoPayload, type EditUndoPayload } from './edit-undo';

export type UnifiedUndoKind = 'reflow' | 'disruption' | 'branch' | 'edit' | 'generic';

export const UNIFIED_UNDO_KINDS: readonly UnifiedUndoKind[] = [
  'reflow',
  'disruption',
  'branch',
  'edit',
  'generic',
];

export interface UnifiedUndoEntry {
  id: string;
  tripId: string;
  /** The day the change belongs to. An 'edit' entry's dayId may be
   * the empty string: a trip level edit (a rename, a trip creation)
   * belongs to no day. Every other kind requires a real day id. */
  dayId: string;
  kind: UnifiedUndoKind;
  label: string;
  createdAtISO: string;
  /** Reserved for the future synced shape (the migration's
   * undone_at column): when undo entries sync, consuming one will
   * be a tombstone style update stamped here instead of a local
   * delete. In the local history today, consumption REMOVES the
   * entry (services/undo-history.ts), so a stored entry always
   * carries null here and list() treats a non null value as already
   * consumed. Null while the entry is live. */
  undoneAtISO: string | null;
  /** Monotonic per trip sequence, assigned by
   * services/undo-history.ts record() (max stored seq for the trip
   * plus one). Breaks createdAtISO ties by insertion order, which a
   * random id cannot do. Absent on entries built before sequencing
   * existed; those sort as seq 0. */
  seq?: number;
  /** The existing undo record for the kind, as plain JSON. */
  payload: Record<string, unknown>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isFiniteNumberOrNull(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isFinite(value));
}

const REFLOW_KINDS: readonly ReflowUndoKind[] = ['delay', 'cancel', 'missed', 'reflow'];
const ITEM_STATUSES: readonly ItemStatus[] = ['planned', 'done', 'dropped'];

/**
 * Strictly validate a ReflowUndo payload (the payload of a 'reflow'
 * or 'disruption' unified entry): a NORMALIZED copy of the record,
 * or null. The returned object is built field by field from the raw
 * value: it never aliases the raw object (or its entries), and
 * unknown keys are dropped. Checks the full shape undoReflow trusts:
 * a dayId; a delayMinutes that is a non negative integer (a reflow
 * delay is a whole number of minutes, and a negative one is not a
 * delay at all); and entries whose before (and optional after)
 * states are exact, with no itemId appearing twice (undoReflow keys
 * its restore by itemId, so a duplicate entry would silently shadow
 * the other).
 */
export function parseReflowUndo(raw: unknown): ReflowUndo | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.dayId !== 'string' || raw.dayId === '') return null;
  if (
    typeof raw.delayMinutes !== 'number' ||
    !Number.isInteger(raw.delayMinutes) ||
    raw.delayMinutes < 0
  ) {
    return null;
  }
  if (raw.kind !== undefined && !REFLOW_KINDS.includes(raw.kind as ReflowUndoKind)) return null;
  if (!Array.isArray(raw.entries)) return null;
  const seen = new Set<string>();
  const entries: ReflowUndo['entries'] = [];
  for (const entry of raw.entries) {
    if (!isRecord(entry)) return null;
    if (typeof entry.itemId !== 'string' || entry.itemId === '') return null;
    if (seen.has(entry.itemId)) return null;
    seen.add(entry.itemId);
    if (!isFiniteNumberOrNull(entry.startMin) || !isFiniteNumberOrNull(entry.endMin)) return null;
    if (!ITEM_STATUSES.includes(entry.status as ItemStatus)) return null;
    const normalized: ReflowUndo['entries'][number] = {
      itemId: entry.itemId,
      startMin: entry.startMin,
      endMin: entry.endMin,
      status: entry.status as ItemStatus,
    };
    if (entry.after !== undefined) {
      if (!isRecord(entry.after)) return null;
      if (!isFiniteNumberOrNull(entry.after.startMin) || !isFiniteNumberOrNull(entry.after.endMin)) {
        return null;
      }
      if (!ITEM_STATUSES.includes(entry.after.status as ItemStatus)) return null;
      normalized.after = {
        startMin: entry.after.startMin,
        endMin: entry.after.endMin,
        status: entry.after.status as ItemStatus,
      };
    }
    entries.push(normalized);
  }
  const out: ReflowUndo = { dayId: raw.dayId, delayMinutes: raw.delayMinutes, entries };
  if (raw.kind !== undefined) out.kind = raw.kind as ReflowUndoKind;
  return out;
}

/**
 * Strictly parse an alleged unified undo entry: the entry, or null
 * when any envelope field is malformed, or when the payload is not a
 * valid record for its kind (a reflow payload that is not a
 * ReflowUndo for the same day, a branch payload parseBranchUndo
 * refuses). 'generic' payloads need only be a plain record.
 */
export function parseUnifiedUndoEntry(raw: unknown): UnifiedUndoEntry | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== 'string' || raw.id === '') return null;
  if (typeof raw.tripId !== 'string' || raw.tripId === '') return null;
  if (!UNIFIED_UNDO_KINDS.includes(raw.kind as UnifiedUndoKind)) return null;
  // Only an 'edit' entry may carry the empty dayId (a trip level
  // edit); every other kind names a real day.
  if (typeof raw.dayId !== 'string') return null;
  if (raw.dayId === '' && raw.kind !== 'edit') return null;
  if (typeof raw.label !== 'string') return null;
  if (typeof raw.createdAtISO !== 'string' || Number.isNaN(Date.parse(raw.createdAtISO))) {
    return null;
  }
  if (
    raw.undoneAtISO !== undefined &&
    raw.undoneAtISO !== null &&
    (typeof raw.undoneAtISO !== 'string' || Number.isNaN(Date.parse(raw.undoneAtISO)))
  ) {
    return null;
  }
  if (
    raw.seq !== undefined &&
    (typeof raw.seq !== 'number' || !Number.isInteger(raw.seq) || raw.seq < 1)
  ) {
    return null;
  }
  if (!isRecord(raw.payload)) return null;
  const kind = raw.kind as UnifiedUndoKind;
  // For the record carrying kinds, the parsed payload is the
  // normalized copy its parser builds (no aliasing of the raw
  // object, no unknown keys), never the raw payload itself.
  let payload: Record<string, unknown> = raw.payload;
  if (kind === 'reflow' || kind === 'disruption') {
    const undo = parseReflowUndo(raw.payload);
    if (!undo || undo.dayId !== raw.dayId) return null;
    payload = undo as unknown as Record<string, unknown>;
  } else if (kind === 'branch') {
    const undo = parseBranchUndo(raw.payload);
    if (!undo || undo.dayId !== raw.dayId) return null;
    payload = undo as unknown as Record<string, unknown>;
  } else if (kind === 'edit') {
    const edit = parseEditUndoPayload(raw.payload);
    if (!edit) return null;
    payload = edit as unknown as Record<string, unknown>;
  }
  return {
    id: raw.id,
    tripId: raw.tripId,
    dayId: raw.dayId,
    kind,
    label: raw.label,
    createdAtISO: raw.createdAtISO,
    undoneAtISO: (raw.undoneAtISO as string | null | undefined) ?? null,
    ...(raw.seq !== undefined ? { seq: raw.seq as number } : {}),
    payload,
  };
}

export function makeUnifiedUndoEntry(input: {
  tripId: string;
  dayId: string;
  kind: UnifiedUndoKind;
  label: string;
  payload: Record<string, unknown>;
  createdAtISO?: string;
  id?: string;
}): UnifiedUndoEntry {
  return {
    id: input.id ?? newId('undo'),
    tripId: input.tripId,
    dayId: input.dayId,
    kind: input.kind,
    label: input.label,
    createdAtISO: input.createdAtISO ?? new Date().toISOString(),
    undoneAtISO: null,
    payload: input.payload,
  };
}

/** Wrap an existing ReflowUndo (a reflow, a stay longer, or a
 * disruption: all three carry one) as a unified entry. */
export function unifiedEntryForReflowUndo(
  tripId: string,
  kind: 'reflow' | 'disruption',
  label: string,
  undo: ReflowUndo,
  createdAtISO?: string,
): UnifiedUndoEntry {
  return makeUnifiedUndoEntry({
    tripId,
    dayId: undo.dayId,
    kind,
    label,
    payload: undo as unknown as Record<string, unknown>,
    createdAtISO,
  });
}

/** Wrap an edit undo payload (core/edit-undo.ts) as a unified
 * entry. dayId is the day the edit belongs to, or the empty string
 * for a trip level edit. */
export function unifiedEntryForEditUndo(
  tripId: string,
  dayId: string,
  label: string,
  payload: EditUndoPayload,
  createdAtISO?: string,
): UnifiedUndoEntry {
  return makeUnifiedUndoEntry({
    tripId,
    dayId,
    kind: 'edit',
    label,
    payload: payload as unknown as Record<string, unknown>,
    createdAtISO,
  });
}

/** The EditUndoPayload an entry carries, or null when it carries
 * none (or its payload no longer parses). */
export function editUndoFromEntry(entry: UnifiedUndoEntry): EditUndoPayload | null {
  if (entry.kind !== 'edit') return null;
  return parseEditUndoPayload(entry.payload);
}

/** The ReflowUndo an entry carries, or null when it carries none. */
export function reflowUndoFromEntry(entry: UnifiedUndoEntry): ReflowUndo | null {
  if (entry.kind !== 'reflow' && entry.kind !== 'disruption') return null;
  return parseReflowUndo(entry.payload);
}

/**
 * The BranchResolutionUndo an entry carries, re registered so
 * validateBranchUndo accepts it after a reload (under the parse
 * plus replay guarantee registerBranchUndoRecord documents, not a
 * proof the baseline is untampered), or null when the entry carries
 * none (or its payload no longer parses).
 */
export function branchUndoFromEntry(entry: UnifiedUndoEntry): BranchResolutionUndo | null {
  if (entry.kind !== 'branch') return null;
  return registerBranchUndoRecord(entry.payload);
}

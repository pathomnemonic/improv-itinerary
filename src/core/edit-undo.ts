// Edit undo payloads: the 'edit' kind of the unified undo envelope
// (core/undo.ts). Reflow, disruption, and branch undos each carry a
// purpose built record; every other edit surface (a hand edit to an
// item, a day reorder, a trip rename, a check toggle, a field
// confirmation being recorded or replaced) has no such record, so
// those edits ride in this one generic shape: the list of store
// records the edit touched, each with the record as it stood before
// the edit and as it stands after it.
//
//   before null  the edit created the record; undo removes it.
//   after null   the edit deleted the record; undo restores before.
//   both present the edit modified the record; undo restores before.
//
// The applier (services/apply-edit-undo.ts) restores a change only
// when the record's current state still matches the change's after
// snapshot (or is still absent, for a deletion): an edit made after
// the recorded one is never silently reverted, the same after guard
// undoReflow and undoWeatherSwap use. A record already back at its
// before state counts as restored.
//
// Only collections whose records are plain JSON and safe to snapshot
// wholesale are allowed. Photos and vault blobs are NOT records in
// this sense (their bytes live outside the store), and events are an
// append only log: neither may ride in an edit payload.
//
// Purity: parsing never mutates its input, and every record it
// returns is a fresh deep copy, so a stored payload can never alias
// a live record.

/** Collections an edit undo may snapshot. Mirrors CollectionName in
 * services/store.ts minus the surfaces named in the header. */
export type EditUndoCollection =
  | 'trips'
  | 'days'
  | 'items'
  | 'branches'
  | 'checks'
  | 'fieldConfirmations';

export const EDIT_UNDO_COLLECTIONS: readonly EditUndoCollection[] = [
  'trips',
  'days',
  'items',
  'branches',
  'checks',
  'fieldConfirmations',
];

export type EditUndoRecord = Record<string, unknown> & { id: string };

export interface EditRecordChange {
  collection: EditUndoCollection;
  id: string;
  before: EditUndoRecord | null;
  after: EditUndoRecord | null;
}

export interface EditUndoPayload {
  changes: EditRecordChange[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Key sorted canonical form of a plain JSON value, the comparison
 * the after guard uses (the same construction as the weather swap
 * applier's). Two records are the same state when their canonical
 * forms are equal, regardless of key order.
 */
export function canonicalRecordKey(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonicalRecordKey).join(',') + ']';
  if (isRecord(value)) {
    return (
      '{' +
      Object.keys(value)
        .sort()
        .map((k) => JSON.stringify(k) + ':' + canonicalRecordKey(value[k]))
        .join(',') +
      '}'
    );
  }
  return JSON.stringify(value) ?? 'null';
}

export function sameRecordState(a: unknown, b: unknown): boolean {
  return canonicalRecordKey(a) === canonicalRecordKey(b);
}

/** True when the value is plain JSON data (no functions, no class
 * instances, no undefined leaves, no cycles): safe to snapshot. */
function isPlainJson(value: unknown, seen: Set<object>): boolean {
  if (value === null) return true;
  if (typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) {
    if (seen.has(value)) return false;
    seen.add(value);
    return value.every((v) => isPlainJson(v, seen));
  }
  if (isRecord(value)) {
    if (seen.has(value)) return false;
    seen.add(value);
    return Object.values(value).every((v) => isPlainJson(v, seen));
  }
  return false;
}

function cloneRecord(record: EditUndoRecord): EditUndoRecord {
  return JSON.parse(JSON.stringify(record)) as EditUndoRecord;
}

function parseSnapshot(raw: unknown, id: string): EditUndoRecord | null | undefined {
  if (raw === null) return null;
  if (!isRecord(raw)) return undefined;
  if (raw.id !== id) return undefined;
  if (!isPlainJson(raw, new Set())) return undefined;
  return cloneRecord(raw as EditUndoRecord);
}

/**
 * Strictly validate an edit undo payload: a NORMALIZED copy (fresh
 * deep copies, unknown keys on the payload and on each change
 * dropped), or null. Refuses an empty change list, a change naming
 * a collection outside the allowlist, a duplicate (collection, id)
 * pair, a change whose before and after are both null, and any
 * snapshot that is not a plain JSON record carrying the change's id.
 */
export function parseEditUndoPayload(raw: unknown): EditUndoPayload | null {
  if (!isRecord(raw)) return null;
  if (!Array.isArray(raw.changes) || raw.changes.length === 0) return null;
  const seen = new Set<string>();
  const changes: EditRecordChange[] = [];
  for (const change of raw.changes) {
    if (!isRecord(change)) return null;
    if (!EDIT_UNDO_COLLECTIONS.includes(change.collection as EditUndoCollection)) return null;
    if (typeof change.id !== 'string' || change.id === '') return null;
    const key = change.collection + '|' + change.id;
    if (seen.has(key)) return null;
    seen.add(key);
    const before = parseSnapshot(change.before, change.id);
    const after = parseSnapshot(change.after, change.id);
    if (before === undefined || after === undefined) return null;
    if (before === null && after === null) return null;
    changes.push({
      collection: change.collection as EditUndoCollection,
      id: change.id,
      before,
      after,
    });
  }
  return { changes };
}

/** Build one change from live records (either side may be null, per
 * the header's table). The records are deep copied, so later edits
 * to the live objects never rewrite the snapshot. */
export function editChange(
  collection: EditUndoCollection,
  before: EditUndoRecord | null,
  after: EditUndoRecord | null,
): EditRecordChange {
  const id = (after ?? before)?.id;
  if (!id) throw new Error('An edit change needs a record on at least one side.');
  if (before && before.id !== id) throw new Error('Edit change records disagree on id.');
  return {
    collection,
    id,
    before: before ? cloneRecord(before) : null,
    after: after ? cloneRecord(after) : null,
  };
}

/** The changes that actually differ: a save whose record is state
 * identical to what was stored is not an edit and records nothing. */
export function differingChanges(changes: EditRecordChange[]): EditRecordChange[] {
  return changes.filter((change) => {
    if (change.before === null || change.after === null) return true;
    return !sameRecordState(change.before, change.after);
  });
}

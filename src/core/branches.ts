// Branch comparison and resolution. Pure: nothing here writes to storage.
// Callers apply the returned patches and events through their own store.
// Event kinds: 'demoted' (anchor to bench) and 'moved' (bench item leaves
// the branch for the day bench) both already exist in types.ts.
import type { BookingCutoff, BookingSubtype, Branch, Check, Day, Item, ItemEvent } from './types';
import {
  deriveDayTimes,
  overloadWarning,
  timedItems,
  visibleUnderBranch,
  type DayTimes,
} from './derive';
import { daysBetween, minutesToLabel } from './time';

// A plausible waking day. An option whose derived span runs past this is
// flagged as overloaded. Callers can override it per call.
export const DEFAULT_PLAUSIBLE_SPAN_MIN = 16 * 60;

// ---------------------------------------------------------------------------
// Comparison
// ---------------------------------------------------------------------------

export interface OptionSummary {
  optionId: string;
  label: string;
  // The option's own timed non bench items, in time order.
  timedAnchors: Item[];
  // Derived span of the whole day with this option selected.
  span: DayTimes;
  spanMinutes: number;
  // Derived span of the option's own items alone.
  optionSpan: DayTimes;
  // Planned bench items that belong to this option.
  benchCount: number;
  // Open checks tied to items on this option.
  unresolvedChecks: Check[];
  overloadWarning: string | null;
}

export interface BranchComparison {
  branchId: string;
  dayId: string;
  selectedOptionId: string | null;
  plausibleSpanMin: number;
  options: OptionSummary[];
}

export interface CompareOptions {
  plausibleSpanMin?: number;
  // Selections for other branches on the same day. Branches not listed are
  // treated as undecided, so all of their options show (as in derive.ts).
  otherSelections?: Map<string, string | null>;
}

function onBranch(item: Item, branch: Branch): boolean {
  return (
    item.branchId === branch.id &&
    item.tripId === branch.tripId &&
    item.dayId === branch.dayId
  );
}

function spanLength(t: DayTimes): number {
  if (t.startMin === null || t.endMin === null) return 0;
  return t.endMin - t.startMin;
}

function formatHours(min: number): string {
  const h = min / 60;
  return Number.isInteger(h) ? String(h) : h.toFixed(1);
}

function timeRangeLabel(item: Item): string {
  if (item.startMin === null) return 'untimed';
  const end = item.endMin ?? item.startMin;
  return minutesToLabel(item.startMin) + ' to ' + minutesToLabel(end);
}

export function compareBranch(
  day: Day,
  branch: Branch,
  items: Item[],
  checks: Check[],
  opts: CompareOptions = {},
): BranchComparison {
  if (branch.dayId !== day.id || branch.tripId !== day.tripId) {
    throw new Error('Branch does not belong to this day.');
  }
  const plausible = opts.plausibleSpanMin ?? DEFAULT_PLAUSIBLE_SPAN_MIN;
  const dayItems = items.filter((item) => item.dayId === day.id);
  const options = branch.options.map((option) => {
    const own = dayItems.filter((i) => onBranch(i, branch) && i.branchOptionId === option.id);
    const ownIds = new Set(own.map((i) => i.id));
    const selections = new Map<string, string | null>(opts.otherSelections ?? []);
    selections.set(branch.id, option.id);
    const scenario = visibleUnderBranch(dayItems, selections);
    const span = deriveDayTimes(scenario);
    const spanMinutes = spanLength(span);
    let warning: string | null;
    if (spanMinutes > plausible && span.startMin !== null && span.endMin !== null) {
      warning =
        'With "' + option.label + '", timed items run from ' +
        minutesToLabel(span.startMin) + ' to ' + minutesToLabel(span.endMin) +
        ' (' + formatHours(spanMinutes) + ' hours), past a plausible ' +
        formatHours(plausible) + ' hour day. Consider demoting one to the bench.';
    } else {
      warning = overloadWarning(scenario);
    }
    return {
      optionId: option.id,
      label: option.label,
      timedAnchors: timedItems(own),
      span,
      spanMinutes,
      optionSpan: deriveDayTimes(own),
      benchCount: own.filter((i) => i.kind === 'bench' && i.status === 'planned').length,
      unresolvedChecks: checks.filter(
        (c) => !c.done && c.tripId === day.tripId && c.itemId !== null && ownIds.has(c.itemId),
      ),
      overloadWarning: warning,
    };
  });
  return {
    branchId: branch.id,
    dayId: day.id,
    selectedOptionId: branch.selectedOptionId,
    plausibleSpanMin: plausible,
    options,
  };
}

// ---------------------------------------------------------------------------
// Resolution
// ---------------------------------------------------------------------------

export interface ItemPatch {
  itemId: string;
  changes: Partial<Item>;
}

export interface FlaggedBooking {
  itemId: string;
  optionId: string;
  title: string;
  subtype: BookingSubtype | null;
  cutoffs: BookingCutoff[];
  reason: string;
}

export interface SkippedItem {
  itemId: string;
  reason: string;
}

export interface BranchResolution {
  branchId: string;
  dayId: string;
  chosenOptionId: string;
  branchPatch: { branchId: string; changes: Pick<Branch, 'selectedOptionId'> };
  itemPatches: ItemPatch[];
  events: ItemEvent[];
  keptItemIds: string[];
  flaggedBookings: FlaggedBooking[];
  skipped: SkippedItem[];
  // The exact record a later swap (swapBranchResolution below) trusts:
  // the branch's planned, non booking members as they stood before
  // this resolution (the baseline), plus the sortOrder counter the
  // resolution started from. A swap validates the record by replay:
  // it re runs this resolution over the baseline and restores an item
  // only while the item still matches the replayed state exactly and
  // its guard matches; an item edited since the resolution is
  // skipped, never clobbered. Bookings never appear in the record: a
  // resolution never patches a booking, so there is nothing to
  // restore. resolveBranch is the only maker of these records (see
  // the provenance note on BranchResolutionUndo).
  undo: BranchResolutionUndo;
}

// The fields a resolution can change on an item, and the only fields a
// swap restores. Everything else on the item (title, notes, cost, and
// the rest) is untouched by resolution and untouched by restoration.
// Edit detection is wider than restoration, though: every entry also
// carries a guard (BranchItemGuard below) over the item's remaining
// fields, and an item whose guard no longer matches is skipped as
// edited, exactly like an item whose snapshot no longer matches.
export interface BranchItemSnapshot {
  kind: Item['kind'];
  startMin: number | null;
  endMin: number | null;
  durationMin: number | null;
  branchId: string | null;
  branchOptionId: string | null;
  sortOrder: number;
  status: Item['status'];
}

// Every item field the resolution does NOT change, captured so an
// edit to any of them after the resolution is detected and the item
// is skipped rather than restored over the edit. This covers title,
// notes, cost, daypart, leaveByBufferMin, conditions, and the booking
// details, plus the item's identity and provenance fields. Values are
// deep copies, so later mutation of the live item cannot rewrite the
// guard. Required on every baseline entry: a record without a guard
// on an entry is not a record resolveBranch made.
export interface BranchItemGuard {
  tripId: string;
  dayId: string;
  title: string;
  notes: string;
  gloss: string | null;
  daypart: string | null;
  leaveByBufferMin: number | null;
  conditions: Item['conditions'];
  booking: Item['booking'];
  costAmount: number | null;
  costCurrency: string | null;
  createdBy: string;
  visibility: Item['visibility'];
  createdAtISO: string;
}

export interface BranchBaselineEntry {
  itemId: string;
  // The member as it stood before the resolution, over the fields a
  // resolution can change (BranchItemSnapshot). Together with the
  // guard below (the fields a resolution never changes) and the item
  // id, this reconstructs the member item exactly, which is what
  // makes validation by replay possible: re running the resolution
  // over the reconstructed baseline must reproduce the day as it
  // currently stands, item for item.
  snapshot: BranchItemSnapshot;
  // The item's untouched fields, as they stood before the resolution
  // (the resolution never changes them, so they are also the fields
  // as it left them). Restoration applies only while they still
  // match: an edit to any of them since the resolution skips the
  // item. Required, never optional.
  guard: BranchItemGuard;
}

export interface BranchResolutionUndo {
  branchId: string;
  dayId: string;
  // The option the recorded resolution chose. A swap is only ever the
  // undo of the resolution that chose the branch's current selection,
  // so a record naming any other option is not this resolution's.
  chosenOptionId: string;
  // The sortOrder counter the resolution started from: one past the
  // highest sortOrder on the day when it ran. The replay pins this
  // value rather than re deriving it, because the day's highest may
  // have moved since (a bystander added, an edited item left behind
  // with a high sortOrder), and the replayed demotion numbering must
  // be the numbering the resolution actually produced.
  sortStart: number;
  // The planned, non booking members of the branch as they stood
  // before the resolution: chosen side and losing side alike, in
  // sort order. Bookings are never here (a resolution never patches
  // one), and neither are done or dropped members (a resolution
  // never patches those either).
  baseline: BranchBaselineEntry[];
  // Provenance, stated exactly: within a session, provenance is
  // WeakSet issuance. resolveBranch is the only maker of records in
  // a session; it freezes each record deeply and registers it in a
  // module private WeakSet (issuedBranchUndoRecords below), and
  // validateBranchUndo refuses any record not registered, so a
  // record assembled or altered in session (a truncated baseline, a
  // rewritten snapshot, an entry for an item the branch never
  // touched) is refused at the door, whatever its contents claim.
  //
  // Persistence weakens that, deliberately. A record may be
  // persisted as plain JSON (core/undo.ts) and, after a reload, re
  // registered through registerBranchUndoRecord below. A reloaded
  // record regains provenance through strict parse plus replay
  // validation only: that proves the record is well formed and
  // consistent with the branch's current state, NOT that its
  // baseline snapshot is untampered. Replay cannot detect every
  // tampering: where the recorded resolution's own patches overwrite
  // a baseline field, a forged value can replay to the same after
  // state and validate, and a swap would restore the forged value.
  // The concrete case: a demoted anchor's startMin and endMin are
  // overwritten by the demotion, so shifting both by the same amount
  // (preserving the span the demotion derives its duration from)
  // leaves every replayed field identical.
  // This tradeoff is accepted because the store these records
  // persist in is local only, single user, and never synced: the
  // device owner is the only possible forger, and they can already
  // edit their own items directly. See the persistence tradeoff test
  // in tests/undo-unified.test.ts, which pins this behavior.
}

function cloneValue<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  return JSON.parse(JSON.stringify(value)) as T;
}

export function branchItemGuard(item: Item): BranchItemGuard {
  return {
    tripId: item.tripId,
    dayId: item.dayId,
    title: item.title,
    notes: item.notes,
    gloss: item.gloss ?? null,
    daypart: item.daypart ?? null,
    leaveByBufferMin: item.leaveByBufferMin,
    conditions: cloneValue(item.conditions),
    booking: cloneValue(item.booking),
    costAmount: item.costAmount,
    costCurrency: item.costCurrency,
    createdBy: item.createdBy,
    visibility: item.visibility,
    createdAtISO: item.createdAtISO,
  };
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
  }
  const aKeys = Object.keys(a as Record<string, unknown>);
  const bKeys = Object.keys(b as Record<string, unknown>);
  return (
    aKeys.length === bKeys.length &&
    aKeys.every((k) =>
      deepEqual(
        (a as Record<string, unknown>)[k],
        (b as Record<string, unknown>)[k],
      ),
    )
  );
}

function guardMatches(item: Item, guard: BranchItemGuard): boolean {
  return deepEqual(branchItemGuard(item), guard);
}

// ---------------------------------------------------------------------------
// Undo record provenance, strict parsing, and validation by replay
// ---------------------------------------------------------------------------
//
// In session, resolveBranch is the only maker of undo records. Each
// record it makes is frozen deeply (no entry, snapshot, or guard can
// be mutated afterwards) and registered here; the set is module
// private, so nothing outside this module can register a record it
// assembled itself in session. validateBranchUndo refuses anything
// not registered. The one re entry point is registerBranchUndoRecord,
// for records reloaded from persistence: it registers what
// parseBranchUndo accepts, and replay validation in
// validateBranchUndo then checks the record against the branch's
// current state. That proves well formedness and consistency, not
// that a persisted baseline is untampered (see the provenance note
// on BranchResolutionUndo for the accepted tradeoff).

const issuedBranchUndoRecords = new WeakSet<object>();

function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const key of Object.keys(value as Record<string, unknown>)) {
    deepFreeze((value as Record<string, unknown>)[key]);
  }
  return value;
}

function issueBranchUndoRecord(record: BranchResolutionUndo): BranchResolutionUndo {
  deepFreeze(record);
  issuedBranchUndoRecords.add(record);
  return record;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isFiniteNumberOrNull(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isFinite(value));
}

function parseBranchSnapshot(raw: unknown): BranchItemSnapshot | null {
  if (!isRecord(raw)) return null;
  if (raw.kind !== 'anchor' && raw.kind !== 'bench') return null;
  if (!isFiniteNumberOrNull(raw.startMin)) return null;
  if (!isFiniteNumberOrNull(raw.endMin)) return null;
  if (!isFiniteNumberOrNull(raw.durationMin)) return null;
  if (raw.branchId !== null && typeof raw.branchId !== 'string') return null;
  if (raw.branchOptionId !== null && typeof raw.branchOptionId !== 'string') return null;
  if (typeof raw.sortOrder !== 'number' || !Number.isFinite(raw.sortOrder)) return null;
  if (raw.status !== 'planned') return null;
  return {
    kind: raw.kind,
    startMin: raw.startMin,
    endMin: raw.endMin,
    durationMin: raw.durationMin,
    branchId: raw.branchId as string | null,
    branchOptionId: raw.branchOptionId as string | null,
    sortOrder: raw.sortOrder,
    status: raw.status,
  };
}

function parseBranchGuard(raw: unknown): BranchItemGuard | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.tripId !== 'string' || typeof raw.dayId !== 'string') return null;
  if (typeof raw.title !== 'string' || typeof raw.notes !== 'string') return null;
  if (raw.gloss !== null && typeof raw.gloss !== 'string') return null;
  if (raw.daypart !== null && typeof raw.daypart !== 'string') return null;
  if (!isFiniteNumberOrNull(raw.leaveByBufferMin)) return null;
  if (raw.conditions !== null && !isRecord(raw.conditions)) return null;
  if (raw.booking !== null && !isRecord(raw.booking)) return null;
  if (!isFiniteNumberOrNull(raw.costAmount)) return null;
  if (raw.costCurrency !== null && typeof raw.costCurrency !== 'string') return null;
  if (typeof raw.createdBy !== 'string') return null;
  if (raw.visibility !== 'private' && raw.visibility !== 'shared') return null;
  if (typeof raw.createdAtISO !== 'string') return null;
  return {
    tripId: raw.tripId,
    dayId: raw.dayId,
    title: raw.title,
    notes: raw.notes,
    gloss: raw.gloss as string | null,
    daypart: raw.daypart as string | null,
    leaveByBufferMin: raw.leaveByBufferMin,
    conditions: cloneValue(raw.conditions) as Item['conditions'],
    booking: cloneValue(raw.booking) as Item['booking'],
    costAmount: raw.costAmount,
    costCurrency: raw.costCurrency as string | null,
    createdBy: raw.createdBy,
    visibility: raw.visibility,
    createdAtISO: raw.createdAtISO,
  };
}

/**
 * Strictly parse an alleged undo record: the record itself, or null
 * when any part of it is not exactly the shape resolveBranch issues
 * (wrong types, a missing or malformed guard, a baseline entry for a
 * booking or a non planned item, an entry not tied to a branch
 * option, duplicate entries, a sortStart no resolution could have
 * started from). Parsing checks shape only; provenance, ties, and
 * completeness are validateBranchUndo's job.
 */
export function parseBranchUndo(raw: unknown): BranchResolutionUndo | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.branchId !== 'string' || raw.branchId === '') return null;
  if (typeof raw.dayId !== 'string' || raw.dayId === '') return null;
  if (typeof raw.chosenOptionId !== 'string' || raw.chosenOptionId === '') return null;
  if (
    typeof raw.sortStart !== 'number' ||
    !Number.isInteger(raw.sortStart) ||
    raw.sortStart < 1
  ) {
    return null;
  }
  if (!Array.isArray(raw.baseline)) return null;
  const seen = new Set<string>();
  const baseline: BranchBaselineEntry[] = [];
  for (const rawEntry of raw.baseline) {
    if (!isRecord(rawEntry)) return null;
    if (typeof rawEntry.itemId !== 'string' || rawEntry.itemId === '') return null;
    if (seen.has(rawEntry.itemId)) return null;
    seen.add(rawEntry.itemId);
    const snapshot = parseBranchSnapshot(rawEntry.snapshot);
    if (!snapshot) return null;
    // Baseline members are tied to the branch and to one of its
    // options: an untied entry is not a member state.
    if (snapshot.branchId === null || snapshot.branchOptionId === null) return null;
    const guard = parseBranchGuard(rawEntry.guard);
    if (!guard) return null;
    baseline.push({ itemId: rawEntry.itemId, snapshot, guard });
  }
  return {
    branchId: raw.branchId,
    dayId: raw.dayId,
    chosenOptionId: raw.chosenOptionId,
    sortStart: raw.sortStart,
    baseline,
  };
}

/** The full baseline member item an entry records: snapshot fields
 *  and guard fields together are the whole item. */
function baselineItem(entry: BranchBaselineEntry): Item {
  const { snapshot, guard } = entry;
  return {
    id: entry.itemId,
    tripId: guard.tripId,
    dayId: guard.dayId,
    kind: snapshot.kind,
    title: guard.title,
    notes: guard.notes,
    gloss: guard.gloss ?? undefined,
    startMin: snapshot.startMin,
    endMin: snapshot.endMin,
    durationMin: snapshot.durationMin,
    daypart: (guard.daypart as Item['daypart']) ?? undefined,
    leaveByBufferMin: guard.leaveByBufferMin,
    conditions: cloneValue(guard.conditions),
    booking: cloneValue(guard.booking),
    branchId: snapshot.branchId,
    branchOptionId: snapshot.branchOptionId,
    status: snapshot.status,
    sortOrder: snapshot.sortOrder,
    costAmount: guard.costAmount,
    costCurrency: guard.costCurrency,
    createdBy: guard.createdBy,
    visibility: guard.visibility,
    createdAtISO: guard.createdAtISO,
  };
}

/**
 * Re run the recorded resolution over the baseline, with the
 * recorded sortStart pinned, and return the state it leaves each
 * baseline member in, by item id. This is the replay validation and
 * restoration compare against: it is derived from the record alone,
 * never from the items as they currently stand.
 */
function replayBaseline(
  branch: Branch,
  undo: BranchResolutionUndo,
): Map<string, Item> | null {
  const baselineItems = undo.baseline.map(baselineItem);
  let inner: BranchResolution;
  try {
    inner = resolveBranchInternal(branch, undo.chosenOptionId, baselineItems, [], {}, undo.sortStart);
  } catch {
    return null;
  }
  const afterById = new Map(baselineItems.map((i) => [i.id, i] as const));
  for (const patch of inner.itemPatches) {
    const base = afterById.get(patch.itemId);
    if (base) afterById.set(patch.itemId, { ...base, ...patch.changes });
  }
  return afterById;
}

function snapshotEqual(a: BranchItemSnapshot, b: BranchItemSnapshot): boolean {
  return (
    a.kind === b.kind &&
    a.startMin === b.startMin &&
    a.endMin === b.endMin &&
    a.durationMin === b.durationMin &&
    a.branchId === b.branchId &&
    a.branchOptionId === b.branchOptionId &&
    a.sortOrder === b.sortOrder &&
    a.status === b.status
  );
}

/**
 * Re register a persisted undo record (unified undo, core/undo.ts):
 * strictly parse the raw value, and when it parses, freeze and
 * register the parsed copy so validateBranchUndo accepts it after a
 * reload. Returns the registered record, or null when the raw value
 * is not a well formed record's shape. Parsing makes fresh objects,
 * so the caller's raw value is never frozen or registered itself.
 *
 * What this does NOT prove: that the persisted record is one
 * resolveBranch actually issued, or that its baseline is untampered.
 * Registration after a reload rests on strict parse plus the replay
 * validation in validateBranchUndo, which establishes that the
 * record is well formed and consistent with the branch's current
 * state; a baseline value the recorded resolution's patches
 * overwrite cannot be checked against anything, so a tampered value
 * there validates and a swap restores it. Accepted because the
 * persistence store is local only, single user, and never synced:
 * the device owner is the only possible forger. See the provenance
 * note on BranchResolutionUndo.
 */
export function registerBranchUndoRecord(raw: unknown): BranchResolutionUndo | null {
  const parsed = parseBranchUndo(raw);
  if (!parsed) return null;
  return issueBranchUndoRecord(parsed);
}

/**
 * Validate an undo record before a swap trusts it. Returns a plain
 * refusal reason, or null when the record checks out. The checks, in
 * order: provenance (the record must be registered in the module
 * private WeakSet: either issued by resolveBranch this session, or
 * re registered after a reload by registerBranchUndoRecord, whose
 * guarantee is the weaker parse plus replay one described there);
 * strict shape (parseBranchUndo); ties (the
 * record's branch, day, and chosen option must be this branch's, on
 * this day, naming one of its options, and every baseline entry must
 * be tied to this branch and one of its options, with its guard
 * naming the same trip and day); and completeness (every baseline
 * member the recorded resolution changed must still be among the
 * given items, and no baseline member may have become a booking: a
 * record whose changed item has been deleted cannot restore exactly,
 * so it is refused rather than silently restoring a subset). An
 * entry whose item has since been edited is NOT a validation
 * failure: the replay comparison in planBaselineRestore skips it,
 * the ordinary skipped item path.
 */
export function validateBranchUndo(
  branch: Branch,
  undo: BranchResolutionUndo,
  items: Item[],
): string | null {
  const bad =
    'The record of what this resolution changed is incomplete or was altered, so it cannot be swapped without guessing.';
  if (!undo || typeof undo !== 'object' || !issuedBranchUndoRecords.has(undo)) return bad;
  const parsed = parseBranchUndo(undo);
  if (!parsed) return bad;
  if (parsed.branchId !== branch.id || parsed.dayId !== branch.dayId) return bad;
  const optionIds = new Set(branch.options.map((o) => o.id));
  if (!optionIds.has(parsed.chosenOptionId)) return bad;
  for (const entry of parsed.baseline) {
    if (entry.snapshot.branchId !== branch.id) return bad;
    if (entry.snapshot.branchOptionId === null || !optionIds.has(entry.snapshot.branchOptionId)) {
      return bad;
    }
    if (entry.guard.tripId !== branch.tripId || entry.guard.dayId !== branch.dayId) return bad;
  }
  const replayed = replayBaseline(branch, parsed);
  if (!replayed) return bad;
  const byId = new Map(items.map((i) => [i.id, i] as const));
  for (const entry of parsed.baseline) {
    const item = byId.get(entry.itemId);
    if (item) {
      // A resolution never patches a booking, so a baseline member
      // that is a booking now is not the member the record describes.
      if (item.kind === 'booking') return bad;
      continue;
    }
    // A baseline member missing from the given items fails
    // validation only when the recorded resolution changed it: an
    // unchanged (kept) member's absence loses nothing the swap
    // would restore, but a changed member's absence would silently
    // restore a subset.
    const afterItem = replayed.get(entry.itemId);
    if (!afterItem) return bad;
    if (!snapshotEqual(branchItemSnapshot(afterItem), entry.snapshot)) return bad;
  }
  return null;
}

export interface BaselineRestorePlan {
  // The day with the baseline applied wherever an item restores (see
  // below): the state the swap resolves again from, and the state
  // branchRestoredItems reports.
  restoredItems: Item[];
  // The items the recorded resolution had actually changed and this
  // plan puts back exactly: a subset of the baseline members.
  // Members the resolution left unchanged restore to themselves and
  // are not listed.
  restoredItemIds: string[];
  // Baseline members that did not restore, with the reason: edited
  // since the resolution, or (for a member the resolution never
  // changed) no longer on the day is not reported, since nothing
  // was lost.
  skipped: SkippedItem[];
}

/**
 * Plan a baseline restore by replay: re run the recorded resolution
 * over the baseline with the recorded sortStart pinned
 * (replayBaseline), then compare each baseline member as it
 * currently stands against the replayed state. A member restores
 * (its baseline snapshot is applied) only when it matches the
 * replayed state exactly AND its guard matches the recorded guard:
 * that pair is what proves the item is still exactly where the
 * resolution left it. A member that does not match was edited since
 * the resolution (in a resolution field, or in any guarded field)
 * and is skipped and reported, never overwritten. Pure comparison:
 * provenance and completeness are validateBranchUndo's job, and the
 * swap runs it before trusting this plan.
 */
export function planBaselineRestore(
  branch: Branch,
  items: Item[],
  undo: BranchResolutionUndo,
): BaselineRestorePlan {
  const replayed = replayBaseline(branch, undo);
  const byId = new Map(items.map((i) => [i.id, i] as const));
  const restoredById = new Map<string, Item>();
  const restoredItemIds: string[] = [];
  const skipped: SkippedItem[] = [];
  for (const entry of undo.baseline) {
    const item = byId.get(entry.itemId);
    const afterItem = replayed?.get(entry.itemId);
    if (!item) {
      // Report a missing member only when the resolution changed
      // it: a kept member that was deleted loses nothing.
      if (afterItem && !snapshotEqual(branchItemSnapshot(afterItem), entry.snapshot)) {
        skipped.push({ itemId: entry.itemId, reason: 'Item is no longer on the day.' });
      }
      continue;
    }
    if (!afterItem) continue;
    if (
      !snapshotMatches(item, branchItemSnapshot(afterItem)) ||
      !guardMatches(item, entry.guard)
    ) {
      skipped.push({
        itemId: entry.itemId,
        reason: 'Item changed since the resolution, so it was left as it is.',
      });
      continue;
    }
    restoredById.set(entry.itemId, { ...item, ...entry.snapshot });
    if (!snapshotEqual(entry.snapshot, branchItemSnapshot(item))) {
      restoredItemIds.push(entry.itemId);
    }
  }
  return {
    restoredItems: items.map((i) => restoredById.get(i.id) ?? i),
    restoredItemIds,
    skipped,
  };
}

/**
 * The items as the recorded resolution found them, for the members
 * that still match the replayed state the resolution left (snapshot
 * and guard): edited members keep their current state, exactly as a
 * swap would leave them. The recap prompt reads the branch start
 * over this set so its gate is the swap's gate, not the post
 * resolution state's.
 */
export function branchRestoredItems(
  branch: Branch,
  items: Item[],
  undo: BranchResolutionUndo,
): Item[] {
  return planBaselineRestore(branch, items, undo).restoredItems;
}

export function branchItemSnapshot(item: Item): BranchItemSnapshot {
  return {
    kind: item.kind,
    startMin: item.startMin,
    endMin: item.endMin,
    durationMin: item.durationMin,
    branchId: item.branchId,
    branchOptionId: item.branchOptionId,
    sortOrder: item.sortOrder,
    status: item.status,
  };
}

function snapshotMatches(item: Item, snapshot: BranchItemSnapshot): boolean {
  const now = branchItemSnapshot(item);
  return (
    now.kind === snapshot.kind &&
    now.startMin === snapshot.startMin &&
    now.endMin === snapshot.endMin &&
    now.durationMin === snapshot.durationMin &&
    now.branchId === snapshot.branchId &&
    now.branchOptionId === snapshot.branchOptionId &&
    now.sortOrder === snapshot.sortOrder &&
    now.status === snapshot.status
  );
}

/**
 * The transient notice line for a resolution's flagged bookings, or
 * null when nothing was flagged. Names each flagged booking and
 * states the action it needs, in the plain words the surface shows.
 */
export function flaggedBookingsNotice(flagged: readonly FlaggedBooking[]): string | null {
  if (flagged.length === 0) return null;
  // An untitled booking falls back to an unquoted generic name: the
  // quoted literal "A booking" after the sentence's own "Booking"
  // prefix read as a duplicated, broken title.
  const names = flagged.map((f) => (f.title.trim() ? '"' + f.title.trim() + '"' : 'a booking')).join(', ');
  return (
    (flagged.length === 1 ? 'Booking ' : 'Bookings ') +
    names +
    (flagged.length === 1
      ? ' was kept and flagged: it needs cancelling or reassigning.'
      : ' were kept and flagged: each needs cancelling or reassigning.')
  );
}

export interface ResolveOptions {
  // Timestamp for produced events. Pass it for fully deterministic output.
  atISO?: string;
}

export function resolveBranch(
  branch: Branch,
  chosenOptionId: string,
  items: Item[],
  events: ItemEvent[],
  options: ResolveOptions = {},
): BranchResolution {
  return resolveBranchInternal(branch, chosenOptionId, items, events, options, null);
}

// sortStartOverride pins the demotion sortOrder counter instead of
// deriving it from the day's items. Only the baseline replay
// (replayBaseline) passes one: the recorded sortStart of the record
// being validated, so the replay reproduces the recorded resolution's
// numbering even when the day's highest sortOrder has since moved.
function resolveBranchInternal(
  branch: Branch,
  chosenOptionId: string,
  items: Item[],
  events: ItemEvent[],
  options: ResolveOptions,
  sortStartOverride: number | null,
): BranchResolution {
  const chosen = branch.options.find((o) => o.id === chosenOptionId);
  if (!chosen) {
    throw new Error(`Unknown branch option "${chosenOptionId}" for branch "${branch.id}".`);
  }
  const labels = new Map(branch.options.map((o) => [o.id, o.label]));
  const chosenLabel = chosen.label;
  const atISO = options.atISO ?? new Date().toISOString();
  const dayItems = items.filter((i) => i.tripId === branch.tripId && i.dayId === branch.dayId);
  const sortStart = sortStartOverride ?? dayItems.reduce((m, i) => Math.max(m, i.sortOrder), 0) + 1;
  let nextSort = sortStart;

  const usedIds = new Set(events.map((e) => e.id));
  const makeEventId = (itemId: string, type: string): string => {
    const base = 'evt_' + branch.id + '_' + itemId + '_' + type;
    let id = base;
    let n = 2;
    while (usedIds.has(id)) id = base + '_' + n++;
    usedIds.add(id);
    return id;
  };

  const result: BranchResolution = {
    branchId: branch.id,
    dayId: branch.dayId,
    chosenOptionId,
    branchPatch: { branchId: branch.id, changes: { selectedOptionId: chosenOptionId } },
    itemPatches: [],
    events: [],
    keptItemIds: [],
    flaggedBookings: [],
    skipped: [],
    // Replaced below, once the baseline is captured, with the issued
    // (frozen, registered) record; this placeholder is never returned.
    undo: { branchId: branch.id, dayId: branch.dayId, chosenOptionId, sortStart, baseline: [] },
  };

  const branchItems = dayItems
    .filter((i) => onBranch(i, branch))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));

  // The undo record's baseline: the branch's planned, non booking
  // members as they stand now, before any patch below, captured only
  // for members tied to a known option of the branch (the same tie
  // parseBranchUndo demands). Untied members (branchOptionId null or
  // naming no known option) are never patched (the patch loop skips
  // them), so they lose nothing by exclusion, and including them
  // would produce a record parseBranchUndo rejects.
  const baseline: BranchBaselineEntry[] = branchItems
    .filter((i) => i.status === 'planned' && i.kind !== 'booking' && i.branchOptionId !== null && labels.has(i.branchOptionId))
    .map((i) => ({
      itemId: i.id,
      snapshot: branchItemSnapshot(i),
      guard: branchItemGuard(i),
    }));

  for (const item of branchItems) {
    const optionId = item.branchOptionId;

    if (optionId === chosenOptionId) {
      result.keptItemIds.push(item.id);
      continue;
    }
    if (optionId === null || !labels.has(optionId)) {
      result.skipped.push({ itemId: item.id, reason: 'Not on a known option of this branch.' });
      continue;
    }
    const losingLabel = labels.get(optionId)!;
    if (item.kind === 'booking') {
      if (item.status === 'dropped') {
        result.skipped.push({ itemId: item.id, reason: 'Booking already dropped.' });
        continue;
      }
      result.flaggedBookings.push({
        itemId: item.id,
        optionId,
        title: item.title,
        subtype: item.booking?.subtype ?? null,
        cutoffs: item.booking?.cutoffs ?? [],
        reason:
          'Booking on losing option "' + losingLabel + '" was kept, not demoted. ' +
          'Cancel or reassign it if it is no longer needed.',
      });
      continue;
    }

    if (item.status !== 'planned') {
      result.skipped.push({ itemId: item.id, reason: 'Item already ' + item.status + '.' });
      continue;
    }

    const context =
      'Branch "' + branch.label + '" resolved to "' + chosenLabel +
      '"; left losing option "' + losingLabel + '";';

    if (item.kind === 'anchor') {
      const derivedDuration =
        item.startMin !== null && item.endMin !== null && item.endMin > item.startMin
          ? item.endMin - item.startMin
          : null;
      const changes: Partial<Item> = {
        kind: 'bench',
        startMin: null,
        endMin: null,
        durationMin: item.durationMin ?? derivedDuration,
        branchId: null,
        branchOptionId: null,
        sortOrder: nextSort++,
      };
      result.itemPatches.push({ itemId: item.id, changes });
      result.events.push({
        id: makeEventId(item.id, 'demoted'),
        tripId: item.tripId,
        itemId: item.id,
        type: 'demoted',
        atISO,
        detail: context + ' and demoted to the bench; was ' + timeRangeLabel(item) + '.',
      });
    } else {
      // Already a bench item: it moves off the branch onto the day bench.
      const changes: Partial<Item> = { branchId: null, branchOptionId: null, sortOrder: nextSort++ };
      result.itemPatches.push({ itemId: item.id, changes });
      result.events.push({
        id: makeEventId(item.id, 'moved'),
        tripId: item.tripId,
        itemId: item.id,
        type: 'moved',
        atISO,
        detail: context + ' and moved to the day bench.',
      });
    }
  }
  result.undo = issueBranchUndoRecord({
    branchId: branch.id,
    dayId: branch.dayId,
    chosenOptionId,
    sortStart,
    baseline,
  });
  return result;
}

// ---------------------------------------------------------------------------
// Reversible resolutions: swapping a resolved branch to another option
// ---------------------------------------------------------------------------
//
// A resolution can be swapped to another option only before the branch
// actually starts, and only exactly: the swap first restores the
// recorded resolution's baseline, by replay (planBaselineRestore: an
// item restores only while it still matches the state the replayed
// resolution left it in, snapshot and guard; an edited item is
// skipped and reported, never clobbered), and then resolves the
// restored day to the new option through resolveBranch itself, so the
// new losing side is demoted and flagged exactly as a fresh resolution
// would do it. The swap's own undo record is the inner resolution's
// record, whose baseline is the restored day: an item the traveler
// hand edited and the restore therefore left in place is re based to
// its edited state in that baseline, so swapping back later restores
// the edit, not the pre edit state. Bookings are never patched by
// either half: a booking on the new
// losing side stays in place and is flagged in the result, and a
// booking on the new chosen side is simply kept, its earlier flag
// being a statement about the old selection, not about the booking.
//
// The branch start is the earliest startMin among the branch's member
// items in the restored state (the state the day was in before the
// resolution): that is the first moment any part of either option
// begins. The caller states the current moment as a date and a minute
// of that date (the day record supplies the branch day's date); with
// no stated moment there is nothing honest to check the start
// against, so the swap is refused rather than waved through.

export interface SwapBranchOptions extends ResolveOptions {
  // The current date (ISO) and minutes after local midnight on it.
  // Both are required for the swap to be checked against the branch
  // start; see the header.
  nowDateISO?: string;
  nowMin?: number;
}

export type BranchSwapResult =
  | {
      ok: true;
      // The swap as a resolution to the new option: branchPatch selects
      // it, itemPatches are the NET change from the pre swap state
      // (restorations and new demotions combined, per item), events
      // log restorations and new demotions, and undo is the inner
      // resolution's own record (its baseline is the restored day),
      // so the swap itself can be swapped back the same way.
      resolution: BranchResolution;
      // Items the recorded resolution had changed and the swap put
      // back exactly (a subset of the new option's kept items, unless
      // a third option was chosen: then a restored item can be demoted
      // again by the new resolution and is not listed here).
      restoredItemIds: string[];
    }
  | { ok: false; reason: string };

/** The earliest startMin among a branch's member items, or null when
 *  no member is timed (the branch has no start to pass). */
export function branchStartMin(branch: Branch, items: Item[]): number | null {
  let start: number | null = null;
  for (const item of items) {
    if (!onBranch(item, branch)) continue;
    if (item.status === 'dropped') continue;
    if (item.startMin === null || !Number.isFinite(item.startMin)) continue;
    if (start === null || item.startMin < start) start = item.startMin;
  }
  return start;
}

function refused(reason: string): BranchSwapResult {
  return { ok: false, reason };
}

export function swapBranchResolution(
  day: Day,
  branch: Branch,
  newOptionId: string,
  items: Item[],
  events: ItemEvent[],
  undo: BranchResolutionUndo | null,
  options: SwapBranchOptions = {},
): BranchSwapResult {
  if (branch.dayId !== day.id || branch.tripId !== day.tripId) {
    throw new Error('Branch does not belong to this day.');
  }
  const newOption = branch.options.find((o) => o.id === newOptionId);
  if (!newOption) {
    throw new Error(`Unknown branch option "${newOptionId}" for branch "${branch.id}".`);
  }
  if (branch.selectedOptionId === null) {
    return refused(
      'This branch has not been resolved yet, so there is no resolution to swap.',
    );
  }
  if (newOptionId === branch.selectedOptionId) {
    return refused(
      '"' + newOption.label + '" is already the chosen option for this branch.',
    );
  }
  if (
    !undo ||
    undo.branchId !== branch.id ||
    undo.dayId !== branch.dayId ||
    undo.chosenOptionId !== branch.selectedOptionId
  ) {
    return refused(
      'There is no exact record of what this resolution changed, so it cannot be swapped without guessing.',
    );
  }
  if (
    options.nowDateISO === undefined ||
    options.nowMin === undefined ||
    !Number.isFinite(options.nowMin)
  ) {
    return refused(
      'The current time was not given, so the swap cannot be checked against the branch start.',
    );
  }
  // Provenance, shape, ties, and completeness of the record itself,
  // against the branch and the current items: a record that fails
  // validation (unregistered, malformed, or inconsistent with the
  // branch's current state) is refused whole, never restored as a
  // silent subset.
  const invalid = validateBranchUndo(branch, undo, items);
  if (invalid) return refused(invalid);

  const atISO = options.atISO ?? new Date().toISOString();
  const byId = new Map(items.map((i) => [i.id, i] as const));

  // Restore the baseline by replay: a member restores only while it
  // still matches the replayed state the recorded resolution left it
  // in, snapshot and guard alike.
  const plan = planBaselineRestore(branch, items, undo);
  const restoredItems = plan.restoredItems;
  const restoredIds = new Set(plan.restoredItemIds);
  const skipped = plan.skipped;

  // The start gate, read on the restored state: the day as it was
  // before the resolution, which is the state the swap would return
  // the branch to.
  const startMin = branchStartMin(branch, restoredItems);
  // Fallback gate: once the branch's day has fully passed, no swap is
  // reversible, even when no member carries a stated time (an untimed
  // branch has no start to pass, so without this it never expired).
  if (daysBetween(day.date, options.nowDateISO) > 0) {
    return refused(
      "This branch's day has passed, so its resolution can no longer be swapped.",
    );
  }
  if (startMin !== null) {
    const nowRelativeMin = daysBetween(day.date, options.nowDateISO) * 1440 + options.nowMin;
    if (nowRelativeMin >= startMin) {
      return refused(
        'This branch has already started (it begins at ' +
          minutesToLabel(startMin) +
          '), so its resolution can no longer be swapped.',
      );
    }
  }

  // Resolve the restored day to the new option. resolveBranch reads
  // the branch's selection nowhere, so the still selected branch
  // record is fine to hand it.
  const inner = resolveBranch(branch, newOptionId, restoredItems, events, { atISO });

  // Net patches: what actually changes from the pre swap state, per
  // item, across the snapshot fields only.
  const finalById = new Map(restoredItems.map((i) => [i.id, i] as const));
  for (const patch of inner.itemPatches) {
    const base = finalById.get(patch.itemId);
    if (base) finalById.set(patch.itemId, { ...base, ...patch.changes });
  }
  const netPatches: ItemPatch[] = [];
  const touchedIds = new Set<string>([
    ...restoredIds,
    ...inner.itemPatches.map((p) => p.itemId),
  ]);
  for (const itemId of touchedIds) {
    const current = byId.get(itemId);
    const final = finalById.get(itemId);
    if (!current || !final) continue;
    const before = branchItemSnapshot(current);
    const after = branchItemSnapshot(final);
    if (snapshotMatches(final, before)) continue;
    const changes: Partial<Item> = {};
    if (after.kind !== before.kind) changes.kind = after.kind;
    if (after.startMin !== before.startMin) changes.startMin = after.startMin;
    if (after.endMin !== before.endMin) changes.endMin = after.endMin;
    if (after.durationMin !== before.durationMin) changes.durationMin = after.durationMin;
    if (after.branchId !== before.branchId) changes.branchId = after.branchId;
    if (after.branchOptionId !== before.branchOptionId) changes.branchOptionId = after.branchOptionId;
    if (after.sortOrder !== before.sortOrder) changes.sortOrder = after.sortOrder;
    if (after.status !== before.status) changes.status = after.status;
    netPatches.push({ itemId, changes });
  }

  // Events: a 'restored' event for each item the swap put back and the
  // new resolution kept, plus the new resolution's own events (which
  // cover the new losing side, including any restored item a third
  // option choice demotes again).
  const kept = new Set(inner.keptItemIds);
  const usedIds = new Set(events.map((e) => e.id));
  const swapEvents: ItemEvent[] = [];
  for (const itemId of restoredIds) {
    if (!kept.has(itemId)) continue;
    const base = 'evt_' + branch.id + '_' + itemId + '_restored';
    let id = base;
    let n = 2;
    while (usedIds.has(id)) id = base + '_' + n++;
    usedIds.add(id);
    swapEvents.push({
      id,
      tripId: branch.tripId,
      itemId,
      type: 'restored',
      atISO,
      detail:
        'Branch "' + branch.label + '" resolution swapped to "' + newOption.label +
        '"; restored exactly as the earlier resolution had changed it.',
    });
  }
  swapEvents.push(...inner.events);

  const resolution: BranchResolution = {
    branchId: inner.branchId,
    dayId: inner.dayId,
    chosenOptionId: inner.chosenOptionId,
    branchPatch: inner.branchPatch,
    itemPatches: netPatches,
    events: swapEvents,
    keptItemIds: inner.keptItemIds,
    flaggedBookings: inner.flaggedBookings,
    skipped: [...skipped, ...inner.skipped],
    // The inner resolution's own record, issued by resolveBranch
    // over the restored day: its baseline is the restored day, so a
    // hand edited item the restore left in place is re based to its
    // edited state, and the swap can itself be swapped back exactly.
    undo: inner.undo,
  };
  return {
    ok: true,
    resolution,
    restoredItemIds: [...restoredIds].filter((id) => kept.has(id)),
  };
}

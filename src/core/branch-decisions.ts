// Branch decisions for the evening before: which of a day's decision
// branches are still unresolved, when each one has to be decided by,
// and whether the data already in the app points at one option.
//
// Pure: nothing here writes to storage, and nothing is invented. The
// two derivations are deliberately narrow, and both are stated here so
// no caller has to guess where a number or a suggestion came from.
//
// Decide by derivation. A branch has to be settled before its first
// member starts, and before any member booking's cutoff passes, so
// the decide by moment is the earliest of:
//   (a) the earliest startMin among the branch's own member items on
//       the day (any option: whichever way the branch goes, a member
//       begins then), and
//   (b) the member bookings' cutoff instants: the cancellation
//       deadline on BookingDetails (cancellationDeadlineISO) and
//       every entry in BookingDetails.cutoffs (check in, cancellation,
//       or any other cutoff the booking carries as an instant).
// Cutoff instants are read from their stored date and time parts with
// no zone conversion, the way plan-b renders the cancellation
// deadline (the stored ISO is the confirmation's wall time as
// printed) and the way jit reads cutoffs. A date only cutoff counts
// as the end of that date (minute 1440 of it), the jit convention:
// the traveler has that whole date, and no finer time is invented.
// When the earliest moment falls on the branch day, the label is a
// plain time. When it falls before the day, the label states the
// date (and time, when one is stored) and the decision is marked
// overdue in the data: by the branch day it is already too late.
// When no member item is timed and no member booking carries a
// cutoff, the fallback is the start of the day's first timed item:
// the branch must be settled before the day gets going. When the day
// has nothing timed at all, the decide by is null and the surface
// shows none, rather than an invented clock time.
//
// Suggested option. A suggestion is made only when a factual signal
// the code already computes decides it, never from titles, categories,
// or any guessed preference:
//   1. Booking containment. Exactly one option holds a booking while
//      the others hold none. Bookings cannot move (branches.ts keeps a
//      losing option's booking in place and flags it), so the option
//      holding the booking is the one the day is already committed to.
//   2. Squeeze. Under derive's capacity rules (compareBranch's
//      overload warning for each option's scenario: the plausible day
//      span plus overloadWarning), exactly one option leaves the day
//      without a squeeze while another option squeezes it.
// Booking containment is checked first: it is a hard commitment, the
// squeeze is a capacity judgement. When neither signal decides it, or
// the signals would need a tie broken, the suggestion is null.

import type { Branch, Day, Item } from './types';
import {
  branchRestoredItems,
  branchStartMin,
  compareBranch,
  validateBranchUndo,
  type BranchResolutionUndo,
} from './branches';
import { dateLabel, daysBetween, minutesToLabel } from './time';

export interface BranchDecisionOption {
  optionId: string;
  label: string;
  /** The option's member items on the day (dropped items excluded),
   *  in sort order: what choosing this option commits the traveler to. */
  members: Item[];
}

export interface BranchSuggestion {
  optionId: string;
  /** The factual reason, in plain words. */
  reason: string;
}

export interface BranchDecision {
  branchId: string;
  dayId: string;
  label: string;
  /** Minutes after local midnight on decideByDateISO, or null when
   *  the day has nothing timed (see the derivation in the header).
   *  A date only cutoff counts as 1440, the end of its date. */
  decideByMin: number | null;
  /** The date the decide by moment falls on: the branch day, or an
   *  earlier date when a booking cutoff comes first. */
  decideByDateISO: string | null;
  /** True when the decide by moment falls before the branch day. */
  decideByOverdue: boolean;
  decideByLabel: string | null;
  options: BranchDecisionOption[];
  suggestion: BranchSuggestion | null;
}

function onDay(item: Item, day: Day): boolean {
  return item.dayId === day.id && item.tripId === day.tripId && item.status !== 'dropped';
}

function membersOf(items: Item[], branch: Branch, optionId: string): Item[] {
  return items
    .filter((i) => i.branchId === branch.id && i.branchOptionId === optionId)
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder || (a.startMin ?? 9999) - (b.startMin ?? 9999) || a.id.localeCompare(b.id));
}

interface DecideByMoment {
  /** Minutes relative to midnight at the start of the branch day. */
  totalMin: number;
  dateISO: string;
  /** Minutes after midnight on dateISO; 1440 for a date only cutoff. */
  minOfDay: number;
  hasTime: boolean;
}

const ISO_MOMENT_RE = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}):(\d{2}))?/;

/** One stored cutoff value as a moment relative to the branch day,
 *  or null when it carries no readable date. Date only values count
 *  as the end of their date (see the header). */
function cutoffMoment(day: Day, raw: string): DecideByMoment | null {
  const m = ISO_MOMENT_RE.exec(raw.trim());
  if (!m) return null;
  const dateISO = m[1];
  const hasTime = m[2] !== undefined;
  const minOfDay = hasTime ? Number(m[2]) * 60 + Number(m[3]) : 1440;
  if (hasTime && (Number(m[2]) > 23 || Number(m[3]) > 59)) return null;
  return {
    totalMin: daysBetween(day.date, dateISO) * 1440 + minOfDay,
    dateISO,
    minOfDay,
    hasTime,
  };
}

function decideByFor(day: Day, dayItems: Item[], branchMembers: Item[]): DecideByMoment | null {
  const moments: DecideByMoment[] = [];
  for (const item of branchMembers) {
    if (item.startMin !== null && Number.isFinite(item.startMin)) {
      moments.push({
        totalMin: item.startMin,
        dateISO: day.date,
        minOfDay: item.startMin,
        hasTime: true,
      });
    }
    if (item.booking) {
      const raws = [
        item.booking.cancellationDeadlineISO ?? '',
        ...item.booking.cutoffs.map((c) => c.atISO),
      ];
      for (const raw of raws) {
        if (!raw.trim()) continue;
        const moment = cutoffMoment(day, raw);
        if (moment) moments.push(moment);
      }
    }
  }
  if (moments.length > 0) {
    return moments.reduce((a, b) => (b.totalMin < a.totalMin ? b : a));
  }
  const dayStarts = dayItems
    .map((i) => i.startMin)
    .filter((m): m is number => m !== null && Number.isFinite(m));
  if (dayStarts.length > 0) {
    const min = Math.min(...dayStarts);
    return { totalMin: min, dateISO: day.date, minOfDay: min, hasTime: true };
  }
  return null;
}

function decideByLabelFor(day: Day, moment: DecideByMoment): string {
  if (!moment.hasTime) return dateLabel(moment.dateISO);
  if (moment.dateISO === day.date) return minutesToLabel(moment.minOfDay);
  return dateLabel(moment.dateISO) + ', ' + minutesToLabel(moment.minOfDay);
}

/**
 * The branch a pack Resolve click may act on, read fresh at click
 * time: the branch from the given (freshly read) list, only while it
 * still carries no selection. A stale captured branch object is never
 * mutated by a resolve, so guarding on it lets a double click on a
 * stale card resolve twice; guarding on a fresh read no ops the
 * second click. Null means no op.
 */
export function freshUnresolvedBranch(
  branches: readonly Branch[],
  branchId: string,
): Branch | null {
  const branch = branches.find((b) => b.id === branchId);
  if (!branch || branch.selectedOptionId !== null) return null;
  return branch;
}

function suggestionFor(
  day: Day,
  branch: Branch,
  dayItems: Item[],
  options: BranchDecisionOption[],
  otherSelections?: ReadonlyMap<string, string | null>,
): BranchSuggestion | null {
  if (options.length < 2) return null;

  // Signal 1: booking containment.
  const withBooking = options.filter((o) => o.members.some((m) => m.kind === 'booking'));
  if (withBooking.length === 1) {
    const booking = withBooking[0].members.find((m) => m.kind === 'booking')!;
    const title = booking.title.trim();
    return {
      optionId: withBooking[0].optionId,
      reason:
        'It holds the booking' +
        (title ? ' "' + title + '"' : '') +
        ', and bookings cannot move.',
    };
  }

  // Signal 2: squeeze under derive's capacity rules, as compareBranch
  // already computes them per option. The day's other branches count
  // with their recorded selections when the caller supplies them: an
  // unresolved branch shows every option, so treating a resolved one
  // the same way would keep a squeeze the resolution already removed.
  const comparison = compareBranch(
    day,
    branch,
    dayItems,
    [],
    otherSelections ? { otherSelections: new Map(otherSelections) } : {},
  );
  const warningByOption = new Map(comparison.options.map((o) => [o.optionId, o.overloadWarning] as const));
  const unsqueezed = options.filter((o) => warningByOption.get(o.optionId) === null);
  const squeezed = options.filter((o) => warningByOption.get(o.optionId) != null);
  if (unsqueezed.length === 1 && squeezed.length >= 1) {
    const other = squeezed[0];
    return {
      optionId: unsqueezed[0].optionId,
      reason:
        'It leaves the day without a squeeze, while "' +
        other.label +
        '" squeezes it: ' +
        warningByOption.get(other.optionId),
    };
  }
  return null;
}

/** One unresolved branch on the day, or null when it is already resolved.
 *  When the caller holds the day's full branch list it passes it as
 *  dayBranches, so the squeeze signal reads the other branches' recorded
 *  selections instead of treating every one of them as unresolved.
 *  Without it, no other selections are known and the behaviour is the
 *  same as before. */
export function branchDecisionFor(
  day: Day,
  branch: Branch,
  items: Item[],
  dayBranches?: readonly Branch[],
): BranchDecision | null {
  if (branch.dayId !== day.id || branch.tripId !== day.tripId) {
    throw new Error('Branch does not belong to this day.');
  }
  if (branch.selectedOptionId !== null) return null;
  const otherSelections = new Map<string, string | null>();
  for (const other of dayBranches ?? []) {
    if (other.id === branch.id) continue;
    if (other.dayId !== day.id || other.tripId !== day.tripId) continue;
    if (other.selectedOptionId !== null) {
      otherSelections.set(other.id, other.selectedOptionId);
    }
  }
  const dayItems = items.filter((i) => onDay(i, day));
  const options = branch.options.map((option) => ({
    optionId: option.id,
    label: option.label,
    members: membersOf(dayItems.filter((i) => i.branchId === branch.id), branch, option.id),
  }));
  const allMembers = options.flatMap((o) => o.members);
  const moment = decideByFor(day, dayItems, allMembers);
  return {
    branchId: branch.id,
    dayId: day.id,
    label: branch.label,
    decideByMin: moment === null ? null : moment.minOfDay,
    decideByDateISO: moment === null ? null : moment.dateISO,
    decideByOverdue: moment !== null && moment.dateISO < day.date,
    decideByLabel: moment === null ? null : decideByLabelFor(day, moment),
    options,
    suggestion: suggestionFor(day, branch, dayItems, options, otherSelections),
  };
}

// ---------------------------------------------------------------------------
// Tomorrow's first decision, for the evening recap
// ---------------------------------------------------------------------------
//
// The recap asks about ONE branch: the day's first decision, resolved
// or not. First means the earliest branch start among the day's
// branches (branchStartMin in branches.ts, read on the items as they
// stand); a branch with no timed member sorts after every timed one,
// and ties break by label, then id, so the pick is deterministic.
// For an unresolved branch the prompt carries the full BranchDecision
// (decide by, options, suggestion), so the recap's one tap can go
// straight into the same evening resolution the pack offers. For a
// resolved branch it carries the selection and whether the resolution
// can still be swapped: reversible exactly while the stated current
// moment is before the branch start, the same gate
// swapBranchResolution enforces. That start is read over the RESTORED
// member set, not the post resolution items: a resolution demotes the
// losing members off the branch, so reading the start on the items as
// they stand would move the gate later than the swap's gate and the
// prompt would offer swaps the swap then refuses. The caller passes
// the resolution's undo record (or the records it holds) when it has
// one, and the restored set is rebuilt from it the same way the swap
// rebuilds it; without a record the start falls back to the items as
// they stand, and the caller separately withholds the swap offer
// because no exact restoration is on hand. A branch whose day has
// fully passed is not reversible even when no member is timed: the
// same fallback gate swapBranchResolution enforces.

export interface TomorrowBranchPrompt {
  branchId: string;
  dayId: string;
  label: string;
  /** The question the recap asks, naming the branch. */
  question: string;
  resolved: boolean;
  selectedOptionId: string | null;
  selectedLabel: string | null;
  /** Every option of the branch, with the members as they stand. For
   *  a resolved branch these are the current members only: items the
   *  resolution demoted are on the day bench, off the branch, until a
   *  swap restores them. */
  options: BranchDecisionOption[];
  /** The branch's earliest member start over the restored member
   *  set when an undo record was supplied (the items as they stand
   *  otherwise), or null when no member is timed. An untimed branch
   *  stays reversible only until its day has fully passed. */
  branchStartMin: number | null;
  /** Resolved branches only: true while a swap is still allowed. */
  reversible: boolean;
  /** Why a resolved branch cannot be swapped, in plain words, or
   *  null when it can (or when the branch is unresolved). */
  refusalReason: string | null;
  /** The unresolved decision, when the branch is unresolved. */
  decision: BranchDecision | null;
}

export function firstBranchPrompt(
  day: Day,
  branches: Branch[],
  items: Item[],
  now: { dateISO: string; min: number },
  undo?:
    | BranchResolutionUndo
    | readonly BranchResolutionUndo[]
    | ReadonlyMap<string, BranchResolutionUndo>
    | null,
): TomorrowBranchPrompt | null {
  const undoRecords: readonly BranchResolutionUndo[] =
    undo == null
      ? []
      : undo instanceof Map
        ? [...undo.values()]
        : Array.isArray(undo)
          ? undo
          : [undo as BranchResolutionUndo];
  // The record that belongs to a branch: its own resolution's, naming
  // the branch's current selection. Any other record is not its undo.
  // A record that fails the same validation the swap applies
  // (validateBranchUndo) counts as no record at all: the prompt must
  // not read reversibility or a branch start off a record the swap
  // itself would refuse as tampered.
  const recordFor = (b: Branch): BranchResolutionUndo | null => {
    const record =
      undoRecords.find(
        (u) =>
          u.branchId === b.id &&
          u.dayId === b.dayId &&
          (b.selectedOptionId === null || u.chosenOptionId === b.selectedOptionId),
      ) ?? null;
    if (record && validateBranchUndo(b, record, items) !== null) return null;
    return record;
  };
  const effectiveItems = (b: Branch): Item[] => {
    const record = recordFor(b);
    return record ? branchRestoredItems(b, items, record) : items;
  };
  const dayBranches = branches
    .filter((b) => b.dayId === day.id && b.tripId === day.tripId)
    .slice();
  // Each branch's start is computed exactly once, before the sort:
  // reading it over the restored member set replays the branch's
  // undo validation (validateBranchUndo plus branchRestoredItems),
  // so calling effectiveItems inside the sort comparator replayed
  // that validation O(N log N) times for N branches.
  const startByBranchId = new Map<string, number | null>(
    dayBranches.map((b) => [b.id, branchStartMin(b, effectiveItems(b))] as const),
  );
  dayBranches.sort((a, b) => {
    const startA = startByBranchId.get(a.id) ?? Number.POSITIVE_INFINITY;
    const startB = startByBranchId.get(b.id) ?? Number.POSITIVE_INFINITY;
    return startA - startB || a.label.localeCompare(b.label) || a.id.localeCompare(b.id);
  });
  const branch = dayBranches[0];
  if (!branch) return null;
  const dayItems = items.filter((i) => onDay(i, day));
  const options = branch.options.map((option) => ({
    optionId: option.id,
    label: option.label,
    members: membersOf(dayItems.filter((i) => i.branchId === branch.id), branch, option.id),
  }));
  const startMin = startByBranchId.get(branch.id) ?? null;
  const selected =
    branch.selectedOptionId === null
      ? null
      : branch.options.find((o) => o.id === branch.selectedOptionId) ?? null;
  let reversible = false;
  let refusalReason: string | null = null;
  if (branch.selectedOptionId !== null) {
    if (daysBetween(day.date, now.dateISO) > 0) {
      refusalReason =
        "This branch's day has passed, so its resolution can no longer be swapped.";
    } else if (startMin === null) {
      reversible = true;
    } else {
      const nowRelativeMin = daysBetween(day.date, now.dateISO) * 1440 + now.min;
      if (nowRelativeMin < startMin) {
        reversible = true;
      } else {
        refusalReason =
          'This branch has already started (it begins at ' +
          minutesToLabel(startMin) +
          '), so its resolution can no longer be swapped.';
      }
    }
  }
  return {
    branchId: branch.id,
    dayId: day.id,
    label: branch.label,
    question: "Tomorrow's first decision is " + branch.label + '. Still good?',
    resolved: branch.selectedOptionId !== null,
    selectedOptionId: branch.selectedOptionId,
    selectedLabel: selected ? selected.label : null,
    options,
    branchStartMin: startMin,
    reversible,
    refusalReason,
    decision:
      branch.selectedOptionId === null ? branchDecisionFor(day, branch, items, branches) : null,
  };
}

/** Every unresolved branch on the day, in branch label order. */
export function unresolvedBranchDecisions(day: Day, items: Item[], branches: Branch[]): BranchDecision[] {
  return branches
    .filter((b) => b.dayId === day.id && b.tripId === day.tripId)
    .slice()
    .sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id))
    .map((b) => branchDecisionFor(day, b, items, branches))
    .filter((d): d is BranchDecision => d !== null);
}

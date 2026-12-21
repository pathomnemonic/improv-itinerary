// On-device replan engine, first slice: when a planned item is dropped
// or skipped on Today, propose the single best bench replacement that
// fits the gap, ranked by substitute link, suggest rank, condition
// match, duration fit, travel proximity, and importance. Pure: no DOM,
// no repo, no clock. The caller (app.ts renderToday) passes every
// input already computed for the day view.

import type { Day, Item } from './types';
import type { Pacing } from './leaveby';
import type { ReflowResult, ReflowUndo } from './reflow';
import type {
  ChangeReview,
  ChangeReviewEntry,
} from './change-review';
import { reflowDay } from './reflow';
import { normalizeProtectedSpans } from './derive';
import { durationWords, minutesToLabel } from './time';
import { closedOnDate } from './closed-days';

// ---------------------------------------------------------------------------
// Public interface
// ---------------------------------------------------------------------------

export interface ReplanInput {
  /** The item that was just dropped or skipped. */
  dropped: Item;
  /** The day the dropped item belongs to. */
  day: Day;
  /** The day's visible items (branch-filtered), INCLUDING the dropped
   *  item in its pre-drop state (status 'planned'). The engine needs
   *  the full pre-drop picture to compute the gap and the reflow. */
  dayItems: readonly Item[];
  /** The day's bench ideas eligible for replacement. */
  benchIdeas: readonly Item[];
  /** The gap the dropped item leaves, computed by the caller or by
   *  gapForDropped below. */
  gap: { startMin: number; endMin: number };
  /** The day's date (ISO), for suggest list lookup. */
  dayDate: string;
  /** Zone-correct now minute. */
  now: number;
  /** Weather forecast for the day, or null when unknown. */
  forecast: { rain: boolean } | null;
  /** Traveler pacing. */
  pacing: Pacing;
  /** Optional: travel minutes from the traveler's current position
   *  to a candidate idea. When absent, travel proximity is not ranked. */
  travelToMin?: (item: Item) => number | null;
}

export interface ReplanProposal {
  /** The bench idea selected as the replacement. */
  replacement: Item;
  /** Where the replacement is placed in the gap. */
  placedStart: number;
  placedEnd: number;
  /** The reflow result with the replacement placed and later items shifted. */
  reflowResult: ReflowResult;
  /** The undo that restores the pre-replan state. */
  undo: ReflowUndo;
  /** The change review for the traveler to accept or cancel. */
  review: ChangeReview;
}

// ---------------------------------------------------------------------------
// Gap computation
// ---------------------------------------------------------------------------

/** The gap a dropped item leaves: its time slot, from startMin to
 *  endMin (or startMin + durationMin, or startMin + 60 as fallback). */
export function gapForDropped(item: Item): { startMin: number; endMin: number } | null {
  if (item.startMin === null) return null;
  const start = item.startMin;
  const end = item.endMin ?? (item.durationMin !== null ? start + item.durationMin : start + 60);
  return { startMin: start, endMin: Math.max(end, start + 1) };
}

// ---------------------------------------------------------------------------
// The usable gap
// ---------------------------------------------------------------------------

/** The part of the gap that is still ahead of now. A traveler can drop an item
 *  that has already started, so the gap it leaves may begin in the past; a
 *  replacement is never placed there. The start rounds up to a tidy 5 minutes
 *  while it stays inside the gap. Null when none of the gap is left. */
export function usableGap(
  gap: { startMin: number; endMin: number },
  now: number,
): { startMin: number; endMin: number } | null {
  if (now <= gap.startMin) return gap;
  const start = Math.min(Math.ceil(now / 5) * 5, gap.endMin);
  if (start >= gap.endMin) return null;
  return { startMin: start, endMin: gap.endMin };
}

// ---------------------------------------------------------------------------
// Ranking
// ---------------------------------------------------------------------------

const IMPORTANCE_ORDER: Record<string, number> = { must: 0, want: 1, nice: 2 };

function importanceScore(item: Item): number {
  return IMPORTANCE_ORDER[item.importance ?? 'nice'] ?? 2;
}

function suggestRankForDate(item: Item, date: string): number | null {
  const entry = item.suggest?.find((s) => s.date === date);
  return entry ? entry.rank : null;
}

function isLinkedSubstitute(idea: Item, droppedId: string): boolean {
  return (idea.substituteForIds ?? []).includes(droppedId);
}

function conditionScore(item: Item, forecast: { rain: boolean } | null, pacing: Pacing): number {
  let score = 0;
  if (forecast?.rain && item.conditions?.weather === 'rain') score += 2;
  if (forecast?.rain && item.conditions?.weather === 'dry') score -= 2;
  if ((pacing === 'plenty') && item.conditions?.energy === 'low') score += 1;
  return score;
}

function durationOf(item: Item): number {
  return item.durationMin ?? 60;
}

interface RankedCandidate {
  item: Item;
  linked: boolean;
  suggestRank: number;        // lower is better; Infinity when no suggest
  conditionScore: number;     // higher is better
  travelMin: number | null;   // lower is better; null when unknown
  importanceScore: number;    // lower is better (0=must, 1=want, 2=nice)
}

function rankCandidates(
  ideas: readonly Item[],
  input: ReplanInput,
): RankedCandidate[] {
  const gapLength = input.gap.endMin - input.gap.startMin;
  const candidates: RankedCandidate[] = [];

  for (const idea of ideas) {
    // Duration filter: must fit in the gap.
    if (durationOf(idea) > gapLength) continue;
    // Never offer something its own notes say is shut on this day.
    if (closedOnDate(idea, input.dayDate)?.closed) continue;

    const linked = isLinkedSubstitute(idea, input.dropped.id);
    const rank = suggestRankForDate(idea, input.dayDate);
    const cond = conditionScore(idea, input.forecast, input.pacing);
    const travel = input.travelToMin ? input.travelToMin(idea) : null;

    candidates.push({
      item: idea,
      linked,
      suggestRank: rank ?? Infinity,
      conditionScore: cond,
      travelMin: travel,
      importanceScore: importanceScore(idea),
    });
  }

  // Sort by the design's priority order:
  // 1. Linked substitute first
  // 2. Suggest rank (lower wins)
  // 3. Condition score (higher wins)
  // 4. Travel proximity (lower wins; null sorts last)
  // 5. Importance (lower score = higher importance wins)
  // Exception, per the design's weather gate (section 5, gate 3):
  // when weather is active, condition match overrules suggest rank,
  // so under rain the condition comparison runs before the rank one.
  const weatherActive = input.forecast?.rain === true;
  candidates.sort((a, b) => {
    // 1. Linked substitutes first
    if (a.linked !== b.linked) return a.linked ? -1 : 1;

    if (weatherActive) {
      // 3 before 2: condition score (higher is better, so invert)
      if (a.conditionScore !== b.conditionScore) return b.conditionScore - a.conditionScore;
      if (a.suggestRank !== b.suggestRank) return a.suggestRank - b.suggestRank;
    } else {
      // 2. Suggest rank
      if (a.suggestRank !== b.suggestRank) return a.suggestRank - b.suggestRank;

      // 3. Condition score (higher is better, so invert)
      if (a.conditionScore !== b.conditionScore) return b.conditionScore - a.conditionScore;
    }

    // 4. Travel proximity (lower is better; null last)
    const aTravel = a.travelMin ?? Infinity;
    const bTravel = b.travelMin ?? Infinity;
    if (aTravel !== bTravel) return aTravel - bTravel;

    // 5. Importance
    return a.importanceScore - b.importanceScore;
  });

  return candidates;
}

// ---------------------------------------------------------------------------
// Protected gap check
// ---------------------------------------------------------------------------

function gapOverlapsProtected(
  gap: { startMin: number; endMin: number },
  day: Day,
): boolean {
  for (const span of normalizeProtectedSpans(day.protectedGaps)) {
    const gapEnd = Math.max(gap.endMin, gap.startMin + 1);
    const spanEnd = Math.max(span.endMin, span.startMin + 1);
    if (gap.startMin < spanEnd && span.startMin < gapEnd) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// The engine
// ---------------------------------------------------------------------------

/**
 * Propose the single best bench replacement for a dropped item.
 * Returns null when no candidate fits or the gap is protected.
 */
export function proposeReplacement(input: ReplanInput): ReplanProposal | null {
  // A gap that overlaps a protected span must not be filled.
  if (gapOverlapsProtected(input.gap, input.day)) return null;

  // Only the part of the gap that is still ahead of now can be filled.
  const usable = usableGap(input.gap, input.now);
  if (!usable) return null;
  input = { ...input, gap: usable };

  const ranked = rankCandidates(input.benchIdeas, input);
  if (ranked.length === 0) return null;

  const winner = ranked[0];
  const replacement = winner.item;
  const dur = durationOf(replacement);
  const placedStart = input.gap.startMin;
  const placedEnd = placedStart + dur;

  // Build the day as it will look after the replacement is placed:
  // the dropped item becomes 'dropped', the replacement becomes an
  // anchor at the gap's start, and everything else stays.
  const dayAfter = input.dayItems.map((it) => {
    if (it.id === input.dropped.id) return { ...it, status: 'dropped' as const };
    return it;
  });
  const placedItem: Item = {
    ...replacement,
    kind: 'anchor',
    startMin: placedStart,
    endMin: placedEnd,
    durationMin: dur,
    status: 'planned',
  };
  // Replace the bench idea with its placed version in the day items.
  const withReplacement = dayAfter.map((it) =>
    it.id === replacement.id ? placedItem : it,
  );
  // If the replacement was not already in dayItems, add it.
  if (!dayAfter.some((it) => it.id === replacement.id)) {
    withReplacement.push(placedItem);
  }

  // Reflow: later items shift to accommodate the placement.
  // The delay is 0 because the replacement fills the dropped item's
  // gap exactly; the reflow's job is to handle any knock-on from
  // the placement ending later than the dropped item did.
  const reflowResult = reflowDay(
    input.day,
    withReplacement,
    0,
    input.now,
    { branchSelections: undefined },
  );

  // Build undo entries: every item that changed from the pre-drop state.
  const origById = new Map(input.dayItems.map((i) => [i.id, i] as const));
  const undoEntries: ReflowUndo['entries'] = [];
  for (const after of reflowResult.items) {
    const orig = origById.get(after.id);
    if (!orig) {
      // The placed replacement had no original; undo removes it
      // by restoring it to bench state.
      undoEntries.push({
        itemId: after.id,
        startMin: replacement.startMin,
        endMin: replacement.endMin,
        status: replacement.status as 'planned',
        kind: replacement.kind,
        after: { startMin: after.startMin, endMin: after.endMin, status: after.status as 'planned' },
      });
      continue;
    }
    if (
      orig.startMin !== after.startMin ||
      orig.endMin !== after.endMin ||
      orig.status !== after.status
    ) {
      undoEntries.push({
        itemId: orig.id,
        startMin: orig.startMin,
        endMin: orig.endMin,
        status: orig.status,
        after: { startMin: after.startMin, endMin: after.endMin, status: after.status },
      });
    }
  }

  const undo: ReflowUndo = {
    dayId: input.day.id,
    delayMinutes: 0,
    entries: undoEntries,
    kind: 'reflow',
  };

  const review = buildReplanChangeReview({
    dropped: input.dropped,
    replacement,
    placedStart,
    placedEnd,
    reflowResult,
    dayItems: input.dayItems,
  });

  return {
    replacement,
    placedStart,
    placedEnd,
    reflowResult,
    undo,
    review,
  };
}

// ---------------------------------------------------------------------------
// Change review builder
// ---------------------------------------------------------------------------

export function buildReplanChangeReview(input: {
  dropped: Item;
  replacement: Item;
  placedStart: number;
  placedEnd: number;
  reflowResult: ReflowResult;
  dayItems: readonly Item[];
}): ChangeReview {
  const { dropped, replacement, placedStart, placedEnd, reflowResult } = input;

  const moves: ChangeReviewEntry[] = [
    {
      itemId: replacement.id,
      title: replacement.title,
      line:
        replacement.title +
        ' moves from the bench into ' +
        minutesToLabel(placedStart) +
        ' to ' +
        minutesToLabel(placedEnd) +
        '.',
    },
  ];

  // Any items the reflow shifted (beyond the replacement itself).
  for (const shift of reflowResult.shifts) {
    if (shift.itemId === replacement.id) continue;
    moves.push({
      itemId: shift.itemId,
      title: shift.title,
      line:
        shift.title +
        ' moves from ' +
        minutesToLabel(shift.fromStartMin) +
        ' to ' +
        minutesToLabel(shift.toStartMin) +
        '.',
    });
  }

  const removals: ChangeReviewEntry[] = [
    {
      itemId: dropped.id,
      title: dropped.title,
      line: dropped.title + " leaves today's plan.",
      reason: 'You dropped this stop. ' + replacement.title + ' takes its place.',
    },
  ];

  // Any bench items the reflow dropped.
  for (const drop of reflowResult.drops) {
    if (drop.itemId === dropped.id) continue;
    removals.push({
      itemId: drop.itemId,
      title: drop.title,
      line: drop.title + " leaves today's plan.",
      reason: drop.reason,
    });
  }

  const staysPut: ChangeReviewEntry[] = reflowResult.squeezes.map((sq) => ({
    itemId: sq.itemId,
    title: sq.title,
    line: sq.message,
  }));

  const window =
    dropped.startMin !== null
      ? minutesToLabel(dropped.startMin) +
        (dropped.endMin !== null ? ' to ' + minutesToLabel(dropped.endMin) : '')
      : '';

  const summaryLine =
    dropped.title +
    ' is dropped.' +
    ' ' +
    replacement.title +
    ' takes its place' +
    (window ? ' at ' + window : '') +
    '.' +
    (moves.length > 1
      ? ' ' +
        (moves.length - 1) +
        ' other ' +
        (moves.length - 1 === 1 ? 'stop moves' : 'stops move') +
        ' later.'
      : '') +
    (removals.length > 1
      ? ' ' +
        (removals.length - 1) +
        ' other ' +
        (removals.length - 1 === 1 ? 'item leaves' : 'items leave') +
        ' the plan.'
      : '');

  return {
    kind: 'replan' as ChangeReview['kind'],
    proposedStateLine:
      'Proposal only: nothing has changed yet. Your plan stays exactly as it is until you apply this.',
    appliedStateLine: 'Applied. Undo takes it back exactly.',
    summaryLine,
    moves,
    removals,
    staysPut,
    notes: [],
    changedItemId: replacement.id,
  };
}

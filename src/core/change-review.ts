// Change review: the legible shape every schedule change proposal
// in the app is presented in (UI phase 2, panel finding 1: both
// GenAI models converged on the old previews being pale, long, and
// ambiguous about what is proposed versus already applied).
//
// One structured review for all three change surfaces:
//   * the stay longer consequence preview (reflowDay over one item),
//   * the disruption preview (core/disruption.ts DisruptionPlan),
//   * the went wrong recovery sequence in Now mode (which lands on
//     core/recovery-sequence.ts in the booking's expansion).
//
// The shape, in render order:
//   1. an explicit state line: a proposal is NOT applied yet; an
//      applied change says so and names its undo,
//   2. a one line summary: what moves and what leaves the plan,
//      as counts plus the key names, never a wall of lines,
//   3. moves and removals in separate groups, removals carrying
//      the reason each item leaves the plan,
//   4. a stays put group for items that cannot move (squeezes) or
//      deliberately stay on the record (a missed booking),
//   5. notes for the rest (squeeze detail lives in the stays put
//      lines themselves; impossible later anchors land here).
//
// This module is presentation data only. It reads the results the
// existing engines already computed (ReflowResult, DisruptionPlan,
// RecoverySequence) and changes no semantics: applying, undo, and
// the engines' own plain English output are untouched.
// Purity: inputs are never mutated, nothing reads the clock.
import type { Item } from './types';
import type { DayStop, RouteOptimization } from './day-map';
import type { ReflowResult } from './reflow';
import type { DisruptionPlan } from './disruption';
import type { RecoverySequence } from './recovery-sequence';
import type { WeatherSwapProposal } from './weather-swap';
import { durationWords, minutesToLabel } from './time';

export type ChangeReviewKind =
  | 'stay-longer'
  | 'disruption-delay'
  | 'disruption-cancel'
  | 'disruption-missed'
  | 'recovery'
  | 'weather-swap'
  | 'calendar-sync'
  | 'route-optimization'
  | 'replan';

export interface ChangeReviewEntry {
  itemId: string | null;
  title: string;
  /** The full line for this entry, names and times included. */
  line: string;
  /** Removals only: why this item leaves the plan. */
  reason?: string;
}

export interface ChangeReviewBeforeAfterRow {
  /** What the row measures, in the review's own words. */
  label: string;
  /** The value before the change. */
  before: string;
  /** The value the change leaves. */
  after: string;
  /**
   * True when the before and after values are durations rather than
   * clock times. A duration change is rendered with an arrow (→),
   * never with "to", because clock ranges on the same card use "to"
   * and a duration written with "to" reads as a range (iteration 14).
   */
  isDuration?: boolean;
}

export interface ChangeReview {
  kind: ChangeReviewKind;
  /** Opens the review before anything is applied. */
  proposedStateLine: string;
  /** Opens the review in its applied state; names the undo. */
  appliedStateLine: string;
  /** One line: what moves, what leaves, counts and key names. */
  summaryLine: string;
  moves: ChangeReviewEntry[];
  removals: ChangeReviewEntry[];
  staysPut: ChangeReviewEntry[];
  notes: string[];
  /**
   * Stay longer, simple case only: the compact before and after
   * strip (the stayed item's end, and the unscheduled span behind it),
   * rendered as quiet rows under the summary. Absent wherever
   * the case is not simple, so the strip never pretends a
   * consequence the summary and the groups carry instead.
   */
  beforeAfter?: ChangeReviewBeforeAfterRow[];
  /**
   * What caused the change, as its own line (iteration 11,
   * leg A): for a traveler's own action, the action; for an
   * automatic change, the fact the deciding engine recorded.
   * Set only where a cause is actually recorded: a builder
   * whose summary head already IS the cause statement (a delay,
   * a miss, a weather swap's forecast clause) sets none, and no
   * builder invents one. Absent rather than fabricated.
   */
  triggerLine?: string;
  /**
   * The day's Fixed items the change was checked against and
   * left standing, named as one line (iteration 11, leg A):
   * the evidence under the summary's "nothing else moves"
   * sentence. Absent where the change protected nothing (an
   * empty day, or every Fixed item moved, left, or was the
   * change itself), so the line never renders empty.
   */
  protectedLine?: string;
  /**
   * The one item the change touched (iteration 11, leg A): the
   * recap's link target on the day's timeline. Null or absent
   * where the change touched no single item (a recovery moves
   * nothing on the plan).
   */
  changedItemId?: string | null;
}

export const CHANGE_REVIEW_PROPOSED_LINE =
  'Proposal only: nothing has changed yet. Your plan stays exactly as it is until you apply this.';

export const CHANGE_REVIEW_APPLIED_LINE =
  'Applied. Undo takes it back exactly.';

export const RECOVERY_REVIEW_PROPOSED_LINE =
  'Recovery plan: nothing has been changed, moved, or booked yet. These are steps to work through; your plan stays as it is.';

function namesClause(entries: ChangeReviewEntry[]): string {
  return entries.map((e) => e.title).join(', ');
}

function movesClause(moves: ChangeReviewEntry[], emptyText = 'Nothing moves'): string {
  if (moves.length === 0) return emptyText;
  return (
    moves.length +
    (moves.length === 1 ? ' stop moves' : ' stops move') +
    ' later: ' +
    namesClause(moves)
  );
}

function removalsClause(removals: ChangeReviewEntry[]): string {
  if (removals.length === 0) return 'nothing leaves the plan';
  return (
    removals.length +
    (removals.length === 1 ? ' leaves' : ' leave') +
    ' the plan: ' +
    namesClause(removals)
  );
}

function joinSummary(parts: string[]): string {
  return parts.filter((p) => p !== '').join(' ');
}

/** The next fixed point on the day after a moment: the earliest
 *  timed booking, which never moves. Ideas that fall away are
 *  explained against it when one exists. */
function nextFixedPoint(items: Item[], afterMin: number): Item | null {
  const fixed = items
    .filter((i) => i.kind === 'booking' && i.startMin !== null && i.startMin >= afterMin)
    .sort((a, b) => (a.startMin as number) - (b.startMin as number) || a.sortOrder - b.sortOrder);
  return fixed[0] ?? null;
}

function benchRemovalReason(items: Item[], afterMin: number): string {
  const fixed = nextFixedPoint(items, afterMin);
  const base =
    'Ideas fall away first when the day runs late, so bookings and timed stops keep their places.';
  if (fixed && fixed.startMin !== null) {
    return (
      base +
      ' The next fixed point is ' +
      fixed.title +
      ' at ' +
      minutesToLabel(fixed.startMin) +
      '.'
    );
  }
  return base;
}

function movesFrom(result: ReflowResult, excludeItemId?: string): ChangeReviewEntry[] {
  return result.shifts
    .filter((sh) => sh.itemId !== excludeItemId)
    .map((sh) => ({
      itemId: sh.itemId,
      title: sh.title,
      line:
        sh.title +
        ' moves from ' +
        minutesToLabel(sh.fromStartMin) +
        ' to ' +
        minutesToLabel(sh.toStartMin) +
        '.',
    }));
}

function staysPutFrom(result: ReflowResult): ChangeReviewEntry[] {
  return result.squeezes.map((sq) => ({
    itemId: sq.itemId,
    title: sq.title,
    line: sq.message,
  }));
}

function removalsFrom(
  result: ReflowResult,
  items: Item[],
  afterMin: number,
): ChangeReviewEntry[] {
  return result.drops.map((d) => ({
    itemId: d.itemId,
    title: d.title,
    line: d.title + " leaves today's plan.",
    // The reason the engine recorded at drop time, from the test
    // that actually judged the item. The generic bench wording is
    // only a fallback for drops built outside reflowDay, which
    // carry no recorded reason; it states the bench policy and
    // names the next fixed point as context, and claims no fit
    // judgment that no code made.
    reason: d.reason ?? benchRemovalReason(items, afterMin),
  }));
}

/**
 * Reasons shared word for word by two or more removals are stated
 * once, in the summary, instead of repeating the same paragraph
 * under every name. The affected entries lose their per entry
 * reason; a reason carried by a single removal stays on its entry.
 */
function hoistSharedReasons(removals: ChangeReviewEntry[]): {
  removals: ChangeReviewEntry[];
  shared: string[];
} {
  const counts = new Map<string, number>();
  for (const r of removals) {
    if (r.reason) counts.set(r.reason, (counts.get(r.reason) ?? 0) + 1);
  }
  const shared: string[] = [];
  const out = removals.map((r) => {
    if (r.reason && (counts.get(r.reason) ?? 0) > 1) {
      if (!shared.includes(r.reason)) shared.push(r.reason);
      const { reason: _reason, ...rest } = r;
      return rest;
    }
    return r;
  });
  return { removals: out, shared };
}

/**
 * The protected commitments line (iteration 11, leg A): the
 * day's Fixed set the reflow consulted, named where the change
 * left its members standing. Fixed here is the day views' own
 * set: a timed anchor or booking (a bench idea wears the Idea
 * tag, never the Fixed badge). A member counts as protected
 * only when this change left it exactly where it was: not the
 * changed item itself, not shifted by the reflow, not dropped,
 * and not squeezed (a squeezed stop is already named, with its
 * explanation, in the stays put group). Members are named in
 * the day's own order, by start then plan order. Undefined
 * when nothing was protected, so the line never renders empty.
 */
function protectedCommitmentsLine(input: {
  items: Item[];
  result: ReflowResult;
  excludeItemIds: ReadonlySet<string>;
}): string | undefined {
  const { items, result, excludeItemIds } = input;
  const moved = new Set(result.shifts.map((s) => s.itemId));
  const dropped = new Set(result.drops.map((d) => d.itemId));
  const squeezed = new Set(result.squeezes.map((s) => s.itemId));
  const standing = items
    .filter(
      (i) =>
        (i.kind === 'booking' || i.kind === 'anchor') &&
        i.startMin !== null &&
        i.status !== 'dropped',
    )
    .filter(
      (i) =>
        !excludeItemIds.has(i.id) &&
        !moved.has(i.id) &&
        !dropped.has(i.id) &&
        !squeezed.has(i.id),
    )
    .sort(
      (a, b) =>
        (a.startMin as number) - (b.startMin as number) || a.sortOrder - b.sortOrder,
    );
  if (standing.length === 0) return undefined;
  const names = standing.map((i) => i.title);
  const list =
    names.length === 1
      ? names[0]
      : names.length === 2
        ? names[0] + ' and ' + names[1]
        : names.slice(0, -1).join(', ') + ', and ' + names[names.length - 1];
  return list + (names.length === 1 ? ' stays' : ' stay') + ' as planned.';
}

// --- Stay longer ------------------------------------------------------------

/** One stop's span on the day's stop sequence, for the unscheduled span
 *  arithmetic below: timed stops in time order, fork members with
 *  at least two timed members seated as the one slot the day
 *  views draw, a stop with no stated end drawn to its duration
 *  or to half an hour. This mirrors the entry arithmetic of the
 *  Journey track's layout, so the span the review names is the
 *  span the day itself shows. */
interface StopSpan {
  startMin: number;
  endMin: number;
  sortOrder: number;
  memberIds: string[];
}

function drawnEndOf(item: Item): number {
  const start = item.startMin ?? 0;
  if (item.endMin !== null) return item.endMin;
  if (item.durationMin !== null) return start + item.durationMin;
  return start + 30;
}

function stopSpansOf(items: Item[]): StopSpan[] {
  const spans: StopSpan[] = [];
  const grouped = new Set<string>();
  for (const item of items) {
    if (item.startMin === null || item.status === 'dropped') continue;
    if (item.branchId && item.branchOptionId) {
      if (grouped.has(item.branchId)) continue;
      const members = items.filter(
        (m) =>
          m.branchId === item.branchId &&
          m.branchOptionId &&
          m.startMin !== null &&
          m.status !== 'dropped',
      );
      if (members.length > 1) {
        grouped.add(item.branchId);
        spans.push({
          startMin: Math.min(...members.map((m) => m.startMin as number)),
          endMin: Math.max(...members.map((m) => drawnEndOf(m))),
          sortOrder: item.sortOrder,
          memberIds: members.map((m) => m.id),
        });
        continue;
      }
    }
    spans.push({
      startMin: item.startMin,
      endMin: drawnEndOf(item),
      sortOrder: item.sortOrder,
      memberIds: [item.id],
    });
  }
  return spans.sort((a, b) => a.startMin - b.startMin || a.sortOrder - b.sortOrder);
}

/**
 * The unscheduled minutes immediately after a stop: the span between
 * the running end of the stop sequence up to and including that
 * stop (a longer earlier stop that overruns it bounds the span,
 * never the stop's own end alone) and the next stop's start.
 * Null when nothing follows the stop (trailing unscheduled time is
 * unbounded, and a span nobody bounded proves nothing) or when
 * the next stop starts inside the sequence's running end (an
 * overlap: no clean span begins at the stop's end). Zero when
 * the next stop starts exactly where the sequence's running end
 * falls: the span is fully spoken for.
 */
function openSpanAfterItem(items: Item[], targetId: string): number | null {
  const spans = stopSpansOf(items);
  const idx = spans.findIndex((s) => s.memberIds.includes(targetId));
  if (idx < 0) return null;
  let cursor = Number.NEGATIVE_INFINITY;
  for (let i = 0; i <= idx; i++) cursor = Math.max(cursor, spans[i].endMin);
  const next = spans[idx + 1];
  if (!next) return null;
  if (next.startMin < cursor) return null;
  return next.startMin - cursor;
}

export function buildStayChangeReview(input: {
  item: Item;
  extMin: number;
  newEndMin: number;
  result: ReflowResult;
  items: Item[];
}): ChangeReview {
  const { item, extMin, newEndMin, result, items } = input;
  const moves = movesFrom(result, item.id);
  const afterMin = item.endMin ?? item.startMin ?? 0;
  const { removals, shared: sharedReasons } = hoistSharedReasons(
    removalsFrom(result, items, afterMin),
  );
  // The stayed item itself is the change, not a stays put entry:
  // the reflow may report it squeezed, but staying longer keeps
  // its start and extends its end regardless.
  const staysPut = staysPutFrom(result).filter((s) => s.itemId !== item.id);
  // But that squeeze is a real collision the traveler must see:
  // the reflow refused to shift the stayed item because its shifted
  // window would hit a fixed point, and the applied stay extends
  // its end into exactly that fixed point. Surface it in the stays
  // put group, naming the fixed point that stays and the overlap,
  // and name it again in the summary. Filtering it out entirely
  // (the old behavior) applied the overlap with no warning anywhere.
  const ownSqueeze = result.squeezes.find((sq) => sq.itemId === item.id);
  if (ownSqueeze) {
    const hit = ownSqueeze.collision;
    staysPut.push({
      itemId: hit.itemId.startsWith('protected_') ? null : hit.itemId,
      title: hit.title,
      line:
        hit.title +
        ' stays at ' +
        minutesToLabel(hit.startMin) +
        ', so staying longer runs ' +
        item.title +
        ' into it: ' +
        item.title +
        ' would end at ' +
        minutesToLabel(newEndMin) +
        ', after ' +
        hit.title +
        ' begins.',
    });
  }
  // Where the extension's time comes from (iteration 10, leg A).
  // Unscheduled time is not a stored item; it is the free span between
  // one stop's end and the next stop's start, the span the day
  // views draw as a gap. When nothing moves and nothing leaves,
  // that span after the stayed item is what absorbs the
  // extension: the next stop keeps its start, so the span
  // shrinks by exactly the extension. Name it in the before and
  // after strip, but only where the day's own stop sequence
  // proves it: the span is read before and after from the same
  // entry arithmetic the Journey track lays out, on the day as
  // it was and on the day as this result leaves it (the applied
  // list the caller builds from the same result: the stayed
  // item's start kept, its end extended). A span that does not
  // shrink by exactly the extension, an overlap, or no following
  // stop at all proves nothing, and then nothing is claimed.
  //
  // Iteration 15, receipt tightening finish (scope item 2c): the
  // unscheduled time fact is stated once per receipt. The strip
  // bullet is the natural surviving site (relabeled per scope
  // item 1 to the unscheduled vocabulary). The summary clause
  // that restated the same fact ("The unscheduled time after ...
  // gives the ...") is removed; every other fact in the summary
  // stays. The strip still carries the fact in full.
  const simpleOutcome = moves.length === 0 && removals.length === 0;
  let absorbed: { beforeMin: number; afterMin: number } | null = null;
  if (simpleOutcome && item.endMin !== null) {
    const appliedItems = result.items.map((ri) =>
      ri.id === item.id ? { ...ri, startMin: item.startMin, endMin: newEndMin } : ri,
    );
    const beforeMin = openSpanAfterItem(items, item.id);
    const afterMin = openSpanAfterItem(appliedItems, item.id);
    if (
      beforeMin !== null &&
      afterMin !== null &&
      beforeMin >= extMin &&
      afterMin === beforeMin - extMin
    ) {
      absorbed = { beforeMin, afterMin };
    }
  }
  // The strip serves the simple case entire: no moves, no
  // removals, and no squeeze anywhere, so its two rows never sit
  // beside a consequence they leave out. Where a squeeze stands,
  // the groups carry the rest, as they do today.
  // Iteration 15 vocabulary (scope item 1): the strip label
  // "Open time after it" becomes "Unscheduled time after it",
  // matching the settled vocabulary from departure-horizon.ts.
  // Iteration 14: duration rows use → instead of "to".
  const beforeAfter: ChangeReviewBeforeAfterRow[] | undefined =
    absorbed !== null && staysPut.length === 0 && item.endMin !== null
      ? [
          {
            label: item.title + ' ends',
            before: minutesToLabel(item.endMin),
            after: minutesToLabel(newEndMin),
          },
          {
            label: 'Unscheduled time after it',
            before: durationWords(absorbed.beforeMin),
            after: durationWords(absorbed.afterMin),
            isDuration: true,
          },
        ]
      : undefined;
  const head =
    'Stay longer at ' +
    item.title +
    ': +' +
    durationWords(extMin) +
    ', now ends ' +
    minutesToLabel(newEndMin) +
    (item.endMin !== null ? ' instead of ' + minutesToLabel(item.endMin) : '') +
    '.';
  const summaryLine = joinSummary([
    head,
    moves.length === 0 && removals.length === 0
      ? 'Nothing else moves and nothing leaves the plan.'
      : movesClause(moves, 'No other stop changes its time') + '; ' + removalsClause(removals) + '.',
    ...sharedReasons,
    staysPut.length > 0
      ? staysPut.length + (staysPut.length === 1 ? ' stop stays' : ' stops stay') + ' put (see below).'
      : '',
    ownSqueeze
      ? 'Warning: this stay runs into ' + ownSqueeze.collision.title + ' (see below).'
      : '',
  ]);
  return {
    kind: 'stay-longer',
    proposedStateLine: CHANGE_REVIEW_PROPOSED_LINE,
    appliedStateLine: CHANGE_REVIEW_APPLIED_LINE,
    summaryLine,
    moves,
    removals,
    staysPut,
    notes: [],
    beforeAfter,
    // The traveler's own tap on an extension chip is the cause,
    // recorded by the caller building this review at all.
    triggerLine: 'You asked to stay longer.',
    protectedLine: protectedCommitmentsLine({
      items,
      result,
      excludeItemIds: new Set([item.id]),
    }),
    changedItemId: item.id,
  };
}

// --- Disruption -------------------------------------------------------------

export function buildDisruptionChangeReview(input: {
  plan: DisruptionPlan;
  target: Item;
  items: Item[];
}): ChangeReview {
  const { plan, target, items } = input;
  const result = plan.result;
  const moves = movesFrom(result);
  const staysPut = staysPutFrom(result);
  const afterMin = target.startMin ?? 0;
  const notes: string[] = [];
  let head = '';
  let removals: ChangeReviewEntry[];

  if (plan.kind === 'cancel') {
    head = target.title + ' is cancelled.';
    removals = plan.droppedItemIds.map((id) => {
      const window =
        target.startMin !== null && target.endMin !== null && target.endMin > target.startMin
          ? ' The time it held, ' +
            minutesToLabel(target.startMin) +
            ' to ' +
            minutesToLabel(target.endMin) +
            ', is open again.'
          : '';
      return {
        itemId: id,
        title: target.title,
        line: target.title + " leaves today's plan.",
        reason: 'You cancelled this booking, so it leaves the plan.' + window,
      };
    });
    // Freed time refill offers are proposals the traveler acts on
    // after applying, so they belong in notes, not moves or removals.
    if (plan.refillOffers && plan.refillOffers.length > 0) {
      for (const offer of plan.refillOffers) {
        notes.push(
          'Open time idea: ' +
            offer.title +
            ' fits ' +
            minutesToLabel(offer.startMin) +
            ' to ' +
            minutesToLabel(offer.endMin) +
            '.',
        );
      }
    }
  } else {
    removals = removalsFrom(result, items, afterMin);
    if (plan.kind === 'delay') {
      const delay = Math.round(result.delayMinutes);
      head =
        delay > 0
          ? target.title + ' is running ' + delay + ' minutes late.'
          : 'No delay to apply to ' + target.title + '.';
    } else {
      head = 'You missed ' + target.title + '.';
      // The missed booking itself deliberately stays on the record.
      if (target.startMin !== null) {
        staysPut.unshift({
          itemId: target.id,
          title: target.title,
          line:
            target.title +
            ' stays on the plan at ' +
            minutesToLabel(target.startMin) +
            ' for the record.',
        });
      }
      // The impossible later anchor lines the disruption core
      // already wrote, carried as notes rather than re derived.
      for (const line of plan.plainEnglish) {
        if (line.includes('looks impossible now')) notes.push(line);
      }
    }
  }

  const hoisted = hoistSharedReasons(removals);
  removals = hoisted.removals;
  const summaryLine = joinSummary([
    head,
    moves.length === 0 && removals.length === 0
      ? plan.kind === 'cancel'
        ? ''
        : 'Nothing else moves and nothing leaves the plan.'
      : (moves.length > 0 ? movesClause(moves) + '; ' : 'No other stop changes its time; ') +
        removalsClause(removals) +
        '.',
    ...hoisted.shared,
  ]);
  return {
    kind: ('disruption-' + plan.kind) as ChangeReviewKind,
    proposedStateLine: CHANGE_REVIEW_PROPOSED_LINE,
    appliedStateLine: CHANGE_REVIEW_APPLIED_LINE,
    summaryLine,
    moves,
    removals,
    staysPut,
    notes,
    // A cancellation's cause is the traveler's own action, and
    // the core already records it in those words (the removal's
    // reason above). A delay's and a miss's cause is their
    // summary head itself, stated from the plan's own record,
    // so neither repeats it as a separate line.
    triggerLine:
      plan.kind === 'cancel' ? 'You cancelled ' + target.title + '.' : undefined,
    protectedLine: protectedCommitmentsLine({
      items,
      result,
      excludeItemIds: new Set([target.id]),
    }),
    changedItemId: target.id,
  };
}

// --- Weather swap -------------------------------------------------------------

export function buildWeatherSwapReview(input: {
  proposal: WeatherSwapProposal;
}): ChangeReview {
  const { proposal } = input;
  const window = minutesToLabel(proposal.startMin) + ' to ' + minutesToLabel(proposal.endMin);
  const summaryLine =
    proposal.forecastLabel +
    ' is forecast: swap ' +
    proposal.outdoorTitle +
    ' for ' +
    proposal.alternativeTitle +
    ', ' +
    window +
    '.';
  return {
    kind: 'weather-swap',
    proposedStateLine: CHANGE_REVIEW_PROPOSED_LINE,
    appliedStateLine: CHANGE_REVIEW_APPLIED_LINE,
    summaryLine,
    moves: [
      {
        itemId: proposal.alternativeItemId,
        title: proposal.alternativeTitle,
        line:
          proposal.alternativeTitle +
          ' moves from the bench into ' +
          window +
          ', the time ' +
          proposal.outdoorTitle +
          ' held.',
      },
    ],
    removals: [
      {
        itemId: proposal.outdoorItemId,
        title: proposal.outdoorTitle,
        line: proposal.outdoorTitle + " leaves today's plan and goes back to the bench.",
        reason:
          proposal.forecastLabel +
          ' is forecast and this is an outdoor plan. It stays on the bench for a drier day.',
      },
    ],
    staysPut: [],
    // The proposal's own line lives here, as a note: the summary
    // above already names the forecast and the swap, so the line is
    // stated once, in full, and nowhere else.
    notes: [proposal.line],
    // No trigger line: the summary's head already states the
    // cause (the forecast) from the proposal's own record. The
    // item the swap puts on the day is the recap's link target.
    changedItemId: proposal.alternativeItemId,
  };
}

// --- Recovery sequence (went wrong) ------------------------------------------

export function buildRecoveryChangeReview(input: {
  sequence: RecoverySequence;
  bookingTitle: string;
}): ChangeReview {
  const { sequence, bookingTitle } = input;
  // A recovery sequence moves nothing on the plan: the go and
  // fallback steps are instructions to work through, not applied
  // moves, and nothing removes anything from the plan either: the
  // booking stays on it for the record, and the fallback is a step
  // to take, not an applied swap. So moves stays empty, honestly:
  // the steps themselves render once, as the numbered list right
  // below this review in the expansion, and the summary does not
  // repeat the first step either. Listing the steps here under a
  // moves heading contradicted the summary's own "Nothing moves"
  // and rendered the same instructions three times.
  const summaryLine = joinSummary([
    sequence.steps.length +
      (sequence.steps.length === 1 ? ' recovery step' : ' recovery steps') +
      ' for ' +
      bookingTitle +
      '.',
    'State: ' + sequence.stateLabel.toLowerCase() + '.',
    'Nothing moves and nothing leaves the plan: ' +
      bookingTitle +
      ' stays on the plan for the record.',
  ]);
  return {
    kind: 'recovery',
    proposedStateLine: RECOVERY_REVIEW_PROPOSED_LINE,
    appliedStateLine: RECOVERY_REVIEW_PROPOSED_LINE,
    summaryLine,
    moves: [],
    removals: [],
    staysPut: [
      {
        itemId: sequence.bookingId,
        title: bookingTitle,
        line: bookingTitle + ' stays on the plan for the record; the recovery changes nothing on it.',
      },
    ],
    notes: [],
  };
}

// --- Calendar sync -----------------------------------------------------------

/**
 * The change review for one calendar feed sync (services/calendar-sync.ts):
 * what the feed added, changed, and removed since the last sync, for one
 * trip. The caller formats each entry's line (dates and times are the
 * caller's vocabulary); this builder only groups and counts, in the same
 * shape every other proposal uses: additions and changes under moves,
 * removals under removals with their reason stated. Nothing here decides
 * or writes: accepting the review is the sync service's apply, exactly
 * like a disruption review is the disruption applier's.
 */
export function buildCalendarSyncChangeReview(input: {
  feedLabel: string;
  added: ChangeReviewEntry[];
  changed: ChangeReviewEntry[];
  removed: ChangeReviewEntry[];
}): ChangeReview {
  const moves = [...input.added, ...input.changed];
  const removals = input.removed.map((e) => ({
    ...e,
    reason: e.reason ?? 'It is no longer in the calendar feed.',
  }));
  const parts: string[] = [];
  if (input.added.length > 0) {
    parts.push(
      input.added.length + (input.added.length === 1 ? ' new event' : ' new events'),
    );
  }
  if (input.changed.length > 0) {
    parts.push(
      input.changed.length + (input.changed.length === 1 ? ' changed event' : ' changed events'),
    );
  }
  if (input.removed.length > 0) {
    parts.push(
      input.removed.length + (input.removed.length === 1 ? ' removed event' : ' removed events'),
    );
  }
  return {
    kind: 'calendar-sync',
    proposedStateLine: CHANGE_REVIEW_PROPOSED_LINE,
    appliedStateLine: CHANGE_REVIEW_APPLIED_LINE,
    summaryLine:
      'Calendar sync from ' + input.feedLabel + ': ' + parts.join(', ') + '.',
    moves,
    removals,
    staysPut: [],
    notes: [],
    triggerLine:
      'The calendar feed "' + input.feedLabel + '" changed since the last sync.',
  };
}

// --- Route optimization ------------------------------------------------------

/**
 * The change review for one route optimization proposal
 * (core/day-map.ts optimizeDayOrder): the day's movable stops
 * trade time slots so the day travels less, while every Fixed
 * block keeps its slot and its start time. Moves carry the slot
 * change in clock words; Fixed blocks land in stays put, named as
 * the protected evidence. Travel totals appear only when the
 * ordering cost was routed durations (the OSRM table): when the
 * order was computed from straight line distance, the review says
 * the order shortens the day's travel and states no numbers, the
 * same honesty rule the travel time provider follows (a straight
 * line is never dressed up as a travel time).
 */
export function buildRouteOptimizationChangeReview(input: {
  dayLabel: string;
  stops: readonly DayStop[];
  optimization: RouteOptimization;
}): ChangeReview {
  const { optimization } = input;
  const moves: ChangeReviewEntry[] = optimization.changes.map((change) => ({
    itemId: change.item.id,
    title: change.item.title,
    line:
      change.item.title +
      ' moves from ' +
      minutesToLabel(change.fromStartMin) +
      ' to ' +
      minutesToLabel(change.toStartMin) +
      '.',
  }));
  const fixedStops = input.stops.filter((s) => s.fixed);
  const staysPut: ChangeReviewEntry[] = fixedStops.map((stop) => ({
    itemId: stop.item.id,
    title: stop.item.title,
    line:
      stop.item.title +
      ' stays at ' +
      minutesToLabel(stop.item.startMin as number) +
      ' (Fixed).',
  }));
  const parts: string[] = [
    'Route order for ' + input.dayLabel + ':',
    moves.length + (moves.length === 1 ? ' stop changes' : ' stops change') + ' places.',
  ];
  let beforeAfter: ChangeReviewBeforeAfterRow[] | undefined;
  if (optimization.costsAreDurations) {
    const beforeMin = Math.round(optimization.beforeCost / 60);
    const afterMin = Math.round(optimization.afterCost / 60);
    parts.push(
      'Travel between stops drops from ' +
        durationWords(beforeMin) +
        ' to ' +
        durationWords(afterMin) +
        '.',
    );
    beforeAfter = [
      {
        label: 'Travel between stops',
        before: durationWords(beforeMin),
        after: durationWords(afterMin),
        isDuration: true,
      },
    ];
  } else {
    parts.push("The new order shortens the day's travel between stops.");
  }
  if (fixedStops.length > 0) {
    parts.push('Nothing Fixed moves.');
  }
  return {
    kind: 'route-optimization',
    proposedStateLine: CHANGE_REVIEW_PROPOSED_LINE,
    appliedStateLine: CHANGE_REVIEW_APPLIED_LINE,
    summaryLine: parts.join(' '),
    moves,
    removals: [],
    staysPut,
    notes: [],
    ...(beforeAfter ? { beforeAfter } : {}),
    triggerLine: 'You asked for the route order that travels least.',
    ...(fixedStops.length > 0
      ? {
          protectedLine:
            'Checked against the day\u2019s Fixed stops: ' +
            fixedStops.map((s) => s.item.title).join(', ') +
            '.',
        }
      : {}),
  };
}

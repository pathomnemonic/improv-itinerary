import type { Day, Item } from './types';
import { minutesToLabel, minutesToLabelRelative } from './time';
import { allInLeaveByMin, type Pacing } from './leaveby';

// Derived day logic. For planning, a day's shape comes only from timed
// anchors and bookings: bench items never set the shape of a day, they
// fill its gaps (deriveDayTimes). Display surfaces use deriveDaySpan
// instead, which counts every timed item actually on the day.

export interface DayTimes {
  startMin: number | null;
  endMin: number | null;
}

export function isTimed(item: Item): boolean {
  return item.startMin !== null && Number.isFinite(item.startMin) && item.status !== 'dropped';
}

// Items that count toward the derived shape of the day, in time order.
// Pass branchFiltered items when a decision branch selection should apply.
export function timedItems(items: Item[]): Item[] {
  return items
    .filter((i) => i.kind !== 'bench' && isTimed(i))
    .sort((a, b) => (a.startMin ?? 0) - (b.startMin ?? 0) || a.sortOrder - b.sortOrder);
}

export function deriveDayTimes(items: Item[]): DayTimes {
  const timed = timedItems(items);
  if (timed.length === 0) return { startMin: null, endMin: null };
  const startMin = Math.min(...timed.map((i) => i.startMin ?? 0));
  const endMin = Math.max(...timed.map((i) => {
    const e = i.endMin;
    return (e !== null && e !== undefined && Number.isFinite(e)) ? e : (i.startMin ?? 0);
  }));
  return { startMin, endMin };
}

// The span of the day as it is actually drawn and lived, for display
// surfaces (the journey hero, the Today day times line). Every timed
// item on the day counts, whatever its kind: a bench Idea that has been
// placed and given a time is a real stop on the day (the journey draws
// it, the progress fill runs on it, the traveler can be standing in it),
// so a display that starts the day at the first anchor while a timed
// bench stop sits an hour earlier contradicts the day on the same
// screen (launch capture, frame 2: hero said 10:30 AM, first stop card
// said 9:00 AM). This is a display derivation only. Planning logic
// keeps using deriveDayTimes, where bench items fill gaps and never
// set the shape of the day.
export function deriveDaySpan(items: Item[]): DayTimes {
  const timed = items.filter(isTimed);
  if (timed.length === 0) return { startMin: null, endMin: null };
  const startMin = Math.min(...timed.map((i) => i.startMin ?? 0));
  const endMin = Math.max(...timed.map((i) => {
    const e = i.endMin;
    return (e !== null && e !== undefined && Number.isFinite(e)) ? e : (i.startMin ?? 0);
  }));
  return { startMin, endMin };
}

export function dayTimesLabel(items: Item[]): string {
  // The label is a display surface (the Plan day card, the rollup's
  // longest day label), so it reads the display span, deriveDaySpan:
  // a timed bench stop placed on the day counts toward the day's
  // span here exactly as it does in the journey header. It once read
  // deriveDayTimes instead, and the Plan card started the day at the
  // first anchor while the journey on the same screen started it at
  // the earlier bench stop (phase 1 capture). Planning logic keeps
  // using deriveDayTimes, where bench items never set the shape.
  const t = deriveDaySpan(items);
  if (t.startMin === null || t.endMin === null) return 'No timed items yet';
  // The end can run past midnight (an item ending at minute 1500 ends
  // at 1:00 AM the next day): the relative label says so, where the
  // wrapped bare label hid which date the end belongs to.
  return minutesToLabel(t.startMin) + ' to ' + minutesToLabelRelative(t.endMin);
}

export interface Gap {
  startMin: number;
  endMin: number;
  minutes: number;
}

// A protected do nothing span on a day (Day.protectedGaps). Suggestions
// and reflows treat these spans as occupied: they are never offered as
// free time and never filled.
export interface ProtectedSpan {
  startMin: number;
  endMin: number;
  label?: string;
}

// Valid spans only (finite, end after start), sorted, with overlapping or
// touching spans merged so subtraction and collision checks see one clean
// set of blocked windows.
export function normalizeProtectedSpans(spans: readonly ProtectedSpan[] | undefined): ProtectedSpan[] {
  const valid = (spans ?? [])
    .filter((s) => Number.isFinite(s.startMin) && Number.isFinite(s.endMin) && s.endMin > s.startMin)
    .slice()
    .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
  const merged: ProtectedSpan[] = [];
  for (const s of valid) {
    const last = merged[merged.length - 1];
    if (last && s.startMin <= last.endMin) {
      if (s.endMin > last.endMin) last.endMin = s.endMin;
    } else {
      merged.push({ startMin: s.startMin, endMin: s.endMin, label: s.label });
    }
  }
  return merged;
}

export function protectedSpansOf(day: Day): ProtectedSpan[] {
  return normalizeProtectedSpans(day.protectedGaps);
}

// The free sub windows of [startMin, endMin) once the protected spans are
// cut out of it, in time order.
export function freeSubSpans(startMin: number, endMin: number, spans: readonly ProtectedSpan[]): Gap[] {
  const blocked = normalizeProtectedSpans(spans);
  const free: Gap[] = [];
  let cursor = startMin;
  for (const s of blocked) {
    if (s.endMin <= cursor) continue;
    if (s.startMin >= endMin) break;
    if (s.startMin > cursor) {
      const cut = Math.min(s.startMin, endMin);
      free.push({ startMin: cursor, endMin: cut, minutes: cut - cursor });
    }
    if (s.endMin > cursor) cursor = s.endMin;
    if (cursor >= endMin) break;
  }
  if (cursor < endMin) free.push({ startMin: cursor, endMin, minutes: endMin - cursor });
  return free;
}

// Gaps with the protected spans removed: a gap that overlaps a protected
// span is split around it or trimmed to the free part.
export function subtractProtectedSpans(gaps: Gap[], spans: readonly ProtectedSpan[] | undefined): Gap[] {
  const blocked = normalizeProtectedSpans(spans);
  if (blocked.length === 0) return gaps;
  return gaps.flatMap((g) => freeSubSpans(g.startMin, g.endMin, blocked));
}

// Free windows between timed items. fromMin lets the today view ask for the
// gap the traveler is standing in right now. When protectedSpans are given,
// they are cut out of the free windows: protected time is never part of a
// gap, so nothing downstream can offer or fill it.
export function gapsBetween(items: Item[], fromMin?: number, protectedSpans?: readonly ProtectedSpan[]): Gap[] {
  const timed = timedItems(items);
  const gaps: Gap[] = [];
  let cursor = fromMin ?? null;
  for (const item of timed) {
    const start = item.startMin ?? 0;
    const end = item.endMin ?? item.startMin ?? 0;
    if (cursor !== null && start > cursor) {
      gaps.push({ startMin: cursor, endMin: start, minutes: start - cursor });
    }
    if (cursor === null || end > cursor) cursor = end;
  }
  return subtractProtectedSpans(gaps, protectedSpans);
}

// The day's gaps with the day's own protected spans already excluded.
export function gapsForDay(day: Day, items: Item[], fromMin?: number): Gap[] {
  return gapsBetween(items, fromMin, day.protectedGaps);
}

// A bench item fits a gap when its stated duration fits inside the gap.
// A bench item with no duration is treated as fitting any gap of an hour
// or more, since benching never requires fields.
export function benchFitsGap(item: Item, gap: Gap): boolean {
  if (item.kind !== 'bench' || item.status !== 'planned') return false;
  // A stated duration that is not a positive finite number can never
  // fit: NaN comparisons are all false anyway, but a zero or negative
  // duration would pass `need <= gap.minutes` and bench an item that
  // takes no time at all.
  if (item.durationMin != null && (!Number.isFinite(item.durationMin) || item.durationMin <= 0)) return false;
  const need = item.durationMin ?? 60;
  return need <= gap.minutes;
}

export function benchForGap(items: Item[], gap: Gap): Item[] {
  return items.filter((i) => benchFitsGap(i, gap));
}

// Capacity sense: warn when anchors crowd a day. Returns a plain language
// warning or null. The fix the app offers is demoting an anchor to the
// bench, never deleting it.
// Busy minutes with overlaps counted once: intervals are merged before
// summing, so two overlapping bookings do not double count toward the
// ten hour line. Convention: a point item (no end) is a moment, not a
// block, so it adds zero busy minutes. The behind schedule check floors a
// point at one minute only to tell that it has passed; the two answer
// different questions and are meant to differ.
export function busyMinutes(items: Item[]): number {
  const spans = timedItems(items)
    .map((i) => {
      const start = i.startMin ?? 0;
      const e = i.endMin;
      const end = (e !== null && e !== undefined && Number.isFinite(e)) ? e : start;
      return { start, end: Math.max(end, start) };
    })
    .sort((a, b) => a.start - b.start || a.end - b.end);
  let total = 0;
  let cur: { start: number; end: number } | null = null;
  for (const s of spans) {
    if (cur === null) {
      cur = { ...s };
    } else if (s.start <= cur.end) {
      if (s.end > cur.end) cur.end = s.end;
    } else {
      total += cur.end - cur.start;
      cur = { ...s };
    }
  }
  if (cur !== null) total += cur.end - cur.start;
  return total;
}

export function overloadWarning(items: Item[]): string | null {
  const timed = timedItems(items);
  const busy = busyMinutes(items);
  // Only anchors can be demoted. A bookings only day gets the honest
  // version: the load is real, but nothing on it can move to the bench.
  const advice = timed.some((i) => i.kind === 'anchor')
    ? 'Consider moving one to Ideas.'
    : 'Bookings are fixed, so nothing here can be demoted.';
  if (timed.length >= 7) {
    return 'This day carries ' + timed.length + ' timed items. ' + advice;
  }
  if (busy > 600) {
    return 'Timed items fill more than ten hours of this day. ' + advice;
  }
  return null;
}

// The next timed anchor at or after a moment, for the today view. A
// point anchor (no endMin) occupies its start minute, so it still
// counts as upcoming at exactly its start.
export function nextAnchor(items: Item[], atMin: number): Item | null {
  const timed = timedItems(items);
  for (const item of timed) {
    const start = item.startMin ?? 0;
    const end = Math.max(item.endMin ?? start, start + 1);
    if (end > atMin) return item;
  }
  return null;
}

export function leaveByMin(
  item: Item,
  defaultBuffer: number,
  pacing: Pacing = 'balanced',
): number | null {
  // The one all in lead derivation lives in leaveby.ts
  // (allInLeaveByMin): the Next card, the day list, and the leg card
  // all read the same minute from it, so no surface can disagree.
  // The traveler's pacing scales the lead; balanced reproduces the
  // unscaled minute exactly.
  return allInLeaveByMin(item, defaultBuffer, pacing);
}

// Only an anchor can be demoted to the bench. A booking is a paid
// commitment with its own lifecycle (cancel it, or report a disruption);
// demoting one would silently strip its booking details, cost, and
// leave by from the day while the money stays spent.
export function canDemote(item: Item): boolean {
  return item.kind === 'anchor';
}

// Items visible under a branch selection. Items with no branch always show.
// Items on an unselected branch option stay hidden until that option is
// picked; when nothing is selected yet, every option shows, labeled.
// Bookings are the exception: a booking is a commitment that exists
// whichever option is picked, so a branch choice never hides one.
// resolveBranch flags a losing option's booking for review instead; the
// booking stays on the traveler's day until it is cancelled or reassigned
// through the booking itself.
export function visibleUnderBranch(
  items: Item[],
  branchSelections: Map<string, string | null>,
): Item[] {
  return items.filter((i) => {
    if (i.kind === 'booking') return true;
    if (!i.branchId || !i.branchOptionId) return true;
    const selected = branchSelections.get(i.branchId);
    if (selected === null || selected === undefined) return true;
    return selected === i.branchOptionId;
  });
}

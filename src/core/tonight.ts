// Tonight near you: the filter that keeps the card honest.
//
// The spec's sourcing discipline is the whole feature: candidates come
// only from live external sources (see services/tonight.ts), and anything
// already on the traveler's itinerary or bench is excluded here, by
// construction. This module never invents a candidate: it only removes
// the ones a source returned that the traveler already has.
//
// Exclusion rules, both deliberately narrow:
// * Title: a candidate whose folded title matches a folded item title
//   (itinerary or bench, any status except dropped) is the same thing
//   wearing a listing's wording, so it goes.
// * Place and time: a candidate at the same place as a planned item,
//   overlapping it in time on the same day, is something the traveler is
//   already doing there then, so it goes. Same place at a free time, or
//   the same time somewhere else, survives.
//
// Survivors keep their source name and source URL untouched: the card
// attributes every candidate to the live source that listed it, never
// to the app.

import type { Day, Item } from './types';

/**
 * One candidate as a live source returns it. Times are ISO datetimes in
 * the place's local time, as listings publish them; the date and clock
 * are read as written, never converted between zones.
 */
export interface TonightCandidate {
  title: string;
  kind: string;
  /** Free text place or venue name from the source; '' when it gives none. */
  place: string;
  startsAtISO: string;
  /** Optional end; when absent the candidate is given a default span. */
  endsAtISO?: string;
  sourceUrl: string;
}

/** A candidate with the name of the source that returned it attached. */
export interface TonightSourcedCandidate extends TonightCandidate {
  sourceName: string;
}

export interface TonightFilterContext {
  days: readonly Day[];
  /** The day's planned items (anchors, bookings, branch members). */
  items: readonly Item[];
  /** Bench items. Usually a subset of items by kind; passed separately
   * because the bench is the thing this card must never echo. */
  bench?: readonly Item[];
}

/** Span assumed for a candidate whose source gives no end time. */
export const TONIGHT_CANDIDATE_DEFAULT_MIN = 120;
/** Span assumed for a planned item with a start but no end or duration. */
export const TONIGHT_ITEM_DEFAULT_MIN = 60;

/**
 * Fold a title for comparison: NFKC, case folded, punctuation dropped,
 * whitespace collapsed. Both sides of every comparison are folded, so
 * "Jazz Night!" and "jazz night" compare equal.
 */
export function normalizeTonightTitle(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Fold a place name the same way titles are folded. */
export function normalizeTonightPlace(value: string): string {
  return normalizeTonightTitle(value);
}

/**
 * Containment with a substance bar, shared by the title and place
 * matchers. A listing often adds (or drops) a suffix on the same
 * thing ("jazz night" against "jazz night at riverside"), so
 * containment is the right shape; but the contained side must be
 * distinctive on its own: at least minLength characters AND at
 * least half the longer string. A short fragment ("jazz", "bar")
 * is a topic or a word inside other words, not an identity, and
 * must never swallow an unrelated event that merely contains it
 * (a "Jazz" candidate against a planned "Jazz history museum"
 * visit). True near duplicates, where the shorter side is most of
 * the longer, still match.
 */
function containsDistinctively(shorter: string, longer: string, minLength: number): boolean {
  return shorter.length >= minLength && shorter.length * 2 >= longer.length && longer.includes(shorter);
}

function titlesMatch(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const shorter = a.length <= b.length ? a : b;
  const longer = a.length <= b.length ? b : a;
  return containsDistinctively(shorter, longer, 8);
}

function placesMatch(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const shorter = a.length <= b.length ? a : b;
  const longer = a.length <= b.length ? b : a;
  return containsDistinctively(shorter, longer, 6);
}

/** The place an item happens at, from its booking when it has one. */
export function tonightItemPlace(item: Item): string {
  const booking = item.booking;
  if (!booking) return '';
  return (booking.address || booking.fromCity || booking.toCity || '').trim();
}

interface LocalWindow {
  date: string;
  startMin: number;
  endMin: number;
}

/** Read an ISO datetime's date and clock as written (local to the place). */
function parseLocalWindow(startsAtISO: string, endsAtISO: string | undefined): LocalWindow | null {
  const start = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})/.exec(startsAtISO);
  if (!start) return null;
  const date = start[1];
  const startMin = Number(start[2]) * 60 + Number(start[3]);
  let endMin = startMin + TONIGHT_CANDIDATE_DEFAULT_MIN;
  if (endsAtISO) {
    const end = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})/.exec(endsAtISO);
    if (end) {
      // An end on a later date runs past midnight of the start date.
      const daySpan = Math.round(
        (Date.parse(end[1] + 'T00:00:00Z') - Date.parse(date + 'T00:00:00Z')) / 86400000,
      );
      const candidate = daySpan * 1440 + Number(end[2]) * 60 + Number(end[3]);
      if (candidate > startMin) endMin = candidate;
    }
  }
  return { date, startMin, endMin };
}

function itemWindow(item: Item, dateByDayId: Map<string, string>): LocalWindow | null {
  if (item.startMin === null) return null;
  const date = dateByDayId.get(item.dayId);
  if (!date) return null;
  const endMin =
    item.endMin !== null && item.endMin > item.startMin
      ? item.endMin
      : item.startMin + (item.durationMin ?? TONIGHT_ITEM_DEFAULT_MIN);
  return { date, startMin: item.startMin, endMin };
}

// Windows compare on an absolute minute line (days since the epoch
// times 1440, plus the minute), not on shared date strings: a window
// that runs past midnight carries minutes past 1440 on its start
// date, and a planned item in the small hours of the next date sits
// on that same line, so the two overlap here where a date equality
// check could never see it.
function absMin(w: LocalWindow, min: number): number {
  return Math.round(Date.parse(w.date + 'T00:00:00Z') / 86400000) * 1440 + min;
}

function windowsOverlap(a: LocalWindow, b: LocalWindow): boolean {
  return absMin(a, a.startMin) < absMin(b, b.endMin) && absMin(b, b.startMin) < absMin(a, a.endMin);
}

/**
 * Remove every candidate the traveler already has, and return the rest
 * in start time order (title order on ties), attribution intact.
 */
export function filterTonight(
  candidates: readonly TonightSourcedCandidate[],
  context: TonightFilterContext,
): TonightSourcedCandidate[] {
  const blockersById = new Map<string, Item>();
  for (const item of context.items) blockersById.set(item.id, item);
  for (const item of context.bench ?? []) blockersById.set(item.id, item);
  // A dropped item is no longer on the itinerary or the bench, so it
  // blocks nothing.
  const blockers = [...blockersById.values()].filter((i) => i.status !== 'dropped');

  const blockerTitles = blockers.map((i) => normalizeTonightTitle(i.title)).filter(Boolean);
  const dateByDayId = new Map(context.days.map((d) => [d.id, d.date]));
  const timedBlockers = blockers
    .filter((i) => i.status === 'planned')
    .map((item) => ({ place: normalizeTonightPlace(tonightItemPlace(item)), window: itemWindow(item, dateByDayId) }))
    .filter((b) => b.window !== null);

  const survivors: { candidate: TonightSourcedCandidate; window: LocalWindow | null }[] = [];
  for (const candidate of candidates) {
    const title = normalizeTonightTitle(candidate.title);
    if (!title) continue;
    if (blockerTitles.some((t) => titlesMatch(title, t))) continue;
    const window = parseLocalWindow(candidate.startsAtISO, candidate.endsAtISO);
    if (window) {
      const place = normalizeTonightPlace(candidate.place);
      const clashes = timedBlockers.some(
        (b) => placesMatch(place, b.place) && windowsOverlap(window, b.window as LocalWindow),
      );
      if (clashes) continue;
    }
    survivors.push({ candidate, window });
  }

  survivors.sort((a, b) => {
    const ka = a.window ? a.window.date + ' ' + String(a.window.startMin).padStart(6, '0') : '￿';
    const kb = b.window ? b.window.date + ' ' + String(b.window.startMin).padStart(6, '0') : '￿';
    if (ka !== kb) return ka < kb ? -1 : 1;
    return a.candidate.title < b.candidate.title ? -1 : a.candidate.title > b.candidate.title ? 1 : 0;
  });
  return survivors.map((s) => s.candidate);
}

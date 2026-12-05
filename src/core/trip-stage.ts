// Where a trip is in its life, and what the Today tab should lead with at
// each stage. Pure: dates are yyyy-mm-dd strings, nothing reads a clock.
//
//   before  the trip has not started: a countdown, what is due, packing,
//           and a muted look at day one
//   during  the trip is under way: the day view (not built here)
//   after   the trip is over: a summary and the way to its memories
import type { Check, Day, Item, PackingItem, Trip } from './types';

export type TripStage = 'before' | 'during' | 'after';

const KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

function dayNumber(key: string): number | null {
  const m = KEY.exec(key);
  if (!m) return null;
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(t) ? null : Math.round(t / 86_400_000);
}

/** Whole days from `from` to `to` (negative when `to` is earlier); null for a bad key. */
export function daysBetweenKeys(from: string, to: string): number | null {
  const a = dayNumber(from);
  const b = dayNumber(to);
  return a === null || b === null ? null : b - a;
}

export function tripStage(trip: Pick<Trip, 'startDate' | 'endDate'>, todayKey: string): TripStage {
  const toStart = daysBetweenKeys(todayKey, trip.startDate);
  const toEnd = daysBetweenKeys(todayKey, trip.endDate);
  if (toStart === null || toEnd === null) return 'during';
  if (toStart > 0) return 'before';
  if (toEnd < 0) return 'after';
  return 'during';
}

/** "23 days to go", "Tomorrow", "Today". */
export function countdownLabel(daysToGo: number): string {
  if (daysToGo <= 0) return 'Today';
  if (daysToGo === 1) return 'Tomorrow';
  return daysToGo + ' days to go';
}

export interface PrepCheck {
  id: string;
  title: string;
  deadline: string;
  /** Days until the deadline; negative when it has passed. */
  daysLeft: number;
}

export interface PrepSummary {
  daysToGo: number;
  tripDays: number;
  /** Open checks with a valid deadline, soonest first, at most `maxChecks`. */
  dueChecks: PrepCheck[];
  openChecks: number;
  packing: { done: number; total: number };
  bookings: number;
  dayOne: { date: string; title: string; titles: string[] } | null;
}

export function buildPrep(input: {
  trip: Trip;
  days: readonly Day[];
  items: readonly Item[];
  checks: readonly Check[];
  packing: readonly PackingItem[];
  todayKey: string;
  maxChecks?: number;
  maxDayOneItems?: number;
}): PrepSummary {
  const { trip, days, items, todayKey } = input;
  const open = input.checks.filter((c) => c.tripId === trip.id && !c.done);
  const dated: PrepCheck[] = [];
  for (const c of open) {
    const left = daysBetweenKeys(todayKey, c.deadline);
    if (left !== null) dated.push({ id: c.id, title: c.title, deadline: c.deadline, daysLeft: left });
  }
  dated.sort((a, b) => a.daysLeft - b.daysLeft || a.title.localeCompare(b.title));
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const first = sorted[0];
  const dayOneItems = first
    ? items
        .filter((i) => i.dayId === first.id && i.kind !== 'bench' && i.status !== 'dropped')
        .sort((a, b) => (a.startMin ?? 1e9) - (b.startMin ?? 1e9) || a.sortOrder - b.sortOrder)
        .map((i) => i.title)
    : [];
  return {
    daysToGo: daysBetweenKeys(todayKey, trip.startDate) ?? 0,
    tripDays: sorted.length,
    dueChecks: dated.slice(0, input.maxChecks ?? 4),
    openChecks: open.length,
    packing: { done: input.packing.filter((p) => p.done).length, total: input.packing.length },
    bookings: items.filter((i) => i.tripId === trip.id && i.kind === 'booking' && i.status !== 'dropped').length,
    dayOne: first ? { date: first.date, title: first.title, titles: dayOneItems.slice(0, input.maxDayOneItems ?? 3) } : null,
  };
}

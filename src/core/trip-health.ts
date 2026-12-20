// Trip health: one pass over the whole trip for the problems a single day
// cannot show. Per day findings come from the plan linter; this adds the
// ones that span days (nights with no stay, an arrival with no way into
// town, a connection too short to make). Pure: it reads days and items and
// writes nothing. Every finding says what and where in plain words.

import { lintDay, type PlanFinding } from './plan-lint';
import { stayCoveredDates } from './stay-days';
import { addDays } from './time';
import type { Day, Item } from './types';

export interface TripFinding extends PlanFinding {
  /** The day the finding belongs to, for jumping there. */
  dayId: string;
  date: string;
}

const MIN_CONNECTION = 60;
const COMFORT_CONNECTION = 90;
const TRANSFER_WORDS = /\b(transfer|taxi|cab|uber|lyft|grab|train|rail|bus|shuttle|metro|subway|tube|tram|ferry|pickup|pick-up|car hire|rental)\b/i;

const live = (i: Item): boolean => i.status === 'planned';
const isFlight = (i: Item): boolean => i.kind === 'booking' && i.booking?.subtype === 'flight';
const isStay = (i: Item): boolean => i.kind === 'booking' && i.booking?.subtype === 'hotel';
const isGround = (i: Item): boolean =>
  (i.kind === 'booking' && i.booking?.subtype === 'transport') || TRANSFER_WORDS.test(i.title);
const name = (i: Item): string => i.title.trim() || 'a stop';

function fmt(date: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!m) return date;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return months[+m[2] - 1] + ' ' + +m[3];
}

/** Nights (as the date the night starts) that no stay covers, grouped in runs. */
export function uncoveredNights(days: readonly Day[], items: readonly Item[]): string[][] {
  if (days.length < 2) return [];
  const dates = days.map((d) => d.date).sort();
  const stays = items.filter((i) => isStay(i) && live(i) && i.booking);
  const covered = new Set<string>();
  for (const s of stays) {
    const b = s.booking!;
    const home = days.find((d) => d.id === s.dayId)?.date ?? null;
    for (const d of stayCoveredDates(b.checkInDate ?? home, b.checkOutDate, b.nights)) covered.add(d);
  }
  const overnightTravel = new Set<string>();
  for (const i of items) {
    if (!live(i) || !(isFlight(i) || i.booking?.subtype === 'transport')) continue;
    if (i.startMin !== null && i.endMin !== null && (i.endMin > 1440 || i.endMin < i.startMin)) {
      const d = days.find((x) => x.id === i.dayId)?.date;
      if (d) overnightTravel.add(d);
    }
  }
  const last = dates[dates.length - 1];
  const runs: string[][] = [];
  let run: string[] = [];
  for (let d = dates[0]; d < last; d = addDays(d, 1)) {
    if (covered.has(d) || overnightTravel.has(d)) {
      if (run.length) runs.push(run);
      run = [];
    } else run.push(d);
  }
  if (run.length) runs.push(run);
  return runs;
}

export function tripHealth(
  days: readonly Day[],
  items: readonly Item[],
  opts: { todayISO?: string } = {},
): TripFinding[] {
  const out: TripFinding[] = [];
  const byDay = new Map<string, Item[]>();
  for (const i of items) byDay.set(i.dayId, [...(byDay.get(i.dayId) ?? []), i]);
  const ordered = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const dayOn = (date: string): Day | undefined => ordered.find((d) => d.date === date);

  ordered.forEach((day, idx) => {
    const dayItems = byDay.get(day.id) ?? [];
    const prev = idx > 0 ? byDay.get(ordered[idx - 1].id) : undefined;
    for (const f of lintDay(day, dayItems, { todayISO: opts.todayISO, previousDayItems: prev })) {
      out.push({ ...f, dayId: day.id, date: day.date });
    }
    const placed = dayItems
      .filter((i) => live(i) && i.startMin !== null)
      .sort((a, b) => (a.startMin as number) - (b.startMin as number));
    const flights = placed.filter(isFlight);

    // A connection too short to make, two flights on one day.
    for (let k = 0; k + 1 < flights.length; k++) {
      const a = flights[k];
      const b = flights[k + 1];
      if (a.endMin === null || b.startMin === null) continue;
      const gap = b.startMin - a.endMin;
      if (gap < COMFORT_CONNECTION && gap >= 0) {
        out.push({
          kind: 'tight-transfer',
          severity: gap < MIN_CONNECTION ? 'warn' : 'note',
          itemIds: [a.id, b.id],
          dayId: day.id,
          date: day.date,
          text: gap + ' minutes between ' + name(a) + ' and ' + name(b) + (gap < MIN_CONNECTION ? ': too short to count on.' : ': tight for a connection.'),
        });
      }
    }

    // An arrival with no way into town: a flight, then a later stop, nothing between.
    for (const f of flights) {
      if (f.endMin === null) continue;
      const after = placed.find((i) => i !== f && (i.startMin as number) >= (f.endMin as number) && !isFlight(i) && !isStay(i));
      if (!after) continue;
      const between = placed.some(
        (i) => i !== f && i !== after && (i.startMin as number) >= (f.endMin as number) && (i.startMin as number) <= (after.startMin as number) && isGround(i),
      );
      if (!between && !isGround(after)) {
        out.push({
          kind: 'tight-transfer',
          severity: 'note',
          itemIds: [f.id, after.id],
          dayId: day.id,
          date: day.date,
          text: 'No way from ' + name(f) + ' to ' + name(after) + ' is planned. Add the taxi, train or transfer.',
        });
      }
    }
  });

  // Nights with no stay, only when the trip has any stay at all (otherwise
  // the traveler is plainly not tracking stays here and the note is noise).
  if (items.some((i) => isStay(i) && live(i))) {
    for (const run of uncoveredNights(ordered, items)) {
      const d = dayOn(run[0]);
      if (!d) continue;
      out.push({
        kind: 'tight-transfer',
        severity: 'warn',
        itemIds: [],
        dayId: d.id,
        date: d.date,
        text: run.length === 1 ? 'No stay is booked for the night of ' + fmt(run[0]) + '.' : 'No stay is booked for ' + run.length + ' nights, ' + fmt(run[0]) + ' to ' + fmt(addDays(run[run.length - 1], 1)) + '.',
      });
    }
  }

  return out.sort((a, b) => (a.severity === b.severity ? a.date.localeCompare(b.date) : a.severity === 'warn' ? -1 : 1));
}

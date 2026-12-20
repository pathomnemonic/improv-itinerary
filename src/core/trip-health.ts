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

/** The closing minute of a written check in window ("3:00 PM - 11:00 PM"), or null when it cannot be read. */
export function windowCloseMin(text: string | undefined): number | null {
  if (!text) return null;
  const times = [...text.matchAll(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/gi)].filter((m) => m[3] || m[2]);
  const last = times[times.length - 1];
  if (!last || times.length < 2) return null;
  let h = +last[1];
  const min = last[2] ? +last[2] : 0;
  const ap = last[3]?.toLowerCase();
  if (ap === 'pm' && h < 12) h += 12;
  if (ap === 'am' && h === 12) h = 0;
  if (h > 24 || min > 59) return null;
  return h * 60 + min;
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

    // Arriving after the front desk closes: a flight landing (plus an hour to get in) past the stay's check in window.
    const stay = dayItems.find((i) => isStay(i) && live(i) && i.booking?.arrival?.checkInWindow);
    const close = stay ? windowCloseMin(stay.booking!.arrival?.checkInWindow) : null;
    if (stay && close !== null) {
      const landing = flights.reduce((m, f) => Math.max(m, f.endMin ?? 0), 0);
      if (landing > 0 && landing + 60 > close && !stay.booking!.arrival?.lateArrival) {
        out.push({
          kind: 'late-start',
          severity: 'note',
          itemIds: [stay.id],
          dayId: day.id,
          date: day.date,
          text: 'You land after ' + name(stay) + ' stops checking in. Tell them you are arriving late.',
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

  // Bookings with no confirmation number written down: the one thing a
  // desk or a gate agent asks for. Stays, flights, trains and tours
  // only; a booking that is not live (dropped) is not asked about.
  for (const day of ordered) {
    for (const i of byDay.get(day.id) ?? []) {
      if (!live(i) || i.kind !== 'booking' || !i.booking) continue;
      if (i.booking.reference.trim() !== '') continue;
      out.push({
        kind: 'no-reference',
        severity: 'note',
        itemIds: [i.id],
        dayId: day.id,
        date: day.date,
        text: name(i) + ' has no confirmation number saved. Add it so it is at hand when asked.',
      });
    }
  }

  return out.sort((a, b) => (a.severity === b.severity ? a.date.localeCompare(b.date) : a.severity === 'warn' ? -1 : 1));
}

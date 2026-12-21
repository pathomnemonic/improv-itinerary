// Leg card: the airport card inside a flight expansion. One card per
// leg, drawn from the flight booking itself plus its neighbours in the
// itinerary: what you are doing right before, the leave by line, the
// check in cutoff, and what comes after landing.
// Framework free. All text is written with textContent, never innerHTML.
//
// Leave by honesty: the line comes from the one shared derivation in
// core/leaveby.ts (leaveByForItem), the same one the Next card reads.
// A flight carrying its own all in lead (parsed and startup flights
// always do) gets that lead's leave by, with or without travel
// minutes from the seam. Only a flight with no lead of its own falls
// back to the travel based engine, and when that cannot compute, the
// line is the word "unknown". It is never estimated here.

import type { BookingCutoff, Day, Item } from '../core/types';
import { timedItems } from '../core/derive';
import {
  leaveByForItem,
  leaveByWhyLine,
  type LeaveByKnown,
  type LeaveByResult,
  type Pacing,
  type TravelTimeSource,
} from '../core/leaveby';
import { minutesToLabel } from '../core/time';

export const LEG_CARD_STRINGS = {
  heading: 'At the airport',
  unknown: 'unknown',
  fieldLabels: {
    route: 'Route',
    terminal: 'Terminal',
    before: 'Right before',
    leaveBy: 'Leave by',
    checkInCutoff: 'Check in cutoff',
    afterLanding: 'After landing',
  },
  leaveByUtc: (label: string) => 'Leave by ' + label + ' UTC',
  leaveByLocal: (label: string) => 'Leave by ' + label,
  dayBefore: 'the day before',
  daysBefore: (n: number) => n + ' days before',
};

const S = LEG_CARD_STRINGS;

export interface LegCardOptions {
  /**
   * Travel minutes to the departure airport, from the travel time seam.
   * Omit or pass null when unknown; the leave by line then reads
   * "unknown" rather than a fabricated time.
   */
  travelMin?: number | null;
  /**
   * Where travelMin came from (provider id, and a fetch time only when
   * the caller genuinely has one). Labels only; the seam supplies no
   * fetch time today, so the why line never calls the figure live.
   */
  travelSource?: TravelTimeSource;
  /**
   * Local minutes after midnight for "now", for the leave by engine.
   * Omit when now is unknown: the leave by time is still computed and
   * shown, but no ahead / passed judgment is stated for it (a missing
   * now is never replaced with midnight).
   */
  nowMin?: number;
  /**
   * Epoch milliseconds for "now", for the leave by engine. Omit when
   * now is unknown, with the same contract as nowMin (a missing now
   * is never replaced with the epoch).
   */
  nowUtcMs?: number;
  /** Traveler pacing (device local setting); scales the buffer. */
  pacing?: Pacing;
  /**
   * The trip's days. Needed only to find the onward item when nothing
   * timed follows the flight on its own day.
   */
  days?: readonly Day[];
}

export interface LegStop {
  id: string;
  title: string;
  startMin: number | null;
  endMin: number | null;
}

function toStop(item: Item): LegStop {
  return { id: item.id, title: item.title, startMin: item.startMin, endMin: item.endMin };
}

function nonEmpty(value: string | undefined): string | null {
  const v = typeof value === 'string' ? value.trim() : '';
  return v ? v : null;
}

/**
 * The check in cutoff among a booking's cutoffs: the one whose label says
 * check in. Other cutoffs (boarding, seat, bag drop) are not guessed at;
 * with no check in label the result is null.
 */
export function checkInCutoffFor(cutoffs: readonly BookingCutoff[]): BookingCutoff | null {
  for (const cutoff of cutoffs) {
    if (/check[\s-]?in/i.test(cutoff.label)) return cutoff;
  }
  return null;
}

/**
 * A known leave by whose ahead / passed judgment was omitted because
 * the caller supplied no "now" for the result's frame. The leave by
 * time itself (leaveByMin / leaveByUtc) and the breakdown are the
 * engine's, unchanged; only the judgment fields are neutralized, so
 * nothing on the card claims the leave by is still ahead (or already
 * passed) on a fabricated midnight / epoch "now". This mirrors the
 * sibling surfaces: behind schedule renders no verdict at all when
 * its now is not a real instant.
 */
export interface LeaveByNowUnknown
  extends Omit<LeaveByKnown, 'status' | 'minutesUntilLeave' | 'overrunMin'> {
  status: 'now-unknown';
  minutesUntilLeave: null;
  overrunMin: null;
}

export type LegCardLeaveBy = LeaveByResult | LeaveByNowUnknown;

function dayQualifier(days: number): string {
  return days === 1 ? S.dayBefore : S.daysBefore(days);
}

function leaveByLineFor(
  result: LegCardLeaveBy | null,
  departureUtc?: string | null,
): string {
  if (!result || result.status === 'unknown') return S.unknown;
  if (result.leaveByUtc) {
    const d = new Date(result.leaveByUtc);
    const label = minutesToLabel(d.getUTCHours() * 60 + d.getUTCMinutes());
    let line = S.leaveByUtc(label);
    // The UTC instant's own calendar day can fall before the
    // departure's UTC day; a bare clock time would present the
    // previous evening as this day's. State the offset when the
    // departure instant proves it.
    const dep = departureUtc ? new Date(departureUtc) : null;
    if (dep && Number.isFinite(dep.getTime())) {
      const days =
        (Date.UTC(dep.getUTCFullYear(), dep.getUTCMonth(), dep.getUTCDate()) -
          Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())) /
        86_400_000;
      if (days > 0) line += ', ' + dayQualifier(days);
    }
    return line;
  }
  if (result.leaveByMin !== null) {
    const wrapped = ((result.leaveByMin % 1440) + 1440) % 1440;
    let line = S.leaveByLocal(minutesToLabel(wrapped));
    // A negative leave by minute is a time on an earlier day, not a
    // time today that happens to wrap: name the day it falls on.
    if (result.leaveByMin < 0) {
      line += ', ' + dayQualifier(Math.ceil(-result.leaveByMin / 1440));
    }
    return line;
  }
  return S.unknown;
}

export interface LegCardData {
  flightItemId: string;
  fromCode: string | null;
  fromCity: string | null;
  toCode: string | null;
  toCity: string | null;
  routeLine: string;
  terminal: string | null;
  previous: LegStop | null;
  onward: LegStop | null;
  leaveBy: LegCardLeaveBy | null;
  leaveByLine: string;
  /**
   * The why line for the leave by, in plain words with each
   * component's source label, e.g. "Leave by 12:30 AM UTC: 30 min
   * travel (OSRM routing, ...) + 180 min international airport buffer
   * (profile default for this booking type, scaled by Balanced
   * pacing)". Null when the leave by itself is unknown: this surface's
   * unknown handling is the word "unknown" on the leave by row, and
   * no breakdown is stated without a leave by to attach it to.
   */
  leaveByWhyLine: string | null;
  checkInCutoff: BookingCutoff | null;
}

export function legCardFor(
  flightItem: Item,
  allItems: readonly Item[],
  options: LegCardOptions = {},
): LegCardData {
  const booking = flightItem.booking;
  const fromCode = nonEmpty(booking?.fromCode);
  const fromCity = nonEmpty(booking?.fromCity);
  const toCode = nonEmpty(booking?.toCode);
  const toCity = nonEmpty(booking?.toCity);
  const place = (city: string | null, code: string | null) =>
    city && code ? city + ' (' + code + ')' : city ?? code;
  const fromLabel = place(fromCity, fromCode);
  const toLabel = place(toCity, toCode);

  // Neighbours on the flight's own day, in timed order. Dropped items are
  // not something the traveler is doing, so they never appear here.
  const dayTimed = timedItems(
    allItems.filter((i) => i.dayId === flightItem.dayId && i.status !== 'dropped'),
  );
  const index = dayTimed.findIndex((i) => i.id === flightItem.id);
  let previous: LegStop | null = null;
  let onward: LegStop | null = null;
  if (index >= 0) {
    previous = index > 0 ? toStop(dayTimed[index - 1]) : null;
    onward = index < dayTimed.length - 1 ? toStop(dayTimed[index + 1]) : null;
  } else if (flightItem.startMin !== null) {
    const before = dayTimed.filter((i) => (i.startMin ?? 0) < (flightItem.startMin ?? 0));
    previous = before.length > 0 ? toStop(before[before.length - 1]) : null;
    const after = dayTimed.filter((i) => (i.startMin ?? 0) > (flightItem.startMin ?? 0));
    onward = after.length > 0 ? toStop(after[0]) : null;
  }

  // Onward across the day boundary: the first timed stop of the next day
  // that has one. Needs the days to order them; without them, null.
  if (!onward && options.days) {
    const flightDay = options.days.find((d) => d.id === flightItem.dayId);
    if (flightDay) {
      const laterDays = options.days
        .filter((d) => d.tripId === flightItem.tripId && d.date > flightDay.date)
        .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      for (const day of laterDays) {
        const stops = timedItems(
          allItems.filter((i) => i.dayId === day.id && i.status !== 'dropped'),
        );
        if (stops.length > 0) {
          onward = toStop(stops[0]);
          break;
        }
      }
    }
  }

  const rawLeaveBy = booking
    ? leaveByForItem(
        flightItem,
        {
          travelMin: options.travelMin ?? null,
          ...(options.travelSource ? { travelSource: options.travelSource } : {}),
        },
        {
          // The engine's context requires numbers, so a missing now
          // is passed as 0 for the time computation alone (the leave
          // by minute / instant never depends on now). The judgment
          // that does depend on now is neutralized below whenever
          // the caller supplied no now for the result's frame.
          nowMin: options.nowMin ?? 0,
          nowUtcMs: options.nowUtcMs ?? 0,
          ...(options.pacing ? { pacing: options.pacing } : {}),
        },
      )
    : null;
  let leaveBy: LegCardLeaveBy | null = rawLeaveBy;
  if (rawLeaveBy && rawLeaveBy.status === 'unknown') {
    // lateOnBufferAlone is an ahead / passed judgment too: with no
    // real now it must not claim the traveler is late on buffer
    // alone, so it falls back to the no verdict reading.
    const nowKnown =
      rawLeaveBy.frame === 'utc' ? options.nowUtcMs !== undefined : options.nowMin !== undefined;
    if (!nowKnown && rawLeaveBy.lateOnBufferAlone) {
      leaveBy = { ...rawLeaveBy, lateOnBufferAlone: false };
    }
  } else if (rawLeaveBy) {
    const nowKnown =
      rawLeaveBy.leaveByUtc !== null
        ? options.nowUtcMs !== undefined
        : options.nowMin !== undefined;
    if (!nowKnown) {
      leaveBy = {
        ...rawLeaveBy,
        status: 'now-unknown',
        minutesUntilLeave: null,
        overrunMin: null,
      };
    }
  }
  const leaveByLine = leaveByLineFor(leaveBy, booking?.departureUtc);

  return {
    flightItemId: flightItem.id,
    fromCode,
    fromCity,
    toCode,
    toCity,
    routeLine:
      fromLabel && toLabel ? fromLabel + ' → ' + toLabel : (fromLabel ?? toLabel ?? ''),
    terminal: nonEmpty(booking?.terminal),
    previous,
    onward,
    leaveBy,
    leaveByLine,
    leaveByWhyLine:
      leaveBy && leaveBy.status !== 'unknown'
        ? leaveByWhyLine(leaveBy.breakdown, leaveByLine)
        : null,
    checkInCutoff: booking ? checkInCutoffFor(booking.cutoffs) : null,
  };
}

export interface LegCardHandle {
  update: (next: { flightItem: Item; allItems: readonly Item[]; options?: LegCardOptions }) => void;
  destroy: () => void;
}

export function mount(
  container: HTMLElement,
  options: { flightItem: Item; allItems: readonly Item[]; options?: LegCardOptions },
): LegCardHandle {
  let state = options;
  let destroyed = false;

  const root = document.createElement('section');
  root.className = 'leg-card';
  root.setAttribute('aria-label', S.heading);
  container.appendChild(root);

  function render(): void {
    if (destroyed) return;
    const data = legCardFor(state.flightItem, state.allItems, state.options);
    root.replaceChildren();
    root.dataset.flightItemId = data.flightItemId;

    const heading = document.createElement('h3');
    heading.textContent = S.heading;
    root.appendChild(heading);

    const L = S.fieldLabels;
    const rows: { label: string; value: string }[] = [];
    const push = (label: string, value: string | null) => {
      if (value) rows.push({ label, value });
    };
    push(L.route, data.routeLine || null);
    push(L.terminal, data.terminal);
    push(L.before, data.previous ? data.previous.title : null);
    // An unknown leave by is left out, not printed as a word.
    push(L.leaveBy, data.leaveByLine === S.unknown ? null : data.leaveByLine);
    push(
      L.checkInCutoff,
      data.checkInCutoff ? data.checkInCutoff.label + ': ' + data.checkInCutoff.atISO : null,
    );
    push(L.afterLanding, data.onward ? data.onward.title : null);

    const list = document.createElement('dl');
    list.className = 'leg-card__fields';
    for (const row of rows) {
      const div = document.createElement('div');
      div.className = 'leg-card__field';
      const dt = document.createElement('dt');
      dt.textContent = row.label;
      const dd = document.createElement('dd');
      dd.textContent = row.value;
      div.append(dt, dd);
      list.appendChild(div);
    }
    root.appendChild(list);
    if (data.leaveByWhyLine) {
      const why = document.createElement('p');
      why.className = 'leg-card__why';
      why.textContent = data.leaveByWhyLine;
      root.appendChild(why);
    }
  }

  render();
  return {
    update(next) {
      if (destroyed) return;
      state = next;
      render();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      root.remove();
    },
  };
}

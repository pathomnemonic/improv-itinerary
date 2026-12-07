// The at a glance summary: one computation behind every glance
// surface the app ships (the web glance page, the iOS WidgetKit
// widget, and the Android app widget). It answers the three things a
// traveler checks without opening the app: which trip, which day of
// it, and what happens next today.
//
// Pure: the caller supplies the records and the clock. "Today" is a
// local ISO date the caller derives in the trip's own terms (see
// glanceClockFor), and nowMin is minutes after local midnight (null
// when the caller has no clock, in which case the next block is
// simply the day's first timed block). Nothing here reads storage,
// the network, or the system clock, and nothing is inferred: a day
// with no timed blocks reports no next block rather than guessing
// one.
//
// Freshness contract (the native readers enforce the same rule in
// their own code): a glance describes exactly one date, its
// dateISO. A surface must only present it as today's face while its
// own today equals dateISO; on any other date the honest face is
// the placeholder. glanceFaceFor is that rule, shared by the web
// layer's readers and pinned by tests; the widgets reimplement it
// because they cannot run this code.

import type { Day, Item, Trip } from './types';
import { utcToLocalInZone } from './tz';

export interface GlanceNextBlock {
  title: string;
  /** Minutes after local midnight, as stored on the item. */
  startMin: number;
  /** Minutes after local midnight, as stored; may pass 1440 for a
   *  block running past midnight. Null when the item stores none. */
  endMin: number | null;
  /** "9:20 AM" form, for display. */
  timeLabel: string;
}

/** Which kind of day the glance describes. The native faces word
 *  themselves from this, never from a null nextBlock alone: an
 *  upcoming trip and an empty today are different facts. */
export type GlanceState = 'today' | 'upcoming' | 'missing-day';

export interface Glance {
  tripId: string;
  tripTitle: string;
  /** The ISO date this glance describes (today, in trip terms). */
  dateISO: string;
  state: GlanceState;
  /** 1 based position of today inside the trip, and the trip's
   *  total day count from its own start and end dates. For an
   *  upcoming trip, dayNumber is 1 and the label says when it
   *  starts instead. */
  dayNumber: number;
  dayCount: number;
  /** "Day 3 of 9" form, for display; "Starts Jan 18, 2027" before
   *  the trip begins. */
  dayLabel: string;
  /** The timed block happening right now (its start has passed and
   *  its end has not), or null. A block the traveler is inside of
   *  is part of the glance, not silently dropped for having
   *  started. */
  currentBlock: GlanceNextBlock | null;
  /** The next timed block still ahead today, or null when the day
   *  has none left (or none at all). */
  nextBlock: GlanceNextBlock | null;
  /** How many planned blocks remain today, the running block and
   *  the next block both included in the count. */
  blocksLeft: number;
  /** The line a surface shows when there is no block to name:
   *  "Nothing timed left today" on a real today, a not started
   *  line before the trip, an open the app line when today's Day
   *  row itself is missing. Empty whenever a block is named, as
   *  the current block or as the next one: a day with a block
   *  still ahead is never described as having nothing left. */
  statusLine: string;
  /** How many OTHER trips also cover today. The glance can only
   *  ever show one trip's day; when trips overlap (a layover day,
   *  back to back trips sharing a date) the earliest starting one
   *  is shown, and this count is how a surface can say another
   *  trip covers today too instead of letting the traveler believe
   *  the shown plan is the only one in effect. Zero when the shown
   *  trip is the only one covering today, and on the upcoming
   *  face, where no trip covers today yet. */
  otherCoveringTrips: number;
}

export interface GlanceOptions {
  /** Keep item titles out of the glance entirely (the traveler's
   *  home screen privacy choice): blocks are named by a plain kind
   *  label instead of their user authored title, which can carry
   *  addresses, references, or personal appointments. The trip
   *  title is the traveler's own name for the trip and stays. */
  hideTitles?: boolean;
}

export function formatMinutes(min: number): string {
  const m = ((min % 1440) + 1440) % 1440;
  const h24 = Math.floor(m / 60);
  const mm = m % 60;
  const suffix = h24 < 12 ? 'AM' : 'PM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return h12 + ':' + String(mm).padStart(2, '0') + ' ' + suffix;
}

const MONTH_LABELS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;

/** "Jan 18, 2027" form for an ISO date, computed from the date's
 *  own fields so no zone can shift it. Unparseable input comes
 *  back verbatim rather than inventing a date. */
export function formatISODateLabel(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const month = MONTH_LABELS[Number(match[2]) - 1];
  if (!month) return iso;
  return month + ' ' + Number(match[3]) + ', ' + match[1];
}

function daysBetweenISO(a: string, b: string): number {
  const pa = Date.parse(a + 'T00:00:00Z');
  const pb = Date.parse(b + 'T00:00:00Z');
  // Unparseable dates are NaN, never a quiet 0: a corrupt trip must not
  // read as "Day 1 of 1".
  if (Number.isNaN(pa) || Number.isNaN(pb)) return Number.NaN;
  return Math.round((pb - pa) / 86_400_000);
}

function previousISO(iso: string): string | null {
  const t = Date.parse(iso + 'T00:00:00Z');
  if (Number.isNaN(t)) return null;
  return new Date(t - 86_400_000).toISOString().slice(0, 10);
}

/** An item with no end time counts as running for this long after it
 *  starts, then drops out instead of staying "now" until midnight. */
export const NO_END_RUNNING_WINDOW_MIN = 90;

/**
 * The one trip selection every glance surface shares: the trip
 * whose own date range covers today, else the next trip to start.
 * Null when there are no trips, or none today or later. Exported
 * so callers that must load records before building the glance
 * (the app shell) choose the same trip buildGlance will describe;
 * the two used to be separate implementations that could drift.
 */
export function selectGlanceTrip(
  trips: readonly Trip[],
  todayISO: string,
): { trip: Trip; covering: boolean } | null {
  const sorted = [...trips].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const covering = sorted.find((t) => t.startDate <= todayISO && todayISO <= t.endDate);
  if (covering) return { trip: covering, covering: true };
  const upcoming = sorted.find((t) => t.startDate > todayISO);
  if (upcoming) return { trip: upcoming, covering: false };
  return null;
}

/**
 * The glance clock: today and the minute of the day for `now`,
 * read in the trip's zone when the caller resolved one, else in
 * the device zone. Item times are stored in the trip's own local
 * terms, so a device that has not switched zones yet (or a trip
 * viewed from home) must not be allowed to pick the wrong day or
 * drop blocks that are still ahead in trip time.
 */
export function glanceClockFor(
  now: Date,
  zone: string | null,
): { todayISO: string; nowMin: number } {
  if (zone) {
    const local = utcToLocalInZone(zone, now);
    if (local) return { todayISO: local.dateIso, nowMin: local.minutes };
  }
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return {
    todayISO: now.getFullYear() + '-' + mm + '-' + dd,
    nowMin: now.getHours() * 60 + now.getMinutes(),
  };
}

function blockFor(item: Item, hideTitles: boolean): GlanceNextBlock {
  return {
    title: hideTitles ? genericBlockTitle(item) : item.title,
    startMin: item.startMin ?? 0,
    endMin: item.endMin,
    timeLabel: formatMinutes(item.startMin ?? 0),
  };
}

function genericBlockTitle(item: Item): string {
  if (item.kind === 'booking') return 'Booking';
  if (item.kind === 'bench') return 'Idea';
  return 'Stop';
}

/**
 * Build the glance for `todayISO`. The trip is the one whose own
 * date range covers today; when none does, the next trip to start
 * is described instead (state 'upcoming', with no blocks, since
 * today is not one of its days). Returns null when there are no
 * trips at all, or none today or later.
 */
export function buildGlance(
  trips: Trip[],
  days: Day[],
  items: Item[],
  todayISO: string,
  nowMin: number | null,
  options?: GlanceOptions,
): Glance | null {
  const selection = selectGlanceTrip(trips, todayISO);
  if (!selection) return null;
  const { trip, covering } = selection;
  const hideTitles = options?.hideTitles === true;
  const otherCoveringTrips = covering
    ? trips.filter(
        (t) => t.id !== trip.id && t.startDate <= todayISO && todayISO <= t.endDate,
      ).length
    : 0;

  const span = daysBetweenISO(trip.startDate, trip.endDate);
  const dayCount = Number.isFinite(span) ? Math.max(1, span + 1) : 1;
  if (!covering) {
    return {
      tripId: trip.id,
      tripTitle: trip.title,
      dateISO: todayISO,
      state: 'upcoming',
      dayNumber: 1,
      dayCount,
      dayLabel: 'Starts ' + formatISODateLabel(trip.startDate),
      currentBlock: null,
      nextBlock: null,
      blocksLeft: 0,
      statusLine: 'The trip has not started yet',
      otherCoveringTrips,
    };
  }

  const elapsed = daysBetweenISO(trip.startDate, todayISO);
  if (!Number.isFinite(elapsed) || !Number.isFinite(span)) {
    // Bad dates on the trip: say the data is missing, never a made up Day 1.
    return {
      tripId: trip.id,
      tripTitle: trip.title,
      dateISO: todayISO,
      state: 'missing-day',
      dayNumber: 1,
      dayCount: 1,
      dayLabel: 'Today',
      currentBlock: null,
      nextBlock: null,
      blocksLeft: 0,
      statusLine: 'Open the app to see today',
      otherCoveringTrips,
    };
  }
  const dayNumber = Math.min(dayCount, elapsed + 1);
  const dayLabel = 'Day ' + dayNumber + ' of ' + dayCount;
  const day = days.find((d) => d.tripId === trip.id && d.date === todayISO);
  if (!day) {
    // Mid trip but today's Day row is missing (not created yet, or
    // not synced): the honest face is missing data, never an
    // assertion that the day is empty.
    return {
      tripId: trip.id,
      tripTitle: trip.title,
      dateISO: todayISO,
      state: 'missing-day',
      dayNumber,
      dayCount,
      dayLabel,
      currentBlock: null,
      nextBlock: null,
      blocksLeft: 0,
      statusLine: 'Open the app to see today',
      otherCoveringTrips,
    };
  }

  const timed = items
    .filter(
      (i) =>
        i.dayId === day.id &&
        i.status === 'planned' &&
        i.startMin !== null &&
        i.branchId === null,
    )
    .sort((a, b) => (a.startMin ?? 0) - (b.startMin ?? 0) || a.sortOrder - b.sortOrder);
  let currentBlock: GlanceNextBlock | null = null;
  let ahead = timed;
  let runningCount = 0;
  if (nowMin !== null) {
    const running = timed.filter((i) => {
      const start = i.startMin ?? 0;
      if (start > nowMin) return false;
      if (i.endMin === null) return nowMin - start < NO_END_RUNNING_WINDOW_MIN;
      // A zero length item is current at its own minute.
      return i.endMin > nowMin || (i.endMin === start && start === nowMin);
    });
    // A block that started yesterday and runs past midnight is still going.
    const prev = previousISO(todayISO);
    const prevDay = prev ? days.find((d) => d.tripId === trip.id && d.date === prev) : undefined;
    if (prevDay) {
      for (const i of items) {
        if (i.dayId === prevDay.id && i.status === 'planned' && i.startMin !== null && i.branchId === null && i.endMin !== null && i.endMin - 1440 > nowMin) {
          running.unshift(i);
        }
      }
    }
    const current = running[running.length - 1];
    if (current) currentBlock = blockFor(current, hideTitles);
    ahead = timed.filter((i) => (i.startMin ?? 0) > nowMin);
    runningCount = running.length;
  }
  const first = ahead[0];
  const nextBlock = first ? blockFor(first, hideTitles) : null;
  return {
    tripId: trip.id,
    tripTitle: trip.title,
    dateISO: todayISO,
    state: 'today',
    dayNumber,
    dayCount,
    dayLabel,
    currentBlock,
    nextBlock,
    blocksLeft: ahead.length + runningCount,
    // "Nothing timed left" only when nothing is running and
    // nothing is ahead: a next block on its own (the day has not
    // reached its first block yet) is something left, and the old
    // ternary said otherwise whenever no block was running.
    statusLine: currentBlock || nextBlock ? '' : 'Nothing timed left today',
    otherCoveringTrips,
  };
}

/** The exact payload the native widgets read (see
 *  services/widget-bridge.ts). Versioned so a widget shipped with
 *  an older app can ignore a shape it does not know. */
export interface GlancePayload {
  version: 1;
  generatedAtISO: string;
  glance: Glance | null;
}

export function glancePayload(glance: Glance | null, generatedAtISO: string): GlancePayload {
  return { version: 1, generatedAtISO, glance };
}

/**
 * The freshness gate every glance reader applies: the glance a
 * surface may present as today's face, or null for the placeholder
 * face. A payload earns the face only when its version is known,
 * it carries a glance, and the glance's own date is the reader's
 * today. A payload published yesterday, however fresh it looked
 * then, is not today's plan. The native widgets implement this
 * same rule in their own code; this is the web layer's copy, and
 * the one the tests pin.
 */
export function glanceFaceFor(payload: GlancePayload | null, todayISO: string): Glance | null {
  if (!payload || payload.version !== 1) return null;
  const glance = payload.glance;
  if (!glance) return null;
  return glance.dateISO === todayISO ? glance : null;
}

// The startup flow's pure logic (mockups/ui-startup.html, five screens).
// The flow makes three real decisions before first value (what bookings
// you have, whether the anchors it found are right, which places you
// want) and requires zero typed fields: every input is optional or
// tappable. This module holds the derivations the screens render and
// the item builders the flow writes with; persistence and parsing live
// in services/startup-flow.ts, rendering in ui/startup.ts.

import type { BookingSubtype, Day, Item } from './types';
import { newId } from './types';
import type { PlaceCandidate } from '../data/places';
import { gapsForDay, nextAnchor, type Gap } from './derive';
import { dateLabel, durationWords, minutesToLabel } from './time';

export type StartupStep = 'start' | 'add' | 'anchors' | 'pick';

export const STARTUP_STEPS: readonly StartupStep[] = ['start', 'add', 'anchors', 'pick'];

/** The flow has five steps: the four screens in STARTUP_STEPS, then
 * step 5, the Today landing the flow finishes onto (the app's real
 * Today view, not a startup screen). Progression labels count all
 * five, so no screen ever claims to be "step N of 2". */
export const STARTUP_TOTAL_STEPS = 5;

export const STARTUP_STEP_LABELS: Record<StartupStep, string> = {
  start: 'Start',
  add: 'Plan or add your bookings',
  anchors: 'Booked plans',
  pick: 'Pick your places',
};

/** 1 based position of a startup screen within the five steps. */
export function startupStepNumber(step: StartupStep): number {
  return STARTUP_STEPS.indexOf(step) + 1;
}

/** The flow runs only when no trip exists yet. A traveler who already
 * has a trip never sees it again. */
export function startupNeeded(tripCount: number): boolean {
  return tripCount === 0;
}

/** Whether the startup flow owns the screen right now. It does when
 * no trip exists yet, AND it keeps doing so once entered until it
 * finishes (finish resets the step to 'start' and lands on Today).
 * This matters because the flow itself creates the trip midway:
 * step 2's paste and manual adds write the trip into the store, so
 * from then on tripCount is 1. Routing home on tripCount alone
 * bounced every step 2 exit straight to the trip list and steps 3
 * to 5 never rendered. Once the step has moved past 'start', the
 * flow is in progress, whatever the trip count says. */
export function startupFlowActive(tripCount: number, step: StartupStep): boolean {
  return startupNeeded(tripCount) || step !== 'start';
}

/** One day's truth for screen 3: its fixed points and the open time
 * between them. Open time is the gaps between timed items (core/derive),
 * never a fabricated day length. */
export interface StartupDayAnchors {
  day: Day;
  anchors: Item[];
  gaps: Gap[];
  openMin: number;
}

export function anchorsByDay(days: readonly Day[], items: readonly Item[]): StartupDayAnchors[] {
  return days.map((day) => {
    const dayItems = items.filter((i) => i.dayId === day.id && i.status !== 'dropped');
    const anchors = dayItems
      .filter((i) => i.kind !== 'bench')
      .sort((a, b) => (a.startMin ?? 9999) - (b.startMin ?? 9999) || a.sortOrder - b.sortOrder);
    const gaps = gapsForDay(day, dayItems);
    return { day, anchors, gaps, openMin: gaps.reduce((sum, g) => sum + g.minutes, 0) };
  });
}

/**
 * The city words for one day's header on the booked plans screen.
 * When the day's first booked plan travels between two places (a
 * flight out of one city into another), both are named in travel
 * order, departure first: a transit day belongs to both cities,
 * and naming only the arrival hides where the day starts. A day
 * whose first plan stays in one place, or carries no route, keeps
 * the trip's own city label.
 */
export function dayCityLabel(anchors: readonly Item[], fallbackCity: string | null): string {
  const booking = anchors[0]?.booking;
  if (booking) {
    const from = booking.fromCity ?? booking.fromCode;
    const to = booking.toCity ?? booking.toCode;
    if (from && to) return from === to ? from : from + ' → ' + to;
  }
  return fallbackCity ?? '';
}

export function totalOpenMin(rows: readonly StartupDayAnchors[]): number {
  return rows.reduce((sum, r) => sum + r.openMin, 0);
}

/** Spelled out durations for open strips ("5 hours 20 minutes" /
 * "45 minutes"), the app's one duration system (iteration 8). */
export function openLabel(minutes: number): string {
  if (minutes <= 0) return 'No open time between Booked plans';
  return durationWords(minutes);
}

/** The trip's date span for the anchors summary: a one day trip is
 * one date, never the same date twice around "to". */
export function tripDateRangeLabel(startDate: string, endDate: string): string {
  return startDate === endDate
    ? dateLabel(startDate)
    : dateLabel(startDate) + ' to ' + dateLabel(endDate);
}

export interface OpenSummary {
  value: string;
  caption: string;
}

/** The anchors screen's open time summary, said truthfully for every
 * shape of trip. Open time is measured only between Booked plans, so
 * a trip holding a single Booked plan has no "between" to report:
 * the honest line is that the rest of the day is open around it.
 * The old summary printed openLabel(0) ("No open time between Fixed
 * plans") over a "Nothing scheduled" caption for exactly that case,
 * a pair the set F panel (all three) called contradictory, against
 * the screen's own promise that the unfilled time is the design.
 * No bookings at all means every day is open, which the summary
 * says instead of reporting zero. */
export function openSummary(rows: readonly StartupDayAnchors[]): OpenSummary {
  const anchors = rows.reduce((n, r) => n + r.anchors.length, 0);
  const open = totalOpenMin(rows);
  if (anchors === 0) return { value: 'All open', caption: 'Nothing booked yet' };
  if (open > 0) return { value: openLabel(open), caption: 'Nothing scheduled' };
  if (anchors === 1) {
    return { value: 'One Booked plan', caption: 'The rest of the day is open around it' };
  }
  return { value: 'None', caption: 'No open time between your Booked plans' };
}

/** The city the pick screen asks about: where the traveler's bookings
 * take them. The last flight's arrival city wins (that is where they
 * wake up); otherwise the first recorded destination. */
export function primaryCity(
  destinations: readonly string[],
  items: readonly Item[],
): string | null {
  const flights = items.filter(
    (i) => i.kind === 'booking' && i.booking?.subtype === 'flight' && i.booking.toCity,
  );
  if (flights.length) return flights[flights.length - 1].booking?.toCity ?? null;
  return destinations[0] ?? null;
}

/** A catalog pick becomes an ordinary bench Item: no clock time, a
 * duration from the catalog, the gloss as its note. It waits on the
 * bench until it fits a real gap, exactly as the builder's overflow
 * bench items do. */
export function benchItemForCandidate(
  candidate: PlaceCandidate,
  ctx: { tripId: string; dayId: string; createdBy: string; sortOrder: number; atISO?: string },
): Item {
  return {
    id: newId('item'),
    tripId: ctx.tripId,
    dayId: ctx.dayId,
    kind: 'bench',
    title: candidate.name,
    notes: candidate.gloss,
    gloss: candidate.gloss,
    startMin: null,
    endMin: null,
    durationMin: candidate.estimatedDurationMin,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: ctx.sortOrder,
    costAmount: null,
    costCurrency: null,
    createdBy: ctx.createdBy,
    visibility: 'private',
    createdAtISO: ctx.atISO ?? new Date().toISOString(),
  };
}

export interface ManualBookingInput {
  subtype: Extract<BookingSubtype, 'flight' | 'hotel'>;
  /** ISO date the booking belongs to. The only value the flow asks
   * for, and even it defaults to the trip's first day when omitted. */
  date: string;
  title?: string;
  startMin?: number | null;
  endMin?: number | null;
}

/** Add by hand, screen 2: a name and the times is all the mockup asks
 * for, and even those carry defaults, so a single tap on + Flight or
 * + Hotel produces a real booking item the traveler can refine later
 * in Plan. Nothing here is required beyond the subtype and a date. */
export function manualBookingItem(
  input: ManualBookingInput,
  ctx: { tripId: string; dayId: string; createdBy: string; sortOrder: number; atISO?: string },
): Item {
  const isFlight = input.subtype === 'flight';
  const startMin = input.startMin ?? (isFlight ? 9 * 60 + 40 : 15 * 60);
  const endMin = input.endMin ?? (isFlight ? startMin + 60 : startMin + 60);
  return {
    id: newId('item'),
    tripId: ctx.tripId,
    dayId: ctx.dayId,
    kind: 'booking',
    title: input.title?.trim() || (isFlight ? 'Flight' : 'Hotel check in'),
    notes: 'Added by hand during startup. Times are a first pass; refine them in Plan.',
    startMin,
    endMin,
    durationMin: null,
    leaveByBufferMin: isFlight ? 120 : null,
    conditions: null,
    booking: {
      subtype: input.subtype,
      provider: '',
      reference: '',
      address: '',
      cutoffs: [],
      ...(isFlight ? {} : { checkInDate: input.date }),
    },
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: ctx.sortOrder,
    costAmount: null,
    costCurrency: null,
    createdBy: ctx.createdBy,
    visibility: 'private',
    createdAtISO: ctx.atISO ?? new Date().toISOString(),
  };
}

/** Screen 5 is the real Today view; this is the slice of the first day
 * the flow hands it: the day, its timed items in order, the next fixed
 * point, its gaps, and the bench waiting for those gaps. */
export interface StartupFirstDay {
  day: Day;
  timed: Item[];
  next: Item | null;
  gaps: Gap[];
  bench: Item[];
}

export function firstDayView(days: readonly Day[], items: readonly Item[]): StartupFirstDay | null {
  const day = days[0];
  if (!day) return null;
  const dayItems = items.filter((i) => i.dayId === day.id && i.status !== 'dropped');
  const timed = dayItems
    .filter((i) => i.startMin !== null)
    .sort((a, b) => (a.startMin ?? 0) - (b.startMin ?? 0) || a.sortOrder - b.sortOrder);
  return {
    day,
    timed,
    next: nextAnchor(dayItems, 0),
    gaps: gapsForDay(day, dayItems),
    bench: dayItems.filter((i) => i.kind === 'bench'),
  };
}

/**
 * The anchor card's category tag and its status, as two separate
 * labels (iteration 6, set G judging): the old single "Flight ·
 * Fixed" mid dot label fused them into one shout. The category is
 * what the booking is; the status is that it is Fixed, and the
 * view pairs the status with a lock marker. A non booking anchor
 * has no category to name, so its tag is empty and the status
 * stands alone.
 */
export function anchorCategoryLabel(item: Item): string {
  if (item.kind === 'booking') {
    const sub = item.booking?.subtype;
    if (sub === 'flight') return 'Flight';
    if (sub === 'hotel') return 'Hotel';
    return 'Booking';
  }
  return '';
}

export const ANCHOR_STATUS_LABEL = 'Fixed';

/**
 * The anchor's time, with its meaning attached (iteration 6, set G
 * judging): a bare "8:40 AM" never said departure or arrival, or
 * whose clock it was. A flight's startMin is its departure in the
 * origin city's local time and its endMin the arrival in the
 * destination city's local time (the booking record's own
 * contract: fromCity and toCity name the two clocks), so the label
 * says both plainly, each with its city when the booking carries
 * one. Anything else keeps the plain clock label.
 */
export function anchorTimeLabel(item: Item): string {
  if (item.startMin === null) return 'No set time';
  const start = minutesToLabel(item.startMin);
  if (item.kind === 'booking' && item.booking?.subtype === 'flight') {
    const b = item.booking;
    const departs = 'Departs ' + start + (b.fromCity ? ', ' + b.fromCity + ' time' : '');
    if (typeof item.endMin === 'number' && item.endMin !== item.startMin) {
      return (
        departs +
        ' · Arrives ' +
        minutesToLabel(item.endMin) +
        (b.toCity ? ', ' + b.toCity + ' time' : '')
      );
    }
    return departs;
  }
  return start;
}

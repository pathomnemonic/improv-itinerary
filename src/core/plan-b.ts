// Plan B: what happens if a booking falls through, derived entirely
// from the trip's own data (UI-SPEC.md, "Plan B and cut order": every
// booking carries a Plan B block in its expansion: the fallback if
// this fails, the operator, the alternate).
//
// Everything here is read off records the traveler already has:
//   * bench alternatives: planned bench Ideas for the same place and
//     the same part of the day, the raw material a fallback is made of;
//   * the checks tied to this booking (a Check names its item, or its
//     generator sourceRef does), with their deadlines;
//   * the booking's own cutoffs from BookingDetails, stated plainly;
//   * the booking's cancellation deadline and policy snippet from
//     BookingDetails, as a money line quoting the snippet as written
//     (never a refund eligibility verdict, which the data cannot
//     support);
//   * the provider and reference, the operator contact the model has.
// Nothing is invented: a booking with no bench alternative nearby says
// so, in words, instead of dressing up a guess as a fallback. There is
// no "next departure" or "fare rule" line because the model carries no
// schedule or fare data to derive one from; inventing either would
// break the app's rule that deterministic code only states what the
// data supports.
//
// Place matching, stated plainly: bench Ideas carry no structured
// place in the model, so a bench item on the booking's own day with no
// place of its own counts as that day's place. A bench item that does
// name a place (through booking details of its own) must name the same
// place as the booking. Stays span nights, so their bench pool covers
// every day the stay covers, read off the booking's check out date or
// its night count (an undated stay keeps the original shape: its own
// day plus the following one). Transport bookings draw on their own
// pool instead, stated with the transport rule below; every other
// booking's bench pool is its own day only.
//
// Transport bookings (flights and the transport subtype) play by a
// stricter rule (panel decision, Nov 29, 2026: the GenAI pair,
// Claude Opus 4.6 and GPT 6.1 Sol, unanimous; this replaces the old
// deliberate behavior the suite used to pin). A Plan B must answer
// the failure that happened: a fallen flight is answered by other
// transport, never by a sightseeing pick. So a transport booking's
// alternatives are only the trip's other transport (bookings, or
// bench items carrying transport booking details), and when the trip
// holds none, the block says so plainly and points at rebooking with
// the carrier. The sightseeing picks are still on the card, under
// their own heading, as things to do while delayed: filling time is
// not recovery, and the card no longer confuses the two.
//
// Purity: inputs are never mutated.

import type { BookingCutoff, Check, Day, Daypart, Item } from './types';
import { dateLabel, durationWords, minutesToLabel } from './time';

export type { Daypart };

export function daypartOf(startMin: number | null): Daypart | null {
  if (startMin === null || !Number.isFinite(startMin)) return null;
  if (startMin < 720) return 'morning';
  if (startMin < 1020) return 'afternoon';
  return 'evening';
}

const DAYPART_LABEL: Record<Daypart, string> = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  evening: 'Evening',
};

export interface PlanBAlternative {
  itemId: string;
  title: string;
  /** Where and when the alternative sits, in traveler words. */
  when: string;
}

export interface PlanBCheckLine {
  checkId: string;
  title: string;
  deadline: string; // display label
  done: boolean;
}

export interface PlanBCutoffLine {
  label: string;
  when: string; // display label
}

export interface PlanB {
  bookingId: string;
  intro: string;
  alternatives: PlanBAlternative[];
  /** Set exactly when there are no alternatives: the honest empty line. */
  noAlternativeLine: string | null;
  /**
   * Transport bookings only: the sightseeing picks the old rule
   * offered as the fallback, kept on the card under their own
   * heading ("Things to do while delayed") instead of dressed up as
   * a Plan B. Empty for every other booking, and empty when the
   * trip holds no such picks.
   */
  delayIdeas: PlanBAlternative[];
  checks: PlanBCheckLine[];
  cutoffs: PlanBCutoffLine[];
  /**
   * The money line for the booking's cancellation deadline, built
   * from BookingDetails.cancellationDeadlineISO and
   * cancellationPolicy: the deadline as a date (with its time when
   * one was printed) and the policy snippet exactly as the
   * confirmation wrote it, plus, when a deadline exists, the amount
   * at stake when the booking's own money data carries one (its
   * recorded total, or its balance due). Null when
   * the booking carries neither deadline nor snippet. It never
   * carries a refund eligibility verdict, because the data
   * supports none, and never an invented amount.
   */
  moneyLine: string | null;
  providerLine: string | null;
  /** Every line of the block in render order, intro first. */
  lines: string[];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Same rendering the expansion uses for cutoff instants: a UTC label
// for datetimes, a plain date label for dates.
function cutoffWhen(cutoff: BookingCutoff): string {
  if (!cutoff.atISO.includes('T')) return dateLabel(cutoff.atISO);
  const d = new Date(cutoff.atISO);
  if (Number.isNaN(d.getTime())) return cutoff.atISO;
  const h24 = d.getUTCHours();
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return (
    MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate() + ', ' + d.getUTCFullYear() + ', ' +
    h12 + ':' + mm + ' ' + suffix + ' UTC'
  );
}

// The cancellation deadline's rendering, deliberately NOT cutoffWhen:
// the stored ISO carries no zone, it is the confirmation's local wall
// time as printed. Parsing it as a Date and re-rendering in UTC
// shifted 11:59 PM Mar 9 to "Mar 10, 2027, 6:59 AM UTC" on a Phoenix
// device, contradicting the policy snippet quoted beside it (cross
// review, Nov 29, 2026). The date and time are rendered from the
// stored parts, with no zone claimed.
function cancellationWhen(iso: string): string {
  const date = iso.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return iso;
  const label = dateLabel(date);
  const time = iso.match(/T(\d{2}):(\d{2})/);
  if (!time) return label;
  const h24 = parseInt(time[1], 10);
  if (h24 > 23) return label;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return label + ', ' + h12 + ':' + time[2] + ' ' + suffix;
}

function placeKey(item: Item): string | null {
  const b = item.booking;
  if (!b) return null;
  const city = b.toCity || b.fromCity || '';
  if (city.trim()) return city.trim().toLowerCase();
  if (b.address && b.address.trim()) {
    const parts = b.address.split(',').map((p) => p.trim()).filter((p) => p.length > 0);
    if (parts.length > 0) return parts[parts.length - 1].toLowerCase();
  }
  return null;
}

function samePlace(booking: Item, candidate: Item): boolean {
  const a = placeKey(booking);
  const b = placeKey(candidate);
  return a === null || b === null || a === b;
}

function durationLabel(min: number): string {
  return 'about ' + durationWords(min);
}

function alternativeWhen(candidate: Item, day: Day, bookingDay: Day): string {
  const parts: string[] = [];
  if (day.id !== bookingDay.id) parts.push(dateLabel(day.date));
  const part = daypartOf(candidate.startMin);
  if (part) parts.push(DAYPART_LABEL[part]);
  if (candidate.startMin !== null) {
    parts.push(
      candidate.endMin !== null && candidate.endMin !== candidate.startMin
        ? minutesToLabel(candidate.startMin) + ' to ' + minutesToLabel(candidate.endMin)
        : minutesToLabel(candidate.startMin),
    );
  } else if (candidate.durationMin !== null) {
    parts.push(durationLabel(candidate.durationMin));
  } else {
    parts.push('No set time');
  }
  return parts.join(' · ');
}

const INTRO_BY_SUBTYPE: Record<string, string> = {
  flight: 'If this flight falls through:',
  hotel: 'If this stay falls through:',
  transport: 'If this transport falls through:',
  tour: 'If this tour falls through:',
  other: 'If this booking falls through:',
};

export const PLAN_B_NO_ALTERNATIVE_LINE =
  'No bench alternative is saved for this place and time of day, so there is no fallback on the plan yet. Bench an Idea for this day and it will show up here.';

/** The honest empty line for a transport booking: no other transport
 * is saved on the trip, so the fallback is the carrier, named when
 * the booking names one. */
export function planBNoTransportLine(provider: string): string {
  const who = provider.trim();
  return (
    'No other transport is saved on this trip, so there is no fallback on the plan. ' +
    (who
      ? 'Rebooking with ' + who + ' is the way to fix this leg.'
      : 'Rebooking with the carrier is the way to fix this leg.')
  );
}

/** Booking subtypes that move the traveler: a fallen one is answered
 * by other transport or by the carrier, never by sightseeing. */
const TRANSPORT_SUBTYPES: ReadonlySet<string> = new Set(['flight', 'transport']);

function isTransportItem(item: Item): boolean {
  return item.booking !== null && TRANSPORT_SUBTYPES.has(item.booking.subtype);
}

const MAX_ALTERNATIVES = 3;

export function buildPlanB(input: {
  booking: Item;
  days: readonly Day[];
  items: readonly Item[];
  checks: readonly Check[];
}): PlanB | null {
  const { booking, days, items, checks } = input;
  if (booking.kind !== 'booking' || !booking.booking) return null;
  const bookingDay = days.find((d) => d.id === booking.dayId) ?? null;
  const intro = INTRO_BY_SUBTYPE[booking.booking.subtype] ?? INTRO_BY_SUBTYPE.other;

  // The bench candidate pool: the booking's own day, plus, for a
  // stay, every day the stay covers. A stay that falls through is
  // replaced across all of its nights, not just the first one, so the
  // span is read off the booking itself: the days from check in up to
  // (not including) the check out date, or the night count when no
  // check out date is carried. An undated stay keeps the original
  // shape, its own day plus the following one.
  const bookingDayIdx = bookingDay ? days.findIndex((d) => d.id === bookingDay.id) : -1;
  const poolDays: Day[] = [];
  if (bookingDay && bookingDayIdx >= 0) {
    poolDays.push(bookingDay);
    if (booking.booking.subtype === 'hotel') {
      const { checkOutDate, nights } = booking.booking;
      if (checkOutDate && checkOutDate > bookingDay.date) {
        for (let i = bookingDayIdx + 1; i < days.length && days[i].date < checkOutDate; i++) {
          poolDays.push(days[i]);
        }
      } else if (nights !== undefined && nights > 1) {
        for (let i = bookingDayIdx + 1; i < days.length && i < bookingDayIdx + nights; i++) {
          poolDays.push(days[i]);
        }
      } else {
        const next = days[bookingDayIdx + 1];
        if (next) poolDays.push(next);
      }
    }
  }
  const poolDayIds = new Set(poolDays.map((d) => d.id));
  const dayById = new Map(days.map((d) => [d.id, d] as const));
  const bookingPart = daypartOf(booking.startMin);

  const inPool = (i: Item): boolean =>
    i.status === 'planned' &&
    i.id !== booking.id &&
    poolDayIds.has(i.dayId) &&
    samePlace(booking, i) &&
    (bookingPart === null ||
      daypartOf(i.startMin) === null ||
      daypartOf(i.startMin) === bookingPart);
  const byPlanOrder = (a: Item, b: Item): number => {
    // The booking's own day first, timed Ideas before untimed ones,
    // then bench order.
    const dayDelta =
      (a.dayId === booking.dayId ? 0 : 1) - (b.dayId === booking.dayId ? 0 : 1);
    if (dayDelta !== 0) return dayDelta;
    const timedDelta = (a.startMin === null ? 1 : 0) - (b.startMin === null ? 1 : 0);
    if (timedDelta !== 0) return timedDelta;
    return a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  };
  const benchPool = items.filter((i) => i.kind === 'bench' && inPool(i));
  // A transport booking's Plan B is other transport only, from
  // wherever on the trip it is saved (a booking of its own, or a
  // bench item carrying transport booking details). Its sightseeing
  // bench pool is computed alongside, as delay ideas, never as the
  // fallback. Every other booking keeps the bench pool as before.
  //
  // Transport candidates draw on their own pool, not the bench pool:
  // the booking's day plus the following day (the morning after is
  // the classic rebooking), the same place, and NO daypart filter.
  // The bench pool's daypart rule exists to keep sightseeing
  // plausible; applied to transport it silently dropped the earliest
  // fallback of another part of day, which is exactly the departure a
  // stranded traveler takes.
  const transportDayIds = new Set<string>();
  if (bookingDay && bookingDayIdx >= 0) {
    transportDayIds.add(bookingDay.id);
    const next = days[bookingDayIdx + 1];
    if (next) transportDayIds.add(next.id);
  }
  const inTransportPool = (i: Item): boolean =>
    i.status === 'planned' &&
    i.id !== booking.id &&
    transportDayIds.has(i.dayId) &&
    samePlace(booking, i);
  const transportBooking = isTransportItem(booking);
  const candidates = transportBooking
    ? items.filter((i) => inTransportPool(i) && isTransportItem(i)).sort(byPlanOrder)
    : benchPool.sort(byPlanOrder);
  const delayPool = transportBooking
    ? benchPool.filter((i) => !isTransportItem(i)).sort(byPlanOrder)
    : [];

  // A pool candidate whose dayId does not resolve in dayById (one
  // corrupt record in the trip read) is skipped, not asserted: it
  // loses its own slot only, and the block still builds from the
  // candidates that do resolve.
  const resolvable = (i: Item): boolean => dayById.has(i.dayId);
  const toAlternative = (i: Item): PlanBAlternative => ({
    itemId: i.id,
    title: i.title,
    when: alternativeWhen(i, dayById.get(i.dayId) as Day, bookingDay as Day),
  });
  const alternatives: PlanBAlternative[] = candidates
    .filter(resolvable)
    .slice(0, MAX_ALTERNATIVES)
    .map(toAlternative);
  const delayIdeas: PlanBAlternative[] = delayPool
    .filter(resolvable)
    .slice(0, MAX_ALTERNATIVES)
    .map(toAlternative);
  const noAlternativeLine =
    alternatives.length === 0
      ? transportBooking
        ? planBNoTransportLine(booking.booking.provider)
        : PLAN_B_NO_ALTERNATIVE_LINE
      : null;

  const checkLines: PlanBCheckLine[] = checks
    .filter((c) => c.itemId === booking.id || c.sourceRef === booking.id)
    .slice()
    .sort((a, b) => a.deadline.localeCompare(b.deadline))
    .map((c) => ({ checkId: c.id, title: c.title, deadline: dateLabel(c.deadline), done: c.done }));

  const cutoffLines: PlanBCutoffLine[] = booking.booking.cutoffs
    .slice()
    .sort((a, b) => a.atISO.localeCompare(b.atISO))
    .map((c) => ({ label: c.label, when: cutoffWhen(c) }));

  const cancellationDeadline = booking.booking.cancellationDeadlineISO?.trim() ?? '';
  const cancellationPolicy = booking.booking.cancellationPolicy?.trim() ?? '';
  let moneyLine: string | null = null;
  if (cancellationDeadline || cancellationPolicy) {
    const parts: string[] = [];
    if (cancellationDeadline) {
      parts.push('Cancellation deadline: ' + cancellationWhen(cancellationDeadline));
    }
    if (cancellationPolicy) parts.push('Policy as written: ' + cancellationPolicy);
    // The amount at stake, appended only when a cancellation
    // deadline exists: the amount is what the deadline puts at
    // stake, so a policy snippet on its own (a booking can carry
    // the snippet and money data with no deadline read) gets no
    // amount line (cross review finding 2, Nov 29, 2026).
    //
    // The amount is stated only from the booking's own money data:
    // the item's recorded cost and the balance due as printed (the
    // booking's balance fields). No money data, no amount: an amount
    // is never invented, and the line never turns the amount into a
    // refund eligibility verdict, which the data cannot support.
    //
    // Wording (cross review finding 4, Nov 29, 2026): the cost is
    // stated as the booking's total, never as "total paid". Apply
    // writes costAmount from the confirmation's extracted printed
    // total, but a hand entered cost on a manually created booking
    // lands in the same fields, and this function receives only the
    // item: nothing here can establish which provenance a given
    // cost has, or that anything was paid at all. "Total" is the
    // honest form for both cases.
    const atStake: string[] = [];
    if (cancellationDeadline) {
      if (
        booking.costAmount !== null &&
        Number.isFinite(booking.costAmount) &&
        booking.costAmount > 0
      ) {
        atStake.push(
          'Amount at stake: ' +
            booking.costAmount.toFixed(2) +
            (booking.costCurrency ? ' ' + booking.costCurrency : '') +
            ' total',
        );
      }
      const balanceDue = booking.booking.balanceDueAmount;
      if (typeof balanceDue === 'number' && Number.isFinite(balanceDue) && balanceDue > 0) {
        atStake.push(
          (atStake.length > 0 ? 'plus ' : 'Amount at stake: ') +
            balanceDue.toFixed(2) +
            (booking.booking.balanceDueCurrency ? ' ' + booking.booking.balanceDueCurrency : '') +
            ' balance due',
        );
      }
    }
    if (atStake.length > 0) parts.push(atStake.join(' '));
    moneyLine = parts.join('. ') + '.';
  }

  const provider = booking.booking.provider.trim();
  const reference = booking.booking.reference.trim();
  const providerLine = provider
    ? 'Booked with ' + provider + (reference ? ', reference ' + reference + '.' : '.')
    : reference
      ? 'Booking reference ' + reference + '.'
      : null;

  const lines: string[] = [intro];
  for (const alt of alternatives) lines.push('Instead: ' + alt.title + ' (' + alt.when + ').');
  if (noAlternativeLine) lines.push(noAlternativeLine);
  for (const cutoff of cutoffLines) lines.push(cutoff.label + ': ' + cutoff.when + '.');
  if (moneyLine) lines.push(moneyLine);
  for (const check of checkLines) {
    lines.push('To do: ' + check.title + ', by ' + check.deadline + (check.done ? ' (done).' : '.'));
  }
  if (providerLine) lines.push(providerLine);

  return {
    bookingId: booking.id,
    intro,
    alternatives,
    noAlternativeLine,
    delayIdeas,
    checks: checkLines,
    cutoffs: cutoffLines,
    moneyLine,
    providerLine,
    lines,
  };
}

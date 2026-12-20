// Stay presence on every day a stay covers.
//
// A stay booking item lives on its check in day only: that is where
// the booking record belongs, and it is never moved or duplicated.
// But the traveler is still staying at the property on every later
// night of the stay, and a day view that shows nothing about it on
// those days reads as if the night were unbooked. This module is the
// day coverage computation the day views (Plan day cards, the Today
// journey) share: given the trip's days and items, it says which
// stays cover a given day, so the view can render the full booking on
// the check in day as it always has and a slim "Staying at" line on
// each later covered day.
//
// Coverage is the check in day through the night before check out:
// the check out day itself is not a night at the property. Dates come
// from the booking's own check in and check out dates when it carries
// them; a stay with a check in date (or a home day) and a night count
// but no check out date covers that many nights from check in. A stay
// whose dates cannot be read covers only its home day, exactly the
// pre existing behavior, rather than inventing nights.

import { addDays, daysBetween } from './time';
import type { Day, Item } from './types';

export interface StayPresence {
  /** The stay's booking item (which lives on its check in day). */
  item: Item;
  /** The property name the slim line speaks. */
  propertyName: string;
  /** The ISO date this presence is for. */
  date: string;
  /** True on the check in day, where the full booking renders. */
  isCheckInDay: boolean;
  /** Which night of the stay this date is (1 on the check in day), or null when unknown. */
  night: number | null;
  /** How many nights the stay covers in all, or null when unknown. */
  nights: number | null;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isStayItem(item: Item): boolean {
  return (
    item.kind === 'booking' &&
    item.booking !== null &&
    item.booking.subtype === 'hotel' &&
    item.status !== 'dropped'
  );
}

/**
 * The ISO dates a stay covers: check in through the night before
 * check out. Falls back to nights from check in when no check out
 * date is carried. A check out on or before check in is a zero or
 * negative length stay and covers nothing, not even the check in
 * date: the check out day is never a night at the property. No
 * check in date at all also covers nothing.
 */
export function stayCoveredDates(
  checkInDate: string | null | undefined,
  checkOutDate: string | null | undefined,
  nights: number | null | undefined,
): string[] {
  if (!checkInDate || !ISO_DATE.test(checkInDate)) return [];
  if (checkOutDate && ISO_DATE.test(checkOutDate)) {
    const span = daysBetween(checkInDate, checkOutDate);
    if (Number.isInteger(span) && span >= 1) {
      return Array.from({ length: span }, (_, i) => addDays(checkInDate, i));
    }
    return [];
  }
  if (nights !== null && nights !== undefined && Number.isInteger(nights) && nights >= 1) {
    return Array.from({ length: nights }, (_, i) => addDays(checkInDate, i));
  }
  return [checkInDate];
}

/**
 * Every stay covering the given day, in the stays' own order. The
 * check in date comes from the booking details when present, else
 * from the date of the day the booking item lives on. Days are the
 * trip's days, used only to resolve that home day fallback.
 */
export function stayPresenceForDay(
  day: Day,
  days: readonly Day[],
  items: readonly Item[],
): StayPresence[] {
  const dateByDayId = new Map(days.map((d) => [d.id, d.date] as const));
  const out: StayPresence[] = [];
  for (const item of items) {
    if (!isStayItem(item)) continue;
    const booking = item.booking;
    if (!booking) continue;
    const checkInDate = booking.checkInDate ?? dateByDayId.get(item.dayId) ?? null;
    const covered = stayCoveredDates(checkInDate, booking.checkOutDate, booking.nights);
    if (!covered.includes(day.date)) continue;
    const index = covered.indexOf(day.date);
    out.push({
      item,
      propertyName: item.title,
      date: day.date,
      night: covered.length > 1 || booking.checkOutDate || booking.nights ? index + 1 : null,
      nights: covered.length > 1 || booking.checkOutDate || booking.nights ? covered.length : null,
      // The booking's home day is its check in day for rendering,
      // even when the booking's printed check in date falls on a
      // different trip day: the full booking card already renders
      // on the home day, so that day must not also get the slim
      // "Staying at" line.
      isCheckInDay: day.id === item.dayId || day.date === checkInDate,
    });
  }
  return out;
}

/** The slim line a covered day speaks for a stay, e.g. "Staying at Casa Alfama Suites". */
export function stayingAtLine(presence: StayPresence): string {
  return 'Staying at ' + presence.propertyName;
}

/**
 * Stays whose check out falls on this day: the morning the traveler
 * leaves the property. The day shows a quiet "Check out" line in the
 * lodging band, since the property is no longer a night here.
 */
export function stayCheckOutsForDay(
  day: Day,
  items: readonly Item[],
): { item: Item; propertyName: string }[] {
  const out: { item: Item; propertyName: string }[] = [];
  for (const item of items) {
    if (!isStayItem(item)) continue;
    if (item.booking?.checkOutDate === day.date) {
      out.push({ item, propertyName: item.title });
    }
  }
  return out;
}

/** The band's second line: "Night 2 of 4", "Check in", or "Check out". */
export function stayNightLabel(presence: Pick<StayPresence, 'night' | 'nights' | 'isCheckInDay'>): string {
  if (presence.night !== null && presence.nights !== null) {
    return 'Night ' + presence.night + ' of ' + presence.nights;
  }
  return presence.isCheckInDay ? 'Check in' : 'Tonight';
}

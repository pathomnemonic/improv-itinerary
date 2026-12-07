// Ghost Trails: a finished (or planned) trip published as a walkable
// trail of places, built entirely from the itinerary. A friend's trip can
// load a trail as a ghost path over their own; this module builds the
// trail itself.
//
// A trail is a PUBLISHED payload, so it follows the share sanitizer's
// discipline (src/core/share.ts), tightened to city level:
//   * Allowlist by construction. A stop is built field by field from named
//     sources only: flight fromCity and toCity, other bookings' toCity or
//     fromCity, and hotel addresses reduced to their city. Day titles are
//     NOT a source: a title like "Day one" is a label for the day, not a
//     place, and building a stop from it published a line the traveler
//     never walked. A trip whose bookings name no places has no stops
//     and renders the real empty state.
//     Booking references, providers, costs, cutoffs, street addresses,
//     notes, and traveler names are never read into a stop.
//   * Every emitted string still runs through shareTextFindings, and any
//     finding fails the whole build closed with a ShareSafetyError. A
//     city is structural (dropping one would corrupt the route), so the
//     trail refuses to publish rather than publish a partial route.
//   * Dates are relative only: stops carry day numbers (Day 1, Day 2)
//     counted from the trip's first day. No absolute date, and nothing
//     finer than a day, ever appears in the payload.
//   * Asynchronous by design: a trail describes a route that was walked
//     or is planned, never where anyone is now. The type encodes that:
//     `live` is the literal false, and there is no timestamp field.
//
// Items that feed a stop follow the share view's eligibility: shared
// visibility only (private items never leave the device), planned or done
// (dropped items did not happen), and no branch membership (an undecided
// alternative is not the route that was walked).

import type { Day, Item, Trip } from './types';
import {
  ShareSafetyError,
  shareTextFindings,
  type ShareFinding,
  type ShareFindingCategory,
} from './share';
import { daysBetween } from './time';

export interface GhostTrailStop {
  /** City level place name, and nothing finer. */
  readonly city: string;
  /** First day in this place, 1 based from the trip's first day. */
  readonly firstDay: number;
  /** Last day in this place, 1 based. Extends while no new place appears. */
  readonly lastDay: number;
}

export interface GhostTrail {
  readonly tripId: string;
  /** Number of days the trail spans, first day to last day. */
  readonly dayCount: number;
  readonly stops: readonly GhostTrailStop[];
  /**
   * A trail is asynchronous by design: it is published after the fact and
   * never carries live location. This field is the literal false so a
   * live trail cannot be represented in this type.
   */
  readonly live: false;
}

// The text hygiene mirrors src/core/share.ts (which does not export its
// helpers): invisible characters that could split a token past a scan are
// stripped, control characters become spaces, and text is capped.
const MAX_TEXT = 200;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/g;
// eslint-disable-next-line no-control-regex
const INVISIBLE_CHARS = /[\u00AD\u034F\u180E\u200B-\u200D\u2060-\u2064\uFEFF\u{E0000}-\u{E007F}]/gu;

function cleanText(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.replace(INVISIBLE_CHARS, '').replace(CONTROL_CHARS, ' ').trim();
  return t.length > 0 ? t.slice(0, MAX_TEXT) : null;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

// The regex alone accepts month 13; a trail day must be a real date.
function isRealIsoDate(v: unknown): v is string {
  if (typeof v !== 'string' || !ISO_DATE.test(v)) return false;
  const y = Number(v.slice(0, 4));
  const mo = Number(v.slice(5, 7));
  const d = Number(v.slice(8, 10));
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

// The city an address belongs to, or null when the address cannot be
// reduced to one with confidence. A trail is published, so the reduction
// is stricter than a display heuristic: the address must have a city
// segment (the last comma segment, with a leading postcode stripped),
// and that segment must not itself look like a street (a digit left in
// it, or a street suffix as its last word). "88 Rua Augusta, Lisbon"
// gives "Lisbon"; a lone "456 Oak Avenue" gives null, and the booking
// contributes no place rather than publishing a street as a city.
const STREET_SUFFIX =
  /^(street|st|avenue|ave|road|rd|boulevard|blvd|lane|ln|drive|dr|court|ct|place|pl|terrace|ter|highway|hwy|parkway|pkwy|way|square|sq|circle|cir)$/i;

function cityFromAddress(address: string): string | null {
  const segments = address
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '');
  if (segments.length < 2) return null;
  const tail = segments[segments.length - 1]
    .replace(/\.$/, '')
    .replace(/^\d{3,6}\s+/, '')
    .trim();
  if (tail === '' || /\d/.test(tail)) return null;
  const words = tail.split(/\s+/);
  if (STREET_SUFFIX.test(words[words.length - 1])) return null;
  return tail;
}

function isTrailItem(item: Item, tripId: string, includePrivate: boolean): boolean {
  return (
    item.tripId === tripId &&
    // Private items never leave the device, whatever their content. The
    // owner's own on device view may include them: items are private by
    // default and nothing marks one shared, so shared only was always blank.
    (includePrivate || item.visibility === 'shared') &&
    // Dropped items did not happen.
    (item.status === 'planned' || item.status === 'done') &&
    // Branch items belong to an undecided or alternative plan.
    item.branchId == null
  );
}

function compareItems(a: Item, b: Item): number {
  const sa = a.startMin;
  const sb = b.startMin;
  if (sa !== sb) {
    if (sa === null) return 1;
    if (sb === null) return -1;
    return sa - sb;
  }
  if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

// The cities one day touches, in the order the day reaches them. Only
// bookings name places in the model; anchors and bench items are stops
// within a place, not the place itself.
function citiesForDay(day: Day, items: readonly Item[]): string[] {
  const dayItems = items
    .filter((i) => i.dayId === day.id)
    .slice()
    .sort(compareItems);
  const cities: string[] = [];
  const push = (raw: string | null | undefined): void => {
    const city = cleanText(raw ?? null);
    if (city !== null) cities.push(city);
  };
  for (const item of dayItems) {
    const booking = item.kind === 'booking' ? item.booking : null;
    if (booking === null) continue;
    if (booking.subtype === 'flight') {
      push(booking.fromCity);
      push(booking.toCity);
    } else if (booking.subtype === 'hotel') {
      if (booking.address) push(cityFromAddress(booking.address));
    } else {
      // A train, bus, or tour booking touches both ends of its leg.
      if (booking.fromCity || booking.toCity) {
        push(booking.fromCity);
        push(booking.toCity);
      } else if (booking.address) {
        push(cityFromAddress(booking.address));
      }
    }
  }
  // No booking named a place: the day contributes no place. The day's
  // title is never a substitute (see the header): titles are labels,
  // not places, and a title derived stop would invent a route.
  return cities;
}

export function cityKey(city: string): string {
  return city.trim().toLowerCase().replace(/\s+/g, ' ');
}

// shareTextFindings returns masked descriptions ("currency \"$1*0\"").
// The category is the first token; the masked description rides along as
// the finding's match, so the ShareSafetyError message stays masked too.
function findingsFor(text: string): ShareFinding[] {
  return shareTextFindings(text).map((desc) => ({
    category: desc.slice(0, desc.indexOf(' ')) as ShareFindingCategory,
    match: desc,
  }));
}

export interface TrailOptions {
  /** The traveler's own device view: use every live booking's city, private or not. */
  includePrivate?: boolean;
}

export function buildGhostTrail(trip: Trip, days: Day[], items: Item[], options: TrailOptions = {}): GhostTrail {
  const tripDays = days
    .filter((d) => d.tripId === trip.id && isRealIsoDate(d.date))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const tripItems = items.filter((i) => isTrailItem(i, trip.id, options.includePrivate === true));

  const stops: { city: string; firstDay: number; lastDay: number }[] = [];
  let dayCount = 0;
  if (tripDays.length > 0) {
    const firstDate = tripDays[0].date;
    const visit = (city: string, dayNumber: number): void => {
      const current = stops.length > 0 ? stops[stops.length - 1] : null;
      if (current !== null && cityKey(current.city) === cityKey(city)) {
        if (dayNumber > current.lastDay) current.lastDay = dayNumber;
      } else {
        stops.push({ city, firstDay: dayNumber, lastDay: dayNumber });
      }
    };
    for (const day of tripDays) {
      const dayNumber = daysBetween(firstDate, day.date) + 1;
      if (dayNumber > dayCount) dayCount = dayNumber;
      const cities = citiesForDay(day, tripItems);
      for (const city of cities) visit(city, dayNumber);
      // A day that reaches no new place is still spent in the current
      // one: the traveler is somewhere until a new place appears.
      if (cities.length === 0 && stops.length > 0) {
        const current = stops[stops.length - 1];
        if (dayNumber > current.lastDay) current.lastDay = dayNumber;
      }
    }
  }

  // Fail closed: every string the trail emits is scanned, and any finding
  // blocks the whole trail. Matches stay masked through ShareSafetyError.
  const findings: ShareFinding[] = [];
  for (const stop of stops) findings.push(...findingsFor(stop.city));
  if (findings.length > 0) throw new ShareSafetyError(findings);

  return Object.freeze({
    tripId: trip.id,
    dayCount,
    stops: Object.freeze(stops.map((s) => Object.freeze({ ...s }))),
    live: false as const,
  });
}

// src/core/wrapped.ts
//
// End of trip "wrapped" recap for Improv Itinerary. Pure functions only: no I/O, no
// clock reads, no mutation of inputs.
//
// Data notes, grounded strictly in core/types.ts:
//
// - Countries are derived from the trip's actual items and stays, never
//   from trip.destinations: those strings are whatever the traveler
//   typed (cities, regions, nicknames) and say nothing reliable about
//   countries. Each day's city comes from cityForDay (core/jit.ts, the
//   album's derivation: where the traveler sleeps, then where the day's
//   flights land, then booking addresses, then a departure city), and
//   each item's own booking places are read too: arrival cities
//   (toCity) and the address tail of stays, tours, and other bookings
//   at their destination. A departure city (fromCity) never counts,
//   and neither does a flight or transport booking's address (a
//   departure airport or station): leaving a place is not visiting
//   it. Counting departures once turned the sample Lisbon and Porto
//   trip into "2 countries" purely because its inbound flight left
//   London (phase 1 capture). A city becomes a country only through
//   the catalogs:
//   PLACE_CANDIDATES, the dish data, and LODGING_AREAS each record a
//   country per city, and a name that is itself a catalog country also
//   counts. A place no catalog knows contributes nothing, honestly:
//   a trip whose places are all uncataloged reports 0 countries.
//
// - Dishes: the traveler picks dishes in the builder (DishSeed picks
//   from src/data/places.ts, also handed in explicitly via
//   WrappedInput.dishPicks) and picks from the launch dish dataset
//   (src/data/dishes.ts). A dish counts as picked when it was handed
//   in or when a trip item references it: the builder writes meal
//   items whose notes open with "Dish: <name> (<local name>)" and
//   whose title is the dish's venue archetype, and a traveler written
//   item counts only when its whole title is the dish name. A bare
//   substring in a longer title never counts: "Read about pizza
//   history at the museum" mentions pizza, it is not a dish tried.
//   A picked dish counts as
//   tried only when a done item references it. dishesPicked and
//   dishesTried are distinct dish counts, so the pair reads honestly
//   as "dishes tried of the ones picked".
//
// - Photos: WrappedInput.photos is the trip's photo collection (the
//   services layer's PhotoRecord satisfies the slice). photosTaken
//   counts distinct photo ids in it; omitted, it is 0.
//
// - Swaps and bench promotions are counted through core/heuristics.ts,
//   the one definition the trip wrapped and the evening recap share. See
//   that module for the heuristic and its limits.
//
// - itemsPlanned counts the plan itself: non bench items the traveler
//   kept, meaning status 'planned' or 'done'. Dropped items are excluded,
//   and bench items are ideas, not the plan, so they never inflate the
//   denominator. Ideas that were never used are reported on their
//   own line as benchIdeasUnused. itemsDone counts done items in the same
//   population, so completionRatio = itemsDone / itemsPlanned falls in
//   [0, 1]. When nothing was planned the ratio is null, not 0: 0 would
//   claim the traveler did none of a plan that never existed.
//
// - bookingsBySubtype counts non-dropped items of kind 'booking' whose
//   booking (BookingDetails) is non-null, keyed by booking.subtype. Every
//   subtype is present, with a value of 0 when it has no bookings.
//
// - totalDays is the number of Day records for the trip. Day records are the
//   source of truth, so trip.startDate and trip.endDate are not used.
//
// - busiestDay is the id of the day with the most 'done' items. Ties go to
//   the earliest day by date, then by id. It is null when no day has a done item.
//
// - longestDayMinutes is the maximum, over days, of the derived timed span
//   (endMin - startMin) from deriveDayTimes in derive.ts. That function already
//   ignores bench items and dropped items. Branch selections are not applied
//   because Branch records are not part of the input. Under visibleUnderBranch
//   semantics with no selection, every option shows, so all branch options count.
//   The value is 0 when no day has timed items.
//
// - All inputs are filtered to trip.id. Records from other trips are ignored.

import { countryForPlace as gazetteerCountryForPlace } from '../data/gazetteer';
import type { BookingSubtype, Check, Day, Item, ItemEvent, Trip } from './types';
import { durationWords } from './time';
import { deriveDayTimes } from './derive';
import { countBenchPromotions, countSwaps } from './heuristics';
import { cityForDay } from './jit';
import { DISH_SEEDS, PLACE_CANDIDATES, type DishSeed } from '../data/places';
import { DISH_RECORDS } from '../data/dishes';
import { LODGING_AREAS } from '../data/lodging-areas';

// The structural slice of a photo record the wrapped needs. The
// service layer's PhotoRecord satisfies this shape.
export interface WrappedPhoto {
  id: string;
  tripId?: string | null;
}

export interface WrappedInput {
  trip: Trip;
  days: Day[];
  items: Item[];
  events: ItemEvent[];
  checks: Check[];
  // The trip's photos (services/photos.ts records). photosTaken counts
  // the distinct ids among those belonging to this trip. Omitted, the
  // count is 0: the wrapped never invents a photo count.
  photos?: readonly WrappedPhoto[];
  // The dishes the traveler picked in the builder, when the caller
  // still has the pick list. Picks are also derived from the trip's
  // items (see the data notes above), so callers without the list
  // still get honest counts for built trips.
  dishPicks?: readonly DishSeed[];
  // The current moment, as an ISO date or datetime, supplied by the
  // caller (this module never reads a clock). It decides only the
  // preview flag: a trip whose end date is still ahead is a poster in
  // progress, not a keepsake. Omitted, the trip is treated as finished,
  // the historical behavior for callers that do not track "now".
  nowISO?: string;
}

export interface WrappedStats {
  totalDays: number;
  // Distinct countries derived from the trip's items and stays through
  // the catalogs (see the data notes above). Never destination strings.
  countriesCount: number;
  // The derived country names, sorted, behind countriesCount.
  countries: string[];
  // Distinct dishes the traveler picked (builder picks and dishes the
  // trip's items reference), and of those, the ones a done item shows
  // were actually tried.
  dishesPicked: number;
  dishesTried: number;
  // Distinct photos in the trip's photo collection.
  photosTaken: number;
  itemsDone: number;
  itemsPlanned: number;
  // Null when nothing was planned: there is no ratio to report.
  completionRatio: number | null;
  // Ideas still sitting unused at trip end (kind bench, status
  // planned). Reported apart so they never inflate the plan counts.
  benchIdeasUnused: number;
  swaps: number;
  benchPromotions: number;
  bookingsBySubtype: Record<BookingSubtype, number>;
  checksCompleted: number;
  checksTotal: number;
  busiestDay: string | null;
  longestDayMinutes: number;
  // True when the longest day carries a flight: a long travel day is a
  // different story from a long day on the ground, and the line says so.
  longestDayHasFlight: boolean;
  // True when the trip has not ended yet at the caller's "now": the
  // poster is a preview, framed as "so far", with no celebration line.
  preview: boolean;
}

export const BOOKING_SUBTYPES: readonly BookingSubtype[] = [
  'flight',
  'hotel',
  'tour',
  'transport',
  'other',
];

function emptyBookingCounts(): Record<BookingSubtype, number> {
  return { flight: 0, hotel: 0, tour: 0, transport: 0, other: 0 };
}

// ---------------------------------------------------------------------------
// Countries: city names from the trip's items and stays, mapped through
// the catalogs. Exact folded matches only, the catalogCityFor discipline
// (src/parse/tier1.ts): a fragment of a city name resolves to nothing,
// never to a guessed country.
// ---------------------------------------------------------------------------

function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

const CITY_TO_COUNTRY: ReadonlyMap<string, string> = (() => {
  const map = new Map<string, string>();
  const add = (city: string, country: string): void => {
    const key = fold(city);
    if (key && !map.has(key)) map.set(key, country);
  };
  for (const c of PLACE_CANDIDATES) add(c.city, c.country);
  for (const d of DISH_RECORDS) add(d.city, d.country);
  for (const d of DISH_SEEDS) add(d.city, d.country);
  for (const a of LODGING_AREAS) add(a.city, a.country);
  return map;
})();

const KNOWN_COUNTRIES: ReadonlyMap<string, string> = (() => {
  const map = new Map<string, string>();
  for (const country of CITY_TO_COUNTRY.values()) {
    const key = fold(country);
    if (key && !map.has(key)) map.set(key, country);
  }
  return map;
})();

/** The catalog country a place name belongs to, or null when no
 *  catalog knows it. A name that is itself a catalog country counts. */
function countryForPlaceName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return null;
  // "Lisbon, Portugal" style strings: the tail may be the country, the
  // head the city. Try the whole string first, then each side.
  const parts = trimmed.split(',').map((p) => p.trim()).filter((p) => p !== '');
  const candidates = [trimmed, ...parts];
  for (const candidate of candidates) {
    const byCity = CITY_TO_COUNTRY.get(fold(candidate));
    if (byCity) return byCity;
    const byCountry = KNOWN_COUNTRIES.get(fold(candidate));
    if (byCountry) return byCountry;
  }
  return gazetteerCountryForPlace(trimmed);
}

function addressTailCity(address: string): string | null {
  const tail = address.split(',').pop()?.trim() ?? '';
  const cleaned = tail.replace(/^\d{3,}\s+/, '').replace(/\.$/, '').trim();
  return cleaned === '' ? null : cleaned;
}

function isWordChar(ch: string): boolean {
  return /[\p{L}\p{N}]/u.test(ch);
}

/** True when needle occurs in text with a word boundary at both
 *  ends: the characters flanking the occurrence (when any) are not
 *  letters or digits. The dish matching discipline below, applied to
 *  place names: a bare substring would count a country for any title
 *  that merely contains a place name inside another word or an
 *  unrelated phrase ("a nice walk" is not the city of Nice). */
function includesWithWordBoundaries(text: string, needle: string): boolean {
  if (needle === '') return false;
  let idx = text.indexOf(needle);
  while (idx !== -1) {
    const beforeOk = idx === 0 || !isWordChar(text.charAt(idx - 1));
    const end = idx + needle.length;
    const afterOk = end === text.length || !isWordChar(text.charAt(end));
    if (beforeOk && afterOk) return true;
    idx = text.indexOf(needle, idx + 1);
  }
  return false;
}

function countriesForTrip(days: Day[], items: Item[]): string[] {
  const found = new Map<string, string>();
  const add = (name: string | null | undefined): void => {
    if (!name) return;
    const country = countryForPlaceName(name);
    if (country) found.set(fold(country), country);
  };
  for (const day of days) add(cityForDay(day, items)?.city);
  for (const item of items) {
    if (item.status === 'dropped') continue;
    const booking = item.booking;
    if (booking) {
      // Arrivals count; departures do not (see header). A flight or
      // transport booking's address is its departure airport or
      // station, so only stay, tour, and other bookings contribute
      // their address: that address is where the thing itself is.
      add(booking.toCity);
      if (booking.address && booking.subtype !== 'flight' && booking.subtype !== 'transport') {
        add(addressTailCity(booking.address));
      }
    }
    // A catalog place named in an item's title places the item too:
    // the sight itself is in the catalog with its country. Two
    // disciplines keep the scan honest. A flight or transport
    // booking's title names its departure side as readily as its
    // arrival ("Transfer from London Gatwick"), and departures never
    // count (see header), so those bookings are not title scanned at
    // all: their arrival already counts through toCity above. And
    // the match is on word boundaries, not a bare substring, so a
    // title that merely contains a place name inside another word
    // or an unrelated phrase counts nothing.
    const title = fold(item.title);
    if (title && booking?.subtype !== 'flight' && booking?.subtype !== 'transport') {
      for (const candidate of PLACE_CANDIDATES) {
        if (includesWithWordBoundaries(title, fold(candidate.name))) {
          add(candidate.city);
          break;
        }
      }
    }
  }
  return [...found.values()].sort((a, b) => a.localeCompare(b));
}

// ---------------------------------------------------------------------------
// Dishes: picked versus tried, matched the way the builder writes them.
// ---------------------------------------------------------------------------

interface DishEntry {
  key: string;
  dish: string;
  // Folded names an item may use for this dish: the dish name, its
  // local name, and the local name's Latin script tail (a local name
  // like "ผัดไทย phat thai" is named in titles by its Latin part).
  names: string[];
  venueArchetype: string;
}

function latinTail(localName: string): string {
  return localName.replace(/[^\p{L}\p{N}\s/'-]/gu, ' ').trim();
}

function dishEntry(dish: string, dishLocalName: string, venueArchetype: string): DishEntry {
  const names = new Set<string>();
  for (const raw of [dish, dishLocalName, latinTail(dishLocalName)]) {
    const folded = fold(raw);
    if (folded.length >= 3) names.add(folded);
  }
  // The two dish datasets do not always name the same dish the same
  // way ("Custard tart" versus "Custard tarts", "Pad Thai" as a dish
  // name in one and as the local name of "Stir fried rice noodles" in
  // the other), so the catalog merges entries that share a name and
  // keys dishes with a trailing s folded away.
  const folded = fold(dish);
  const key = folded.length > 3 && folded.endsWith('s') ? folded.slice(0, -1) : folded;
  return { key, dish, names: [...names], venueArchetype };
}

const DISH_CATALOG: readonly DishEntry[] = (() => {
  const entries: DishEntry[] = [];
  const byKey = new Map<string, DishEntry>();
  const add = (raw: { dish: string; dishLocalName: string; venueArchetype: string }): void => {
    const entry = dishEntry(raw.dish, raw.dishLocalName, raw.venueArchetype);
    const existing =
      byKey.get(entry.key) ??
      entries.find((e) => e.names.some((n) => entry.names.includes(n)));
    if (existing) {
      for (const name of entry.names) {
        if (!existing.names.includes(name)) existing.names.push(name);
      }
      byKey.set(entry.key, existing);
      return;
    }
    entries.push(entry);
    byKey.set(entry.key, entry);
  };
  for (const d of DISH_RECORDS) add(d);
  for (const d of DISH_SEEDS) add(d);
  return entries;
})();

// The dish an item's notes name, from the builder's dishNotes shape
// ("Dish: <name> (<local name>). Order: ..."), folded, or null.
function dishNameInNotes(notes: string): string | null {
  const m = /^\s*Dish:\s*(.+?)\s*(?:\(|\.|$)/m.exec(notes);
  return m ? fold(m[1]) : null;
}

function itemReferencesDish(item: Item, entry: DishEntry): boolean {
  const noted = dishNameInNotes(item.notes);
  if (noted !== null && entry.names.includes(noted)) return true;
  const title = fold(item.title);
  // The builder's venue archetype as a title counts only alongside a
  // Dish: notes line: an archetype alone ("Standing sushi bar" as a
  // place to pass by) does not prove the dish was picked or tried.
  if (noted !== null && title === fold(entry.venueArchetype)) return true;
  // A traveler written title counts only when the whole title is the
  // dish name. Bare substring matching false positives on any title
  // that merely mentions a generic dish name in passing.
  return entry.names.some((name) => title === name);
}

function dishCounts(
  items: Item[],
  dishPicks: readonly DishSeed[] | undefined,
): { picked: number; tried: number } {
  const picked = new Map<string, DishEntry>();
  const addPick = (entry: DishEntry): void => {
    if (!picked.has(entry.key)) picked.set(entry.key, entry);
  };
  for (const pick of dishPicks ?? []) {
    addPick(dishEntry(pick.dish, pick.dishLocalName, pick.venueArchetype));
  }
  // Picks derived from the items themselves, any status: a dish item
  // that was dropped or left on the bench was still picked.
  for (const item of items) {
    for (const entry of DISH_CATALOG) {
      if (itemReferencesDish(item, entry)) addPick(entry);
    }
  }
  let tried = 0;
  for (const entry of picked.values()) {
    if (items.some((i) => i.status === 'done' && itemReferencesDish(i, entry))) {
      tried += 1;
    }
  }
  return { picked: picked.size, tried };
}

function countPhotos(photos: readonly WrappedPhoto[] | undefined, tripId: string): number {
  const ids = new Set<string>();
  for (const photo of photos ?? []) {
    // Only photos positively scoped to this trip count. An undefined
    // or null tripId belongs to no known trip, never to every trip.
    if (photo.tripId !== tripId) continue;
    if (photo.id) ids.add(photo.id);
  }
  return ids.size;
}

function compareDays(a: Day, b: Day): number {
  if (a.date < b.date) return -1;
  if (a.date > b.date) return 1;
  if (a.id < b.id) return -1;
  if (a.id > b.id) return 1;
  return 0;
}

export function buildWrapped(input: WrappedInput): WrappedStats {
  const tripId = input.trip.id;
  const days = input.days.filter((d) => d.tripId === tripId);
  const items = input.items.filter((i) => i.tripId === tripId);
  const events = input.events.filter((e) => e.tripId === tripId);
  const checks = input.checks.filter((c) => c.tripId === tripId);

  // Item counts. Bench items are ideas, not the plan: they count only
  // toward benchIdeasUnused, never toward itemsPlanned or itemsDone.
  let itemsDone = 0;
  let itemsPlanned = 0;
  let benchIdeasUnused = 0;
  const bookingsBySubtype = emptyBookingCounts();
  for (const item of items) {
    if (item.status === 'dropped') continue;
    if (item.kind === 'bench') {
      if (item.status === 'planned') benchIdeasUnused += 1;
      continue;
    }
    itemsPlanned += 1;
    if (item.status === 'done') itemsDone += 1;
    if (item.kind === 'booking' && item.booking !== null) {
      bookingsBySubtype[item.booking.subtype] += 1;
    }
  }
  const completionRatio = itemsPlanned === 0 ? null : itemsDone / itemsPlanned;

  // Event counts, through the shared heuristics so the wrapped and the
  // evening recap agree.
  const itemById = new Map<string, Item>();
  for (const item of items) itemById.set(item.id, item);
  const swaps = countSwaps(events, itemById);
  const benchPromotions = countBenchPromotions(events, itemById);

  // Checks.
  const checksTotal = checks.length;
  const checksCompleted = checks.filter((c) => c.done).length;

  // Per day stats.
  const orderedDays = [...days].sort(compareDays);
  let busiestDay: string | null = null;
  let busiestCount = 0;
  let longestDayMinutes = 0;
  let longestDayHasFlight = false;
  for (const day of orderedDays) {
    const dayItems = items.filter((i) => i.dayId === day.id);

    // Bench items are ideas, not the plan (see the item counts
    // above): a tried bench idea does not make its day the busiest
    // day of the plan.
    const doneCount = dayItems.filter((i) => i.status === 'done' && i.kind !== 'bench').length;
    if (doneCount > busiestCount) {
      busiestCount = doneCount;
      busiestDay = day.id;
    }

    const t = deriveDayTimes(dayItems);
    if (t.startMin !== null && t.endMin !== null) {
      const span = Math.max(0, t.endMin - t.startMin);
      if (span > longestDayMinutes) {
        longestDayMinutes = span;
        longestDayHasFlight = dayItems.some(
          (i) => i.kind === 'booking' && i.booking?.subtype === 'flight' && i.status !== 'dropped',
        );
      }
    }
  }

  // Preview when the trip's end date is still in the future at the
  // caller's now. Dates compare as ISO date strings; a datetime "now"
  // contributes its date part. No now supplied: not a preview.
  const nowDate = input.nowISO ? input.nowISO.slice(0, 10) : null;
  const preview = nowDate !== null && input.trip.endDate > nowDate;

  const countries = countriesForTrip(days, items);
  const dishes = dishCounts(items, input.dishPicks);

  return {
    totalDays: days.length,
    countriesCount: countries.length,
    countries,
    dishesPicked: dishes.picked,
    dishesTried: dishes.tried,
    photosTaken: countPhotos(input.photos, tripId),
    itemsDone,
    itemsPlanned,
    completionRatio,
    benchIdeasUnused,
    swaps,
    benchPromotions,
    bookingsBySubtype,
    checksCompleted,
    checksTotal,
    busiestDay,
    longestDayMinutes,
    longestDayHasFlight,
    preview,
  };
}

function plural(n: number, word: string): string {
  return n + ' ' + word + (n === 1 ? '' : 's');
}

/** The empty state line for a trip with no days: there is no poster
 *  to fill in yet, and the view says so instead of presenting a grid
 *  of zeros as if they were the trip's final numbers. */
export const WRAPPED_EMPTY_LINE =
  'This trip has no days yet, so there is nothing to wrap up yet.';

/** The exact wording that labels a mid trip poster a preview. */
export const WRAPPED_MID_TRIP_LINE =
  'Mid trip preview: these numbers are so far, not final.';

/**
 * The summary card lines for the top of the Wrapped poster: the
 * headline counts a traveler looks for first, in plain sentences.
 * A preview poster frames its counts as so far. A trip with no days
 * gets the empty line alone, never a list of zeros.
 */
export function wrappedSummaryLines(stats: WrappedStats): string[] {
  if (stats.totalDays === 0) return [WRAPPED_EMPTY_LINE];
  const lines: string[] = [];
  if (stats.preview) lines.push(WRAPPED_MID_TRIP_LINE);
  lines.push(
    plural(stats.totalDays, 'day') +
      (stats.countriesCount > 0
        ? ' across ' +
          stats.countriesCount +
          ' ' +
          (stats.countriesCount === 1 ? 'country' : 'countries')
        : ''),
  );
  lines.push(
    stats.itemsPlanned > 0
      ? stats.itemsDone + ' of ' + plural(stats.itemsPlanned, 'planned stop') + ' done'
      : 'Nothing planned',
  );
  lines.push(plural(stats.photosTaken, 'photo') + ' taken');
  if (stats.dishesPicked > 0) {
    lines.push(
      stats.dishesTried +
        ' of ' +
        stats.dishesPicked +
        ' ' +
        (stats.dishesPicked === 1 ? 'dish' : 'dishes') +
        ' tried of the ones picked',
    );
  }
  if (stats.checksTotal > 0) {
    lines.push(stats.checksCompleted + ' of ' + stats.checksTotal + ' checks done');
  }
  return lines;
}

// A duration in minutes, written the way the whole app writes
// durations since iteration 8: spelled in words through the shared
// formatter (the Wrapped tile in src/ui/wrapped.ts reads the same
// helper). 770 reads "12 hours 50 minutes".
export function wrappedDurationLabel(minutes: number): string {
  return durationWords(minutes);
}

// Five or fewer short lines for a stats page. The tiles and the hero
// carry the bare numbers; these lines are the poster's sentences, so
// they narrate rather than restate: the hero already says "X of Y
// planned stops", and no line here repeats that shape. Every number
// shown comes from the stats; the one duration is formatted by
// wrappedDurationLabel, the same human form the tiles use, never as a
// raw minute count. A preview poster (trip not ended) frames every
// line as "so far" and never celebrates.
export function wrappedLines(stats: WrappedStats): string[] {
  if (stats.totalDays === 0) {
    return ['Your trip is still a blank page. Go make some days!'];
  }
  const lines: string[] = [];
  const span =
    plural(stats.totalDays, 'day') +
    (stats.countriesCount > 0
      ? ' across ' +
        stats.countriesCount +
        ' ' +
        (stats.countriesCount === 1 ? 'country' : 'countries')
      : ' of adventure');
  lines.push(stats.preview ? span + ' so far.' : span + '. What a ride!');
  if (stats.itemsPlanned > 0) {
    if (stats.itemsDone === stats.itemsPlanned) {
      lines.push('Every planned stop happened, just as written.');
    } else if (stats.itemsDone === 0) {
      lines.push(
        stats.preview
          ? 'The planned stops are still ahead of you.'
          : 'The planned stops stayed on paper; the trip had other ideas.',
      );
    } else {
      lines.push(
        'Of the ' +
          plural(stats.itemsPlanned, 'planned stop') +
          ', ' +
          stats.itemsDone +
          ' made it into the trip.',
      );
    }
  }
  if (stats.benchPromotions > 0 || stats.swaps > 0) {
    lines.push(
      plural(stats.benchPromotions, 'bench pick') + ' promoted, ' + plural(stats.swaps, 'swap') + ' made.',
    );
  }
  if (stats.dishesPicked > 0 || stats.photosTaken > 0) {
    const parts: string[] = [];
    if (stats.dishesPicked > 0) {
      parts.push(
        stats.dishesTried +
          ' of ' +
          stats.dishesPicked +
          ' ' +
          (stats.dishesPicked === 1 ? 'dish' : 'dishes') +
          ' tried of the ones picked',
      );
    }
    if (stats.photosTaken > 0) {
      parts.push(plural(stats.photosTaken, 'photo') + ' taken');
    }
    lines.push(parts.join(', ') + '.');
  }
  if (stats.longestDayMinutes > 0) {
    lines.push(
      'Longest planned day: ' +
        wrappedDurationLabel(stats.longestDayMinutes) +
        ' on the clock.' +
        (stats.longestDayHasFlight ? ' That one was a travel day.' : ''),
    );
  }
  if (stats.checksTotal > 0) {
    lines.push(stats.checksCompleted + ' of ' + stats.checksTotal + ' checks done.');
  }
  return lines.slice(0, 5);
}

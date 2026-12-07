// Learn the trip: micro lessons generated from the traveler's actual
// itinerary. The itinerary teaches the local language in context, in
// small pieces tied to what is coming (UI-SPEC "Learn the trip"): the
// greetings for the first day in a country, how to order the dish the
// traveler actually placed, the one phrase that matters at each booking.
//
// Deterministic, no model calls, and no invented phrases: every phrase
// string below comes verbatim from the bundled phrase packs
// (data/phrases.ts) or from the dish dataset (data/dishes.ts). A
// country with no phrase pack produces no pack lessons, and that
// omission is reported on the plan (omittedCountries) rather than
// papered over with another language's words.

import { countryInText as gazetteerCountryInText } from '../data/gazetteer';
import type { BookingSubtype, Day, Item, Trip } from './types';
import {
  phrasesFor,
  sameCountry,
  type CountryPhrases,
  type Phrase,
} from '../data/phrases';
import { DISH_RECORDS, type DishRecord } from '../data/dishes';
import { PLACE_CANDIDATES } from '../data/places';
import { countryForDay } from './readiness-gen';

export type LessonKind = 'greeting' | 'essential' | 'dish' | 'booking';

export interface Lesson {
  id: string;
  kind: LessonKind;
  /** Country the lesson's language belongs to (the pack's country). */
  country: string;
  language: string;
  dayId: string;
  /** 1 based position of the day in the trip, as the traveler counts. */
  dayNumber: number;
  /** The phrase itself, in the local language, verbatim from its source. */
  phrase: string;
  /** Transliteration, only when the source data carries one. */
  romanized?: string;
  /** What the phrase means: the pack's English line, or the dish's name. */
  meaning: string;
  /** One line gloss. Dish lessons only: what to order, from the dataset. */
  gloss?: string;
  /** When you would say it, tied to the item or day that caused it. */
  when: string;
  /** The item that caused the lesson, for dish and booking lessons. */
  itemId?: string;
}

export interface LessonDay {
  dayId: string;
  dayNumber: number;
  date: string;
  country: string | null;
  lessons: Lesson[];
}

export interface LearnPlan {
  /** Days that carry at least one lesson, in trip order. */
  days: LessonDay[];
  /** Countries that produced lessons, in first appearance order. */
  coveredCountries: string[];
  /** Countries the trip visits that have no phrase pack: no lessons. */
  omittedCountries: string[];
}

// ---------------------------------------------------------------------------
// Country resolution. countryForDay (readiness-gen) is the primary
// signal; it knows the Southeast Asia region, Japan, and Mexico. Learn
// the trip also runs on European and other trips, so a fallback reads
// the places catalog (city to country for every candidate) and direct
// country names in day and item text. When nothing on any day resolves
// and the trip names exactly one destination country, that country
// covers every day: a single country trip whose days name no places
// still teaches its language.
// ---------------------------------------------------------------------------

const CITY_COUNTRY: ReadonlyMap<string, string> = (() => {
  const map = new Map<string, string>();
  for (const place of PLACE_CANDIDATES) {
    const key = place.city.trim().toLowerCase();
    if (key && !map.has(key)) map.set(key, place.country);
  }
  return map;
})();

const KNOWN_COUNTRIES: readonly string[] = [
  ...new Set([
    ...PLACE_CANDIDATES.map((p) => p.country),
    ...DISH_RECORDS.map((d) => d.country),
  ]),
].sort((a, b) => b.length - a.length);

function countryInFreeText(text: string | undefined | null): string | null {
  const hay = (text ?? '').trim().toLowerCase();
  if (!hay) return null;
  const cities = [...CITY_COUNTRY.keys()].sort((a, b) => b.length - a.length);
  for (const city of cities) {
    if (hay.includes(city)) return CITY_COUNTRY.get(city) ?? null;
  }
  for (const country of KNOWN_COUNTRIES) {
    if (hay.includes(country.toLowerCase())) return country;
  }
  return gazetteerCountryInText(hay);
}

function fallbackCountryForDay(day: Day, dayItems: readonly Item[]): string | null {
  for (const item of dayItems) {
    if (item.kind === 'booking' && item.booking) {
      const c =
        countryInFreeText(item.booking.toCity) ?? countryInFreeText(item.booking.fromCity);
      if (c) return c;
    }
  }
  for (const item of dayItems) {
    const c = countryInFreeText(item.title);
    if (c) return c;
  }
  return countryInFreeText(day.title);
}

function destinationCountry(trip: Trip): string | null {
  const found = new Set<string>();
  for (const destination of trip.destinations) {
    const pack = phrasesFor(destination);
    if (pack) found.add(pack.country);
    const c = countryInFreeText(destination);
    if (c) found.add(c);
  }
  return found.size === 1 ? [...found][0] : null;
}

// ---------------------------------------------------------------------------
// Dish matching. A food item is an item that actually names a dish in
// the dataset: the builder writes "Dish: <name> (<local name>)" into the
// notes of the meal anchors it places, and a traveler's own item can
// name a dish in its title. Anything else is not guessed at.
// ---------------------------------------------------------------------------

function norm(s: string): string {
  return s.trim().toLowerCase();
}

/**
 * The dish record an item names, or null. Candidates are the day's
 * country records when the country is known, else every record. The
 * builder's "Dish: ..." note wins over a title mention; longer dish
 * names win over shorter overlapping ones; ties break by fit (home
 * first), then city, then dish name, so the result is deterministic.
 */
export function dishRecordForItem(
  item: Item,
  country: string | null,
  dayText = '',
): DishRecord | null {
  if (item.status === 'dropped' || item.kind === 'bench') return null;
  // Spelling tolerant: the dish records say 'Turkey' while a day's
  // country can resolve to 'Türkiye' from the place catalog, and an
  // exact match would scope a Türkiye trip to no dishes at all.
  const scoped = country
    ? DISH_RECORDS.filter((d) => sameCountry(d.country, country))
    : DISH_RECORDS;
  const title = norm(item.title);
  const notes = norm(item.notes);
  const matches: { record: DishRecord; viaNote: boolean }[] = [];
  for (const record of scoped) {
    const dish = norm(record.dish);
    const local = norm(record.dishLocalName);
    const viaNote = notes.includes('dish: ' + dish);
    const viaText =
      title.includes(dish) ||
      notes.includes(dish) ||
      (local.length >= 3 && (title.includes(local) || notes.includes(local)));
    if (viaNote || viaText) matches.push({ record, viaNote });
  }
  if (matches.length === 0) return null;
  const dayHay = norm(dayText);
  const fitRank = { home: 0, good: 1, weak: 2 } as const;
  matches.sort((a, b) => {
    if (a.viaNote !== b.viaNote) return a.viaNote ? -1 : 1;
    const aCity = dayHay.includes(norm(a.record.city)) ? 0 : 1;
    const bCity = dayHay.includes(norm(b.record.city)) ? 0 : 1;
    if (aCity !== bCity) return aCity - bCity;
    if (a.record.dish.length !== b.record.dish.length) {
      return b.record.dish.length - a.record.dish.length;
    }
    if (a.record.fit !== b.record.fit) return fitRank[a.record.fit] - fitRank[b.record.fit];
    if (a.record.city !== b.record.city) return a.record.city < b.record.city ? -1 : 1;
    return a.record.dish < b.record.dish ? -1 : 1;
  });
  return matches[0].record;
}

// Dish local names in the dataset often carry their romanization after
// the local script ("寿司 sushi", "ต้มยำกุ้ง tom yam kung"). Split it off
// only when the tail is purely Latin script and the head carries a
// non Latin script letter; an all Latin name (phở bò, croissant au
// beurre) stays whole, with no romanized field.
const NON_LATIN_LETTER =
  /[\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Devanagari}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}\p{Script=Georgian}\p{Script=Armenian}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const LATIN_TAIL = /^[\p{Script=Latin}\s'’.\-/]+$/u;

export function splitLocalName(localName: string): { phrase: string; romanized?: string } {
  for (let i = 1; i < localName.length; i += 1) {
    if (localName[i - 1] !== ' ') continue;
    const head = localName.slice(0, i - 1);
    const tail = localName.slice(i);
    if (head && tail && NON_LATIN_LETTER.test(head) && LATIN_TAIL.test(tail)) {
      return { phrase: head, romanized: tail };
    }
  }
  return { phrase: localName };
}

// ---------------------------------------------------------------------------
// Booking phrases. One phrase per booking: the one most useful in that
// booking's context, picked from the day country's pack by matching the
// pack's own English lines. Taxi and ride bookings get the stop or meter
// line, flights get the where is line for the terminal, a stay gets the
// greeting you open check in with, a tour gets the how much line for
// stalls along the way.
// ---------------------------------------------------------------------------

function pickPhrase(
  pack: CountryPhrases,
  category: keyof CountryPhrases['categories'],
  patterns: readonly RegExp[],
): Phrase | null {
  const phrases = pack.categories[category] ?? [];
  for (const pattern of patterns) {
    const hit = phrases.find((p) => pattern.test(p.en));
    if (hit) return hit;
  }
  return phrases[0] ?? null;
}

/** The phrase taught for one booking, chosen by its subtype. */
export function bookingPhraseFor(pack: CountryPhrases, subtype: BookingSubtype): Phrase | null {
  switch (subtype) {
    case 'transport':
      return (
        pickPhrase(pack, 'directions', [/stop here/i, /use the meter/i, /how much to go/i]) ??
        pickPhrase(pack, 'greetings', [/^hello$/i])
      );
    case 'flight':
      return (
        pickPhrase(pack, 'directions', [/^where is/i]) ??
        pickPhrase(pack, 'greetings', [/^hello$/i])
      );
    case 'hotel':
      return pickPhrase(pack, 'greetings', [/^hello$/i]);
    case 'tour':
      return (
        pickPhrase(pack, 'food', [/^how much/i]) ??
        pickPhrase(pack, 'directions', [/^where is/i]) ??
        pickPhrase(pack, 'greetings', [/^hello$/i])
      );
    case 'other':
      return pickPhrase(pack, 'greetings', [/^hello$/i]);
  }
}

function bookingWhen(item: Item, dayNumber: number): string {
  const day = ' on Day ' + dayNumber;
  const booking = item.booking;
  switch (booking?.subtype) {
    case 'flight':
      return 'For your flight' + (booking.toCity ? ' to ' + booking.toCity : '') + day;
    case 'hotel':
      return 'When you check in at ' + item.title + day;
    case 'transport':
      return 'For your ride: ' + item.title + day;
    case 'tour':
      return 'On your tour: ' + item.title + day;
    default:
      return 'For ' + item.title + day;
  }
}

// ---------------------------------------------------------------------------
// The plan.
// ---------------------------------------------------------------------------

function itemOrder(a: Item, b: Item): number {
  const as = a.startMin ?? Number.POSITIVE_INFINITY;
  const bs = b.startMin ?? Number.POSITIVE_INFINITY;
  return as - bs || a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

function slug(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function buildLearnPlan(
  trip: Trip,
  days: readonly Day[],
  items: readonly Item[],
): LearnPlan {
  const tripDays = days
    .filter((d) => d.tripId === trip.id)
    .slice()
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : 1));
  const tripItems = items.filter((i) => i.tripId === trip.id);
  const singleCountry = destinationCountry(trip);

  // Resolve each day's country once, in day order.
  const dayCountries: (string | null)[] = tripDays.map((day) => {
    const dayItems = tripItems.filter((i) => i.dayId === day.id);
    return countryForDay(day, dayItems) ?? fallbackCountryForDay(day, dayItems) ?? singleCountry;
  });

  const covered: string[] = [];
  const omitted: string[] = [];
  for (const country of dayCountries) {
    if (!country) continue;
    const list = phrasesFor(country) ? covered : omitted;
    if (!list.includes(country)) list.push(country);
  }

  // A phrase is taught once per country: the first lesson that reaches
  // it wins, later duplicates (an essential that a booking would repeat)
  // are dropped.
  const taught = new Set<string>();
  const teach = (lesson: Lesson): Lesson | null => {
    const key = lesson.country + '|' + lesson.meaning + '|' + lesson.phrase;
    if (taught.has(key)) return null;
    taught.add(key);
    return lesson;
  };

  const lessonDays: LessonDay[] = [];
  const countriesStarted = new Set<string>();

  tripDays.forEach((day, index) => {
    const dayNumber = index + 1;
    const country = dayCountries[index];
    const dayItems = tripItems
      .filter((i) => i.dayId === day.id && i.status !== 'dropped' && i.kind !== 'bench')
      .slice()
      .sort(itemOrder);
    const lessons: Lesson[] = [];
    const pack = country ? phrasesFor(country) : null;

    // Country intro: the greetings, plus the two essentials every
    // arrival needs (thank you, help), on the first day in the country.
    if (country && pack && !countriesStarted.has(country)) {
      countriesStarted.add(country);
      const intro: { phrase: Phrase; kind: LessonKind }[] = [
        ...pack.categories.greetings.map((phrase) => ({ phrase, kind: 'greeting' as const })),
      ];
      const thankYou = pickPhrase(pack, 'thanks', [/^thank you$/i]);
      if (thankYou) intro.push({ phrase: thankYou, kind: 'essential' });
      const help = pickPhrase(pack, 'help', [/^help/i]);
      if (help) intro.push({ phrase: help, kind: 'essential' });
      intro.forEach(({ phrase, kind }, i) => {
        const lesson = teach({
          id: 'learn_' + slug(country) + '_' + kind + '_' + i,
          kind,
          country: pack.country,
          language: pack.language,
          dayId: day.id,
          dayNumber,
          phrase: phrase.local,
          ...(phrase.romanized ? { romanized: phrase.romanized } : {}),
          meaning: phrase.en,
          when: 'For your first day in ' + country,
        });
        if (lesson) lessons.push(lesson);
      });
    }

    // Item lessons, in the day's own order: dishes and bookings.
    const dayText = day.title + ' ' + dayItems.map((i) => i.title).join(' ');
    for (const item of dayItems) {
      const dish = dishRecordForItem(item, country, dayText);
      if (dish) {
        const dishPack = phrasesFor(dish.country);
        const { phrase, romanized } = splitLocalName(dish.dishLocalName);
        const lesson = teach({
          id: 'learn_dish_' + item.id,
          kind: 'dish',
          country: dish.country,
          language: dishPack ? dishPack.language : dish.country,
          dayId: day.id,
          dayNumber,
          phrase,
          ...(romanized ? { romanized } : {}),
          meaning: dish.dish,
          gloss: dish.orderThis,
          when: 'When you order ' + dish.dish + ' on Day ' + dayNumber,
          itemId: item.id,
        });
        if (lesson) lessons.push(lesson);
        continue;
      }
      if (item.kind === 'booking' && item.booking && pack && country) {
        const phrase = bookingPhraseFor(pack, item.booking.subtype);
        if (!phrase) continue;
        const lesson = teach({
          id: 'learn_booking_' + item.id,
          kind: 'booking',
          country: pack.country,
          language: pack.language,
          dayId: day.id,
          dayNumber,
          phrase: phrase.local,
          ...(phrase.romanized ? { romanized: phrase.romanized } : {}),
          meaning: phrase.en,
          when: bookingWhen(item, dayNumber),
          itemId: item.id,
        });
        if (lesson) lessons.push(lesson);
      }
    }

    if (lessons.length > 0) {
      lessonDays.push({ dayId: day.id, dayNumber, date: day.date, country, lessons });
    }
  });

  return { days: lessonDays, coveredCountries: covered, omittedCountries: omitted };
}

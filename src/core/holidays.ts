// Public holidays core: pure helpers for naming the public holiday
// a day falls on and for flagging booked places that may be closed
// because of it. Everything here is pure: the country mapping is an
// explicit table for the countries the place catalog actually
// covers, the Nager.Date response mapping validates what it reads,
// and the day context only speaks when a holiday record for that
// exact date was handed in. Nothing is guessed: an unmapped country
// resolves to null, a place that does not resolve to a catalog city
// resolves to null, and an item with no catalog place behind it gets
// no closure flag, because there is no evidence about that place.

import type { Day, Item } from './types';
import { PLACE_CANDIDATES } from '../data/places';
import { catalogPlaceForItem } from './location-line';

export interface PublicHoliday {
  /** ISO date (yyyy-mm-dd) the holiday falls on. */
  date: string;
  /** English name, as Nager.Date prints it. */
  name: string;
  /** Name in the country's own language, as Nager.Date prints it. */
  localName: string;
  /** ISO 3166-1 alpha-2 country code, upper case. */
  countryCode: string;
}

// The countries present in the place catalog (src/data/places.ts),
// each with its ISO 3166-1 alpha-2 code. This is a closed table, not
// a derivation: a country that is not listed here returns null
// rather than a guessed code, and a new catalog country needs a new
// row here before holidays can be fetched for it.
const COUNTRY_CODES: Record<string, string> = {
  Argentina: 'AR',
  Australia: 'AU',
  Bolivia: 'BO',
  Brazil: 'BR',
  China: 'CN',
  Ecuador: 'EC',
  Egypt: 'EG',
  France: 'FR',
  Germany: 'DE',
  Greece: 'GR',
  Iceland: 'IS',
  India: 'IN',
  Italy: 'IT',
  Japan: 'JP',
  Mexico: 'MX',
  Morocco: 'MA',
  Netherlands: 'NL',
  Peru: 'PE',
  Portugal: 'PT',
  Singapore: 'SG',
  'South Africa': 'ZA',
  'South Korea': 'KR',
  Spain: 'ES',
  Thailand: 'TH',
  Türkiye: 'TR',
  'United Kingdom': 'GB',
  'United States': 'US',
};

function countryKey(country: string): string {
  const key = country.trim().toLowerCase().replace(/\s+/g, ' ');
  // The country's older English name resolves to the catalog's spelling.
  return key === 'turkey' ? 'türkiye' : key;
}

/**
 * The ISO country code for a full country name from the place
 * catalog, or null when the name is not in the explicit table.
 * Never guesses: an unmapped country has no code here.
 */
export function countryCodeForCountry(country: string): string | null {
  if (typeof country !== 'string') return null;
  const key = countryKey(country);
  if (key === '') return null;
  for (const [name, code] of Object.entries(COUNTRY_CODES)) {
    if (countryKey(name) === key) return code;
  }
  return null;
}

function placeKey(place: string): string {
  return place.trim().toLowerCase().replace(/\s+/g, ' ');
}

// Short forms travelers write that name one catalog city in full
// elsewhere, mirroring the aliases in core/forecast.ts.
const CITY_ALIASES: Record<string, string> = {
  'new york': 'New York City',
  rio: 'Rio de Janeiro',
};

const US_STATE_CODES = new Set(
  'al ak az ar ca co ct de fl ga hi id il in ia ks ky la me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok or pa ri sc sd tn tx ut vt va wa wv wi wy dc'.split(' '),
);

// One country per catalog city: the first candidate for a city names its
// country. Built once, on first use.
let countryByCityCache: Map<string, string> | null = null;
function catalogCountryByCity(): Map<string, string> {
  if (!countryByCityCache) {
    countryByCityCache = new Map<string, string>();
    for (const candidate of PLACE_CANDIDATES) {
      if (!countryByCityCache.has(candidate.city)) countryByCityCache.set(candidate.city, candidate.country);
    }
  }
  return countryByCityCache;
}

/**
 * Resolve a free form place or city name to a country code via the
 * catalog, the same resolution core/forecast.ts uses for
 * coordinates: an exact catalog city match, a known alias, or a
 * catalog city named inside the string, the longest such city
 * winning. Anything else resolves to null: no code, never a guess.
 */
export function countryCodeForPlace(place: string): string | null {
  if (typeof place !== 'string') return null;
  let key = placeKey(place);
  if (key === '') return null;
  // "Paris, TX" is not Paris, France: a trailing two letter US state
  // abbreviation means a US place, which the catalog cannot place by name alone.
  const tail = /,\s*([a-z]{2})$/.exec(key);
  if (tail && US_STATE_CODES.has(tail[1])) return null;
  // A trailing ", Country" qualifier is dropped before matching the city.
  const comma = key.indexOf(',');
  if (comma > 0) key = key.slice(0, comma).trim() + (key.slice(comma + 1).trim() ? ' ' + key.slice(comma + 1).trim() : '');
  const countryByCity = catalogCountryByCity();
  let city: string | null = null;
  for (const name of countryByCity.keys()) {
    if (placeKey(name) === key) city = name;
  }
  if (city === null && CITY_ALIASES[key]) {
    city = countryByCity.has(CITY_ALIASES[key]) ? CITY_ALIASES[key] : null;
  }
  if (city === null) {
    let best = '';
    for (const name of countryByCity.keys()) {
      const k = placeKey(name);
      if (k.length > best.length && key.includes(k)) best = k;
    }
    if (best !== '') {
      for (const name of countryByCity.keys()) {
        if (placeKey(name) === best) city = name;
      }
    }
  }
  if (city === null) return null;
  const country = countryByCity.get(city);
  if (country === undefined) return null;
  return countryCodeForCountry(country);
}

/**
 * Parse a Nager.Date v3 PublicHolidays response into public
 * holidays. Only entries whose types include 'Public' are kept; an
 * entry with no types at all is kept, because Nager.Date omits the
 * field rather than printing an empty list for plain public
 * holidays. Entries missing a usable date, name, local name, or
 * country code are skipped, and malformed input as a whole returns
 * an empty list. Never throws: a bad response is no holidays, never
 * fabricated ones.
 */
export function holidaysFromNager(json: unknown): PublicHoliday[] {
  if (!Array.isArray(json)) return [];
  const holidays: PublicHoliday[] = [];
  for (const entry of json) {
    if (typeof entry !== 'object' || entry === null) continue;
    const e = entry as {
      date?: unknown;
      localName?: unknown;
      name?: unknown;
      countryCode?: unknown;
      types?: unknown;
    };
    // An empty types list reads like a missing one.
    if (e.types !== undefined && e.types !== null && !(Array.isArray(e.types) && e.types.length === 0)) {
      if (!Array.isArray(e.types) || !e.types.includes('Public')) continue;
    }
    if (
      typeof e.date !== 'string' ||
      typeof e.name !== 'string' ||
      typeof e.localName !== 'string' ||
      typeof e.countryCode !== 'string'
    ) {
      continue;
    }
    const date = e.date.trim();
    const name = e.name.trim();
    const localName = e.localName.trim();
    const countryCode = e.countryCode.trim();
    if (name === '' || localName === '' || countryCode === '') continue;
    // A real calendar date, not just something date shaped.
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    if (!m) continue;
    const probe = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    if (probe.getUTCFullYear() !== Number(m[1]) || probe.getUTCMonth() !== Number(m[2]) - 1 || probe.getUTCDate() !== Number(m[3])) continue;
    holidays.push({ date, name, localName, countryCode });
  }
  return holidays;
}

export interface HolidayClosureFlag {
  itemId: string;
  itemTitle: string;
  holidayName: string;
  line: string;
}

export interface HolidayDayContext {
  /** The holidays that fall on the day's own date, in input order. */
  holidays: PublicHoliday[];
  /** One plain sentence naming the holiday or holidays, or null. */
  contextLine: string | null;
  closureFlags: HolidayClosureFlag[];
}

/**
 * The holiday context for one day: the holidays on its date, a
 * sentence naming them, and one closure flag per booked or anchor
 * item on the day that resolves to a catalog place. A flag is a
 * warning only; this function changes nothing. Items with no
 * catalog place get no flag: no evidence, no flag.
 */
export function holidayContextForDay(input: {
  day: Day;
  items: readonly Item[];
  holidays: readonly PublicHoliday[];
}): HolidayDayContext {
  const { day, items, holidays } = input;
  const dayHolidays = holidays.filter((h) => h.date === day.date);
  if (dayHolidays.length === 0) {
    return { holidays: [], contextLine: null, closureFlags: [] };
  }
  const names = dayHolidays.map((h) => h.name);
  const contextLine =
    names.length === 1
      ? names[0] + ' is a public holiday today.'
      : names.slice(0, -1).join(', ') +
        ' and ' +
        names[names.length - 1] +
        ' are public holidays today.';
  // One flag per item, naming the day's first holiday: the warning
  // is that the day is a public holiday at all, not a claim about
  // which holiday closes which place.
  const holidayName = names.join(' and ');
  const closureFlags: HolidayClosureFlag[] = [];
  for (const item of items) {
    if (item.dayId !== day.id) continue;
    if (item.kind !== 'booking' && item.kind !== 'anchor') continue;
    // A stop the traveler dropped is not going to be closed on them.
    if (item.status === 'dropped') continue;
    const place = catalogPlaceForItem(item);
    if (!place) continue;
    // The holiday is a country's: a place in another country is not affected by it.
    const placeCode = countryCodeForCountry(place.country);
    if (placeCode !== null && !dayHolidays.some((h) => h.countryCode.toUpperCase() === placeCode)) continue;
    closureFlags.push({
      itemId: item.id,
      itemTitle: item.title,
      holidayName,
      line:
        item.title +
        ' falls on ' +
        holidayName +
        ', a public holiday, so ' +
        place.name +
        ' may be closed or on holiday hours. It is worth checking before you go.',
    });
  }
  return { holidays: dayHolidays, contextLine, closureFlags };
}

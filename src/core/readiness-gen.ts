// Readiness generator: derives Checks from the traveler's actual
// itinerary and the entry rules in data/entry-rules.ts. Pure and
// deterministic: same inputs, same outputs, no clock beyond the explicit
// todayISO (used only for rule staleness and createdAtISO stamps).
//
// What it generates: for every country the trip enters, one generated
// check per matching entry rule per entry event. The check names the
// form and its window in plain words ("Thailand TDAC: window opens
// Dec 26, due by arrival Dec 29"), its deadline is the entry date, and
// it carries generated,
// sourceRef (the rule id), and country so the country readiness count
// (readinessForCountry) and later regeneration can find it.
//
// Regeneration contract (the reconciler shape used by the app):
//   create: desired checks that do not exist yet.
//   keep:   existing generated checks that stay as they are. A done
//           generated check is always kept and never recreated, so a
//           completed obligation is never resurrected.
//   retire: existing OPEN generated checks whose obligation is gone,
//           e.g. the itinerary no longer enters their country. Done
//           checks are history and are kept, never retired.
// Matching is by sourceRef plus country plus entry date, so running the
// generator twice over the same itinerary creates nothing the second
// time.
//
// Identity is per (rule, country, entryDate): if a trip leaves a country
// and enters it again later, the second entry creates its own check
// keyed to its own arrival date.
//
// Country detection is deliberately small and deterministic (a city and
// airport code map below, plus day and item titles). It only needs to
// cover the countries the entry rules cover, plus a few neighbors so a
// transit day does not hide a country change.

import { countryForPlace as gazetteerCountryForPlace, countryInText as gazetteerCountryInText } from '../data/gazetteer';
import type { Check, Day, Item, Trip } from './types';
import { isHomePlace } from './home';
import type { EntryRule } from '../data/entry-rules';
import { ruleStaleness } from '../data/entry-rules';

// ---------------------------------------------------------------------------
// Country map: city names and airport codes to countries.
// ---------------------------------------------------------------------------
const CITY_COUNTRY: Readonly<Record<string, string>> = {
  // Thailand
  bangkok: 'Thailand',
  'chiang mai': 'Thailand',
  phuket: 'Thailand',
  'koh samui': 'Thailand',
  krabi: 'Thailand',
  // Cambodia
  'phnom penh': 'Cambodia',
  'siem reap': 'Cambodia',
  sihanoukville: 'Cambodia',
  // Vietnam
  hanoi: 'Vietnam',
  'ho chi minh city': 'Vietnam',
  saigon: 'Vietnam',
  'da nang': 'Vietnam',
  'can tho': 'Vietnam',
  'nha trang': 'Vietnam',
  'phu quoc': 'Vietnam',
  // India
  delhi: 'India',
  'new delhi': 'India',
  mumbai: 'India',
  bengaluru: 'India',
  bangalore: 'India',
  mangalore: 'India',
  manipal: 'India',
  kochi: 'India',
  chennai: 'India',
  hyderabad: 'India',
  kolkata: 'India',
  goa: 'India',
  jaipur: 'India',
  // Japan
  tokyo: 'Japan',
  osaka: 'Japan',
  kyoto: 'Japan',
  fukuoka: 'Japan',
  sapporo: 'Japan',
  nagoya: 'Japan',
  // Mexico
  'mexico city': 'Mexico',
  cancun: 'Mexico',
  guadalajara: 'Mexico',
  tulum: 'Mexico',
  oaxaca: 'Mexico',
  'playa del carmen': 'Mexico',
  // Neighbors with no entry rules: tracked so a transit or side trip day
  // registers as a country change instead of extending the previous one.
  singapore: 'Singapore',
  'kuala lumpur': 'Malaysia',
  bali: 'Indonesia',
  jakarta: 'Indonesia',
  denpasar: 'Indonesia',
};

const CODE_COUNTRY: Readonly<Record<string, string>> = {
  BKK: 'Thailand', DMK: 'Thailand', CNX: 'Thailand', HKT: 'Thailand', USM: 'Thailand',
  PNH: 'Cambodia', SAI: 'Cambodia', REP: 'Cambodia', KOS: 'Cambodia',
  HAN: 'Vietnam', SGN: 'Vietnam', DAD: 'Vietnam', CXR: 'Vietnam', PQC: 'Vietnam',
  DEL: 'India', BOM: 'India', BLR: 'India', IXE: 'India', COK: 'India',
  MAA: 'India', HYD: 'India', CCU: 'India', GOI: 'India',
  NRT: 'Japan', HND: 'Japan', KIX: 'Japan', FUK: 'Japan', CTS: 'Japan', NGO: 'Japan',
  MEX: 'Mexico', CUN: 'Mexico', GDL: 'Mexico', OAX: 'Mexico',
  SIN: 'Singapore', KUL: 'Malaysia', DPS: 'Indonesia', CGK: 'Indonesia',
};

const COUNTRY_NAMES: readonly string[] = [
  ...new Set([...Object.values(CITY_COUNTRY), ...Object.values(CODE_COUNTRY)]),
];

function normText(s: string | undefined | null): string {
  return (s ?? '').trim().toLowerCase();
}

/** Country for a free text place name (a booking's fromCity or toCity). */
export function countryForPlace(name: string | undefined | null): string | null {
  return CITY_COUNTRY[normText(name)] ?? gazetteerCountryForPlace(name ?? '');
}

/** Country for an airport code (a booking's fromCode or toCode). */
export function countryForCode(code: string | undefined | null): string | null {
  return CODE_COUNTRY[(code ?? '').trim().toUpperCase()] ?? gazetteerCountryForPlace((code ?? '').trim());
}

/**
 * First known city or country named in free text, or null. Longer names
 * win, so "Ho Chi Minh City" beats a stray shorter overlap.
 */
function countryInText(text: string | undefined | null): string | null {
  const hay = normText(text);
  if (!hay) return null;
  const names = [...Object.keys(CITY_COUNTRY), ...COUNTRY_NAMES.map((c) => c.toLowerCase())].sort(
    (a, b) => b.length - a.length,
  );
  for (const name of names) {
    if (hay.includes(name)) return CITY_COUNTRY[name] ?? titleCaseCountry(name);
  }
  return gazetteerCountryInText(hay);
}

function titleCaseCountry(lower: string): string | null {
  return COUNTRY_NAMES.find((c) => c.toLowerCase() === lower) ?? null;
}

function itemOrder(a: Item, b: Item): number {
  const as = a.startMin ?? Number.POSITIVE_INFINITY;
  const bs = b.startMin ?? Number.POSITIVE_INFINITY;
  return as - bs || a.sortOrder - b.sortOrder;
}

/**
 * The country a day is in, read from that day's items and title. Only
 * placed, non dropped items count: bench Ideas and dropped items never
 * move a country. Signal priority:
 *   1. the arrival country of the day's last flight (where the day ends);
 *   2. a stay's address or title naming a known place;
 *   3. any item title naming a known place;
 *   4. the day title naming a known place;
 *   5. the departure country of the day's first flight (where it starts).
 * Returns null when nothing on the day names a known place.
 */
export function countryForDay(day: Day, dayItems: readonly Item[]): string | null {
  const items = dayItems
    .filter((i) => i.dayId === day.id && i.status !== 'dropped' && i.kind !== 'bench')
    .slice()
    .sort(itemOrder);
  const flights = items.filter((i) => i.kind === 'booking' && i.booking?.subtype === 'flight');
  if (flights.length > 0) {
    const last = flights[flights.length - 1];
    const arrived = countryForPlace(last.booking?.toCity) ?? countryForCode(last.booking?.toCode);
    if (arrived) return arrived;
  }
  for (const i of items) {
    if (i.kind === 'booking' && i.booking?.subtype === 'hotel') {
      const c = countryInText(i.booking.address) ?? countryInText(i.title);
      if (c) return c;
    }
  }
  for (const i of items) {
    const c = countryInText(i.title);
    if (c) return c;
  }
  const fromTitle = countryInText(day.title);
  if (fromTitle) return fromTitle;
  if (flights.length > 0) {
    const first = flights[0];
    return countryForPlace(first.booking?.fromCity) ?? countryForCode(first.booking?.fromCode);
  }
  return null;
}

// ---------------------------------------------------------------------------
// Date helpers (UTC calendar math on ISO dates, no timezone decisions).
// ---------------------------------------------------------------------------
const DAY_MS = 86_400_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function dateMs(isoDate: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const back = new Date(ms);
  return back.getUTCFullYear() === Number(m[1]) &&
    back.getUTCMonth() === Number(m[2]) - 1 &&
    back.getUTCDate() === Number(m[3])
    ? ms
    : null;
}

function addDays(isoDate: string, days: number): string {
  const ms = dateMs(isoDate);
  if (ms === null) return isoDate;
  return new Date(ms + days * DAY_MS).toISOString().slice(0, 10);
}

/** "Dec 26" from "2026-12-26". Unparseable input comes back unchanged. */
function monD(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return isoDate;
  return MONTHS[Number(m[2]) - 1] + ' ' + Number(m[3]);
}

/** "Nov 28, 2026" from "2026-11-28". */
function monDY(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return isoDate;
  return MONTHS[Number(m[2]) - 1] + ' ' + Number(m[3]) + ', ' + m[1];
}

function createdAtFrom(todayISO: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(todayISO)) return todayISO + 'T00:00:00.000Z';
  return todayISO;
}

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

// ---------------------------------------------------------------------------
// Entry detection.
// ---------------------------------------------------------------------------
export interface EntryEvent {
  country: string;
  /** ISO date of the first day in the country. */
  entryDate: string;
  dayId: string;
  /** The flight booking that enters the country, or null for a land entry. */
  entryItem: Item | null;
  kind: 'flight-in' | 'land-in';
}

function findEntryItem(dayItems: readonly Item[], country: string): Item | null {
  const flights = dayItems
    .filter((i) => i.kind === 'booking' && i.booking?.subtype === 'flight' && i.status !== 'dropped')
    .slice()
    .sort(itemOrder);
  for (const f of flights) {
    const dest = countryForPlace(f.booking?.toCity) ?? countryForCode(f.booking?.toCode);
    if (dest === country) return f;
  }
  return null;
}

/**
 * Every country entry in the trip, in day order. A country is entered
 * when a day's country differs from the previous known day country. The
 * first known country counts as an entry too: the traveler arrives into
 * it from outside the itinerary, so its forms are owed just the same.
 * Days whose country cannot be read do not reset the sequence.
 */
export function entryEvents(
  days: readonly Day[],
  items: readonly Item[],
): EntryEvent[] {
  const usable = items.filter((i) => i.status !== 'dropped' && i.kind !== 'bench');
  const ordered = days.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const events: EntryEvent[] = [];
  let prev: string | null = null;
  for (const day of ordered) {
    const country = countryForDay(day, usable);
    if (country === null) continue;
    if (country !== prev) {
      const dayItems = usable.filter((i) => i.dayId === day.id);
      const entryItem = findEntryItem(dayItems, country);
      events.push({
        country,
        entryDate: day.date,
        dayId: day.id,
        entryItem,
        kind: entryItem ? 'flight-in' : 'land-in',
      });
    }
    prev = country;
  }
  return events;
}

// ---------------------------------------------------------------------------
// Generation and reconciliation.
// ---------------------------------------------------------------------------
export interface ReadinessPlan {
  create: Check[];
  keep: Check[];
  retire: Check[];
}

function keyOf(sourceRef: string, country: string, entryDate: string): string {
  return sourceRef + '|' + country + '|' + entryDate;
}

function buildCheck(
  trip: Trip,
  rule: EntryRule,
  entry: EntryEvent,
  todayISO: string,
): Check {
  const staleness = ruleStaleness(rule, todayISO);
  let title: string;
  if (staleness === 'expired') {
    // Never build a deadline on an expired rule: the check asks the
    // traveler to confirm the requirements, due on the entry date,
    // without quoting the rule's window as fact.
    title = 'Confirm entry requirements for ' + entry.country;
  } else {
    const opens = addDays(entry.entryDate, -rule.windowDays);
    const due =
      rule.deadlineBasis === 'departure'
        ? 'due before departure ' + monD(entry.entryDate)
        : 'due by arrival ' + monD(entry.entryDate);
    title =
      entry.country +
      ' ' +
      rule.formName +
      ': window opens ' +
      monD(opens) +
      ', ' +
      due;
    if (staleness === 'stale') {
      // The card shows its check date: the title names the date the rule
      // was last verified, so it reads as guidance, not settled fact.
      title += '; rule last checked ' + monDY(rule.verifiedAt);
    }
  }
  return {
    id: 'gen_' + rule.id + '_' + slug(entry.country) + '_' + entry.entryDate,
    tripId: trip.id,
    dayId: entry.dayId,
    itemId: entry.entryItem ? entry.entryItem.id : null,
    title,
    deadline: entry.entryDate,
    done: false,
    createdBy: trip.createdBy,
    createdAtISO: createdAtFrom(todayISO),
    generated: true,
    sourceRef: rule.id,
    country: entry.country,
  };
}

/**
 * Reconcile the trip's generated checks against what the itinerary now
 * requires. See the module header for the create / keep / retire
 * contract. Manual checks (generated not set) are never read into the
 * plan and never touched. Checks from other trips are ignored.
 */
export function generateReadiness(
  trip: Trip,
  days: readonly Day[],
  items: readonly Item[],
  existingChecks: readonly Check[],
  rules: readonly EntryRule[],
  todayISO: string,
): ReadinessPlan {
  const tripItems = items.filter((i) => i.tripId === trip.id);
  const tripDays = days.filter((d) => d.tripId === trip.id);
  const desired = new Map<string, Check>();
  for (const entry of entryEvents(tripDays, tripItems)) {
    if (isHomePlace(entry.country)) continue;
    for (const rule of rules) {
      if (rule.country !== entry.country) continue;
      if (rule.appliesWhen !== 'any' && rule.appliesWhen !== entry.kind) continue;
      const key = keyOf(rule.id, entry.country, entry.entryDate);
      if (!desired.has(key)) desired.set(key, buildCheck(trip, rule, entry, todayISO));
    }
  }

  const existing = existingChecks.filter(
    (c) => c.tripId === trip.id && c.generated === true && !(typeof c.sourceRef === 'string' && c.sourceRef.startsWith('rl:')),
  );
  const byKey = new Map<string, Check>();
  for (const c of existing) {
    if (c.sourceRef && c.country) byKey.set(keyOf(c.sourceRef, c.country, c.deadline), c);
  }

  const create: Check[] = [];
  const keep: Check[] = [];
  const retire: Check[] = [];
  const matched = new Set<string>();
  for (const [key, want] of desired) {
    const found = byKey.get(key);
    if (found) {
      // Done or open, the existing record stands exactly as it is. A
      // done check is kept, never recreated: no resurrection.
      keep.push(found);
      matched.add(key);
    } else {
      create.push(want);
    }
  }
  for (const c of existing) {
    const key = c.sourceRef && c.country ? keyOf(c.sourceRef, c.country, c.deadline) : null;
    if (key !== null && matched.has(key)) continue;
    // The obligation is gone. Open checks retire; done checks are
    // history and are kept untouched.
    if (c.done === true) keep.push(c);
    else retire.push(c);
  }
  return { create, keep, retire };
}

/**
 * The "3 of 4 ready" count for one country: this country's generated
 * checks only, ready counting the done ones. Manual checks and other
 * countries never enter the count.
 */
export function readinessForCountry(
  checks: readonly Check[],
  country: string,
): { ready: number; total: number } {
  const scoped = checks.filter((c) => c.generated === true && c.country === country);
  return {
    ready: scoped.filter((c) => c.done === true).length,
    total: scoped.length,
  };
}

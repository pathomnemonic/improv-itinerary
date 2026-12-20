// Place hours: turns a catalog candidate's raw OpenStreetMap
// opening_hours value into one honest line about today, or into
// nothing at all.
//
// The design rule (owner, Nov 30, 2026): hours are additive only.
// A place whose catalog entry carries no hours, or whose hours
// cannot be evaluated, renders exactly as it did before this
// feature existed: no row, no placeholder, no claim. A place with
// hours shows today's span and today's state, computed from the
// real schedule by the opening_hours parser (the standard library
// for the OSM tag), including its holiday and seasonal syntax.
//
// Today gets the full line (spans plus open or closed right now,
// read from the device clock). A future day gets the weekly
// schedule for that date only: an opening_hours rule is wall clock
// time at the place, so its spans do not depend on the traveler's
// own zone, but "open now" does, and it is never claimed for
// another day. A past day gets nothing, and so does any day the
// parser will not fully vouch for.
//
// If the parser rejects a value outright, the result is also null.
// The raw tag syntax ("Oct-Apr: Tu-Su 10:00-17:30") is data, not
// traveler language, and an unevaluatable value cannot support an
// honest claim, so nothing renders rather than something shaky.
//
// One rejection gets a single retry. The bundled parser carries
// public holiday (PH) datasets for only some countries; for a
// country without one (Morocco and Thailand in the catalog today)
// it refuses any value that mentions PH at all, even though the
// value's ordinary weekly rules are perfectly evaluatable. When
// the failure is exactly that missing dataset, the value is
// retried with its PH selectors neutralised (see
// neutraliseHolidayRules below) and the weekly spans render with
// no holiday claim attached. That is strictly more honest than the
// alternative, which was silence on every day of the year: the app
// cannot say what happens on that country's holidays, so it does
// not, and the plain span it does show is the real OSM schedule.
// Any other failure (a genuinely malformed value above all) still
// returns null, and a country with a dataset never reaches the
// retry, so its PH rules keep their full effect.

import OpeningHours from 'opening_hours';
import type { PlaceCandidate } from '../data/places';
import { isoDate, minutesToLabel } from './time';

// ISO 3166 alpha-2 codes for the catalog's countries, so the
// parser can resolve public holiday (PH) rules. A country missing
// here only weakens PH evaluation; it never invents hours.
const COUNTRY_CODES: Readonly<Record<string, string>> = {
  Argentina: 'ar',
  Australia: 'au',
  Brazil: 'br',
  China: 'cn',
  Egypt: 'eg',
  France: 'fr',
  Germany: 'de',
  Greece: 'gr',
  Iceland: 'is',
  India: 'in',
  Italy: 'it',
  Japan: 'jp',
  Mexico: 'mx',
  Morocco: 'ma',
  Netherlands: 'nl',
  Portugal: 'pt',
  Singapore: 'sg',
  'South Africa': 'za',
  'South Korea': 'kr',
  Spain: 'es',
  Thailand: 'th',
  Türkiye: 'tr',
  'United Kingdom': 'gb',
  'United States': 'us',
};

export const PLACE_HOURS_ATTRIBUTION =
  'Hours © OpenStreetMap contributors (ODbL)';

const PH_TOKEN = /\bPH\b/;

/** Quoted comments in a rule carry no schedule; drop them for analysis. */
function stripComments(rule: string): string {
  return rule.replace(/"[^"]*"/g, ' ');
}

/** Split a value into its rules on ';', ignoring ';' inside quoted comments. */
function splitRules(raw: string): string[] {
  const parts: string[] = [];
  let current = '';
  let inQuote = false;
  for (const ch of raw) {
    if (ch === '"') inQuote = !inQuote;
    if (ch === ';' && !inQuote) {
      parts.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  parts.push(current);
  return parts;
}

/**
 * One rule with its PH selectors neutralised, or null when the
 * rule applies only on public holidays (its selector is PH alone,
 * or PH bundled with other words in one selector token): with no
 * holiday dataset there is no honest way to evaluate such a rule,
 * so it is dropped rather than broadened. A rule whose selector
 * list merely includes PH beside ordinary days (Mo-Su,PH) keeps
 * its ordinary days and loses only the PH token. Rules without a
 * PH selector are returned untouched, comments included; a
 * neutralised rule is rebuilt without its comments, which carry
 * no schedule.
 */
function neutraliseRule(rule: string): string | null {
  const bare = stripComments(rule);
  if (!PH_TOKEN.test(bare)) return rule;
  const boundary = bare.search(/\d{1,2}:\d{2}|24\/7|\bopen\b|\boff\b|\bclosed\b/);
  const head = boundary === -1 ? bare : bare.slice(0, boundary);
  const tail = boundary === -1 ? '' : bare.slice(boundary);
  const kept = head
    .split(',')
    .map((token) => token.trim())
    .filter((token) => token !== '' && !PH_TOKEN.test(token));
  if (kept.length === 0) return null;
  return (kept.join(', ') + ' ' + tail).trim();
}

/**
 * The value with every PH selector neutralised, or null when the
 * value has no PH selector to neutralise or nothing evaluatable
 * remains (a value made only of holiday rules). Used solely as
 * the retry after the parser reports a missing PH dataset.
 */
function neutraliseHolidayRules(raw: string): string | null {
  if (!PH_TOKEN.test(stripComments(raw))) return null;
  const kept = splitRules(raw)
    .map((rule) => rule.trim())
    .filter((rule) => rule !== '')
    .map(neutraliseRule)
    .filter((rule): rule is string => rule !== null && rule !== '');
  if (kept.length === 0) return null;
  const joined = kept.join('; ');
  return joined === raw ? null : joined;
}

/** True when a parser failure is the missing PH dataset report and nothing else. */
function isMissingHolidayDataset(error: unknown): boolean {
  return String(error).includes('no holidays (PH) defined for country');
}

function buildOpeningHours(raw: string, candidate: PlaceCandidate): OpeningHours | null {
  const nominatim = {
    lat: candidate.lat !== null ? String(candidate.lat) : undefined,
    lon: candidate.lng !== null ? String(candidate.lng) : undefined,
    address: { country_code: COUNTRY_CODES[candidate.country] },
  };
  try {
    return new OpeningHours(raw, nominatim, 0);
  } catch (error) {
    if (!isMissingHolidayDataset(error)) return null;
    const neutralised = neutraliseHolidayRules(raw);
    if (neutralised === null) return null;
    try {
      return new OpeningHours(neutralised, nominatim, 0);
    } catch {
      return null;
    }
  }
}

function timeLabel(d: Date): string {
  return minutesToLabel(d.getHours() * 60 + d.getMinutes());
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/**
 * True when the day's open intervals, merged where they overlap or
 * touch, include one span covering the whole day. The parser can
 * return a day of continuous hours as adjacent pieces (it splits
 * where a comment changes, for one), and no single piece covers
 * the day on its own, so coverage is a property of the merged
 * spans, not of any one interval.
 */
export function coversWholeDay(
  intervals: ReadonlyArray<readonly [Date, Date, boolean, string | undefined]>,
  dayStart: Date,
  dayEnd: Date,
): boolean {
  // The merge below assumes start order; sort a copy so the result
  // never depends on the order the parser happened to return.
  const ordered = intervals.slice().sort((a, b) => a[0].getTime() - b[0].getTime());
  let mergedFrom: Date | null = null;
  let mergedTo: Date | null = null;
  for (const [from, to] of ordered) {
    if (mergedFrom === null || mergedTo === null || from > mergedTo) {
      mergedFrom = from;
      mergedTo = to;
    } else if (to > mergedTo) {
      mergedTo = to;
    }
    if (mergedFrom <= dayStart && mergedTo >= dayEnd) return true;
  }
  return false;
}

/**
 * The hours line for a candidate, evaluated for the day `dateIso`
 * names, or null when there is honestly nothing to show: the
 * candidate carries no hours, the day is not today, or the value
 * cannot be evaluated. `now` is the evaluation instant (the real
 * clock in production; tests pass their own).
 */
export function placeHoursLabel(
  candidate: PlaceCandidate,
  dateIso: string,
  now: Date,
): string | null {
  const raw = candidate.openingHours;
  if (!raw) return null;
  const todayIso = isoDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
  const isToday = dateIso === todayIso;
  // A future day gets the weekly schedule for that date and nothing
  // about "now": an opening_hours rule is wall clock time at the
  // place, and the Date built below carries only the date's own
  // fields, so the spans do not depend on the device's zone. The
  // open or closed state right now does, so it stays today only.
  // A past day, or a date that is not a date, gets nothing.
  if (!isToday && !(/^\d{4}-\d{2}-\d{2}$/.test(dateIso) && dateIso > todayIso)) return null;

  const oh = buildOpeningHours(raw, candidate);
  if (oh === null) return null;

  const dayStart = isToday
    ? startOfDay(now)
    : new Date(
        Number(dateIso.slice(0, 4)),
        Number(dateIso.slice(5, 7)) - 1,
        Number(dateIso.slice(8, 10)),
      );
  const dayEnd = new Date(dayStart.getFullYear(), dayStart.getMonth(), dayStart.getDate() + 1);
  let intervals: Array<[Date, Date, boolean, string | undefined]>;
  let unknown: boolean;
  let open: boolean;
  let unknownMs: number;
  let warnings: string[];
  try {
    intervals = oh.getOpenIntervals(dayStart, dayEnd);
    unknown = oh.getUnknown(isToday ? now : dayStart);
    open = oh.getState(isToday ? now : dayStart);
    unknownMs = oh.getOpenDuration(dayStart, dayEnd)[1];
    warnings = oh.getWarnings();
  } catch {
    return null;
  }

  // A future day has no clock reading to vouch for it: any stretch
  // the parser will not stand behind means no claim at all.
  if (!isToday && (unknown || !(unknownMs === 0))) return null;

  if (intervals.length === 0) {
    // 'Closed today' is a claim, and the design rule above is that
    // hours that cannot be evaluated render nothing. Zero intervals
    // prove a closed day only when the parser evaluated the whole
    // day cleanly: a warning means part of the value could not be
    // used (an unresolvable rule, a fragment with nothing useful in
    // it), and an unknown stretch means the parser itself will not
    // vouch for that part of the day. Either way the honest answer
    // is nothing at all, not a confident closed.
    // The unknown stretch must be exactly zero: a NaN or undefined
    // here (a library return shape this code did not expect) fails
    // every `> 0` comparison and would otherwise let the closed
    // claim through on a day the parser never vouched for.
    if (unknown || !(unknownMs === 0) || warnings.length > 0) return null;
    return isToday ? 'Closed today' : 'Closed this day';
  }

  if (coversWholeDay(intervals, dayStart, dayEnd) && (isToday ? open : true) && !unknown) {
    return 'Open 24 hours';
  }

  const spans = intervals
    .map(([from, to]) => {
      const fromLabel = from < dayStart ? '12:00 AM' : timeLabel(from);
      const toLabel = to >= dayEnd ? '12:00 AM' : timeLabel(to);
      return `${fromLabel} – ${toLabel}`;
    })
    .join(', ');

  if (unknown || !isToday) return spans;

  let nextChange: Date | undefined;
  try {
    nextChange = oh.getNextChange(now);
  } catch {
    nextChange = undefined;
  }
  if (open) {
    return nextChange
      ? `${spans} · Open now, closes ${timeLabel(nextChange)}`
      : `${spans} · Open now`;
  }
  if (nextChange && nextChange < dayEnd) {
    return `${spans} · Closed, opens ${timeLabel(nextChange)}`;
  }
  return `${spans} · Closed`;
}

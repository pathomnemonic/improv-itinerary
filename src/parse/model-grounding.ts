// Grounding verification for model produced booking candidates.
//
// A language model (the on device tier 2, or any future model tier) is
// never trusted directly. Every candidate it returns is rechecked here
// against the exact source text the traveler pasted: the flight number,
// airport codes, city names, dates, times, terminal, reference, and
// property name must all literally appear in that text, in the senses
// the checks below define. Anything that fails a check is dropped, not
// repaired: precision over recall, because a wrong booking imported
// silently is far worse than a booking the traveler adds by hand.
//
// This is a client side port of the grounding the parse-document edge
// function applies to the cloud tier's output (supabase/functions/
// parse-document/index.ts), with two deliberate differences:
//   - UTC instants are derived with the app's IANA zone table
//     (core/tz localToUtc) instead of the edge function's fixed offset
//     table, so daylight saving and three quarter hour zones are right.
//   - The candidate key sets are the same exact schemas the cloud tier
//     uses, so both model tiers answer in one shape.

import { CARRIER_NAMES } from './tier1';
import type { ParsedBooking, ParsedFlight, ParsedStay } from './tier1';
import { localToUtc } from '../core/tz';

export const MODEL_FLIGHT_KEYS = [
  'kind', 'carrier', 'carrierName', 'flightNumber', 'fromCode', 'toCode',
  'fromCity', 'toCity', 'dateIso', 'departMin', 'arriveMin', 'arriveDateIso',
  'terminal', 'reference', 'departureUtc', 'arrivalUtc',
];

export const MODEL_STAY_KEYS = [
  'kind', 'propertyName', 'provider', 'checkInDate', 'checkOutDate',
  'nights', 'reference', 'roomType',
];

// ---------------------------------------------------------------------------
// Date and time helpers (same semantics as src/core/time)
// ---------------------------------------------------------------------------

function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function isoToMs(s: string): number {
  const [y, m, d] = s.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function addDays(iso: string, n: number): string {
  return new Date(isoToMs(iso) + n * 86_400_000).toISOString().slice(0, 10);
}

function daysBetween(a: string, b: string): number {
  return Math.round((isoToMs(b) - isoToMs(a)) / 86_400_000);
}

// ---------------------------------------------------------------------------
// Grounding: facts collected from the original text
// ---------------------------------------------------------------------------

interface Grounding {
  raw: string;
  upper: string;
  norm: string;
  times: Set<number>;
  monthDays: Set<string>; // "M-D", no padding
  years: Set<number>;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MON = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';

function normalize(s: string): string {
  return s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function addMonthDay(set: Set<string>, month: number, day: number): void {
  if (month >= 1 && month <= 12 && day >= 1 && day <= 31) set.add(`${month}-${day}`);
}

export function buildGrounding(text: string): Grounding {
  const times = new Set<number>();
  const timeRe = /(?:^|[^0-9])([01]?\d|2[0-3])[:.h]([0-5]\d)(?:\s*([ap])\.?\s?m\.?)?/gi;
  for (const m of text.matchAll(timeRe)) {
    const h = parseInt(m[1], 10);
    const min = parseInt(m[2], 10);
    if (m[3]) {
      if (h < 1 || h > 12) continue;
      const pm = m[3].toLowerCase() === 'p';
      times.add(((h % 12) + (pm ? 12 : 0)) * 60 + min);
    } else {
      times.add(h * 60 + min);
    }
  }

  const monthDays = new Set<string>();
  const years = new Set<number>();

  for (const m of text.matchAll(/(?:^|[^0-9])((?:19|20)\d{2})(?![0-9])/g)) {
    years.add(parseInt(m[1], 10));
  }
  for (const m of text.matchAll(/(\d{4})-(\d{2})-(\d{2})/g)) {
    addMonthDay(monthDays, parseInt(m[2], 10), parseInt(m[3], 10));
  }
  for (const m of text.matchAll(new RegExp(`${MON}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?![0-9])`, 'gi'))) {
    addMonthDay(monthDays, MONTHS.indexOf(m[1].toLowerCase()) + 1, parseInt(m[2], 10));
  }
  for (const m of text.matchAll(new RegExp(`(?:^|[^0-9])(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MON}`, 'gi'))) {
    addMonthDay(monthDays, MONTHS.indexOf(m[2].toLowerCase()) + 1, parseInt(m[1], 10));
  }
  // Numeric dates are ambiguous between day first and month first, so both
  // readings count as printed. This only widens grounding; it fills nothing.
  for (const m of text.matchAll(/(?:^|[^0-9])(\d{1,2})[./](\d{1,2})[./](\d{4}|\d{2})(?![0-9])/g)) {
    const a = parseInt(m[1], 10);
    const b = parseInt(m[2], 10);
    addMonthDay(monthDays, a, b);
    addMonthDay(monthDays, b, a);
    const y = parseInt(m[3], 10);
    years.add(m[3].length === 2 ? 2000 + y : y);
  }

  return { raw: text, upper: text.toUpperCase(), norm: normalize(text), times, monthDays, years };
}

function dateGrounded(iso: string, g: Grounding): boolean {
  const [y, m, d] = iso.split('-').map(Number);
  return g.monthDays.has(`${m}-${d}`) && g.years.has(y);
}

function phraseGrounded(value: string, g: Grounding): boolean {
  const n = normalize(value);
  return n.length > 0 && g.norm.includes(n);
}

function codeGrounded(code: string, g: Grounding): boolean {
  // Case sensitive on the raw text so ordinary words do not count as codes.
  return new RegExp(`(?:^|[^A-Za-z])${code}(?![A-Za-z])`).test(g.raw);
}

function referenceValid(ref: string, g: Grounding): boolean {
  if (ref === '') return true;
  return /^[A-Z0-9][A-Z0-9-]{4,}$/i.test(ref) && g.upper.includes(ref.toUpperCase());
}

// ---------------------------------------------------------------------------
// Candidate validation
// ---------------------------------------------------------------------------

type Obj = Record<string, unknown>;

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function hasExactKeys(o: Obj, keys: string[]): boolean {
  const own = Object.keys(o);
  return own.length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(o, k));
}

function str(o: Obj, k: string): string | null {
  const v = o[k];
  return typeof v === 'string' ? v.trim() : null;
}

function int(o: Obj, k: string): number | null {
  const v = o[k];
  return typeof v === 'number' && Number.isInteger(v) ? v : null;
}

function validateFlight(o: Obj, g: Grounding): ParsedFlight | string {
  if (!hasExactKeys(o, MODEL_FLIGHT_KEYS)) return 'flight fields do not match the schema';

  const carrier = str(o, 'carrier')?.toUpperCase() ?? null;
  const flightNumberRaw = str(o, 'flightNumber');
  const fromCode = str(o, 'fromCode');
  const toCode = str(o, 'toCode');
  const fromCity = str(o, 'fromCity');
  const toCity = str(o, 'toCity');
  const dateIso = str(o, 'dateIso');
  const arriveDateRaw = str(o, 'arriveDateIso');
  const departMin = int(o, 'departMin');
  const arriveMin = int(o, 'arriveMin');
  const terminal = str(o, 'terminal');
  const reference = str(o, 'reference');
  const carrierNameRaw = str(o, 'carrierName');

  if (
    carrier === null || flightNumberRaw === null || fromCode === null || toCode === null ||
    fromCity === null || toCity === null || dateIso === null || arriveDateRaw === null ||
    departMin === null || arriveMin === null || terminal === null || reference === null ||
    carrierNameRaw === null
  ) {
    return 'flight has a field of the wrong type';
  }
  if (o.departureUtc !== null || o.arrivalUtc !== null) return 'flight UTC fields must be null';

  if (!/^[A-Z0-9]{2}$/.test(carrier)) return 'carrier code is malformed';
  const fn = flightNumberRaw.toUpperCase().replace(/[\s-]/g, '');
  const fnMatch = fn.match(/^([A-Z0-9]{2})(\d{1,4})$/);
  if (!fnMatch || fnMatch[1] !== carrier) return 'flight number is malformed';
  const digits = fnMatch[2];
  if (!new RegExp(`(?:^|[^A-Z0-9])${carrier}[\\s-]?${digits}(?![0-9])`).test(g.upper)) {
    return 'flight number not found in the text';
  }

  if (!/^[A-Z]{3}$/.test(fromCode) || !/^[A-Z]{3}$/.test(toCode)) return 'airport code is malformed';
  if (fromCode === toCode) return 'departure and arrival airports are the same';
  if (!codeGrounded(fromCode, g) || !codeGrounded(toCode, g)) return 'airport code not found in the text';

  if (fromCity.length > 80 || toCity.length > 80) return 'city name is too long';
  if (!phraseGrounded(fromCity, g) || !phraseGrounded(toCity, g)) return 'city name not found in the text';

  if (!isIsoDate(dateIso) || !dateGrounded(dateIso, g)) return 'departure date not found in the text';

  if (departMin < 0 || departMin > 1439 || arriveMin < 0 || arriveMin > 1439) return 'time is out of range';
  if (!g.times.has(departMin)) return 'departure time not found in the text';
  if (!g.times.has(arriveMin)) return 'arrival time not found in the text';

  if (!isIsoDate(arriveDateRaw)) return 'arrival date is malformed';
  let arriveDateIso = arriveDateRaw;
  // fix/grounding-arrival-date-rewrite: the next day inference applies
  // only when the arrival date was not explicitly supplied. When the
  // model sets arriveDateIso equal to dateIso and arriveMin is earlier
  // than departMin, the old code unconditionally rewrote the date to
  // the next day. That is tier 1's rule for a date the text never
  // states. Here the model schema requires arriveDateIso, and an
  // eastbound transpacific flight that lands earlier the same local
  // day (e.g. Tokyo evening to Honolulu morning) is a legitimate same
  // day earlier clock arrival. The fix: apply the next day inference
  // only when the arrival date is NOT grounded in the text (i.e. the
  // model echoed the departure date as a default). When the arrival
  // date IS grounded, it stands as supplied and chronology is
  // validated through the derived UTC instants.
  if (arriveDateIso === dateIso && arriveMin < departMin) {
    if (!dateGrounded(arriveDateIso, g)) {
      // The arrival date was not independently stated; infer next day.
      arriveDateIso = addDays(dateIso, 1);
    }
    // Otherwise the explicitly supplied same day arrival date stands.
  } else if (arriveDateIso !== dateIso && !dateGrounded(arriveDateIso, g)) {
    return 'arrival date not found in the text';
  }
  const span = daysBetween(dateIso, arriveDateIso);
  if (span < 0 || span > 2) return 'arrival date is inconsistent with departure';
  if (span === 0 && arriveMin < departMin) {
    // Same day, earlier clock time: validate through UTC instants so a
    // cross zone flight stands when the absolute arrival is after the
    // absolute departure.
    const depUtc = localToUtc(fromCode, dateIso, departMin);
    const arrUtc = localToUtc(toCode, arriveDateIso, arriveMin);
    if (depUtc !== null && arrUtc !== null && arrUtc < depUtc) {
      return 'arrival is before departure';
    }
    // When either UTC instant is null (unknown airport zone), the
    // check is skipped: the date was explicitly supplied, and a flight
    // that cannot be fully verified is not rejected on this check.
  }

  if (terminal !== '') {
    if (!/^[A-Z0-9]{1,3}$/i.test(terminal)) return 'terminal is malformed';
    if (!new RegExp(`terminal\\s*:?\\s*${terminal}(?![A-Za-z0-9])`, 'i').test(g.raw)) {
      return 'terminal not found in the text';
    }
  }

  if (!referenceValid(reference, g)) return 'reference not found in the text';

  // Same fallback as tier1.ts when the printed name is absent or unverifiable.
  const carrierName =
    carrierNameRaw !== '' && phraseGrounded(carrierNameRaw, g)
      ? carrierNameRaw
      : CARRIER_NAMES[carrier] ?? carrier;

  return {
    kind: 'flight',
    carrier,
    carrierName,
    flightNumber: carrier + digits,
    fromCode,
    toCode,
    fromCity,
    toCity,
    dateIso,
    departMin,
    arriveMin,
    arriveDateIso,
    terminal,
    reference,
    departureUtc: localToUtc(fromCode, dateIso, departMin),
    arrivalUtc: localToUtc(toCode, arriveDateIso, arriveMin),
  };
}

function deriveProvider(text: string): string {
  // Same order and rules as parseStay in tier1.ts.
  if (/hostelworld/i.test(text)) return 'Hostelworld';
  if (/expedia/i.test(text)) return 'Expedia';
  if (/airbnb/i.test(text)) return 'Airbnb';
  if (/booking\.com/i.test(text)) return 'Booking.com';
  return 'Hotel';
}

const PROVIDER_MENTION_RE = /(hostelworld|expedia|airbnb|booking\.com)/gi;

// The section of the paste that grounds one stay candidate: the span
// from its own grounded property name and reference phrases, bounded
// by the neighbouring stay candidates' grounded spans. A provider
// named in the header above the candidate's own phrases (after the
// previous candidate's span ends) starts the section, so a paste
// carrying two confirmations from two providers attributes each stay
// to the provider its own confirmation names, not the first provider
// the whole paste mentions. Candidates whose phrases are not found
// get no section and keep the whole paste, exactly as before.
function staySections(candidates: readonly unknown[], raw: string): Map<number, string> {
  const lower = raw.toLowerCase();
  const mentions: number[] = [];
  for (const m of raw.matchAll(PROVIDER_MENTION_RE)) mentions.push(m.index);
  const anchored: { index: number; first: number; last: number }[] = [];
  candidates.forEach((candidate, index) => {
    if (!isObj(candidate) || candidate.kind !== 'hotel') return;
    const positions: number[] = [];
    for (const key of ['propertyName', 'reference'] as const) {
      const value = candidate[key];
      if (typeof value !== 'string' || value === '') continue;
      const at = lower.indexOf(value.toLowerCase());
      if (at >= 0) positions.push(at);
    }
    if (positions.length === 0) return;
    anchored.push({ index, first: Math.min(...positions), last: Math.max(...positions) });
  });
  anchored.sort((a, b) => a.first - b.first);
  const starts = anchored.map((entry, i) => {
    const prevEnd = i === 0 ? 0 : anchored[i - 1].last;
    let start = prevEnd;
    for (const mention of mentions) {
      if (mention > prevEnd && mention <= entry.first) start = mention;
    }
    return start;
  });
  const sections = new Map<number, string>();
  anchored.forEach((entry, i) => {
    const end = i + 1 < anchored.length ? starts[i + 1] : raw.length;
    sections.set(entry.index, raw.slice(starts[i], end));
  });
  return sections;
}

function validateStay(o: Obj, g: Grounding, section?: string): ParsedStay | string {
  if (!hasExactKeys(o, MODEL_STAY_KEYS)) return 'stay fields do not match the schema';

  const propertyName = str(o, 'propertyName');
  const checkInDate = str(o, 'checkInDate');
  const checkOutDate = str(o, 'checkOutDate');
  const nights = int(o, 'nights');
  const reference = str(o, 'reference');
  const roomTypeRaw = str(o, 'roomType');
  const providerRaw = str(o, 'provider');

  if (
    propertyName === null || checkInDate === null || checkOutDate === null ||
    nights === null || reference === null || roomTypeRaw === null || providerRaw === null
  ) {
    return 'stay has a field of the wrong type';
  }

  if (propertyName.length < 3 || propertyName.length > 120) return 'property name length is implausible';
  if (!phraseGrounded(propertyName, g)) return 'property name not found in the text';

  if (!isIsoDate(checkInDate) || !dateGrounded(checkInDate, g)) return 'check in date not found in the text';
  if (!isIsoDate(checkOutDate) || !dateGrounded(checkOutDate, g)) return 'check out date not found in the text';

  const span = daysBetween(checkInDate, checkOutDate);
  if (span < 1 || span > 366) return 'check out is not after check in';
  if (nights !== span) return 'nights do not match the dates';

  if (!referenceValid(reference, g)) return 'reference not found in the text';

  // Optional: kept only when printed, otherwise empty, as in tier1.ts.
  const roomType = roomTypeRaw !== '' && roomTypeRaw.length < 90 && phraseGrounded(roomTypeRaw, g) ? roomTypeRaw : '';

  return {
    kind: 'hotel',
    propertyName,
    provider: deriveProvider(section ?? g.raw),
    checkInDate,
    checkOutDate,
    nights,
    reference,
    roomType,
  };
}

export interface GroundingResult {
  bookings: ParsedBooking[];
  // How many candidates were dropped, counted by the kind they
  // claimed ('train', 'event', ...), with candidates that are not
  // objects or carry no usable kind counted under 'malformed'.
  // Candidates of a supported kind that fail validation, and
  // duplicates of an accepted booking, are counted under their kind
  // too: the count answers "what did the model send that did not
  // land", which is what a caller needs to tell the traveler.
  droppedByKind: Record<string, number>;
}

/**
 * Verify raw model candidates against the source text, reporting
 * what was dropped as well as what landed. Only flight and hotel
 * candidates can pass grounding today; candidates of any other kind
 * (the AI prompt teaches train, transport, and event blocks, but no
 * validator exists for them yet) are dropped and counted in
 * droppedByKind instead of vanishing silently (pass 3, slice 27).
 */
export function groundModelBookings(
  candidates: readonly unknown[],
  sourceText: string,
): GroundingResult {
  const g = buildGrounding(sourceText);
  const sections = staySections(candidates, sourceText);
  const accepted: ParsedBooking[] = [];
  const droppedByKind: Record<string, number> = {};
  const drop = (kind: string): void => {
    droppedByKind[kind] = (droppedByKind[kind] ?? 0) + 1;
  };
  const seen = new Set<string>();
  for (let index = 0; index < candidates.length; index++) {
    const candidate = candidates[index];
    if (!isObj(candidate)) {
      drop('malformed');
      continue;
    }
    const kind = typeof candidate.kind === 'string' ? candidate.kind : 'malformed';
    let booking: ParsedBooking | null = null;
    if (candidate.kind === 'flight') {
      const result = validateFlight(candidate, g);
      if (typeof result !== 'string') booking = result;
    } else if (candidate.kind === 'hotel') {
      const result = validateStay(candidate, g, sections.get(index));
      if (typeof result !== 'string') booking = result;
    }
    if (!booking) {
      drop(kind);
      continue;
    }
    const key =
      booking.kind === 'flight'
        ? `flight:${booking.flightNumber}:${booking.dateIso}:${booking.fromCode}:${booking.toCode}`
        : `hotel:${booking.propertyName.toLowerCase()}:${booking.checkInDate}:${booking.checkOutDate}`;
    if (seen.has(key)) {
      drop(kind);
      continue;
    }
    seen.add(key);
    accepted.push(booking);
  }
  return { bookings: accepted, droppedByKind };
}

/**
 * Verify raw model candidates against the source text. Returns only the
 * bookings that pass every check, in the app's ParsedBooking shapes.
 * Candidates of any other kind, malformed candidates, and duplicates of
 * an already accepted booking are dropped silently. Callers that need
 * to know what was dropped use groundModelBookings.
 */
export function verifyModelBookings(candidates: readonly unknown[], sourceText: string): ParsedBooking[] {
  return groundModelBookings(candidates, sourceText).bookings;
}

// ---------------------------------------------------------------------------
// Disruption candidates: a second extraction schema on the same bridge,
// for airline disruption messages (a delay, a gate change, a
// cancellation) the traveler pastes or shares into the app. The app
// cannot read other apps' notifications; paste and share target are the
// only intakes, and both already funnel text into the parser.
//
// The candidate is deliberately NOT a booking: it names one flight and
// the fields the message says changed. Grounding is the same discipline
// as the booking schemas: the flight number must be printed, the date
// (when given) must be printed, every new time must be printed, the new
// gate must appear as a gate in the text, a cancellation must be stated
// in words, and at least one real change must be present, so a message
// that merely mentions a flight verifies as nothing. What lands is a
// VerifiedDisruptionChange, which services/disruption-review.ts matches
// against the trip's stored flights; nothing applies without the
// traveler's confirmation in that review.
// ---------------------------------------------------------------------------

export const MODEL_DISRUPTION_KEYS = [
  'flightNumber',
  'dateIso',
  'newDepartMin',
  'newArriveMin',
  'newGate',
  'cancelled',
];

export interface VerifiedDisruptionChange {
  flightNumber: string;
  /** The flight's date as printed, or null when the message states none. */
  dateIso: string | null;
  newDepartMin: number | null;
  newArriveMin: number | null;
  newGate: string | null;
  cancelled: boolean;
}

function isMinuteOfDay(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 1439;
}

// Gate values as the text states them: the token a gate label points
// at, tolerating the filler words messages put between the label and
// the value ("Gate now B7", "new gate is B7", "Gate: B7"). A token with
// no digit is never a gate.
function gateValuesInText(raw: string): Set<string> {
  const values = new Set<string>();
  const labelRe = /gate/gi;
  let m: RegExpExecArray | null;
  while ((m = labelRe.exec(raw)) !== null) {
    let rest = raw.slice(m.index + m[0].length, m.index + m[0].length + 40);
    for (;;) {
      const before = rest;
      rest = rest.replace(/^[\s:#-]+/, '');
      rest = rest.replace(/^(now|is|changed|changes|to|will be|has|have)\b[\s:]*/i, '');
      if (rest === before) break;
    }
    const token = /^([A-Za-z]{0,2}\d{1,3}[A-Za-z]?)(?![A-Za-z0-9])/.exec(rest);
    if (token) values.add((token[1] as string).toUpperCase());
  }
  return values;
}

// Cancellation language grounding (fix/disruption-cancel-negation).
//
// The old check was /cancel/i.test(raw), which accepted any occurrence
// of the substring "cancel" anywhere in the message, including negated
// statements ("is not cancelled") and policy mentions ("cancellation
// policy"). The fix requires an affirmative cancellation statement:
// every "cancel" hit in the text is tested for a preceding negation
// word and for being part of a policy-only noun phrase, and only a hit
// that survives both filters counts.
function textAffirmsCancellation(raw: string): boolean {
  // Walk every occurrence of a cancel-family word in the text.
  const cancelRe = /cancel(l?ed|l?ation|l?ing|l?s)?/gi;
  let m: RegExpExecArray | null;
  while ((m = cancelRe.exec(raw)) !== null) {
    const beforeStart = Math.max(0, m.index - 40);
    const before = raw.slice(beforeStart, m.index);

    // Check whether this hit is negated: a negation word immediately
    // preceding the cancel token (possibly with auxiliary verbs between).
    if (/(\b(?:not|never|no)\b|n't)\s+(\w+\s+){0,3}$/i.test(before)) continue;

    // Check whether this is only a policy or fee mention: "cancellation
    // policy", "cancellation fee", "cancellation terms", etc. These are
    // informational, not an assertion that a flight is cancelled.
    const afterStart = m.index + m[0].length;
    const after = raw.slice(afterStart, afterStart + 30);
    if (/^\s+(polic|fee|term|charge|penalt|protect|insur|cover|waiver|rule)/i.test(after)) continue;

    // This occurrence is an affirmative cancellation statement.
    return true;
  }
  return false;
}

function validateDisruption(
  candidate: Record<string, unknown>,
  g: Grounding,
  raw: string,
): VerifiedDisruptionChange | null {
  if (!hasExactKeys(candidate, MODEL_DISRUPTION_KEYS)) return null;
  const flightRaw = candidate.flightNumber;
  if (typeof flightRaw !== 'string') return null;
  const fn = flightRaw.toUpperCase().replace(/[\s-]+/g, '');
  const fnMatch = fn.match(/^([A-Z0-9]{2})(\d{1,4})$/);
  if (!fnMatch) return null;
  const carrier = fnMatch[1] as string;
  const digits = fnMatch[2] as string;
  // Same printed check as a booking flight number: the carrier and
  // digits must appear together in the text.
  if (!new RegExp(`(?:^|[^A-Z0-9])${carrier}[\\s-]?${digits}(?![0-9])`).test(g.upper)) return null;
  const flightNumber = carrier + digits;

  const dateRaw = candidate.dateIso;
  if (typeof dateRaw !== 'string') return null;
  let dateIso: string | null = null;
  if (dateRaw !== '') {
    if (!isIsoDate(dateRaw) || !dateGrounded(dateRaw, g)) return null;
    dateIso = dateRaw;
  }

  const cancelled = candidate.cancelled;
  if (typeof cancelled !== 'boolean') return null;
  // fix/disruption-cancel-negation: require an affirmative cancellation
  // statement, not merely any /cancel/ substring. Negated language and
  // policy-only mentions are refused.
  if (cancelled && !textAffirmsCancellation(raw)) return null;

  const depart = candidate.newDepartMin;
  const arrive = candidate.newArriveMin;
  if (depart !== null && !isMinuteOfDay(depart)) return null;
  if (arrive !== null && !isMinuteOfDay(arrive)) return null;
  const gateRaw = candidate.newGate;
  if (typeof gateRaw !== 'string') return null;

  if (cancelled) {
    // A cancellation is authoritative on its own; any times or gate in
    // the same candidate are not carried (a cancelled flight has no new
    // departure), so a model cannot smuggle unverified fields in under
    // a true cancellation.
    return { flightNumber, dateIso, newDepartMin: null, newArriveMin: null, newGate: null, cancelled: true };
  }
  let newDepartMin: number | null = null;
  let newArriveMin: number | null = null;
  let newGate: string | null = null;
  if (depart !== null) {
    if (!g.times.has(depart)) return null;
    newDepartMin = depart;
  }
  if (arrive !== null) {
    if (!g.times.has(arrive)) return null;
    newArriveMin = arrive;
  }
  if (gateRaw !== '') {
    const gate = gateRaw.toUpperCase();
    if (!gateValuesInText(raw).has(gate)) return null;
    newGate = gate;
  }
  // A message that merely mentions the flight is not a change.
  if (newDepartMin === null && newArriveMin === null && newGate === null) return null;
  return { flightNumber, dateIso, newDepartMin, newArriveMin, newGate, cancelled: false };
}

/**
 * Verify raw disruption candidates against the source text. Returns
 * the first candidate that passes every check, or null: one message
 * carries one disruption, and when two candidates disagree the safe
 * answer is the first fully grounded one, never a merge of both.
 */
export function verifyDisruptionChange(
  candidates: readonly unknown[],
  sourceText: string,
): VerifiedDisruptionChange | null {
  const g = buildGrounding(sourceText);
  for (const candidate of candidates) {
    if (typeof candidate !== 'object' || candidate === null || Array.isArray(candidate)) continue;
    const verified = validateDisruption(candidate as Record<string, unknown>, g, sourceText);
    if (verified) return verified;
  }
  return null;
}

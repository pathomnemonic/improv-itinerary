// Tier 1 parsing: deterministic rules for flight and hotel confirmation
// text. No model is involved at this tier. Rules strip the text down to
// candidate fields: flight numbers anchor the flight segments, airport
// codes in parentheses give the route, and the first dates and times near
// each flight number give the schedule. Stays come from check in and check
// out lines, or from a date range line.
//
// Known limits, recorded in BUILDLOG.md: UTC conversion uses IANA zones
// via core/tz, so daylight saving is handled; an airport code with no zone
// mapping yields a null UTC instant rather than a guess; a segment whose
// times or codes the rules cannot find is skipped rather than guessed.

import {
  addDays,
  daysBetween,
  declaredNumericDateOrder,
  isoDate,
  labelToMinutes,
  numericDateOrderFor,
  parseDateText,
  type NumericDateOrder,
} from '../core/time';
import { localToUtc, localToUtcForCity, zoneFor } from '../core/tz';
import type { ArrivalDetails, BookingCutoff } from '../core/types';
import { PLACE_CANDIDATES } from '../data/places';

export interface ParsedFlight {
  kind: 'flight';
  carrier: string;
  carrierName: string;
  flightNumber: string;
  fromCode: string;
  toCode: string;
  fromCity: string;
  toCity: string;
  dateIso: string;
  departMin: number;
  arriveMin: number;
  arriveDateIso: string;
  terminal: string;
  reference: string;
  departureUtc: string | null;
  arrivalUtc: string | null;
  // Deadline lines printed for this segment ("Boarding closes at ..."),
  // extracted from the segment's own chunk (see extractCutoffs). Absent
  // when the chunk prints none.
  cutoffs?: BookingCutoff[];
  // Confirmation level total paid, set on the FIRST segment only by
  // parseTier1 (see assignTotalPaid): the total covers every segment,
  // so stamping it on each one would double count it in cost rollups.
  totalPaidAmount?: number;
  totalPaidCurrency?: string;
  // Cancellation deadline read from the confirmation's policy wording
  // (see extractCancellationDeadline), set on the first segment only
  // by parseTier1, like the total. Absent when the text states none.
  cancellationDeadlineISO?: string;
  cancellationPolicy?: string;
  // Arrival details read from labeled segments of the flight's own
  // section (see extractArrivalDetails), set on the first segment
  // only by parseTier1, like the total. At this tier a flight carries
  // a meeting point only. Absent when the text states none.
  arrival?: ArrivalDetails;
  // The booking block's Notes text, set only by the AI import block
  // path (see splitAiImportBlocks): a traveler's own AI writes its
  // reasoning, alternatives, and the booking link there, and apply
  // stores it as the item's notes. Real confirmations never set it.
  notes?: string;
}

export interface ParsedStay {
  kind: 'hotel';
  propertyName: string;
  provider: string;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  reference: string;
  roomType: string;
  // Amount still to pay at the property, set only when the text prints a
  // due phrase together with an amount (see extractBalanceDue). Absent
  // when the confirmation does not state one.
  balanceDueAmount?: number;
  balanceDueCurrency?: string;
  // Labeled address line for the property (see extractAddress). Absent
  // when the confirmation prints no labeled address, or prints two
  // different ones.
  address?: string;
  // Check in deadline lines printed for this stay (see extractCutoffs,
  // check in labels only). Absent when none are printed.
  cutoffs?: BookingCutoff[];
  // Total paid for the stay (see extractTotalPaid), assigned by
  // parseTier1 so a combined flight and stay paste never claims the
  // same printed total for both bookings.
  totalPaidAmount?: number;
  totalPaidCurrency?: string;
  // Cancellation deadline read from the stay section's policy wording
  // (see extractCancellationDeadline and withStayExtras). Absent when
  // the text states none.
  cancellationDeadlineISO?: string;
  cancellationPolicy?: string;
  // Arrival details read from labeled segments of the stay's own
  // section (see extractArrivalDetails and withStayExtras). Absent
  // when the section states none.
  arrival?: ArrivalDetails;
  // The booking block's Notes text (AI import blocks only, as on
  // ParsedFlight). Absent for real confirmations.
  notes?: string;
}

export type ParsedBooking = ParsedFlight | ParsedStay | ParsedTrain | ParsedEvent | ParsedTransport;

export interface Tier1Result {
  bookings: ParsedBooking[];
  reference: string | null;
}

export const CARRIER_NAMES: Record<string, string> = {
  CI: 'China Airlines',
  EK: 'Emirates',
  VJ: 'VietJet',
  '6E': 'IndiGo',
  SQ: 'Singapore Airlines',
  CX: 'Cathay Pacific',
  NH: 'ANA',
  JL: 'JAL',
  DL: 'Delta',
  UA: 'United',
  AA: 'American',
  BA: 'British Airways',
  QF: 'Qantas',
  AI: 'Air India',
  TG: 'Thai Airways',
  // Pass 3, slice 26: the table held only the 15 carriers above, so
  // every other code printed raw on the flight card ("LH204" instead
  // of "Lufthansa 204"). The major world carriers follow; a code
  // missing here still falls back to printing the code itself.
  LH: 'Lufthansa',
  AF: 'Air France',
  KL: 'KLM',
  LX: 'Swiss',
  OS: 'Austrian Airlines',
  SN: 'Brussels Airlines',
  TP: 'TAP Air Portugal',
  IB: 'Iberia',
  VY: 'Vueling',
  U2: 'easyJet',
  FR: 'Ryanair',
  W6: 'Wizz Air',
  TK: 'Turkish Airlines',
  AY: 'Finnair',
  SK: 'SAS',
  DY: 'Norwegian',
  EI: 'Aer Lingus',
  FI: 'Icelandair',
  LO: 'LOT Polish Airlines',
  A3: 'Aegean Airlines',
  PC: 'Pegasus Airlines',
  ET: 'Ethiopian Airlines',
  KQ: 'Kenya Airways',
  SA: 'South African Airways',
  MS: 'EgyptAir',
  AT: 'Royal Air Maroc',
  QR: 'Qatar Airways',
  EY: 'Etihad Airways',
  SV: 'Saudia',
  GF: 'Gulf Air',
  WY: 'Oman Air',
  RJ: 'Royal Jordanian',
  LY: 'El Al',
  FZ: 'flydubai',
  CA: 'Air China',
  MU: 'China Eastern',
  CZ: 'China Southern',
  HU: 'Hainan Airlines',
  MF: 'Xiamen Airlines',
  KE: 'Korean Air',
  OZ: 'Asiana Airlines',
  BR: 'EVA Air',
  MH: 'Malaysia Airlines',
  GA: 'Garuda Indonesia',
  VN: 'Vietnam Airlines',
  PR: 'Philippine Airlines',
  '5J': 'Cebu Pacific',
  AK: 'AirAsia',
  FD: 'Thai AirAsia',
  TR: 'Scoot',
  JQ: 'Jetstar',
  VA: 'Virgin Australia',
  NZ: 'Air New Zealand',
  IX: 'Air India Express',
  SG: 'SpiceJet',
  QP: 'Akasa Air',
  AC: 'Air Canada',
  WS: 'WestJet',
  AS: 'Alaska Airlines',
  B6: 'JetBlue',
  WN: 'Southwest Airlines',
  F9: 'Frontier Airlines',
  NK: 'Spirit Airlines',
  HA: 'Hawaiian Airlines',
  LA: 'LATAM',
  AV: 'Avianca',
  AM: 'Aeroméxico',
  AR: 'Aerolíneas Argentinas',
  CM: 'Copa Airlines',
  G3: 'GOL',
  AD: 'Azul',
};

// UTC conversion uses IANA zones via core/tz (AIRPORT_ZONES). The old
// static offset table that used to live here was deleted (pass 3,
// slice 26): it ignored daylight saving, nothing read it, and keeping
// it exported invited a future import to silently revive it. Every
// airport code the parser knows is in AIRPORT_ZONES.

// The month alternation mirrors core/time: English names plus the
// non English forms (round 2, Nov 30, 2026), and a day first date
// may join its parts with dashes ("22-MAY-2027"). Numeric dates are
// matched by the second alternative and resolved by parseDateText
// under the caller's order, so an ambiguous token drops out here
// exactly as it does there.
const DATE_MONTH_ALT =
  'Jan|Feb|Mar|Mär|Apr|Mai|Maj|Mei|May|Jun|Jul|Aug|Sep|Okt|Oct|Nov|Des|Dez|Dec' +
  '|Fev|Abr|Ago|Set|Out|Ene|Dic|Fév|Avr|Aoû|Déc|Gen|Mag|Giu|Lug|Ott|Jui';
const DATE_RE = new RegExp(
  '(?:' + DATE_MONTH_ALT + ')[a-zà-ÿ]*\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+(?:\\d{4}|[\'’]\\d{2})' +
  '|\\d{4}-\\d{2}-\\d{2}' +
  '|\\d{1,2}(?:st|nd|rd|th)?[\\s.-]+(?:(?:de|del|d[\'’])\\s*)?(?:' + DATE_MONTH_ALT + ')[a-zà-ÿ]*\\.?[\\s.,-]+(?:(?:de|del)\\s+)?(?:\\d{4}|[\'’]\\d{2})' +
  '|(?<!\\d)\\d{4}\\s*年\\s*\\d{1,2}\\s*月\\s*\\d{1,2}\\s*日' +
  '|(?<![\\dA-Za-z])\\d{2}(?:' + DATE_MONTH_ALT + ')\\d{2}(?![\\dA-Za-z])' +
  '|\\d{1,2}-(?:XII|XI|X|IX|VIII|VII|VI|V|IV|III|II|I)-\\d{4}' +
  '|(?<!\\d)\\d{1,2}[/.-]\\d{1,2}[/.\\- ](?:\\d{4}|\\d{2})(?!\\d)',
  'gi',
);

export function extractReference(text: string): string | null {
  // A bare "reservation" label must be followed by number/no/# or a colon
  // style separator, and every candidate is validated before it is
  // accepted: an all upper case value containing a digit, or a six letter
  // airline style code. Ordinary words after a label ("Reservation
  // confirmed") are rejected and the search continues to the next label,
  // so a miss is preferred over a wrong reference. The separator stays
  // on the label's own line, or crosses one line break after a colon:
  // a freer separator let a section header ending in a label word
  // ("PASSENGER TRANSPORT VOUCHER") swallow the next line's "Reference"
  // as its value and hide the real reference behind it (Nov 30, 2026).
  // Round 2 (Nov 30, 2026) printed references under labels this
  // list did not know, and the bookings imported with blank
  // references: plain "Ref:", "Booking ID:", "Voucher Code:", and
  // the Faroese "Bíleggingarnr:". "ref" carries a word boundary so
  // it cannot fire inside a longer word ("preferred"), and it sits
  // after "reference" in the list: tried first at a "Reference:"
  // label it would match "Ref" and eat the rest of the word as its
  // value, hiding the real reference behind it.
  for (const m of text.matchAll(REFERENCE_RE)) {
    const v = m[1].replace(/\.$/, '');
    if ((v === v.toUpperCase() && /\d/.test(v)) || /^[A-Z]{6}$/.test(v)) return v;
  }
  return null;
}

const REFERENCE_RE =
  /(?:buchungscode|buchungsnummer|auftragsnummer|bestellnummer|reserveringsnummer|boekingsnummer|boekingscode|buchungsreferenz|réf[ée]rence de r[ée]servation|num[ée]ro de r[ée]servation|codice (?:di )?prenotazione|c[óo]digo de reserva|booking reference|booking number|booking ref|record locator|reservation code|confirmation code|booking code|booking id|voucher code|itinerary number|dispatch reference|transport order|service order|rail locator|booking acknowledgement|field visit id|hire docket|bíleggingarnr|bókingarnummar|bókunarnúmer|PNR|reserva|voucher|locator|reference|\bref|confirmation|booking|reservation(?:\s+(?:number|no\.?|#))?)(?:[:#. \t]*|:[ \t]*\r?\n[ \t]*)(?:<[^>]{1,40}>)?([A-Z0-9][A-Z0-9./-]{4,})(?![A-Za-z0-9])/gi;

interface ReferenceMatch {
  value: string;
  at: number;
}

// Every validated reference match in a text, in text order, with
// the same validation extractReference applies to its first match.
function referenceMatches(text: string): ReferenceMatch[] {
  const out: ReferenceMatch[] = [];
  for (const m of text.matchAll(REFERENCE_RE)) {
    // The value class crosses dots and slashes (round 3, Nov 30,
    // 2026: "CMP/427-TI", "AISR/25/1177", "QCG.2714" are printed
    // references the hyphen only class dropped whole); a trailing
    // dot is the sentence's punctuation, not part of the code.
    const v = m[1].replace(/\.$/, '');
    if ((v === v.toUpperCase() && /\d/.test(v)) || /^[A-Z]{6}$/.test(v)) {
      out.push({ value: v, at: m.index ?? 0 });
    }
  }
  return out;
}

// The reference printed nearest a character offset in the text.
// A combined paste carries several references (a transfer voucher
// in the subject line, the stay's own "Ref:" beside its dates),
// and the first in text order is as often the wrong booking's
// (round 2, Nov 30, 2026: a yurt camp stay took its transfer's
// voucher, or none). Nearness to the booking's own anchor line is
// the evidence the text itself offers.
export function referenceNearOffset(text: string, offset: number): string | null {
  const matches = referenceMatches(text);
  if (matches.length === 0) return null;
  let best = matches[0];
  for (const m of matches) {
    if (Math.abs(m.at - offset) < Math.abs(best.at - offset)) best = m;
  }
  return best.value;
}

// ---------------------------------------------------------------------------
// Time readings (defects R3-2 and R3-4, round 3, Nov 30, 2026).
//
// One scanner for every time of day the parser reads, in text
// order, in the forms confirmations print:
//   - colon: "14:50", "9:40 AM";
//   - dot: "09.15", "00.40" (round 2 taught the DATE readers the
//     dot forms but not the time readers, so whole legs fell
//     through to whatever colon times their chunk happened to
//     hold);
//   - h: "23h45", "15h00" (Portuguese and French confirmations);
//   - military: "0620 hrs", "0800 IST" (four digits, read only
//     with their printed suffix: a bare four digit run is a year
//     or a ticket number far more often than a time).
// Two precision guards ride along:
//   - a reading inside a UTC or GMT offset declaration ("CPH
//     UTC+02:00; GOH UTC-01:00") is an offset, never a time: a
//     flight whose own dot times were unread took its schedule
//     from its email's timezone footnote (defect R3-2), and every
//     reader built on this scanner inherits the guard;
//   - the dot form refuses a digit or a dot on either side, so a
//     dot DATE ("27.03.2025", "13.05.27") never yields a time,
//     and a decimal amount fails the hour range check.
//
// fix/time-dot-money-collision (GPT 13): the dot form also refuses
// to read inside a money span. A money span is a region the money
// reader would claim: a token adjacent to a currency symbol or
// code, or an amount shaped token on a line segment that carries a
// currency indicator. This prevents a decimal price like "12.50"
// or "9.15" from being read as a time when it sits inside a flight
// chunk. Genuine dot times (the Faroese and Icelandic prints) are
// unchanged because they never appear currency adjacent.
// ---------------------------------------------------------------------------

interface TimeMatch {
  minutes: number;
  start: number;
  end: number;
}

const OFFSET_DECLARATION_RE = /(?:UTC|GMT)\s*[+\-−]?\s*\d{1,2}:\d{2}/gi;

// Currency codes and symbols used to identify money spans that the
// dot time form must not read inside (fix/time-dot-money-collision).
const MONEY_SPAN_CURRENCY_RE = new RegExp(
  '\\b(?:USD|EUR|GBP|THB|JPY|AUD|CAD|SGD|HKD|NZD|CHF|CNY|INR|VND|PHP|MYR|IDR|KRW)\\b|[$€£¥]',
  'g',
);

// Returns spans in the text that are money amounts: a dot-separated
// decimal number adjacent to (or on the same line segment as) a
// currency symbol or code. The dot time form refuses to read inside
// any of these spans.
const DOT_DECIMAL_RE = /(?<![\d.])(\d{1,2})\.(\d{2})(?![\d:.])/g;

// A fare table row: a line whose only amount sits at the end of the
// line and which carries no colon time ("Base fare        112.50").
// The amount's own shape is wider than a time's (an amount can have
// three digits before the dot), because the row's job is only to
// mark the line as part of a money table; the spans taken from it
// still use the time-shaped DOT_DECIMAL_RE above. A line with two
// amounts, or one followed by more text, is a schedule line in the
// European dot form ("Departs 8.35, arrives 9.55"), never a table
// row.
const TABLE_AMOUNT_RE = /(?:\d{1,3}(?:[.,]\d{3})*|\d{1,2})\.\d{2}/g;

function isMoneyTableRow(line: string): boolean {
  if (/\d{1,2}:\d{2}/.test(line)) return false;
  const matches = [...line.matchAll(TABLE_AMOUNT_RE)];
  TABLE_AMOUNT_RE.lastIndex = 0;
  if (matches.length !== 1) return false;
  const m = matches[0];
  return (m.index ?? 0) + m[0].length === line.trimEnd().length;
}

function moneySpans(text: string): { start: number; end: number }[] {
  const spans: { start: number; end: number }[] = [];
  // Find all currency markers and their line segments.
  const lines = text.split('\n');
  const starts: number[] = [];
  {
    let at = 0;
    for (const line of lines) {
      starts.push(at);
      at += line.length + 1;
    }
  }
  const hasCurrency = lines.map((line) => {
    const found = MONEY_SPAN_CURRENCY_RE.test(line);
    MONEY_SPAN_CURRENCY_RE.lastIndex = 0;
    return found;
  });
  // Pass 3, slice 26: the guard above is line scoped, so a fare table
  // whose currency marker sits on its own header line ("Fare breakdown
  // (EUR)" above "Base fare 112.50" / "Taxes 12.50") left the amount
  // rows unguarded and the dot form read a tax row as a departure
  // time. A money table row (see isMoneyTableRow) that belongs to a
  // contiguous run of rows touching a currency line, directly or
  // through the run, is a money span too. The run can sit below the
  // header or above a totals line that carries the marker.
  const isRow = lines.map(isMoneyTableRow);
  const inTable = lines.map(() => false);
  for (let i = 0; i < lines.length; i++) {
    if (!isRow[i]) continue;
    let touches = hasCurrency[i];
    for (let j = i - 1; j >= 0 && isRow[j] && !touches; j--) touches = hasCurrency[j];
    for (let j = i + 1; j < lines.length && isRow[j] && !touches; j++) touches = hasCurrency[j];
    // The run's neighbours: the line just before the run and just
    // after it (the header or totals line itself). Blank lines
    // sitting immediately beside the run are stepped over first:
    // a fare table separated from its totals line by a blank line
    // is still that line's table. A non blank line that is not
    // part of the run is never crossed.
    if (!touches) {
      let first = i;
      while (first > 0 && isRow[first - 1]) first--;
      let last = i;
      while (last + 1 < lines.length && isRow[last + 1]) last++;
      let above = first - 1;
      while (above >= 0 && lines[above].trim() === '') above--;
      let below = last + 1;
      while (below < lines.length && lines[below].trim() === '') below++;
      touches =
        (above >= 0 && hasCurrency[above]) ||
        (below < lines.length && hasCurrency[below]);
    }
    inTable[i] = touches;
  }
  for (let i = 0; i < lines.length; i++) {
    if (!hasCurrency[i] && !inTable[i]) continue;
    // Every dot-decimal number on this line is a money span.
    for (const m of lines[i].matchAll(DOT_DECIMAL_RE)) {
      const at = starts[i] + (m.index ?? 0);
      spans.push({ start: at, end: at + m[0].length });
    }
    DOT_DECIMAL_RE.lastIndex = 0;
  }
  return spans;
}

function timeMatches(text: string): TimeMatch[] {
  const offsetSpans: { start: number; end: number }[] = [];
  for (const m of text.matchAll(OFFSET_DECLARATION_RE)) {
    offsetSpans.push({ start: m.index ?? 0, end: (m.index ?? 0) + m[0].length });
  }
  // Money spans for the dot form guard (fix/time-dot-money-collision).
  const mSpans = moneySpans(text);
  const out: TimeMatch[] = [];
  const push = (minutes: number | null, start: number, end: number): void => {
    if (minutes === null || minutes < 0 || minutes > 1439) return;
    if (offsetSpans.some((s) => start >= s.start && end <= s.end)) return;
    if (start > 0 && text[start - 1] === '+') return;
    if (out.some((t) => start < t.end && end > t.start)) return;
    out.push({ minutes, start, end });
  };
  for (const m of text.matchAll(/(\d{1,2}):(\d{2})\s*(AM|PM)?/gi)) {
    const label = m[1] + ':' + m[2] + (m[3] ? ' ' + m[3].toUpperCase() : '');
    push(labelToMinutes(label), m.index ?? 0, (m.index ?? 0) + m[0].length);
  }
  for (const m of text.matchAll(/(?<![\d.])(\d{1,2})\.(\d{2})(?![\d:.])/g)) {
    const h = parseInt(m[1], 10);
    const mins = parseInt(m[2], 10);
    const start = m.index ?? 0;
    const end = start + m[0].length;
    // fix/time-dot-money-collision: skip dot times inside money spans.
    if (mSpans.some((s) => start >= s.start && end <= s.end)) continue;
    push(h <= 23 && mins <= 59 ? h * 60 + mins : null, start, end);
  }
  for (const m of text.matchAll(/(?<![\d.])(\d{1,2})h(\d{2})(?!\d)/gi)) {
    const h = parseInt(m[1], 10);
    const mins = parseInt(m[2], 10);
    push(h <= 23 && mins <= 59 ? h * 60 + mins : null, m.index ?? 0, (m.index ?? 0) + m[0].length);
  }
  for (const m of text.matchAll(/(?<!\d)(\d{2})(\d{2})\s*(?:hrs?\b|IST\b)/g)) {
    const h = parseInt(m[1], 10);
    const mins = parseInt(m[2], 10);
    push(h <= 23 && mins <= 59 ? h * 60 + mins : null, m.index ?? 0, (m.index ?? 0) + m[0].length);
  }
  out.sort((a, b) => a.start - b.start);
  return out;
}

function findTimes(chunk: string): number[] {
  return timeMatches(chunk).map((t) => t.minutes);
}

function findDates(chunk: string, order?: NumericDateOrder | null): string[] {
  // One scan over every date token the chunk carries, named, ISO,
  // and numeric, in text order. Each token is resolved by
  // parseDateText under the caller's order (the document level
  // inference, see numericDateOrderFor in core/time); a token that
  // does not resolve (a genuinely ambiguous numeric date) drops
  // out rather than guessing. Before round 2 this scan saw only
  // named and ISO dates, and the slash branch ran only when a
  // caller passed a declared order, which parseFlights never did:
  // dot, dash, and two digit year dates were invisible everywhere.
  const out: string[] = [];
  for (const m of chunk.matchAll(DATE_RE)) {
    const parsed = parseDateText(m[0], order);
    if (parsed) out.push(parsed);
  }
  return out;
}

// Longest plausible scheduled flight, in minutes. Used only to pick the
// arrival date when a confirmation prints one date for the segment.
const MAX_FLIGHT_MIN = 21 * 60;

// A printed "+1" / "+2" day marker immediately after the arrival time, as
// in "3:00 PM +1" or "15:00 (+1 day)". Returns null when none is printed.
// The marker is measured from the arrival reading's own end: by
// default the scanner's second reading (round 3, Nov 30, 2026),
// but when the schedule was read from labels (flightSchedule
// below) the arrival is whichever reading the arrival label
// governed, and the marker follows that reading instead of the
// second one (slice 18, GPT 14, Dec 1, 2026).
function printedPlusDays(chunk: string, arrivalEnd?: number): number | null {
  let end = arrivalEnd;
  if (end === undefined) {
    const times = timeMatches(chunk);
    if (times.length < 2) return null;
    end = times[1].end;
  }
  const after = chunk.slice(end, end + 16);
  const m = after.match(/^\s*\(?\s*\+\s*([12])(?:\s*days?)?\s*\)?/);
  return m ? parseInt(m[1], 10) : null;
}

// ---------------------------------------------------------------------------
// Parsed city names.
//
// The place regex below captures whatever words precede "(CODE)", and
// in the common one line route format ("London Heathrow (LHR) to
// Lisbon (LIS)") the second capture is the words "to Lisbon": the
// route preposition becomes part of the city name and then renders
// everywhere the booking does ("BA502 London Heathrow to to Lisbon",
// thin input audit, Nov 29, 2026). A captured name is therefore never
// trusted as printed. It is cleaned and checked, in order:
//   1. route prepositions ("to", "from") are stripped from the front;
//   2. a name that then matches a known city (the trip's destinations
//      or the place catalog) takes that city's canonical spelling;
//   3. a name with no preposition that matches nothing is kept as
//      printed: the traveler named a place the catalog does not carry;
//   4. a name that carried a preposition and matches nothing is kept
//      only when its airport code is mapped, which proves the route
//      itself is real (Bangkok (BKK) to Siem Reap (SAI): Siem Reap is
//      in no catalog, but SAI is a real airport). Uncorroborated, it
//      is left blank rather than rendered.
// ---------------------------------------------------------------------------

export const CATALOG_CITY_NAMES: readonly string[] = Array.from(
  new Set(PLACE_CANDIDATES.map((c) => c.city)),
);

function cityKey(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

const ROUTE_PREPOSITION = /^(?:to|from)\s+/i;

export function resolveFlightCity(
  raw: string,
  airportCode: string,
  knownCities: readonly string[],
): string {
  let name = raw.replace(/\s+/g, ' ').trim();
  let hadPreposition = false;
  while (ROUTE_PREPOSITION.test(name)) {
    name = name.replace(ROUTE_PREPOSITION, '').trim();
    hadPreposition = true;
  }
  if (!name) return '';
  const key = cityKey(name);
  for (const known of knownCities) {
    if (cityKey(known) === key) return known;
  }
  // A compound printed name (round 3, Nov 30, 2026): the route
  // line joins the city to its region or its airport's other name
  // with a comma, a slash, or a hyphen ("Vágar, Føroyar",
  // "Reykjavík-Keflavík"). When the whole string matches no known
  // city, a part that IS a known city is the city the line means;
  // parts are tried in printed order. This is not prefix guessing:
  // only a complete part, exactly equal to a known city, resolves.
  for (const part of name.split(/[,/-]/)) {
    const p = part.trim();
    if (!p || cityKey(p) === key) continue;
    const pk = cityKey(p);
    for (const known of knownCities) {
      if (cityKey(known) === pk) return known;
    }
  }
  // Round 2 (Nov 30, 2026): the "(City - CODE, Terminal N)" route
  // form captures the airport's full printed name ("Almaty
  // International", "Vágar Airport"), which matches no known city
  // exactly. A trailing airport descriptor word is not part of a
  // city name ("Vágar Airport" is Vágar), so it comes off. A word
  // prefix rule was tried here and removed the same day: it
  // shortened "London Heathrow" to "London", a printed name the
  // route rules have always kept whole, and prefix guessing is
  // what catalogCityFor below refuses on principle. A capture like
  // "Oslo Gardermoen" therefore stays as printed.
  const stripped = name.replace(/\s+(?:airport|international|intl\.?)$/i, '').trim();
  if (stripped !== name && stripped !== '') {
    const strippedKey = cityKey(stripped);
    for (const known of knownCities) {
      if (cityKey(known) === strippedKey) return known;
    }
    name = stripped;
  }
  if (!hadPreposition) return name;
  return zoneFor(airportCode) !== null ? name : '';
}

// The catalog city a free form place name resolves to, for the
// timezone fallback: an exact match against the catalog, or a name
// in the explicit alias table below. Word prefix matching is
// deliberately NOT used: it resolved fragments ("New", "San",
// "Hong", "Mexico") to cities they merely begin, and a wrong city
// here means a wrong timezone on a flight card. A fragment resolves
// to nothing and the caller falls back honestly.
const CATALOG_CITY_ALIASES: Record<string, string> = {
  'london heathrow': 'London',
  'new york': 'New York City',
  'rio': 'Rio de Janeiro',
};

export function catalogCityFor(name: string): string | null {
  const key = cityKey(name);
  if (!key) return null;
  for (const city of CATALOG_CITY_NAMES) {
    if (cityKey(city) === key) return city;
  }
  const alias = CATALOG_CITY_ALIASES[key];
  if (alias) {
    for (const city of CATALOG_CITY_NAMES) {
      if (cityKey(city) === cityKey(alias)) return city;
    }
  }
  return null;
}

// A flight endpoint's UTC instant: by airport code when the code is
// mapped, else by the catalog destination the endpoint's city resolves
// to, so an unmapped code no longer nulls the instant (and with it the
// flight card's Arrives row) when the city is a catalog city.
function flightInstantUtc(
  code: string,
  city: string,
  dateIso: string,
  minutes: number,
): string | null {
  const byCode = localToUtc(code, dateIso, minutes);
  if (byCode) return byCode;
  const catalogCity = catalogCityFor(city);
  return catalogCity ? localToUtcForCity(catalogCity, dateIso, minutes) : null;
}

// Picks the arrival date for a segment that prints only its departure
// date. When both airports have known zones, the right date is the one
// offset in -1..+2 days that gives a plausible flight duration; exactly
// one offset can fit a window under 24 hours. This handles overnight
// flights and date line crossings in both directions, which a naive
// "arrival clock earlier than departure clock means next day" rule gets
// wrong eastbound. When no offset fits (unknown zones, implausible
// times), the legacy clock heuristic is kept.
function deriveArrivalDate(
  fromCode: string,
  toCode: string,
  fromCity: string,
  toCity: string,
  dateIso: string,
  departMin: number,
  arriveMin: number,
): string {
  const dep = flightInstantUtc(fromCode, fromCity, dateIso, departMin);
  if (dep) {
    const depMs = Date.parse(dep);
    const fits = [-1, 0, 1, 2]
      .map((d) => addDays(dateIso, d))
      .filter((iso) => {
        const arr = flightInstantUtc(toCode, toCity, iso, arriveMin);
        if (!arr) return false;
        const mins = (Date.parse(arr) - depMs) / 60000;
        return mins > 0 && mins <= MAX_FLIGHT_MIN;
      });
    if (fits.length === 1) return fits[0];
  }
  return arriveMin < departMin ? addDays(dateIso, 1) : dateIso;
}

// The start of the chunk a flight segment is read from. A segment's
// date is often printed BEFORE its flight number: at the end of the
// same line ("SAT 17 JUL 2027   ER215") or on the line directly
// above it ("Wednesday 11 August 2027" over "NL349 ..."). Slicing
// the chunk at the flight number itself hid that date from its own
// segment and dropped it into the previous segment's chunk, which
// shifted the previous flight onto the wrong date and left this
// one dateless (simulated traveler test, defect D2, Nov 30, 2026).
// The chunk therefore starts at the beginning of the flight
// number's line, extended to the line above when that line carries
// a date and no flight number and no time of its own (a pure date
// header), and the previous segment's chunk ends where this one
// begins, so the date is read exactly once, by its own segment.
function segmentChunkStart(text: string, matchIndex: number, prevMatchEnd: number): number {
  let start = text.lastIndexOf('\n', matchIndex - 1) + 1;
  if (start > prevMatchEnd) {
    const aboveEnd = start - 1; // the newline ending the line above
    const aboveStart = text.lastIndexOf('\n', aboveEnd - 1) + 1;
    if (aboveStart >= prevMatchEnd) {
      const above = text.slice(aboveStart, aboveEnd);
      if (
        findDates(above, numericDateOrderFor(text)).length > 0 &&
        findTimes(above).length === 0 &&
        // The guard asks whether the line above carries a flight
        // number of its own. The carrier part must contain a
        // letter, as in parseFlights itself: without that, a bare
        // year ("2027" reads as "20" + "27") makes every pure date
        // header look like a flight line and the header's date is
        // lost to the previous segment (round 3 regression, caught
        // the same day).
        !/\b(?:[A-Z][A-Z0-9]|[0-9][A-Z])[\s-]?\d{2,4}\b/.test(above)
      ) {
        start = aboveStart;
      }
    }
  }
  return Math.max(start, prevMatchEnd);
}

// Bare airport codes (defect D1): many real itineraries print the
// route as "AKL Auckland 09:00", "Edinburgh EDI → Kirkwall KOI", or
// "New York JFK, Terminal 4" with no parentheses at all. When a
// chunk carries fewer than two parenthesized codes, the route is
// read from the first two distinct codes the time zone core maps
// (an unmapped three letter word is not evidence of an airport).
// The city is the words printed beside the code: before it on its
// line (after the last arrow, comma, or previous code) when there
// are any, else the words after it up to the first time or comma.
interface BarePlace {
  code: string;
  city: string;
}

function barePlaces(chunk: string): BarePlace[] {
  const out: BarePlace[] = [];
  const seenCodes = new Set<string>();
  const timeSpans = timeMatches(chunk);
  for (const m of chunk.matchAll(/\b([A-Z]{3})\b/g)) {
    const code = m[1];
    if (zoneFor(code) === null || seenCodes.has(code)) continue;
    const at = m.index ?? 0;
    // "IST" is both Istanbul's airport code and the Indian
    // Standard Time suffix printed after a time ("0800 IST",
    // round 3, Nov 30, 2026): a token inside a time reading, or
    // directly following one, is the suffix, not the airport.
    if (
      code === 'IST' &&
      (timeSpans.some((s) => at >= s.start && at < s.end) ||
        timeSpans.some((s) => s.end === chunk.slice(0, at).replace(/\s+$/, '').length))
    ) {
      continue;
    }
    seenCodes.add(code);
    const lineStart = chunk.lastIndexOf('\n', at - 1) + 1;
    const before = chunk.slice(lineStart, at);
    const cut = Math.max(
      before.lastIndexOf('→'),
      before.lastIndexOf('->'),
      before.lastIndexOf('—'),
      before.lastIndexOf(','),
    );
    let city = (before.slice(cut + 1).match(/([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ .]*)$/)?.[1] ?? '').trim();
    if (!city) {
      const after = chunk.slice(at + code.length, at + code.length + 60);
      // The words after the code run up to the first time of any
      // form the scanner reads (round 3, Nov 30, 2026): a colon
      // only stop read straight through a military time ("AGX
      // 0800 IST") and stored the time itself as the city.
      const stops = [after.indexOf(','), after.indexOf('\n'), timeMatches(after)[0]?.start ?? -1]
        .filter((s) => s >= 0);
      const stop = stops.length > 0 ? Math.min(...stops) : -1;
      city = (stop >= 0 ? after.slice(0, stop) : after).replace(/^\s+/, '').trim();
      city = city.replace(/\s+(?:Terminal|Gate|Seat).*$/i, '').trim();
    }
    // A candidate carrying a digit or an arrow is a fragment of
    // the route furniture, not a name ("T2 → MAA T1 dep" was
    // stored as a city in round 3), and a bare jargon word ("dep",
    // "aeroporto") is the label beside the code, not its city.
    // Both read as no city: the code still carries the leg, and an
    // empty city is honest where a harvested fragment is not.
    const plausible = (c: string): boolean =>
      c !== '' && !/[0-9→]/.test(c) && !/^[A-Z]{3}$/.test(c) &&
      !/^(?:dep|arr|departure|arrival|from|to|route|flight|aeroporto)$/i.test(c);
    if (!plausible(city)) {
      city = '';
      // The name can sit on the far side of the dash instead:
      // "De: São Tomé — aeroporto TMS" prints the city, then the
      // word for airport, then the code (round 3). The text before
      // the cut is tried under the same plausibility rule, so the
      // "T2 → MAA" furniture still reads as no city.
      if (cut > 0) {
        const beforeCut = (before.slice(0, cut).match(/([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ .]*)$/)?.[1] ?? '').trim();
        if (plausible(beforeCut)) city = beforeCut;
      }
    }
    out.push({ code, city });
    if (out.length === 2) break;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Mail headers (defect R2-1, round 2, Nov 30, 2026).
//
// A pasted confirmation usually arrives with its mail headers on
// top: From, Subject, Date. Those lines are not itinerary content,
// but the flight rules read them as if they were: a booking number
// in a Subject line ("... #SSL-2027-04119") matches the flight
// number pattern, its chunk then runs 700 characters through the
// header and the body, and the header's own date and time become a
// phantom flight's schedule. The flight pass therefore reads a
// header stripped copy of the text. The strip is conservative: it
// fires only when the text opens with a recognizable header field
// and the header block ends at a blank line, and it changes nothing
// else. Stays, trains, and the reference extractor keep the full
// text: a reference or a property name legitimately lives in a
// Subject line, and the stay rules already reject header lines as
// names.
// ---------------------------------------------------------------------------

const MAIL_HEADER_LINE =
  /^(?:from|to|cc|bcc|subject|date|sent|reply-to|mime-version|content-type|content-transfer-encoding)\s*:/i;

export function stripMailHeaders(text: string): string {
  const lines = text.split('\n');
  let i = 0;
  while (i < lines.length && lines[i].trim() === '') i++;
  if (i >= lines.length || !MAIL_HEADER_LINE.test(lines[i])) return text;
  for (let j = i; j < lines.length; j++) {
    if (lines[j].trim() === '') return lines.slice(j + 1).join('\n');
    if (j > i && !MAIL_HEADER_LINE.test(lines[j]) && !/^\s/.test(lines[j])) return text;
  }
  return text;
}

// ---------------------------------------------------------------------------
// Paste normalization and dead content (round 3, Nov 30, 2026).
//
// Two things a raw mail paste can be that no rule below should
// ever have to reason about:
//
//   - Encoded. A body declared quoted-printable arrives with its
//     text still wearing the encoding ("T=C3=B3rshavn", soft line
//     breaks), and an HTML mail's entities ("T2 &rarr; MAA") are
//     not characters. Decoding happens once, here, before any
//     rule reads the text (defects R3-9 and R3-8). Quoted
//     printable decoding is gated on the mail's own declared
//     encoding header, so a plain paste containing "=20" as data
//     is never rewritten; entity decoding runs on every paste
//     because an entity reference is unambiguous text.
//
//   - Dead. A superseded quotation, a voided coupon, an annulled
//     segment: content the mail itself declares NOT A BOOKING
//     (defect R3-1, the round's critical precision defect: a
//     replaced stay quotation imported as a second live stay).
//     The dead section is blanked before parsing. A section
//     closed by its own "End ..." line is blanked whole; an
//     unclosed marker blanks only the lines that follow while
//     they carry booking signals (a date, a time, a flight
//     number, an arrow), so a warning sentence in the middle of
//     a live confirmation can never eat the booking under it.
// ---------------------------------------------------------------------------

const HTML_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  mdash: '—', ndash: '–', hellip: '…',
  rarr: '→', larr: '←', uarr: '↑', darr: '↓', harr: '↔',
  middot: '·', bull: '•', dagger: '†',
  copy: '©', reg: '®', trade: '™', deg: '°', plusmn: '±',
  times: '×', divide: '÷', laquo: '«', raquo: '»',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”',
  euro: '€', pound: '£', yen: '¥', cent: '¢', sect: '§', para: '¶',
  eacute: 'é', egrave: 'è', agrave: 'à', ccedil: 'ç', ntilde: 'ñ',
  auml: 'ä', ouml: 'ö', uuml: 'ü', aring: 'å', ae: 'æ', oslash: 'ø',
  aacute: 'á', iacute: 'í', oacute: 'ó', uacute: 'ú',
};

function decodeHtmlEntities(text: string): string {
  const fromCodePoint = (n: number): string | null =>
    Number.isFinite(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : null;
  return text
    .replace(/&#(\d+);/g, (whole, d: string) => fromCodePoint(parseInt(d, 10)) ?? whole)
    .replace(/&#[xX]([0-9A-Fa-f]+);/g, (whole, h: string) => fromCodePoint(parseInt(h, 16)) ?? whole)
    .replace(/&([A-Za-z]{2,10});/g, (whole, name: string) => HTML_ENTITIES[name] ?? whole);
}

function decodeQuotedPrintable(body: string): string {
  const soft = body.replace(/=\r?\n/g, '');
  const bytes: number[] = [];
  const encoder = new TextEncoder();
  for (let i = 0; i < soft.length; i++) {
    const ch = soft[i];
    if (ch === '=' && /^[0-9A-Fa-f]{2}$/.test(soft.slice(i + 1, i + 3))) {
      bytes.push(parseInt(soft.slice(i + 1, i + 3), 16));
      i += 2;
      continue;
    }
    const code = ch.charCodeAt(0);
    if (code < 128) bytes.push(code);
    else for (const b of encoder.encode(ch)) bytes.push(b);
  }
  return new TextDecoder('utf-8').decode(new Uint8Array(bytes));
}

export function normalizePasteText(text: string): string {
  let out = text;
  const qp = out.match(/^content-transfer-encoding:\s*quoted-printable\s*$/im);
  if (qp && qp.index !== undefined) {
    const headEnd = out.indexOf('\n', qp.index + qp[0].length);
    if (headEnd >= 0) {
      out = out.slice(0, headEnd + 1) + decodeQuotedPrintable(out.slice(headEnd + 1));
    }
  }
  return decodeHtmlEntities(out);
}

// The words a mail uses to kill its own content. Each was read
// verbatim in the round 3 corpus or is the same declaration in
// another corpus language: "NOT A BOOKING" (a superseded stay
// quotation), "ANULADO / CANCELLED" (a voided flight segment),
// "VOID — DO NOT USE FOR TRAVEL" (a superseded ferry coupon),
// "não utilizar" (do not use), "previously showed" (a quotation
// that "previously showed a refundable rate"). "void" is word
// bounded so it can never fire inside "avoid". The English
// spellings "cancelled" and "canceled" joined in slice 18
// (Dec 1, 2026): the comment above this regex cited CANCELLED
// as its own example while neither spelling matched, so a stay
// headed "Booking cancelled" imported whole. Both are word
// bounded, so "cancellation" (a live booking's policy) never
// fires. And a cancellation only counts as a marker in stamp
// position, at the end of its line: "Flights frequently
// cancelled Apr–May" is a warning about a route, printed mid
// sentence in a live confirmation (Ravi's IndiGo mail, round 3
// corpus), and treating it as a section stamp ate the live
// bookings printed after it.
const DEAD_SECTION_RE =
  /not a booking|anulado|n[ãa]o utilizar|do not use|superseded|\bvoid\b|previously showed/i;
const DEAD_CANCELLED_RE = /\bcancel(?:led|ed)\b[\s.:;!)\]—\-–=*_#]*$/i;
const DEAD_SECTION_END_RE = /^\s*(?:[-=─—\s]*)end\b/i;

// A negation immediately before the cancellation word: the line
// says the booking is NOT cancelled ("Your booking is not
// cancelled", "never cancelled", "has not been canceled", "no
// cancellation"). A line matching this pattern negates the
// cancellation and must never open a dead section.
const NEGATED_CANCEL_RE =
  /\b(?:not|never|no|isn't|isn't|isn't|wasn't|wasn't|aren't|aren't|weren't|weren't|hasn't|hasn't|haven't|haven't|hadn't|hadn't|won't|won't|will not|does not|did not|do not|has not|have not|had not|is not|are not|was not|were not)\b[^.!?\n]{0,30}\bcancel/i;

function hasDeadMarker(line: string): boolean {
  return DEAD_SECTION_RE.test(line) || DEAD_CANCELLED_RE.test(line);
}

// Table shaped cancellations (Nabeshima D4, Dec 3, 2026). A
// markdown table paste carries its cancellation in neither stamp
// position: the segment heading prints CANCELLED mid line
// ("**Segment 3 — CANCELLED BOOKING (Ghost record)**"), and the
// Status row prints it mid line too, after the hotel and date
// rows that define the stay ("| **Status** | ❌ **CANCELLED** —
// cancelled 15 May 2026. … Cancellation ref: …"). Neither line
// matches DEAD_CANCELLED_RE, which requires the word at the end
// of its line, so nothing was blanked and the cancelled stay
// imported under its cancellation reference. Two narrow shapes
// are recognized instead:
//   - a Status FIELD whose value carries the cancelled word:
//     the label must be Status and the word must stand in the
//     value after it, so a Notes row musing about cancellation
//     ("if cancelled by the hotel, a refund applies") and a
//     "Cancellation policy" row never fire;
//   - a cancelled HEADING: a heading shaped line (markdown bold
//     or hash, or a "Segment N" line) carrying the cancelled
//     word next to a booking noun. A mid sentence warning
//     ("Flights frequently cancelled …") is neither shape.
// Both inherit the negation guard: "not cancelled" never fires.
const STATUS_LABEL_RE = /(?:^|\|)\s*\*{0,2}status\*{0,2}\s*(?:\||:)/i;
const CANCELLED_WORD_RE = /\bcancel(?:led|ed)\b/i;

function isStatusCancelledLine(line: string): boolean {
  const m = STATUS_LABEL_RE.exec(line);
  if (!m) return false;
  const value = line.slice(m.index + m[0].length);
  if (!CANCELLED_WORD_RE.test(value)) return false;
  return !NEGATED_CANCEL_RE.test(line);
}

function isCancelledHeadingLine(line: string): boolean {
  if (!CANCELLED_WORD_RE.test(line)) return false;
  if (/\bfrequently\s+cancel/i.test(line)) return false;
  if (NEGATED_CANCEL_RE.test(line)) return false;
  const trimmed = line.trim();
  const headingShaped =
    trimmed.startsWith('#') ||
    trimmed.startsWith('**') ||
    trimmed.startsWith('__') ||
    /\bsegment\s+\d/i.test(line);
  if (!headingShaped) return false;
  return /\b(?:booking|reservation|hotel|stay|flight|segment|itinerary)\b/i.test(line);
}

function hasAnyDeadMarker(line: string): boolean {
  return hasDeadMarker(line) || isStatusCancelledLine(line) || isCancelledHeadingLine(line);
}

// A dead marker line is not always a section header (slice 18,
// Dec 1, 2026). Three shapes must stay apart, because blanking
// fails in both directions when they are confused:
//   - a HEADER stamps the content that follows it: "VOID",
//     "Booking cancelled", "ANULADO / CANCELLED", a "do not use"
//     whose object is the document itself ("for travel", "this
//     ticket"). Only a header opens a dead section.
//   - a WARNING SENTENCE aims the same words at something in
//     the world, not at the text: "Do not use the old entrance."
//     It blanks alone; the live booking under it is untouched.
//   - a BACKWARD LOOKING sentence reports that content already
//     shown was replaced: "This quotation was superseded",
//     "Coupon 02 previously showed 19 JUL". The dead printing
//     is the one above the sentence, which blanking never
//     reaches anyway, so the sentence blanks alone and the
//     live section after it survives.
// When a line cannot be told apart, it is treated as a mention:
// when in doubt, blank less. A live booking eaten by blanking
// is gone silently; a dead line left standing still has to pass
// every parser shape below before it can import.
const DEAD_NON_IMPERATIVE_RE =
  /not a booking|anulado|superseded|\bvoid\b/i;
const DEAD_BACKWARD_RE =
  /\b(?:was|were|has|have|had)\s+(?:been\s+)?superseded\b|previously showed/i;
const DEAD_IMPERATIVE_RE = /n[ãa]o utilizar|do not use/i;
// Words that may follow "do not use" when the phrase stamps the
// document itself: function words, and the document's own nouns
// in the corpus languages. Anything else after the phrase (an
// entrance, a door, the tap water) makes the line a warning
// about the world, not a stamp on the text.
const DEAD_IMPERATIVE_TAIL_WORDS = new Set([
  'the', 'a', 'an', 'this', 'that', 'these', 'those', 'it', 'for',
  'of', 'to', 'on', 'in', 'at', 'or', 'and', 'as', 'is', 'was',
  'do', 'not', 'no', 'any', 'your', 'our', 'their', 'before',
  'after', 'with', 'without', 'from', 'by', 'este', 'esta',
  'esse', 'essa', 'o', 'os', 'as', 'um', 'uma', 'para', 'de',
  'travel', 'travelling', 'traveling', 'journey', 'booking',
  'bookings', 'reservation', 'reservations', 'confirmation',
  'itinerary', 'ticket', 'tickets', 'coupon', 'coupons',
  'boarding', 'pass', 'passes', 'document', 'documents',
  'bilhete', 'bilhetes', 'reserva', 'reservas', 'viagem',
  'viaje',
]);

function isDeadSectionHeader(line: string): boolean {
  // A Status field declaring its own booking cancelled stamps
  // the whole booking, table shaped or not (Nabeshima D4).
  if (isStatusCancelledLine(line)) return true;
  if (isCancelledHeadingLine(line)) return true;
  if (!hasDeadMarker(line)) return false;
  if (DEAD_BACKWARD_RE.test(line)) return false;
  // fix/dead-section-negated-cancel (GPT 2(a)): a cancellation
  // marker whose line negates the cancellation ("not cancelled",
  // "never cancelled", "no cancellation", and their kin) never
  // opens a dead section. The guard sits here so every dead
  // marker path inherits it, and the slice 18 warning sentence
  // behaviour is unchanged.
  if (DEAD_CANCELLED_RE.test(line) && NEGATED_CANCEL_RE.test(line)) return false;
  if (DEAD_NON_IMPERATIVE_RE.test(line) || DEAD_CANCELLED_RE.test(line)) return true;
  // Only the imperative matched. It stamps the document when
  // nothing after it names a thing in the world.
  const m = DEAD_IMPERATIVE_RE.exec(line);
  if (!m) return true;
  const tail = line.slice(m.index + m[0].length);
  const words = tail
    .toLowerCase()
    .replace(/[^\p{L}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w !== '');
  return words.every((w) => DEAD_IMPERATIVE_TAIL_WORDS.has(w));
}

// A labeled field line of a booking shape ("Property: Example
// Hotel", "Check-in: 14 March 2027"): a short label, a colon or
// dash, a value. Such a line carries no date or time signal of
// its own when the value is a name, which is exactly the line
// the old signal only walk stopped at (slice 18, GPT 3).
const BOOKING_LABEL_LINE_RE =
  /^\s*[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9 .'&/-]{0,42}[:\-–]\s*\S/;

export function blankDeadSections(text: string): string {
  const lines = text.split('\n');
  if (!lines.some((line) => hasAnyDeadMarker(line))) return text;
  const hasSignal = (line: string): boolean =>
    findDates(line, null).length > 0 ||
    findTimes(line).length > 0 ||
    /\b[A-Z0-9]{2}[\s-]?\d{2,4}\b/.test(line) ||
    line.includes('→') ||
    line.includes('->');
  const isBookingLine = (line: string): boolean =>
    hasSignal(line) || BOOKING_LABEL_LINE_RE.test(line);
  let i = 0;
  while (i < lines.length) {
    if (!hasAnyDeadMarker(lines[i])) {
      i++;
      continue;
    }
    // Table shaped cancellation (Nabeshima D4): the Status row
    // stands AFTER the rows that define the stay, so forward
    // blanking from the marker can never reach them. When the
    // marker's own contiguous block is a table (two or more
    // pipe rows), the whole block is the one booking the Status
    // row describes: blank it whole, backwards included.
    if (isStatusCancelledLine(lines[i])) {
      let blockStart = i;
      while (blockStart > 0 && lines[blockStart - 1].trim() !== '') blockStart--;
      let blockEnd = i;
      while (blockEnd + 1 < lines.length && lines[blockEnd + 1].trim() !== '') blockEnd++;
      const pipeRows = lines
        .slice(blockStart, blockEnd + 1)
        .filter((l) => l.includes('|')).length;
      if (pipeRows >= 2) {
        for (let j = blockStart; j <= blockEnd; j++) lines[j] = '';
        i = blockEnd + 1;
        continue;
      }
    }
    // A cancelled heading is separated from its table by a blank
    // line, which the forward walk below would stop at. Blank
    // the heading and the next contiguous block whole when that
    // block carries booking content (a table or booking lines).
    if (isCancelledHeadingLine(lines[i])) {
      lines[i] = '';
      let j = i + 1;
      while (j < lines.length && lines[j].trim() === '') j++;
      let blockEnd = j;
      while (blockEnd < lines.length && lines[blockEnd].trim() !== '') blockEnd++;
      let hasBookingContent = false;
      for (let k = j; k < blockEnd; k++) {
        if (lines[k].includes('|') || isBookingLine(lines[k])) hasBookingContent = true;
      }
      if (hasBookingContent) {
        for (let k = j; k < blockEnd; k++) lines[k] = '';
      }
      i++;
      continue;
    }
    const header = isDeadSectionHeader(lines[i]);
    lines[i] = '';
    if (!header) {
      // A warning sentence or a backward looking report: the
      // line blanks alone and opens nothing.
      i++;
      continue;
    }
    // A section closed by its own End line is dead whole, but
    // the closer must plausibly belong to this section: the
    // search never crosses a blank line (a new block is a new
    // section) and never crosses another dead marker.
    let endAt = -1;
    for (let j = i + 1; j < lines.length; j++) {
      if (lines[j].trim() === '') break;
      if (DEAD_SECTION_END_RE.test(lines[j])) {
        endAt = j;
        break;
      }
      if (hasDeadMarker(lines[j])) break;
    }
    if (endAt >= 0) {
      for (let j = i + 1; j <= endAt; j++) lines[j] = '';
      i = endAt + 1;
      continue;
    }
    // Unclosed: the dead section runs to the first blank line.
    // Inside it, blank the booking content: signal lines and
    // labeled field lines, plus any short inert line standing
    // before or between them (a bare property name carries no
    // signal and no label, and must not shield the section's
    // dated lines behind it). Inert lines after the section's
    // last booking line are its closing prose and stay.
    let blockEnd = i + 1;
    while (blockEnd < lines.length && lines[blockEnd].trim() !== '') blockEnd++;
    let lastBooking = -1;
    for (let j = i + 1; j < blockEnd; j++) {
      if (isBookingLine(lines[j])) lastBooking = j;
    }
    for (let j = i + 1; j <= lastBooking; j++) {
      const wordCount = lines[j].trim().split(/\s+/).filter((w) => w !== '').length;
      if (isBookingLine(lines[j]) || wordCount <= 8) lines[j] = '';
    }
    // Resume at the next line, not past the block: a marker
    // standing later in the same block (a second dead stamp on
    // the section's closing prose) is still visited on its own.
    i++;
  }
  return lines.join('\n');
}

// The route places of a flight chunk, in text order, from both
// parenthesized forms airlines print (round 2, Nov 30, 2026):
// "City (CODE)" and "(City - CODE, Terminal N)", where the code
// sits inside the same parentheses after a dash, often followed by
// a terminal after a comma. The second form matched nothing before
// round 2 and cost every flight that used it. The city class
// crosses accented letters, so "Vágar Airport" captures whole
// instead of truncating to "gar Airport" (defect R2-10).
interface RoutePlace {
  city: string;
  code: string;
  at: number;
}

function routePlaces(chunk: string): RoutePlace[] {
  const out: RoutePlace[] = [];
  // The city class crosses commas as well as spaces and dots
  // (round 3, Nov 30, 2026): "Vágar, Føroyar (FAE)" prints the
  // town and its island group, and a comma less class captured
  // only "Føroyar", the group, as the city. resolveFlightCity
  // splits a comma capture back into its parts.
  for (const m of chunk.matchAll(/([A-Za-zÀ-ÿ\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af][A-Za-zÀ-ÿ\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af .,]*?)\s*\(([A-Z]{3})\)/g)) {
    out.push({ city: m[1], code: m[2], at: m.index ?? 0 });
  }
  for (const m of chunk.matchAll(/\(([^()]*?)-\s*([A-Z]{3})(?:\s*,[^()]*)?\)/g)) {
    out.push({ city: m[1].trim(), code: m[2], at: m.index ?? 0 });
  }
  // The bracketed form (round 3): "Keflavík International [KEF]"
  // prints the code in square brackets where other airlines use
  // parentheses, and matched nothing.
  for (const m of chunk.matchAll(/([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ .,/]*?)\s*\[([A-Z]{3})\]/g)) {
    out.push({ city: m[1], code: m[2], at: m.index ?? 0 });
  }
  out.sort((a, b) => a.at - b.at);
  return out.filter((p, i) => i === 0 || p.code !== out[i - 1].code);
}

// ---------------------------------------------------------------------------
// The schedule of one flight chunk: which two readings are the
// departure and the arrival.
//
// The positional reading (first time departs, second arrives)
// breaks the moment a chunk prints any other time before the
// schedule: a "Check-in closes: 08:00" line ahead of "Departure:
// 09:00 / Arrival: 11:00" made the cutoff the departure and the
// departure the arrival (slice 18, GPT 6, run proven, Dec 1,
// 2026). So when a chunk labels its times, the labels govern:
//   - a time governed by a departure label is the departure,
//     and one governed by an arrival label is the arrival;
//   - a time governed by a cutoff or boarding label (check in
//     closes, boarding, gate closes, bag drop) is never a
//     schedule time, and neither is an unlabeled time standing
//     on a labeled line ahead of its first label;
//   - a side with no label falls back to the positional pool:
//     the chunk's unlabeled times on unlabeled lines, in text
//     order, skipping the other side's value when another pool
//     time exists;
//   - disagreeing labels for one side (two different departure
//     times) are a miss for that side, never a guess: the side
//     falls back to the pool like an unlabeled one.
// A label printed alone on a line that ends with a colon takes
// its value from the next line's first time, the label and
// value layout extractCutoffs already reads. A label line with
// no colon (a tabular "Depart Arrive" header) claims nothing.
// ---------------------------------------------------------------------------

interface FlightSchedule {
  departMin: number;
  arriveMin: number;
  // The chunk offset the arrival reading ends at, so a printed
  // +1/+2 marker is measured after the arrival itself.
  arriveEnd: number;
}

const DEPARTURE_LABEL_RE = /\bdepart(?:ure|ing|s|ed)?\b/gi;
const ARRIVAL_LABEL_RE = /\barriv(?:al|ing|es|ed|e)?\b/gi;
const BOARDING_LABEL_RE = /\bboarding\b/gi;

type ScheduleLabelKind = 'departure' | 'arrival' | 'nonschedule';

function flightSchedule(chunk: string): FlightSchedule | null {
  const matches = timeMatches(chunk);
  if (matches.length < 2) return null;
  const depLabeled: TimeMatch[] = [];
  const arrLabeled: TimeMatch[] = [];
  const pool: TimeMatch[] = [];
  // A schedule label left valueless at a line's end (the line
  // ends with a colon) claims the next unlabeled line's first
  // time. A nonschedule (cutoff/boarding) label left valueless
  // claims the next line's first time as nonschedule, so it
  // never enters the pool or gets claimed by a stale schedule
  // pending.
  let pending: 'departure' | 'arrival' | 'nonschedule' | null = null;
  let lineStart = 0;
  for (const lineText of chunk.split('\n')) {
    const lineEnd = lineStart + lineText.length;
    const events: { at: number; kind: ScheduleLabelKind }[] = [];
    for (const m of lineText.matchAll(DEPARTURE_LABEL_RE)) {
      events.push({ at: lineStart + (m.index ?? 0), kind: 'departure' });
    }
    for (const m of lineText.matchAll(ARRIVAL_LABEL_RE)) {
      events.push({ at: lineStart + (m.index ?? 0), kind: 'arrival' });
    }
    for (const m of lineText.matchAll(BOARDING_LABEL_RE)) {
      events.push({ at: lineStart + (m.index ?? 0), kind: 'nonschedule' });
    }
    for (const p of CUTOFF_LABEL_PATTERNS) {
      const at = lineText.search(p.re);
      if (at >= 0) events.push({ at: lineStart + at, kind: 'nonschedule' });
    }
    events.sort((a, b) => a.at - b.at);
    const lineMatches = matches.filter((t) => t.start >= lineStart && t.start <= lineEnd);
    if (lineMatches.length === 0) {
      // A colon ended label line leaves its label pending for
      // the next line's first time; any other empty line clears
      // nothing and claims nothing.
      // fix/flight-schedule-cutoff-pending: a nonschedule label
      // (cutoff, boarding) left valueless sets a nonschedule
      // pending so the next line's first time is claimed as
      // nonschedule and never enters the pool. Any valueless
      // label line (even nonschedule) clears a standing schedule
      // pending, so a stale departure or arrival pending cannot
      // reach across a cutoff label to claim its time.
      const last = events[events.length - 1];
      if (last && /:\s*$/.test(lineText)) {
        if (last.kind !== 'nonschedule') {
          pending = last.kind;
        } else {
          // A nonschedule label left valueless: set nonschedule
          // pending so the next line's time is diverted away from
          // the pool.
          pending = 'nonschedule';
        }
      } else if (last && pending !== null && pending !== 'nonschedule') {
        // An intervening valueless label line (with events but
        // no colon) clears a standing schedule pending, so a
        // stale departure/arrival cannot claim a later time.
        pending = null;
      }
      lineStart = lineEnd + 1;
      continue;
    }
    let firstClaimed = false;
    for (const t of lineMatches) {
      if (events.length === 0) {
        if (pending !== null && !firstClaimed) {
          if (pending === 'nonschedule') {
            // A nonschedule pending diverts the first time away
            // from the pool entirely: it is a cutoff time, not a
            // schedule time.
            firstClaimed = true;
          } else {
            (pending === 'departure' ? depLabeled : arrLabeled).push(t);
            firstClaimed = true;
          }
        } else {
          pool.push(t);
        }
        continue;
      }
      let governing: ScheduleLabelKind | null = null;
      for (const e of events) {
        if (e.at <= t.start) governing = e.kind;
        else break;
      }
      if (governing === 'departure') depLabeled.push(t);
      else if (governing === 'arrival') arrLabeled.push(t);
      // Nonschedule governed, and unlabeled on a labeled line:
      // never schedule times.
    }
    pending = null;
    lineStart = lineEnd + 1;
  }
  const depValues = new Set(depLabeled.map((t) => t.minutes));
  const arrValues = new Set(arrLabeled.map((t) => t.minutes));
  let depart: TimeMatch | null = depValues.size === 1 ? depLabeled[0] : null;
  let arrive: TimeMatch | null = arrValues.size === 1 ? arrLabeled[0] : null;
  if (depart === null && arrive === null) {
    if (pool.length < 2) return null;
    depart = pool[0];
    arrive = pool[1];
  } else if (depart !== null && arrive === null) {
    arrive = pool.find((t) => t.minutes !== depart!.minutes) ?? pool[0] ?? null;
    if (arrive === null) return null;
  } else if (depart === null && arrive !== null) {
    depart = pool.find((t) => t.minutes !== arrive!.minutes) ?? pool[0] ?? null;
    if (depart === null) return null;
  }
  if (depart === null || arrive === null) return null;
  return { departMin: depart.minutes, arriveMin: arrive.minutes, arriveEnd: arrive.end };
}

// Line labels that present a flight shaped token as a different
// kind of identifier: an account code or number, a membership or
// loyalty number, a promo or voucher code, a booking reference, a
// confirmation or reservation number, a record locator, an order
// or invoice or tracking number, a frequent flyer number. A token
// on such a line names that identifier, not a flight, however
// flight shaped it looks (slice 18 defect 5).
const NON_FLIGHT_TOKEN_LABEL =
  /\b(?:account|membership|member|loyalty|customer|client|subscriber)\s+(?:code|number|no\.?|id)\b|\b(?:promo|promotion|voucher|coupon|discount|gift)\s+code\b|\bbooking\s+(?:reference|number|code)\b|\bconfirmation\s+(?:code|number)\b|\breservation\s+(?:number|code)\b|\brecord\s+locator\b|\b(?:order|invoice|tracking)\s+(?:number|no\.?)\b|\bfrequent\s+flyer\s+(?:number|account|code)\b|\bpassword\b|\bpasscode\b/i;

// ---------------------------------------------------------------------------
// Section boundary flight detector (fix/section-boundary-flight-detector,
// Dec 1, 2026).
//
// The section boundary finders (flightSectionText, staySectionText,
// assignTotalPaid) need to tell whether a line carries a flight
// number. The old test was /\b[A-Z0-9]{2}\s?\d{3,4}\b/, which was
// weaker than parseFlights' own rule in three ways:
//   - it matched a bare six digit reference ("Reference: 123456"
//     reads as "12" plus "3456"), so a stay section truncated at
//     its own reference line;
//   - it missed hyphenated flight numbers parseFlights accepts
//     (FO-417), so a flight section could not start at one;
//   - it applied none of parseFlights' NON_FLIGHT_TOKEN_LABEL
//     exclusion, so a line labeled as an account code or booking
//     reference was treated as a flight boundary.
// This helper applies the parser's own rule: the carrier part
// must contain a letter, the number may be hyphenated, and a
// line whose label presents the token as a non flight identifier
// is never a flight boundary. A bare six digit reference is
// never a boundary because the carrier must contain a letter.
// ---------------------------------------------------------------------------
function lineHasFlightToken(line: string): boolean {
  // The same regex parseFlights uses: attached, spaced, or
  // hyphenated forms, with a carrier containing at least one
  // letter.
  const re = /\b([A-Z0-9]{2})(?:\s(\d{3,4})|-(\d{2,4})|(\d{3,4}))\b/g;
  for (const m of line.matchAll(re)) {
    if (!/[A-Z]/.test(m[1])) continue;
    if (NON_FLIGHT_TOKEN_LABEL.test(line)) continue;
    if (/\bmeets\b/i.test(line)) continue;
    return true;
  }
  return false;
}

function parseFlights(text: string, reference: string, knownCities: readonly string[]): ParsedFlight[] {
  const flights: ParsedFlight[] = [];
  const docOrder = numericDateOrderFor(text);
  // Flight numbers print attached ("BT906"), spaced ("BT 906"),
  // and hyphenated ("FO-417", "9I-547", "LW-22"): the hyphenated
  // form opened no chunk at all before round 3 (Nov 30, 2026) and
  // cost every leg that used it. The hyphenated alternative
  // accepts two digit numbers ("LW-22"); the attached and spaced
  // forms keep their three digit floor, so a bare two digit run
  // beside two letters stays the fragment it always was.
  const matches = Array.from(
    text.matchAll(/\b([A-Z0-9]{2})(?:\s(\d{3,4})|-(\d{2,4})|(\d{3,4}))\b/g),
  ).filter((match) => {
    // A carrier code carries at least one letter ("NH", "6E"). A
    // digit only pair is a fragment of a longer number: the "04"
    // of a booking number "04119" anchored the round 2 phantom
    // flight (defect R2-1).
    if (!/[A-Z]/.test(match[1])) return false;
    // A flight number mentioned as the service another leg MEETS
    // ("Meets NH 881 arrival") names someone else's booking, not
    // a segment of this text: it anchors no chunk.
    const at = match.index ?? 0;
    const lineStart = text.lastIndexOf('\n', at - 1) + 1;
    const lineEnd = text.indexOf('\n', at);
    const line = text.slice(lineStart, lineEnd < 0 ? text.length : lineEnd);
    if (/\bmeets\b/i.test(line)) return false;
    // A token its own line presents as another kind of identifier
    // (see NON_FLIGHT_TOKEN_LABEL above) anchors no chunk either:
    // "AB123 is your account code" above a route line, a date, and
    // two times assembled a complete phantom flight AB123, London
    // to Paris, out of content that was never a booking (slice 18
    // defect 5, run proven).
    if (NON_FLIGHT_TOKEN_LABEL.test(line)) return false;
    return true;
  });
  const starts = matches.map((match, i) =>
    segmentChunkStart(
      text,
      match.index ?? 0,
      i === 0 ? 0 : (matches[i - 1].index ?? 0) + matches[i - 1][0].length,
    ),
  );
  const seen = new Set<string>();
  for (let i = 0; i < matches.length; i++) {
    const match = matches[i];
    const carrier = match[1].toUpperCase();
    const number = match[2] ?? match[3] ?? match[4];
    const flightNumber = carrier + number;
    const start = starts[i];
    // fix/parse-flights-last-chunk-bound (GPT 10): the final chunk
    // ends at the text's end like every other chunk ends at the next
    // segment's start; the 700 character cap is removed, so a lone
    // flight parses identically whether or not another flight follows it.
    const end = i + 1 < matches.length ? starts[i + 1] : text.length;
    const chunk = text.slice(start, end);
    const places = routePlaces(chunk);
    let fromCode = '';
    let toCode = '';
    let fromCity = '';
    let toCity = '';
    if (places.length >= 2) {
      fromCode = places[0].code;
      toCode = places[1].code;
      fromCity = resolveFlightCity(places[0].city, fromCode, knownCities);
      toCity = resolveFlightCity(places[1].city, toCode, knownCities);
    } else {
      const bare = barePlaces(chunk);
      if (bare.length < 2) continue;
      fromCode = bare[0].code;
      toCode = bare[1].code;
      fromCity = resolveFlightCity(bare[0].city, fromCode, knownCities);
      toCity = resolveFlightCity(bare[1].city, toCode, knownCities);
    }
    const dates = findDates(chunk, docOrder);
    // The schedule is read label first (flightSchedule above):
    // a labeled departure or arrival governs its side, a cutoff
    // or boarding time never supplies one, and unlabeled chunks
    // keep the positional reading.
    const schedule = flightSchedule(chunk);
    // A segment needs both a departure and an arrival time. Copying the
    // departure time into the arrival would be a guess, so the segment is
    // skipped rather than guessed (the rule stated in the file header).
    if (dates.length === 0 || schedule === null) continue;
    const dateIso = dates[0];
    const departMin = schedule.departMin;
    const arriveMin = schedule.arriveMin;
    // Dedupe is by leg, not by flight number (round 3, Nov 30,
    // 2026): airlines reuse a flight number inside one itinerary
    // (IndiGo's 6E 8842 flies Leh to Delhi and Delhi to Chennai
    // on the same day), and a number only key collapsed the two
    // legs into whichever survived. The same number on the same
    // date over the same route is the same leg printed twice and
    // still dedupes.
    const legKey = flightNumber + '|' + dateIso + '|' + fromCode + '|' + toCode;
    if (seen.has(legKey)) continue;
    seen.add(legKey);
    let arriveDateIso: string;
    // A second printed date is the arrival date only when it is
    // the departure date or within two days of it (round 3, Nov
    // 30, 2026): a chunk can also carry a later unrelated date (a
    // permit's "Valid 15-APR to 22-APR-2025" range end was stored
    // as a same day flight's arrival date, a week late). Anything
    // further out falls through to the printed day shift and the
    // duration derivation, which search exactly that window.
    if (dates.length > 1 && dates[1] >= dates[0] && dates[1] <= addDays(dateIso, 2)) {
      arriveDateIso = dates[1];
    } else {
      const plus = printedPlusDays(chunk, schedule.arriveEnd);
      arriveDateIso =
        plus !== null
          ? addDays(dateIso, plus)
          : deriveArrivalDate(fromCode, toCode, fromCity, toCity, dateIso, departMin, arriveMin);
    }
    // Terminals are printed as numbers ("Terminal 4"), as letters
    // ("Terminal B"), and as names ("International Terminal"). The
    // digit only rule read the letter and name forms as blank and
    // raised a false confirm terminal check for a terminal the
    // confirmation does print (defect D10, Nov 30, 2026). The
    // departure terminal is the one printed first in the chunk:
    // a segment that departs an international terminal and arrives
    // at "Terminal B" must not take the arrival side's letter.
    // Round 3 adds a plausibility gate on the token itself: a
    // warning row printed after the segment's table ("Terminal
    // change may be required") was harvested whole, and the
    // flight's terminal stored as the word "change". A terminal
    // token is digits, a single letter, or a digit and a letter;
    // the first PLAUSIBLE match wins, not the first match.
    let digitTerminal: RegExpMatchArray | null = null;
    for (const m of chunk.matchAll(/Terminal[ \t]+([A-Za-z0-9]+)/gi)) {
      if (/^\d+$/.test(m[1]) || /^[A-Za-z]$/.test(m[1]) || /^\d[A-Za-z]$/.test(m[1]) || /^[A-Za-z]\d$/.test(m[1])) {
        digitTerminal = m;
        break;
      }
    }
    const namedTerminal = chunk.match(/\b(International|Domestic)[ \t]+Terminal\b/i);
    const terminalMatch =
      digitTerminal && namedTerminal
        ? (digitTerminal.index ?? 0) <= (namedTerminal.index ?? 0)
          ? digitTerminal
          : namedTerminal
        : digitTerminal ?? namedTerminal;
    // Cutoff lines printed inside this segment's own chunk, anchored
    // to the segment's date. A cutoff printed in another segment's
    // chunk is never borrowed for this one.
    // fix/cutoff-anchor-before-midnight-departure (GPT 8): pass
    // departMin so an undated cutoff later than the departure on
    // the anchor date is dated the day before.
    const cutoffs = extractCutoffs(chunk, dateIso, undefined, departMin);
    const flight: ParsedFlight = {
      kind: 'flight',
      carrier,
      carrierName: CARRIER_NAMES[carrier] ?? carrier,
      flightNumber,
      fromCode,
      toCode,
      fromCity,
      toCity,
      dateIso,
      departMin,
      arriveMin,
      arriveDateIso,
      terminal: terminalMatch ? terminalMatch[1] : '',
      reference,
      departureUtc: flightInstantUtc(fromCode, fromCity, dateIso, departMin),
      arrivalUtc: flightInstantUtc(toCode, toCity, arriveDateIso, arriveMin),
    };
    if (cutoffs.length > 0) flight.cutoffs = cutoffs;
    flights.push(flight);
  }
  return flights;
}

// ---------------------------------------------------------------------------
// Balance due at the property (stays only).
//
// Real confirmations print the amount still owed on arrival next to a due
// phrase: "Pay at the property: USD 96.00", "Balance due THB 1,258",
// "Amount due at property: €58.50", "Payable at check in: 45.00 EUR".
// The rule is deliberately narrow, in the spirit of the rest of this
// file: a due phrase AND a money amount must both be present. The amount
// is read from the phrase's own line, or from the next line when the
// phrase line ends with a colon (the label and value layout). An amount
// with no due phrase (a bare "Total: USD 200") never counts, and when
// the candidate lines disagree on the amount the reading is a miss: a
// wrong balance is worse than none. A printed zero is no balance.
// ---------------------------------------------------------------------------

const BALANCE_DUE_PHRASES: readonly RegExp[] = [
  /\bbalance\s+due\b/i,
  /\bamount\s+due\s+(?:at|on)\b/i,
  /\bdue\s+at\s+(?:the\s+)?(?:property|hotel|check[\s-]?in)\b/i,
  /\bpay(?:able)?\s+at\s+(?:the\s+)?(?:property|hotel|check[\s-]?in)\b/i,
  /\bpay\b[^.\n]{0,40}?\bat\s+the\s+property\b/i,
  /\bto\s+be\s+paid\s+(?:at|on)\s+(?:the\s+)?(?:property|hotel|check[\s-]?in|arrival)\b/i,
];

const MONEY_CURRENCY_CODES =
  'USD|EUR|GBP|THB|JPY|AUD|CAD|SGD|HKD|NZD|CHF|CNY|INR|VND|PHP|MYR|IDR|KRW';
// US forms: "1,258", "45", "45.5", "45.00": comma thousands separators,
// optional dot decimals. The first alternative is the European form:
// dots group the thousands and the comma is the decimal mark
// ("1.258,00"), or a bare comma decimal with no grouping ("258,00").
// A comma decimal must end the amount, so the lookahead keeps "1,25"
// from being read out of the US thousands form "1,258".
//
// fix/money-dot-thousands (GPT 5): the second alternative's decimal
// dot form now carries an end guard (?!\d) so "\d[\d,]*\.\d{1,2}"
// cannot match the first two decimals of "1.234" and leave the third
// digit behind. A new third alternative matches the dot-thousands-only
// form: one to three leading digits followed by one or more groups of
// a dot and exactly three digits ("\d{1,3}(?:\.\d{3})+"), reading
// "1.234" as 1234 and "1.234.567" as 1234567. The two decimal forms
// (European comma decimal and US dot decimal) are unchanged.
const MONEY_AMOUNT = '\\d[\\d.]*,\\d{1,2}(?!\\d)|\\d[\\d,]*\\.\\d{1,2}(?!\\d)|\\d{1,3}(?:\\.\\d{3})+|\\d[\\d,]*';
const MONEY_SYMBOL_CODES: Record<string, string> = { '$': 'USD', '€': 'EUR', '£': 'GBP', '¥': 'JPY' };

// ---------------------------------------------------------------------------
// Letter prefixed symbol forms (fix/money-code-symbol-adjacency,
// GPT 5): A$, CA$, NZ$, HK$, S$ each map to their own currency.
// The bare symbol fallback to USD applies only when nothing more
// specific is printed.
// ---------------------------------------------------------------------------
const PREFIXED_SYMBOL_CURRENCIES: Record<string, string> = {
  'A$': 'AUD',
  'CA$': 'CAD',
  'NZ$': 'NZD',
  'HK$': 'HKD',
  'S$': 'SGD',
};

// A set of the ISO codes the MONEY_CURRENCY_CODES alternation
// contains, for the adjacency check below.
const MONEY_CODE_SET = new Set(MONEY_CURRENCY_CODES.split('|'));

interface MoneyToken {
  amount: number;
  currency: string;
}

// One printed amount to a number. The comma is the decimal mark when
// it follows the last dot, or stands with a one or two digit tail and
// no dot at all ("1.258,00", "258,00"); otherwise commas group
// thousands and the dot is the decimal mark ("1,258.00", "1,258").
//
// fix/money-dot-thousands (GPT 5): a dot-thousands-only form (no
// comma, every dot followed by exactly three digits) has its dots
// stripped as thousands separators, so "1.234" parses as 1234.
function parseMoneyAmount(raw: string): number {
  const lastComma = raw.lastIndexOf(',');
  if (lastComma > raw.lastIndexOf('.') && /^\d{1,2}$/.test(raw.slice(lastComma + 1))) {
    return parseFloat(raw.replace(/\./g, '').replace(',', '.'));
  }
  // Dot-thousands-only: no comma, and every dot is followed by exactly
  // three digits (e.g. "1.234", "1.234.567"). The dots are thousands
  // separators, not decimals.
  if (!raw.includes(',') && /^\d{1,3}(\.\d{3})+$/.test(raw)) {
    return parseFloat(raw.replace(/\./g, ''));
  }
  return parseFloat(raw.replace(/,/g, ''));
}

function moneyTokensIn(line: string): MoneyToken[] {
  const out: MoneyToken[] = [];
  const push = (raw: string, currency: string): void => {
    const amount = parseMoneyAmount(raw);
    if (Number.isFinite(amount) && amount > 0) out.push({ amount, currency });
  };
  for (const m of line.matchAll(
    new RegExp('\\b(' + MONEY_CURRENCY_CODES + ')\\s?(' + MONEY_AMOUNT + ')', 'g'),
  )) {
    push(m[2], m[1]);
  }
  for (const m of line.matchAll(
    new RegExp('(' + MONEY_AMOUNT + ')\\s?(' + MONEY_CURRENCY_CODES + ')\\b', 'g'),
  )) {
    push(m[1], m[2]);
  }
  // ---------------------------------------------------------------------------
  // Symbol pass (fix/money-code-symbol-adjacency, GPT 5):
  //
  // Three checks run before the bare symbol's default currency is
  // used:
  //   1. Letter prefixed symbol forms (A$, CA$, NZ$, HK$, S$) map
  //      to their own currencies.
  //   2. An ISO currency code immediately before the symbol (with
  //      optional whitespace) governs the token's currency: "CAD
  //      $100" reads CAD, not USD.
  //   3. Only when neither prefix is present does the bare symbol
  //      fall back to its default ($ → USD, € → EUR, etc.).
  // ---------------------------------------------------------------------------
  for (const m of line.matchAll(new RegExp('([A-Za-z]{0,3})([$€£¥])\\s?(' + MONEY_AMOUNT + ')', 'g'))) {
    const prefix = m[1];
    const symbol = m[2];
    const rawAmount = m[3];
    const matchStart = m.index ?? 0;

    // Check 1: letter prefixed symbol form (A$, CA$, NZ$, HK$, S$).
    const prefixedKey = prefix + symbol;
    if (prefix.length > 0 && PREFIXED_SYMBOL_CURRENCIES[prefixedKey]) {
      push(rawAmount, PREFIXED_SYMBOL_CURRENCIES[prefixedKey]);
      continue;
    }

    // Check 2: an ISO code immediately before the symbol, separated
    // by optional whitespace. The prefix capture above takes up to 3
    // letters directly attached; when the prefix is empty, the code
    // may sit before the match with whitespace between.
    let adjacentCode: string | null = null;
    if (prefix.length === 3 && MONEY_CODE_SET.has(prefix.toUpperCase())) {
      adjacentCode = prefix.toUpperCase();
    } else if (prefix.length === 0) {
      // Look back from the symbol for a whitespace separated ISO
      // code: "CAD $100" — the code ends where the symbol starts.
      const before = line.slice(0, matchStart);
      const codeMatch = before.match(
        new RegExp('\\b(' + MONEY_CURRENCY_CODES + ')\\s*$'),
      );
      if (codeMatch) adjacentCode = codeMatch[1];
    }

    if (adjacentCode) {
      push(rawAmount, adjacentCode);
      continue;
    }

    // Check 3: bare symbol fallback.
    push(rawAmount, MONEY_SYMBOL_CODES[symbol]);
  }
  return out;
}

export function extractBalanceDue(text: string): { amount: number; currency: string } | null {
  const lines = text.split(/\r?\n/);
  const found = new Map<string, MoneyToken>();
  for (let i = 0; i < lines.length; i++) {
    if (!BALANCE_DUE_PHRASES.some((re) => re.test(lines[i]))) continue;
    let tokens = moneyTokensIn(lines[i]);
    if (tokens.length === 0 && /:\s*$/.test(lines[i]) && i + 1 < lines.length) {
      tokens = moneyTokensIn(lines[i + 1]);
    }
    for (const t of tokens) found.set(t.currency + ' ' + t.amount, t);
  }
  if (found.size !== 1) return null;
  const only = Array.from(found.values())[0];
  return { amount: only.amount, currency: only.currency };
}

// ---------------------------------------------------------------------------
// Cutoff times, total paid, and labeled addresses.
//
// Three more readings in the exact style of extractBalanceDue: a labeled
// phrase AND a value must both be present, the value is read from the
// label's own line (or the next line when the label line ends with a
// colon), and disagreement between candidate lines is a miss, never a
// guess. An unlabeled time or amount never counts.
// ---------------------------------------------------------------------------

const CUTOFF_LABEL_PATTERNS: { re: RegExp; label: string }[] = [
  { re: /\bcheck[\s-]?in closes\b/i, label: 'Check-in closes' },
  { re: /\bcheck[\s-]?in by\b/i, label: 'Check-in by' },
  { re: /\bboarding closes\b/i, label: 'Boarding closes' },
  { re: /\bgate closes\b/i, label: 'Gate closes' },
  { re: /\bbag(?:gage)? drop closes\b/i, label: 'Bag drop closes' },
];

function isoAt(dateIso: string, minutes: number): string {
  const hh = String(Math.floor(minutes / 60)).padStart(2, '0');
  const mm = String(minutes % 60).padStart(2, '0');
  return dateIso + 'T' + hh + ':' + mm + ':00';
}

// Deadline lines anchored to a booking date. A line counts only when it
// carries one of the cutoff labels and exactly one time (or one full
// date with no time, stored as a date only cutoff). A printed date on
// the line wins over the anchor; a time with no date takes the anchor
// date. The same label printed with two different instants is dropped
// entirely; different labels are different deadlines and may coexist.
//
// fix/extract-cutoffs-shared-line: each cutoff label on a shared line
// reads the times in its own segment (from its match to the next
// label's match or the line's end); a label whose segment holds
// exactly one time yields its cutoff, and the whole line two labels
// case yields both.
//
// fix/cutoff-anchor-before-midnight-departure (GPT 8): when departMin
// is supplied, an undated cutoff whose clock time is later than the
// departure's clock time on the anchor date is dated the day before the
// anchor. A check-in or boarding cutoff always precedes its flight, so
// for an early morning departure (e.g. 00:30) a cutoff at 23:30 on the
// same calendar date would be AFTER the flight — it must belong to the
// previous day. Dated cutoffs are untouched.
export function extractCutoffs(
  text: string,
  anchorDateIso: string,
  labels?: readonly string[],
  departMin?: number,
): BookingCutoff[] {
  const wanted = CUTOFF_LABEL_PATTERNS.filter(
    (p) => !labels || labels.includes(p.label),
  );
  const byLabel = new Map<string, Set<string>>();
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    // Collect every cutoff label match on this line, with its
    // position, so each label can read the times in its own
    // segment (from its match to the next label or end of line).
    // All patterns are collected, not only the wanted ones: an
    // unwanted label still bounds the previous label's segment,
    // otherwise its time bleeds into that segment and drops it
    // (the model's wanted only version failed its own labels
    // filter test for exactly this reason).
    const lineHits: { label: string; matchStart: number; wanted: boolean }[] = [];
    for (const p of CUTOFF_LABEL_PATTERNS) {
      // Reset the regex lastIndex in case it was used before.
      const fresh = new RegExp(p.re.source, p.re.flags);
      const m = fresh.exec(lines[i]);
      if (m) {
        lineHits.push({ label: p.label, matchStart: m.index, wanted: wanted.includes(p) });
      }
    }
    if (!lineHits.some((hit) => hit.wanted)) continue;
    // Sort by position on the line so segments are contiguous.
    lineHits.sort((a, b) => a.matchStart - b.matchStart);

    for (let h = 0; h < lineHits.length; h++) {
      if (!lineHits[h].wanted) continue;
      const { label } = lineHits[h];
      const segStart = lineHits[h].matchStart;
      const segEnd = h + 1 < lineHits.length ? lineHits[h + 1].matchStart : lines[i].length;
      let chunk = lines[i].slice(segStart, segEnd);
      let times = findTimes(chunk);
      let date = parseDateText(chunk);
      if (times.length === 0 && date === null && /:\s*$/.test(chunk) && lineHits.length === 1 && i + 1 < lines.length) {
        chunk = lines[i + 1];
        times = findTimes(chunk);
        date = parseDateText(chunk);
      }
      let atISO: string | null = null;
      if (times.length === 1) {
        let cutoffDate = date ?? anchorDateIso;
        // fix/cutoff-anchor-before-midnight-departure: an undated
        // cutoff whose clock time is later than the departure's on
        // the anchor date belongs to the previous day.
        if (date === null && departMin !== undefined && times[0] > departMin) {
          cutoffDate = addDays(anchorDateIso, -1);
        }
        atISO = isoAt(cutoffDate, times[0]);
      } else if (times.length === 0 && date !== null) atISO = date;
      if (atISO === null) continue;
      const set = byLabel.get(label) ?? new Set<string>();
      set.add(atISO);
      byLabel.set(label, set);
    }
  }
  const out: BookingCutoff[] = [];
  for (const [label, instants] of byLabel) {
    if (instants.size === 1) out.push({ label, atISO: Array.from(instants)[0] });
  }
  out.sort((a, b) => (a.atISO < b.atISO ? -1 : a.atISO > b.atISO ? 1 : 0));
  return out;
}

const TOTAL_PAID_PHRASES: readonly RegExp[] = [
  /\btotal\s+paid\b/i,
  /\bamount\s+paid\b/i,
  /\btotal\s+charged\b/i,
];

// The printed total the traveler already paid. Distinct from the
// balance due: a "Total: USD 200" line with no paid or charged label
// never counts, and a zero or conflicting reading is a miss.
export function extractTotalPaid(text: string): { amount: number; currency: string } | null {
  const lines = text.split(/\r?\n/);
  const found = new Map<string, MoneyToken>();
  for (let i = 0; i < lines.length; i++) {
    if (!TOTAL_PAID_PHRASES.some((re) => re.test(lines[i]))) continue;
    let tokens = moneyTokensIn(lines[i]);
    if (tokens.length === 0 && /:\s*$/.test(lines[i]) && i + 1 < lines.length) {
      tokens = moneyTokensIn(lines[i + 1]);
    }
    for (const t of tokens) found.set(t.currency + ' ' + t.amount, t);
  }
  if (found.size !== 1) return null;
  const only = Array.from(found.values())[0];
  return { amount: only.amount, currency: only.currency };
}

// ---------------------------------------------------------------------------
// Cancellation deadline.
//
// One more reading in the same label plus value discipline: a
// cancellation phrase AND a printed calendar date must both be
// present, the date is read from the phrase's own segment of its
// line (the text from the phrase to the next labeled field or
// sentence boundary), or from the next line when the phrase line is
// a bare label ending in a colon, and disagreement between candidate
// lines is a miss, never a guess. A date governed by another label
// ("date of birth:", "departure:") or sitting in a later segment of
// the line never counts. Relative wording with no calendar date
// ("within 48 hours of booking", "free cancellation until 48 hours
// before check in") yields nothing: no deadline is ever derived from
// a duration.
//
// A printed time counts only when it attaches to the deadline
// wording: immediately before the date ("until 11:59 PM on Mar 9,
// 2027"), immediately after the date, or directly after the
// until/before phrase. A time elsewhere on the line (a check in time
// after the date) is ignored and the deadline stays date only.
// Agreement between candidate lines is judged at date level: every
// candidate must share one date, and that date keeps a time only
// when exactly one distinct time appears among the candidates.
//
// The policy snippet is the phrase plus date segment as written
// (plus the value line's segment when a bare label carried the
// date), so later surfaces can quote the traveler's own wording
// instead of inventing a verdict. A segment longer than the cap is
// dropped entirely rather than quoted as a fragment: the deadline
// stands, the snippet yields nothing.
// ---------------------------------------------------------------------------

export interface CancellationDeadline {
  // ISO date, or ISO datetime when the text prints a time.
  deadlineISO: string;
  // The policy segment as written, whitespace collapsed, capped.
  // Empty when the segment itself exceeds the cap.
  policy: string;
}

const CANCELLATION_PHRASES: readonly RegExp[] = [
  /\bfree cancellation (?:until|before|by)\b/i,
  /\bcancellation deadline\b/i,
  /\bcancel (?:before|by|until)\b/i,
];

const POLICY_SNIPPET_CAP = 200;

interface DateSpan {
  iso: string;
  start: number;
  end: number;
}

function dateSpansIn(text: string): DateSpan[] {
  const out: DateSpan[] = [];
  for (const m of text.matchAll(DATE_RE)) {
    const iso = parseDateText(m[0]);
    if (iso) out.push({ iso, start: m.index ?? 0, end: (m.index ?? 0) + m[0].length });
  }
  return out;
}

interface TimeSpan {
  minutes: number;
  start: number;
  end: number;
}

function timeSpansIn(text: string): TimeSpan[] {
  // The shared time scanner (round 3): every form it reads, with
  // the offset declaration guard, so a span based reader never
  // sees a timezone footnote as a time either.
  return timeMatches(text).map((t) => ({ minutes: t.minutes, start: t.start, end: t.end }));
}

// The end of the phrase's own segment within rest (a line from the
// phrase on): the next labeled field ("date of birth:",
// "departure:") or sentence boundary (';' or '.') at or after the
// phrase's end. A boundary character inside a printed date itself
// ("Mar. 9, 2027") does not cut the segment, and likewise a
// boundary character inside a printed time span ("18.30",
// "6.30 pm") does not cut the segment (fix/cancellation-segment-
// time-spans, GPT 9).
function cancellationSegmentEnd(rest: string, phraseEnd: number, dates: DateSpan[]): number {
  const times = timeSpansIn(rest);
  let end = rest.length;
  const consider = (at: number): void => {
    if (at >= phraseEnd && at < end) end = at;
  };
  for (const m of rest.matchAll(/[;.]/g)) {
    const at = m.index ?? 0;
    if (dates.some((d) => at >= d.start && at < d.end)) continue;
    if (times.some((t) => at >= t.start && at < t.end)) continue;
    consider(at);
  }
  for (const m of rest.matchAll(/[A-Za-z][A-Za-z'’ -]*\s*:/g)) {
    consider(m.index ?? 0);
  }
  return end;
}

// What may sit between a time and the date for the time to attach to
// the deadline: nothing but separators and the "on"/"at" joiner.
const TIME_BEFORE_DATE_GAP = /^\s*(?:,\s*)?(?:on\s+)?$/i;
const TIME_AFTER_DATE_GAP = /^\s*(?:,\s*)?(?:at\s+)?$/i;
// What may sit between the until/before phrase and a time stated
// directly after it: separators only.
const PHRASE_TIME_GAP = /^[\s:,]*$/;

function timeAttaches(rest: string, phraseEnd: number, t: TimeSpan, d: DateSpan): boolean {
  if (t.end <= d.start && TIME_BEFORE_DATE_GAP.test(rest.slice(t.end, d.start))) return true;
  if (t.start >= d.end && TIME_AFTER_DATE_GAP.test(rest.slice(d.end, t.start))) return true;
  if (t.start >= phraseEnd && PHRASE_TIME_GAP.test(rest.slice(phraseEnd, t.start))) return true;
  return false;
}

interface CancellationCandidate {
  dateISO: string;
  minutes: number | null;
  deadlineISO: string;
  policy: string;
}

// One line's segment read as a cancellation candidate: the first
// date inside the segment, plus the one distinct attached time when
// exactly one attaches. Two different attached times on one line is
// ambiguous, like the cutoff rule: the candidate is dropped rather
// than guessed. The snippet is the segment as written, or empty
// when the segment itself exceeds the cap.
function cancellationCandidate(
  rest: string,
  phraseEnd: number,
  snippetPrefix: string,
): CancellationCandidate | null {
  const dates = dateSpansIn(rest);
  const end = cancellationSegmentEnd(rest, phraseEnd, dates);
  const date = dates.find((d) => d.start < end);
  if (!date) return null;
  const segment = rest.slice(0, end);
  const attached = new Set(
    timeSpansIn(segment)
      .filter((t) => timeAttaches(segment, phraseEnd, t, date))
      .map((t) => t.minutes),
  );
  if (attached.size > 1) return null;
  const minutes = attached.size === 1 ? Array.from(attached)[0] : null;
  const snippet = (snippetPrefix + segment.replace(/\s+/g, ' ')).trim().replace(/[\s,;]+$/, '');
  return {
    dateISO: date.iso,
    minutes,
    deadlineISO: minutes !== null ? isoAt(date.iso, minutes) : date.iso,
    policy: snippet.length <= POLICY_SNIPPET_CAP ? snippet : '',
  };
}

export function extractCancellationDeadline(text: string): CancellationDeadline | null {
  const lines = text.split(/\r?\n/);
  const candidates: CancellationCandidate[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let phraseAt = -1;
    let phraseEnd = -1;
    for (const re of CANCELLATION_PHRASES) {
      const m = re.exec(line);
      if (m && (phraseAt === -1 || m.index < phraseAt)) {
        phraseAt = m.index;
        phraseEnd = m.index + m[0].length;
      }
    }
    if (phraseAt === -1) continue;
    const rest = line.slice(phraseAt);
    let candidate = cancellationCandidate(rest, phraseEnd - phraseAt, '');
    if (candidate === null && /:\s*$/.test(line) && i + 1 < lines.length) {
      // Bare label layout: "Cancellation deadline:" over the date.
      // The value line is read with the same segment discipline,
      // its start standing where the phrase ends.
      const dates = dateSpansIn(rest);
      const end = cancellationSegmentEnd(rest, phraseEnd - phraseAt, dates);
      const prefix = rest.slice(0, end).replace(/\s+/g, ' ').trim();
      const value = cancellationCandidate(lines[i + 1], 0, prefix ? prefix + ' ' : '');
      if (value !== null) candidate = value;
    }
    if (candidate !== null) candidates.push(candidate);
  }
  if (candidates.length === 0) return null;
  // Agreement is judged at date level: two different printed dates
  // disagree and yield nothing, but the same date stated timed on
  // one line and untimed on another is one deadline.
  const dates = new Set(candidates.map((c) => c.dateISO));
  if (dates.size !== 1) return null;
  const times = new Set(
    candidates.filter((c) => c.minutes !== null).map((c) => c.minutes as number),
  );
  if (times.size === 1) {
    const timed = candidates.find((c) => c.minutes !== null);
    if (timed) return { deadlineISO: timed.deadlineISO, policy: timed.policy };
  }
  const first = candidates[0];
  return { deadlineISO: first.dateISO, policy: first.policy };
}

// The flight's own section of a paste: the lines from the first
// flight segment header up to (not including) the stay's property
// name line when the stay section starts after it, or to the end of
// the text. The mirror of staySectionText, and the same section
// discipline the other extras (total paid, addresses, cutoffs) use
// in combined pastes.
// fix/stay-section-name-lookup: the property line is located case
// insensitively, so an all caps printed name matches its display
// cased propertyName.
// fix/section-boundary-flight-detector: the start finder now uses
// lineHasFlightToken, the parser's own flight token rule, instead
// of the weaker /\b[A-Z0-9]{2}\s?\d{3,4}\b/ that matched bare
// six digit references and missed hyphenated flight numbers.
function flightSectionText(text: string, stay: ParsedStay | null): string {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => lineHasFlightToken(l));
  if (start < 0) return '';
  let end = lines.length;
  if (stay) {
    const name = stay.propertyName.trim();
    const nameLower = name.toLowerCase();
    for (let i = start + 1; i < lines.length; i++) {
      if (nameLower !== '' && (lines[i].trim().toLowerCase() === nameLower || lines[i].toLowerCase().includes(nameLower))) {
        end = i;
        break;
      }
    }
  }
  return lines.slice(start, end).join('\n');
}

// Assigns the printed cancellation deadline to the booking it
// belongs to. A single booking kind takes the global reading
// directly (flights: the first segment only, so one confirmation
// yields one deadline and, at apply time, one check). In a combined
// flight and stay paste each booking kind reads its own section,
// the discipline the other extras use: running the global extractor
// over the whole paste returns nothing whenever the two sections
// print different deadlines, which silently lost the flight's. Two
// deadlines inside one booking's own section still yield nothing
// for that booking. A stay that already carries a deadline from its
// own section (withStayExtras) keeps it.
function assignCancellationDeadline(
  text: string,
  flights: ParsedFlight[],
  stay: ParsedStay | null,
): void {
  const setFlight = (cancel: CancellationDeadline): void => {
    if (flights.length > 0 && flights[0].cancellationDeadlineISO === undefined) {
      flights[0].cancellationDeadlineISO = cancel.deadlineISO;
      flights[0].cancellationPolicy = cancel.policy;
    }
  };
  const setStay = (cancel: CancellationDeadline): void => {
    if (stay && stay.cancellationDeadlineISO === undefined) {
      stay.cancellationDeadlineISO = cancel.deadlineISO;
      stay.cancellationPolicy = cancel.policy;
    }
  };
  if (flights.length > 0 && stay) {
    const flightCancel = extractCancellationDeadline(flightSectionText(text, stay));
    if (flightCancel) setFlight(flightCancel);
    return;
  }
  const cancel = extractCancellationDeadline(text);
  if (!cancel) return;
  if (flights.length === 0) {
    setStay(cancel);
    return;
  }
  if (!stay) {
    setFlight(cancel);
  }
}

const ADDRESS_LABEL = /^\s*(?:property\s+address|hotel\s+address|venue\s+address|address)\s*:\s*(.*)$/i;

function cleanAddress(raw: string): string | null {
  const s = raw.replace(/\s+/g, ' ').trim().replace(/[\s;]+$/, '');
  if (s.length < 8 || s.length > 200) return null;
  if (/@|https?:\/\/|www\./i.test(s)) return null;
  // A street address carries a number, and either a comma or a street
  // word. Anything else after an Address label (a city alone, a
  // country alone) is not an address the traveler can navigate to.
  if (!/\d/.test(s)) return null;
  if (!/,|\b(?:street|st\.|road|rd\.|avenue|ave\.|lane|ln\.|drive|dr\.|boulevard|blvd\.|way|alley|soi|platz|strasse|straße|rue|via|calle)\b/i.test(s)) {
    return null;
  }
  if (findStayDateTokens(s).length > 0) return null;
  return s;
}

// The address printed after an Address style label, on the label's own
// line or the next non-empty line under a bare label. Two different
// labeled addresses in one text are a miss: which one belongs to this
// booking cannot be told from the text.
export function extractAddress(text: string): string | null {
  const lines = text.split(/\r?\n/);
  const found = new Map<string, string>();
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(ADDRESS_LABEL);
    if (!m) continue;
    let value = m[1].trim();
    if (!value) {
      for (let j = i + 1; j < lines.length; j++) {
        if (lines[j].trim() !== '') {
          value = lines[j].trim();
          break;
        }
      }
    }
    if (!value) continue;
    const cleaned = cleanAddress(value);
    if (cleaned) found.set(cleaned.toLowerCase(), cleaned);
  }
  if (found.size !== 1) return null;
  return Array.from(found.values())[0];
}

// ---------------------------------------------------------------------------
// Arrival details (the last 200 metres).
//
// One more reading in the same label plus value discipline: a field
// is set only from a labeled segment of the text, the value is read
// from the label's own line (or the next non-empty line under a bare
// label), and disagreement between candidate lines is a miss, never
// a guess. Nothing is inferred: an unlabeled sentence about a door
// or a desk never counts, and a check in date line is never read as
// a check in window.
//
// Which fields this tier reads, and which it does not:
//   - checkInWindow: stay confirmations commonly print the window
//     beside the check in label ("Check-in: 3:00 PM - 11:00 PM",
//     "Check-in time: 3:00 PM to 11:00 PM"). The value must be an
//     actual time range as written and carry no printed date: a
//     dated check in line is the stay's date, already read
//     elsewhere, a single time is not a window, and a line carrying
//     a cutoff word ("closes", "by", "deadline", "closure",
//     "latest", ...) is a cutoff, already read by extractCutoffs.
//   - lateArrival: "Late arrival:", "Late check-in:", "Arriving
//     late:" style segments, printed by hostels and home stays.
//   - meetingPoint: "Meeting point:" labels, printed by transfer
//     and tour style confirmations and as flight add ons.
//   - entrance and reception: "Entrance:" / "Reception:" labels,
//     printed by hostels and serviced apartments.
//   - buildingName is traveler entry only: confirmations do not
//     label a building or local script name, so this tier never
//     sets it (see ArrivalDetails in core/types.ts).
// ---------------------------------------------------------------------------

const ARRIVAL_VALUE_CAP = 240;

const ENTRANCE_LABEL = /^\s*(?:property\s+)?entrance\s*[:\-–]\s*(.*)$/i;
const RECEPTION_LABEL = /^\s*reception(?:\s+desk)?\s*[:\-–]\s*(.*)$/i;
const MEETING_POINT_LABEL =
  /^\s*(?:meeting\s+(?:point|place)|meet\s+at)\s*(?:[:\-–]|\bis\b)\s*(.*)$/i;
// The separator is required, not optional: a line that merely
// begins "If you arrive late ..." is prose, not a labeled segment,
// and prose is never read.
const LATE_ARRIVAL_LABEL =
  /^\s*(?:late\s+(?:arrival|arrivals|check[\s-]?in)|arriving\s+late)\b\s*[:\-–]\s*(.*)$/i;
const CHECK_IN_WINDOW_LABEL =
  /^\s*check[\s-]?in\s*(?:window|time|hours)?\s*[:\-–]?\s*(.*)$/i;

function cleanArrivalValue(raw: string): string | null {
  const s = raw.replace(/\s+/g, ' ').trim().replace(/[\s;]+$/, '');
  if (s.length < 3 || s.length > ARRIVAL_VALUE_CAP) return null;
  if (/@|https?:\/\/|www\./i.test(s)) return null;
  return s;
}

// A line that is itself a labeled segment: any of the arrival
// labels, the Address label, the check in and check out labels, or
// another labeled segment this tier reads (reference, passenger,
// room, property, route, date, event, total and contact labels).
// The bare label fallback below refuses such a line: it is the
// next field's own segment, never the previous label's value, so
// "Entrance:" over "Address: 14 Lantern Alley" states no entrance
// rather than presenting the postal address as one.
const KNOWN_LABEL_LINE =
  /^\s*(?:(?:(?:property|hotel|venue)\s+address|address|(?:property\s+)?entrance|reception(?:\s+desk)?|meeting\s+(?:point|place)|late\s+(?:arrival|arrivals|check[\s-]?in)|arriving\s+late|check[\s-]?in|check[\s-]?out|booking\s+(?:reference|code)|reservation|confirmation\s+code|itinerary\s+number|pnr|passengers?|guests?|room|unit|property|hotel|accommodation|listing|departure|arrival|from|origin|to|destination|date|event|show|performance|concert|title|total|balance\s+due|phone|e-?mail|contact)\b[^:\n]{0,30}[:\-–]|meet\s+at\b)/i;

// The value under a bare label: the next non-empty line, unless
// that line is itself a labeled segment, in which case the bare
// label states no value at all (a miss, never the labeled line
// read verbatim as this field).
function nextLineValue(lines: string[], i: number): string {
  for (let j = i + 1; j < lines.length; j++) {
    const line = lines[j].trim();
    if (line === '') continue;
    return KNOWN_LABEL_LINE.test(line) ? '' : line;
  }
  return '';
}

// The distinct cleaned values printed for one label family: the
// value after the label on its own line, or the next non-empty line
// when the label line carries no value of its own.
function arrivalCandidates(text: string, label: RegExp): string[] {
  const lines = text.split(/\r?\n/);
  const found = new Map<string, string>();
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(label);
    if (!m) continue;
    let value = (m[1] ?? '').trim();
    if (!value) value = nextLineValue(lines, i);
    if (!value) continue;
    const cleaned = cleanArrivalValue(value);
    if (cleaned) found.set(cleaned.toLowerCase(), cleaned);
  }
  return Array.from(found.values());
}

// Exactly one distinct printed value reads; zero or several is a
// miss, the same disagreement rule as every other reading here.
function singleArrivalValue(text: string, label: RegExp): string | undefined {
  const values = arrivalCandidates(text, label);
  return values.length === 1 ? values[0] : undefined;
}

// Words that make a check in line a cutoff rather than a window:
// "closes", "by", "deadline", "closure", "latest", "cutoff" and
// their kin. A value carrying one is skipped whole, so a cutoff is
// never restated as a window with the cutoff word inside it.
const WINDOW_CUTOFF_WORD =
  /\b(?:closes?|closed|closing|by|deadline|closure|cut[\s-]?off|latest|last)\b/i;

// A window as written: an actual time range, a start and an end
// joined by a dash or "to", with nothing else around it but
// optional leading label prose ("is from", "from"). A single time
// is not a range, and prose fragments around a range do not read:
// the field stays unset rather than restating a fragment.
const WINDOW_TIME = String.raw`\d{1,2}:\d{2}\s*(?:AM|PM)?`;
const WINDOW_RANGE = new RegExp(
  String.raw`^\s*(?:is\s+)?(?:from\s+)?(${WINDOW_TIME}\s*(?:[-–—]|\bto\b)\s*${WINDOW_TIME})\s*\.?\s*$`,
  'i',
);

// The check in window as written, from check in labeled lines whose
// value is an actual time range and no printed date. A cutoff line
// ("closes", "by", "deadline", "closure", "latest", ...) is read by
// extractCutoffs, not here, and is skipped before it can read.
function checkInWindowValue(text: string): string | undefined {
  const lines = text.split(/\r?\n/);
  const found = new Map<string, string>();
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(CHECK_IN_WINDOW_LABEL);
    if (!m) continue;
    let value = (m[1] ?? '').trim();
    if (!value) value = nextLineValue(lines, i);
    if (!value || WINDOW_CUTOFF_WORD.test(value)) continue;
    if (findStayDateTokens(value).length > 0) continue;
    const range = value.match(WINDOW_RANGE);
    if (!range) continue;
    const cleaned = cleanArrivalValue(range[1]);
    if (cleaned) found.set(cleaned.toLowerCase(), cleaned);
  }
  return found.size === 1 ? Array.from(found.values())[0] : undefined;
}

export function extractArrivalDetails(text: string): ArrivalDetails | undefined {
  const out: ArrivalDetails = {};
  const entrance = singleArrivalValue(text, ENTRANCE_LABEL);
  if (entrance) out.entrance = entrance;
  const reception = singleArrivalValue(text, RECEPTION_LABEL);
  if (reception) out.reception = reception;
  const meetingPoint = singleArrivalValue(text, MEETING_POINT_LABEL);
  if (meetingPoint) out.meetingPoint = meetingPoint;
  const lateArrival = singleArrivalValue(text, LATE_ARRIVAL_LABEL);
  if (lateArrival) out.lateArrival = lateArrival;
  const checkInWindow = checkInWindowValue(text);
  if (checkInWindow) out.checkInWindow = checkInWindow;
  return Object.keys(out).length > 0 ? out : undefined;
}

// The flight's meeting point, read from the flight's own section of
// a paste (see flightSectionText) and set on the first segment only,
// like the printed total: one confirmation yields one meeting point.
// A flight carries no other arrival field at this tier.
function assignFlightArrival(
  text: string,
  flights: ParsedFlight[],
  stay: ParsedStay | null,
): void {
  if (flights.length === 0) return;
  const details = extractArrivalDetails(flightSectionText(text, stay));
  if (details?.meetingPoint) flights[0].arrival = { meetingPoint: details.meetingPoint };
}

// Attaches the balance due reading to a parsed stay, when the text
// states one. Shared by every stay shape below.
function withBalanceDue(stay: ParsedStay, text: string): ParsedStay {
  const due = extractBalanceDue(text);
  if (due) {
    stay.balanceDueAmount = due.amount;
    stay.balanceDueCurrency = due.currency;
  }
  return stay;
}

// The stay's own section of a paste: the lines from the property
// name line up to (not including) the next flight segment header,
// or to the end of the text. The same section discipline
// assignTotalPaid uses for the printed total. In a combined flight
// and stay paste the flight section carries its own check in and
// address lines, and reading extras over the whole paste leaked
// them onto the stay: the airline's "Check-in closes" line was
// reanchored to the stay's check in date, and a labeled address
// from the flight section (or a conflict between the two sections'
// addresses) was claimed for the property. When the property name
// line cannot be located the section is empty, so the extras are a
// miss rather than a leak: a wrong cutoff or address is worse than
// none.
// fix/stay-section-name-lookup (GPT 6): the property line is now
// located case insensitively, so an all caps printed name
// ("RUNWAY FERN HOTEL") matches the display cased propertyName
// ("Runway Fern Hotel") and the section is found.
// fix/section-boundary-flight-detector: the end finder now uses
// lineHasFlightToken, the parser's own flight token rule, instead
// of the weaker /\b[A-Z0-9]{2}\s?\d{3,4}\b/ that matched bare
// six digit references and missed hyphenated flight numbers.
function staySectionText(text: string, propertyName: string): string {
  const lines = text.split(/\r?\n/);
  const name = propertyName.trim();
  const nameLower = name.toLowerCase();
  let start = lines.findIndex((l) => l.trim().toLowerCase() === nameLower);
  if (start < 0) start = lines.findIndex((l) => nameLower !== '' && l.toLowerCase().includes(nameLower));
  if (start < 0) return '';
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (lineHasFlightToken(lines[i])) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join('\n');
}

// A stay's address and check in cutoffs, on top of the balance due,
// all read from the stay's own section only (see staySectionText).
// Stay cutoffs read check in labels only: boarding, gate, and bag drop
// lines in a combined paste belong to a flight, never to the stay.
// Total paid is NOT set here: parseTier1 assigns it, because one
// printed total in a combined paste belongs to one booking only.
function withStayExtras(stay: ParsedStay, text: string): ParsedStay {
  const section = staySectionText(text, stay.propertyName);
  withBalanceDue(stay, section);
  const address = extractAddress(section);
  if (address) stay.address = address;
  const cutoffs = extractCutoffs(section, stay.checkInDate, ['Check-in closes', 'Check-in by']);
  if (cutoffs.length > 0) stay.cutoffs = cutoffs;
  const cancellation = extractCancellationDeadline(section);
  if (cancellation) {
    stay.cancellationDeadlineISO = cancellation.deadlineISO;
    stay.cancellationPolicy = cancellation.policy;
  }
  const arrival = extractArrivalDetails(section);
  if (arrival) stay.arrival = arrival;
  return stay;
}

function plausibleNameLine(line: string): boolean {
  const t = line.trim();
  if (t.length < 3 || t.length > 80) return false;
  if (t.includes('@') || t.includes('http')) return false;
  if (/(confirmation|booking reference|reservation|itinerary number|receipt|invoice|total|paid)/i.test(t)) return false;
  if (/^\d+$/.test(t)) return false;
  // Lines that sit above a check in line in real confirmations but
  // are never the property (defect D12, Nov 30, 2026: the guest line
  // was taken as the property name because it was the nearest
  // plausible line above the dates): person labels, mail headers,
  // greetings, intro lines ending in a colon, labeled reference
  // lines, stay block headers, street address lines, and any line
  // carrying a date of its own.
  if (/^\s*(?:guests?|gestur|passengers?|names?|reserved for|registered guest|lead passenger|traveler|traveller|customer|hirer|driver|participant)\b/i.test(t)) return false;
  // Mail header lines are never the property (round 3, Nov 30,
  // 2026): the full header family, not just the address headers.
  // A MIME part's "Content-Type: text/plain; charset=UTF-8" line
  // headed a multipart stay paste and was stored as the property
  // name for both of its stays.
  if (/^\s*(?:from|to|cc|bcc|subject|date|sent|reply-to|mime-version|content-type|content-transfer-encoding|message-id|received|x-[a-z0-9-]+)\s*:/i.test(t)) return false;
  if (!/[A-Za-zÀ-ÿ]/.test(t)) return false;
  if (t.endsWith('!')) return false;
  if (/^\s*(?:hello|hi|dear|welcome)\b/i.test(t)) return false;
  if (t.endsWith(':')) return false;
  if (/:\s*[A-Z0-9][A-Z0-9-]{4,}\s*$/.test(t)) return false;
  if (/^stay\s*\d/i.test(t)) return false;
  // A flight route line ("ZZ200 Porto (OPO) to Lisbon (LIS)") in a
  // combined paste sits above the stay's check in line and reads as
  // a plausible name to the top down scan; its parenthesized
  // airport codes give it away. Cutoff label lines ("Check-in
  // closes at 7:00 AM") are likewise never a property.
  if (/\([A-Z]{3}\)/.test(t)) return false;
  if (/^\s*(?:check[\s-]?in|check[\s-]?out|boarding|gate closes|bag drop)\b/i.test(t)) return false;
  // A labeled room line ("Room: Courtyard Double / single
  // occupancy") describes the room, never the property; it sits
  // directly above the booked arrival line in Casa da Janela
  // Azul's confirmation and won the nearest above scan.
  if (/^\s*(?:room|room type|dorm|suite|studio)\s*:/i.test(t)) return false;
  // A thank you or greeting sentence in any of the languages these
  // confirmations arrive in ("Qujanaq / Thank you for booking with
  // us in the world's most isolated town.") is prose about the
  // booking, never the property's name (round 2, Nov 30, 2026).
  if (/^\s*(?:thank you|thanks|qujanaq|takk|merci|gracias|danke)\b/i.test(t)) return false;
  if (/^\d/.test(t)) return false;
  if (/\d/.test(t) && /,/.test(t)) return false;
  if (findStayDateTokens(t).length > 0) return false;
  return true;
}

// The property name for a stay, resolved in order:
//   1. a labeled line ("Property: Dyke & Drift Guest Rooms");
//   2. the first plausible line above the check in line, scanning
//      from the top of the text: confirmations head their property
//      name, and the nearest line above the dates is as often the
//      guest or an address (defect D12);
//   3. the nearest plausible line above the check in line, the
//      legacy rule, when the top down scan found nothing the legacy
//      scan would not also find.
// A property name printed entirely in capitals (\"RUNWAY FERN
// HOTEL — AUCKLAND AIRPORT\", \"LANTERN CLOSE HOUSE\") is a display
// banner, not casing the traveler would type: it is stored title
// cased. Mixed case names pass through untouched.
function displayNameCase(name: string): string {
  if (!/[A-Za-z]/.test(name) || name !== name.toUpperCase()) return name;
  return name
    .split(/(\s+)/)
    .map((w) => (w.trim() === '' ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join('');
}

function resolveStayPropertyName(
  lines: string[],
  checkInLineIdx: number,
  topDown = false,
): string {
  for (const line of lines) {
    const m = line.match(/^\s*(?:property|hotel|accommodation|listing)\s*[:\-–]\s*(.+)$/i);
    if (m) {
      const value = m[1].replace(/\s+/g, ' ').trim();
      // A charges line is not a name: \"Accommodation: EUR 524.00\"
      // carries the accommodation LABEL with an amount for its
      // value (Selene's Lisbon room, Nov 30, 2026).
      if (/^(?:\d|[A-Z]{3}\s*\d|[$€£¥])/i.test(value)) continue;
      // A room description is not a name either (defect R2-6,
      // round 2, Nov 30, 2026): the same label also introduces the
      // room ("Accommodation: Traditional Karakalpak Felt Yurt #3
      // ...", "Accommodation: Room 2 (Main Wooden House) ..."), and
      // the labeled scan outranks the line above the dates that
      // carries the real name. A value that opens with a room word
      // or carries a unit number ("#3") is the room; the search
      // continues to the stages below.
      if (/^(?:room|dorm|suite|studio|unit|tent|yurt|cabin|berth)\b/i.test(value)) continue;
      if (/#\s*\d/.test(value)) continue;
      if (value.length >= 3 && value.length <= 120 && !value.includes('@')) {
        return displayNameCase(value);
      }
    }
  }
  // The name inside a sentence (defect R2-5, round 2, Nov 30,
  // 2026): some confirmations name the property only inside the
  // greeting sentence that also carries its street address ("We
  // confirm your stay at Guesthouse Undir Kletti, Gongin 14,
  // FO-100 Tórshavn."), a line no line scan can take. The trigger
  // phrases are explicit, and the name is the text up to the comma
  // that starts the address.
  const joined = lines.join('\n');
  const sentence = joined.match(
    /\b(?:your stays? at|stays? at|welcoming you to|your booking at|booking at)\s+([^,\n]{3,80})/i,
  );
  if (sentence) {
    const name = cleanStayName(sentence[1]);
    if (name) return displayNameCase(name);
  }
  // The introducing sentence (round 3, Nov 30, 2026): a small
  // guesthouse's own mail opens "this is Padma Guest House,
  // Changspa Road Leh." and names the property nowhere else as a
  // standalone line. "This is" introduces everything, so the
  // capture is admitted only when it carries a lodging word, the
  // same gate the Subject stage below applies.
  const intro = joined.match(/\bthis is\s+([^,\n]{3,80})/i);
  if (
    intro &&
    /\b(?:hotel|guest\s*house|guesthouse|hostel|lodge|inn|resort|house|rooms|suites?|villa|pension|camp)\b/i.test(
      intro[1],
    )
  ) {
    const name = cleanStayName(intro[1]);
    if (name) return displayNameCase(name);
  }
  // The name in the Subject line (round 2, Nov 30, 2026): a lodge
  // whose body never prints its name carries it in "Subject:
  // Booking Confirmed: Illoqarfiup Guesthouse & Kangertittivaq
  // Fjord Trek". The candidate is the part before the first "&"
  // or "|", and it must carry a lodging word: a subject is a weak
  // source and proves nothing without one.
  for (const line of lines) {
    if (!/^\s*subject\s*:/i.test(line)) continue;
    const m = line.match(/(?:confirmed|confirmation)\s*[:\-]\s*(.+)$/i);
    if (!m) continue;
    const candidate = m[1].split(/[&|]/)[0].trim();
    // A subject that prints a route or a bracketed reference is
    // about the journey, not the property ("Confirmation: Kungrad
    // -> Moynaq -> Aral Seabed Camp [Ref: UZB-512]").
    if (/->|→|\[/.test(candidate) || candidate.length > 60) continue;
    if (
      /\b(?:hotel|guesthouse|hostel|lodge|inn|suites?|rooms|apartments?|resort|camp|house|villa|pension|ryokan)\b/i.test(
        candidate,
      )
    ) {
      const name = cleanStayName(candidate);
      if (name) return displayNameCase(name);
    }
  }
  if (checkInLineIdx > 0) {
    // A block header prefix is not part of the name: "Overnight
    // Stay: Besqala Yurt Camp (Former Shoreline, Western Basin)"
    // names the camp after its label (round 2, Nov 30, 2026).
    // Round 3 (Nov 30, 2026) adds two printed decorations: box
    // drawing characters framing a receipt's lines ("║ Guest
    // Name : ... ║" read as the property because the box hid its
    // person label from the rejection rules), stripped from the
    // line's edges so the rules see the line's own text; and a
    // letter spaced banner ("H O T E L  V Á G A R"), collapsed
    // back into words.
    const candidate = (line: string): string => {
      let s = line
        .trim()
        .replace(/^[║│┃┌┐└┘├┤┬┴┼─═~*\s]+/, '')
        .replace(/[║│┃┌┐└┘├┤┬┴┼─═~*\s]+$/, '');
      if (/^(?:[A-Za-zÀ-ÿ] ){2,}[A-Za-zÀ-ÿ]/.test(s)) {
        s = s.replace(/([A-Za-zÀ-ÿ]) /g, '$1').replace(/\s+/g, ' ');
      }
      return s
        .replace(/^(?:overnight\s+stay|stay)\s*:\s*/i, '')
        .replace(/\s*\([^)]*\)\s*$/, '');
    };
    // Scan order: the nearest plausible line above the check in
    // line first (the legacy rule, now that plausibleNameLine
    // rejects the guest, room, and route lines that used to win
    // it, defect D12), then the first plausible line from the top
    // for confirmations whose name heads the text while labels
    // and addresses sit nearest the dates (Casa da Janela Azul).
    // Split stay blocks pass topDown: over a split stay's header
    // region the lines nearest the first block are the guest and
    // the address tail, while the name heads the receipt
    // (Lantern Close House).
    // Round 3 (Nov 30, 2026): within each direction, a line
    // carrying a lodging word is preferred over a nearer line
    // without one. A boxed banner prints the property's name and
    // its address on adjacent lines ("H O T E L  V Á G A R" over
    // "Sandavágur, Vágar, Føroyar"), and the plain nearest scan
    // stored the address as the property. The preference only
    // reorders plausible lines; when no line carries a lodging
    // word the legacy order decides, unchanged.
    const LODGING_WORD = /\b(?:hotel|guesthouse|guest\s+house|hostel|lodge|inn|resort|motel|pension|ryokan)\b/i;
    const scan = (order: number[], lodgingOnly: boolean): string => {
      for (const i of order) {
        const c = candidate(lines[i]);
        if (!plausibleNameLine(c)) continue;
        if (lodgingOnly && !LODGING_WORD.test(c)) continue;
        return displayNameCase(c);
      }
      return '';
    };
    const nearest: number[] = [];
    for (let i = checkInLineIdx - 1; i >= 0; i--) nearest.push(i);
    const fromTop: number[] = [];
    for (let i = 0; i < checkInLineIdx; i++) fromTop.push(i);
    if (topDown) {
      return scan(fromTop, true) || scan(fromTop, false);
    }
    return (
      scan(nearest, true) || scan(nearest, false) || scan(fromTop, true) || scan(fromTop, false)
    );
  }
  return '';
}

// The stay label families beyond check in and check out (defect
// D4, Nov 30, 2026): hotels and guesthouses print "Arrival:" and
// "Departure:", "Booked arrival date:", and the tabular IN / OUT
// pair. Each pattern captures the rest of its line, from which the
// date is read. IN and OUT are matched as printed, in capitals
// with wide spacing, so ordinary prose ("In the morning ...") is
// never a label.
// The night counts a text states, read line by line: \"4 nights\",
// \"Nights: 4\", and the tabular \"Nights    3\". Reading line by
// line matters: a whole text scan for a number before the word
// \"nights\" crosses line breaks, so \"Guests: 1\" printed above a
// \"Nights: 4\" line read as a stated 1 night, and a year at a line
// end (\"... 2027\" above \"Nights 3\") read as 2027 nights (Dyke &
// Drift and Patio del Reloj stays, Nov 30, 2026).
//
// fix/stated-nights-contradiction (GPT 14): the lookbehind now
// also excludes a dot, so "1.5 nights" cannot contribute 5.
// A promotional line is not a stated count either (pass 3, slice
// 26): "Special offer: Book 3 nights and get 1 free on your next
// stay!" states an offer's terms, not this booking's length, and
// collecting its 3 made the contradiction rule below drop a real
// 4 night stay whole. The markers are the vocabulary of an offer,
// not of a booking summary: a plain "Free cancellation until ..."
// line carries none of them in these shapes ("get ... free" and
// "free night(s)" are the only free forms read as promotional).
const PROMOTIONAL_LINE_RE =
  /\b(?:special offer|offer|promotion|promotional|promo|deal|discount|coupon|voucher)\b|\bget\b[^.\n]*\bfree\b|\bfree\s+nights?\b|\d\s*%\s*off/i;

function statedNightsInLines(lines: string[]): number[] {
  const out = new Set<number>();
  for (const l of lines) {
    // An arithmetic summary is not a stated count (round 3, Nov
    // 30, 2026): "total nights: 0.5 + 1 = 1.5 (charging as 2
    // nights)" states a price calculation, and its numbers (0, 5,
    // 2) contradicted every real stay in its paste. A line
    // carrying an equals sign is arithmetic, not a count.
    if (l.includes('=')) continue;
    if (PROMOTIONAL_LINE_RE.test(l)) continue;
    for (const m of l.matchAll(/(?<![\d.])(\d{1,3})[ \t]+nights?\b/gi)) {
      out.add(parseInt(m[1], 10));
    }
    const labelled = l.match(/\bnights?\s*(?::|[-–]|\s{2,})\s*(\d{1,3})\b/i);
    if (labelled) out.add(parseInt(labelled[1], 10));
  }
  return [...out];
}

const STAY_ARRIVAL_LABEL = /^\s*(?:booked\s+arrival\s+date|arrival|arrive|innriting|innritun|indtjekning)\b\s*[:\-–]?\s*(.*)$/i;
const STAY_DEPARTURE_LABEL = /^\s*(?:departure|depart|útriting|útritun|udtjekning)\b\s*[:\-–]?\s*(.*)$/i;
const STAY_IN_TABULAR = /^\s*IN\s{2,}(.*)$/;
const STAY_OUT_TABULAR = /^\s*OUT\s{2,}(.*)$/;

// The stay's room description line, and its value (round 3, Nov
// 30, 2026). The legacy search took the first line carrying a room
// word, whole, and three printed forms defeat that: a mail header
// ("Subject: ... Nuuk room / corrected dates ...") is not a room;
// a sentence stating that NO room is reserved for some nights is
// not a room either, and it carries a date, which no room
// description does; and a box framed receipt line ("║ Room type :
// Beachfront Cottage #9 ║") names its room after its label, inside
// the frame. Header lines, no room statements, and date carrying
// lines are excluded, and a framed line yields its labeled value.
function findRoomLine(lines: string[]): string {
  const line = lines.find(
    (l) =>
      !MAIL_HEADER_LINE.test(l.replace(/^\s+/, '')) &&
      /\b(room|dorm|suite|studio)\b/i.test(l) &&
      !/room service/i.test(l) &&
      !/^\s*no\s+room\b/i.test(l) &&
      // An unlabeled line that ends as a sentence is prose about
      // the stay ("...we keep room ready and dinner."), not a room
      // description; a labeled line is a field and keeps its value
      // even when the value itself ends with a period ("incl.").
      !(l.trim().endsWith('.') && !/(?:room|dorm|suite|studio)\s*:/i.test(l)) &&
      findStayDateTokens(l).length === 0 &&
      l.trim().length < 90,
  );
  if (!line) return '';
  if (/[║│┃┌┐└┘├┤┬┴┼]/.test(line)) {
    const m = line.match(/(?:room(?:\s*type)?|dorm|suite|studio)\s*:\s*([^║│┃┌┐└┘├┤┬┴┼]+)/i);
    if (m) return m[1].trim();
  }
  return line.trim();
}

function parseStay(text: string, reference: string): ParsedStay | null {
  const lines = text.split('\n');
  const order = numericDateOrderFor(text);
  let checkInDate: string | null = null;
  let checkOutDate: string | null = null;
  let checkInLineIdx = -1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const inAt = line.search(/check[\s-]?in/i);
    const outAt = line.search(/check[\s-]?out/i);
    if (inAt >= 0 && checkInDate === null) {
      // When both labels share one line, each date is read only from its
      // own side of the line; reading the whole line for both labels
      // returns the check in date twice and yields a 0 night stay.
      const segment = outAt > inAt ? line.slice(inAt, outAt) : line.slice(inAt);
      checkInDate = parseDateText(segment, order);
      if (checkInDate !== null) checkInLineIdx = i;
    }
    if (outAt >= 0 && checkOutDate === null) {
      const segment = inAt > outAt ? line.slice(outAt, inAt) : line.slice(outAt);
      checkOutDate = parseDateText(segment, order);
    }
  }

  // Second pass, only for a date the check in and check out labels
  // did not yield: the arrival, departure, and IN / OUT label
  // families. The first labeled line in text order wins, so a
  // "Booked arrival date" printed above an "Expected physical
  // arrival" line is the stay's date, as the confirmation means it.
  if (checkInDate === null || checkOutDate === null) {
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (checkInDate === null) {
        const m = line.match(STAY_ARRIVAL_LABEL) ?? line.match(STAY_IN_TABULAR);
        if (m) {
          checkInDate = parseDateText(m[1], order);
          if (checkInDate !== null && checkInLineIdx < 0) checkInLineIdx = i;
        }
      }
      if (checkOutDate === null) {
        const m = line.match(STAY_DEPARTURE_LABEL) ?? line.match(STAY_OUT_TABULAR);
        if (m) checkOutDate = parseDateText(m[1], order);
      }
      if (checkInDate !== null && checkOutDate !== null) break;
    }
  }

  // Third pass: a "Dates:" labeled range (defect R2-9, round 2,
  // Nov 30, 2026). A lodge prints "Dates: 15.05.2027 – 22.05.2027
  // (7 Nights)": the label belongs to no stay label family, and
  // the range fallback below reads month name ranges only, in
  // month first order. A Dates line carrying exactly two year
  // bearing date tokens gives both dates, in printed order.
  if (checkInDate === null || checkOutDate === null) {
    for (let i = 0; i < lines.length; i++) {
      if (!/^\s*dates?\s*[:\-–]/i.test(lines[i])) continue;
      const tokens = findStayDateTokens(lines[i], order).filter((t) => t.year !== null);
      if (tokens.length !== 2) continue;
      if (checkInDate === null) {
        checkInDate = isoFromParts(tokens[0].year as number, tokens[0].month, tokens[0].day);
        if (checkInLineIdx < 0) checkInLineIdx = i;
      }
      if (checkOutDate === null) {
        checkOutDate = isoFromParts(tokens[1].year as number, tokens[1].month, tokens[1].day);
      }
      break;
    }
  }

  let rangeStart = -1;
  if (checkInDate === null || checkOutDate === null) {
    // The month names are the stay token reader's own table
    // (STAY_MONTH_RE), so a range printed in any language that reader
    // knows ("Fev 15 to Mar 2, 2027") reads here too, not just the
    // English forms.
    const range = text.match(
      new RegExp(
        STAY_MONTH_RE +
          '\\s+(\\d{1,2})\\s*(?:to|-)\\s*' +
          STAY_MONTH_RE +
          '\\s+(\\d{1,2})(?:,?\\s+(\\d{4}))?',
        'i',
      ),
    );
    if (range && range.index !== undefined) {
      const startMonth = stayMonthIndex(range[1]);
      const endMonth = stayMonthIndex(range[3]);
      if (startMonth >= 1 && endMonth >= 1) {
        const startDay = parseInt(range[2], 10);
        const endDay = parseInt(range[4], 10);
        const crossesYear =
          endMonth < startMonth || (endMonth === startMonth && endDay < startDay);
        // The year printed on a range belongs to the check out date, so a
        // crossing range starts the year before. With no printed year,
        // the only borrowable evidence is the single distinct year of a
        // complete date printed elsewhere, and never across a year
        // boundary. Anything else (an unrelated number, the current year)
        // would be a guess, so the range is a miss.
        let startYear: number | null = null;
        let endYear: number | null = null;
        if (range[5]) {
          endYear = parseInt(range[5], 10);
          startYear = crossesYear ? endYear - 1 : endYear;
        } else {
          const years = explicitYears(text);
          if (years.length === 1 && !crossesYear) {
            startYear = years[0];
            endYear = years[0];
          }
        }
        if (startYear !== null && endYear !== null) {
          if (checkInDate === null) checkInDate = isoDate(startYear, startMonth, startDay);
          if (checkOutDate === null) checkOutDate = isoDate(endYear, endMonth, endDay);
          rangeStart = range.index;
        }
      }
    }
  }

  if (checkInDate === null || checkOutDate === null) return null;

  // Nights are computed from the printed dates, never taken from a
  // printed count that contradicts them: a contradiction is a miss, the
  // same rule the dedicated stay shapes below apply. A stay of zero or
  // negative nights is not a stay.
  const computedNights = daysBetween(checkInDate, checkOutDate);
  if (!Number.isInteger(computedNights) || computedNights < 1) return null;
  // fix/stated-nights-contradiction (GPT 14): every distinct stated
  // count must equal the computed nights; a single agreeing count
  // among disagreeing ones no longer passes.
  const statedNights = statedNightsInLines(lines);
  if (statedNights.length > 0 && !statedNights.every((n) => n === computedNights)) return null;
  const nights = computedNights;

  let name = '';
  // FIX: stay-name-first-line-checkin. The guard was checkInLineIdx > 0,
  // which skipped name resolution when the check-in line was line 0.
  // Changed to >= 0 so the labeled stage (which scans all lines) runs;
  // the resolver's own exclusions still prevent reading the check-in
  // line itself as a name.
  if (checkInLineIdx >= 0) {
    name = resolveStayPropertyName(lines, checkInLineIdx);
  } else if (rangeStart >= 0) {
    const before = text.slice(0, rangeStart).split('\n');
    name = resolveStayPropertyName(before, before.length);
  }
  if (!name) return null;

  // A room type must name the room with a whole word. Substring matches
  // read amenity lines as room types ("Room service available...", and
  // "room" inside "Bathroom").
  const roomType = findRoomLine(lines);
  let provider = 'Hotel';
  if (/hostelworld/i.test(text)) provider = 'Hostelworld';
  else if (/expedia/i.test(text)) provider = 'Expedia';
  else if (/booking\.com/i.test(text)) provider = 'Booking.com';

  // The stay's own reference: the validated reference printed
  // nearest its check in line, when the text carries more than one
  // (see referenceNearOffset). The confirmation wide reference the
  // caller passed stays the fallback.
  let stayReference = reference;
  const anchorLine =
    checkInLineIdx >= 0
      ? checkInLineIdx
      : rangeStart >= 0
        ? text.slice(0, rangeStart).split('\n').length - 1
        : -1;
  if (anchorLine >= 0) {
    const offset = lines.slice(0, anchorLine).join('\n').length + (anchorLine > 0 ? 1 : 0);
    const near = referenceNearOffset(text, offset);
    if (near) stayReference = near;
  }

  return withStayExtras(
    {
      kind: 'hotel',
      propertyName: name,
      provider,
      checkInDate,
      checkOutDate,
      nights,
      reference: stayReference,
      roomType,
    },
    text,
  );
}

// ---------------------------------------------------------------------------
// Extension: several stays in one paste (defect D6, Nov 30, 2026).
//
// A split stay confirmation prints two or more stays under one
// reference ("STAY 1 / SUFFIX A" ... "STAY 2 / SUFFIX B"), each with
// its own check in and check out lines. The legacy rules read one
// stay per paste and the rest were dropped with no flag. When a
// paste carries two or more stay blocks, each block is read on its
// own: its own dates (same label families as parseStay), its own
// stated nights check, its own room line. The property name and the
// reference belong to the confirmation as a whole and are resolved
// once, from the full text. Fewer than two readable blocks is not
// this shape at all: the caller falls back to the single stay rules.
// ---------------------------------------------------------------------------

function stayDatesInLines(
  lines: string[],
  order: NumericDateOrder | null,
): { checkInDate: string; checkOutDate: string } | null {
  let checkInDate: string | null = null;
  let checkOutDate: string | null = null;
  for (const line of lines) {
    const inAt = line.search(/check[\s-]?in/i);
    const outAt = line.search(/check[\s-]?out/i);
    if (inAt >= 0 && checkInDate === null) {
      const segment = outAt > inAt ? line.slice(inAt, outAt) : line.slice(inAt);
      checkInDate = parseDateText(segment, order);
    }
    if (outAt >= 0 && checkOutDate === null) {
      const segment = inAt > outAt ? line.slice(outAt, inAt) : line.slice(outAt);
      checkOutDate = parseDateText(segment, order);
    }
  }
  if (checkInDate === null || checkOutDate === null) {
    for (const line of lines) {
      if (checkInDate === null) {
        const m = line.match(STAY_ARRIVAL_LABEL) ?? line.match(STAY_IN_TABULAR);
        if (m) checkInDate = parseDateText(m[1], order);
      }
      if (checkOutDate === null) {
        const m = line.match(STAY_DEPARTURE_LABEL) ?? line.match(STAY_OUT_TABULAR);
        if (m) checkOutDate = parseDateText(m[1], order);
      }
      if (checkInDate !== null && checkOutDate !== null) break;
    }
  }
  // A yearless date borrows its sibling's year (round 3, Nov 30,
  // 2026): a block that prints "check in: 03 May" beside "check
  // out: 04 May 2025" states one stay in one year, and the printed
  // year is the block's own evidence, the same borrowing the
  // single stay range rule makes. The borrow fires only when
  // exactly one side is missing and the missing side's label line
  // carries exactly one yearless date token.
  if ((checkInDate === null) !== (checkOutDate === null)) {
    const year = parseInt((checkInDate ?? checkOutDate) as string, 10);
    for (const line of lines) {
      let rest: string | null = null;
      if (checkInDate === null) {
        const m = line.match(STAY_ARRIVAL_LABEL) ?? line.match(STAY_IN_TABULAR);
        if (m) rest = m[1];
        else {
          const at = line.search(/check[\s-]?in/i);
          if (at >= 0) rest = line.slice(at);
        }
      } else {
        const m = line.match(STAY_DEPARTURE_LABEL) ?? line.match(STAY_OUT_TABULAR);
        if (m) rest = m[1];
        else {
          const at = line.search(/check[\s-]?out/i);
          if (at >= 0) rest = line.slice(at);
        }
      }
      if (rest === null) continue;
      const tokens = findStayDateTokens(rest).filter((t) => t.year === null);
      if (tokens.length !== 1) continue;
      const iso = isoFromParts(year, tokens[0].month, tokens[0].day);
      if (checkInDate === null) checkInDate = iso;
      else checkOutDate = iso;
      break;
    }
  }
  if (checkInDate === null || checkOutDate === null) return null;
  return { checkInDate, checkOutDate };
}

const STAY_BLOCK_HEADER = /^\s*stay\s+\d+\b/i;

function parseStayBlocks(text: string, reference: string): ParsedStay[] {
  const lines = text.split('\n');
  const order = numericDateOrderFor(text);
  // Block starts: an explicit "STAY n" header when the paste uses
  // them, else each check in style label line.
  let starts: number[] = [];
  lines.forEach((line, i) => {
    if (STAY_BLOCK_HEADER.test(line)) starts.push(i);
  });
  if (starts.length < 2) {
    starts = [];
    lines.forEach((line, i) => {
      if (
        /check[\s-]?in/i.test(line) ||
        STAY_ARRIVAL_LABEL.test(line) ||
        STAY_IN_TABULAR.test(line)
      ) {
        starts.push(i);
      }
    });
  }
  if (starts.length < 2) return [];

  const firstCheckInIdx = starts[0];
  const propertyName = resolveStayPropertyName(lines, firstCheckInIdx, true);
  if (!propertyName) return [];

  const stays: ParsedStay[] = [];
  for (let b = 0; b < starts.length; b++) {
    const from = starts[b];
    const to = b + 1 < starts.length ? starts[b + 1] : lines.length;
    const blockLines = lines.slice(from, to);
    const dates = stayDatesInLines(blockLines, order);
    if (!dates) continue;
    const nights = daysBetween(dates.checkInDate, dates.checkOutDate);
    if (!Number.isInteger(nights) || nights < 1) continue;
    // fix/stated-nights-contradiction (GPT 14): every distinct stated
    // count must equal the computed nights.
    const stated = statedNightsInLines(blockLines);
    if (stated.length > 0 && !stated.every((n) => n === nights)) continue;
    const roomType = findRoomLine(blockLines);
    let provider = 'Hotel';
    if (/hostelworld/i.test(text)) provider = 'Hostelworld';
    else if (/expedia/i.test(text)) provider = 'Expedia';
    else if (/booking\.com/i.test(text)) provider = 'Booking.com';
    stays.push(
      withStayExtras(
        {
          kind: 'hotel',
          propertyName,
          provider,
          checkInDate: dates.checkInDate,
          checkOutDate: dates.checkOutDate,
          nights,
          reference,
          roomType,
        },
        text,
      ),
    );
  }
  // Round 3 (Nov 30, 2026): one readable block is returned too.
  // The two block contract dropped a real stay whose sibling
  // block was a same day freshup with no year on either date
  // (Padma Guest House): the blocks shape found both blocks, read
  // one, and reported none, and the single stay rules then read
  // the freshup's zero night pair and stopped. A fully readable
  // block is a real stay; the caller prefers blocks whenever at
  // least one block read whole, and falls back to the single stay
  // rules only when none did.
  return stays;
}

// ---------------------------------------------------------------------------
// Extension: flights printed as a TRANSPOSED markdown table (Fix A,
// table paste diagnosis, Dec 3, 2026).
//
// Some confirmations print one table per journey with the fields as
// ROWS and each leg as a COLUMN:
//
//   | Field | Leg A | Leg B |
//   | **Flight #** | SW-2174 | BC-508 |
//   | **Route** | Tromsø (TOS) → ... (KEF) | ... (RKV) → ... (IFJ) |
//
// The line based flight pass cannot read that shape at all, for two
// independent reasons: two flight numbers on one line clamp the
// first leg's chunk to the fragment between the tokens
// (segmentChunkStart), and the second leg's chunk carries BOTH legs'
// Depart and Arrive rows, whose disagreeing labeled times null the
// schedule by design. A charter leg in the same shape never even
// anchors, because the flight token regex requires digits after the
// carrier and "ICA-Charter" has none.
//
// The fix is a pivot pre pass, not a rewrite of the chunk machinery:
// transpose the table in memory into one vertical text block per leg
// column (label colon value lines, reusing the exact row labels) and
// run each block through the existing parseFlights logic, which
// applies the NON_FLIGHT_TOKEN_LABEL exclusions and the leg dedupe
// per block exactly as it does for prose. A leg column with a Route
// cell carrying two airport codes, a Date cell, and Depart/Arrive
// cells but NO flight number (the charter) produces a flight shaped
// booking with an empty flight number and the column's Confirmation
// or manifest ref as its reference, gated on all four cells being
// present so a non flight table can never synthesize one. Per leg
// references are read from the column's own Confirmation cell.
// ---------------------------------------------------------------------------

// The rows of every markdown pipe table in the text, as cell arrays
// with bold markers stripped. Separator rows (|---|---|) are dropped.
function markdownTableRows(text: string): string[][] {
  const rows: string[][] = [];
  for (const line of text.split('\n')) {
    const t = line.trim();
    if (!t.startsWith('|')) continue;
    const cells = t
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((c) => c.replace(/\*\*/g, '').trim());
    if (cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c))) continue;
    rows.push(cells);
  }
  return rows;
}

// A row label normalized for matching: "Flight #" -> "flight#",
// "**Check-in**" is already unbolded by markdownTableRows.
function tableRowLabel(cell: string): string {
  return cell.toLowerCase().replace(/[^a-z#]/g, '');
}

// Whether a Flight # cell carries a real flight number: the cell
// must LEAD with a flight token in one of the forms parseFlights
// accepts, and the cell must not present the token as another kind
// of identifier (the NON_FLIGHT_TOKEN_LABEL exclusion, inherited
// per the fix spec). A charter cell ("ICA-Charter (no flight
// number, manifest ref: ICA-MS-0325)") leads with no such token:
// its embedded manifest ref is not a flight number and must never
// anchor one.
function tableFlightNumberCell(cell: string): boolean {
  if (NON_FLIGHT_TOKEN_LABEL.test(cell)) return false;
  const m = cell.trim().match(/^([A-Z0-9]{2})(?:\s(\d{3,4})|-(\d{2,4})|(\d{3,4}))\b/);
  return m !== null && /[A-Z]/.test(m[1]);
}

function parseTransposedTableFlights(
  text: string,
  reference: string,
  knownCities: readonly string[],
): ParsedFlight[] {
  const rows = markdownTableRows(text);
  // Group rows into tables: a header row (first cell "Field", one or
  // more "Leg ..." columns) opens a table; following rows belong to
  // it until the next header.
  const tables: { legCols: number[]; rows: string[][] }[] = [];
  let current: { legCols: number[]; rows: string[][] } | null = null;
  for (const row of rows) {
    const legCols = row
      .map((c, i) => (/^leg\b/i.test(c) ? i : -1))
      .filter((i) => i > 0);
    if ((row[0] ?? '').toLowerCase() === 'field' && legCols.length >= 1) {
      current = { legCols, rows: [] };
      tables.push(current);
    } else if (current) {
      current.rows.push(row);
    }
  }

  const out: ParsedFlight[] = [];
  const seen = new Set<string>();
  const pushLeg = (f: ParsedFlight) => {
    const key = f.flightNumber + '|' + f.dateIso + '|' + f.fromCode + '|' + f.toCode;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(f);
  };

  for (const table of tables) {
    const rowFor = (pred: (label: string) => boolean): string[] | null => {
      for (const row of table.rows) {
        if (pred(tableRowLabel(row[0] ?? ''))) return row;
      }
      return null;
    };
    const flightRow = rowFor((l) => l.startsWith('flight'));
    const routeRow = rowFor((l) => l.startsWith('route'));
    const dateRow = rowFor((l) => l === 'date');
    const departRow = rowFor((l) => l.startsWith('depart'));
    const arriveRow = rowFor((l) => l.startsWith('arriv'));
    // The table is a flight table only when every load bearing row
    // is present; anything less is some other comparison table and
    // yields nothing.
    if (!flightRow || !routeRow || !dateRow || !departRow || !arriveRow) continue;
    const carrierRow = rowFor((l) => l.startsWith('carrier'));
    const confRow = rowFor(
      (l) => l.startsWith('confirmation') || l.startsWith('bookingreference') || l === 'reference',
    );

    for (const col of table.legCols) {
      const cell = (row: string[] | null): string => (row ? (row[col] ?? '').trim() : '');
      const flightCell = cell(flightRow);
      const routeCell = cell(routeRow);
      const dateCell = cell(dateRow);
      const departCell = cell(departRow);
      const arriveCell = cell(arriveRow);
      const carrierCell = cell(carrierRow);
      const confCell = cell(confRow);
      // The per leg gate, charter included: a route carrying two
      // airport codes, a date, and both schedule cells. A column
      // missing any of them is not a leg and is skipped, never
      // repaired.
      const places = routePlaces(routeCell);
      if (places.length < 2 || dateCell === '' || departCell === '' || arriveCell === '') {
        continue;
      }
      // Per leg reference: the column's own Confirmation cell, read
      // through the same extractor prose uses; a charter column
      // without one falls back to the manifest ref printed in its
      // Flight # cell. The paste global reference is the last resort.
      let legReference = reference;
      if (confCell !== '') {
        legReference = extractReference('Confirmation: ' + confCell) ?? reference;
      } else {
        const manifest = flightCell.match(/\bref:\s*([A-Z0-9][A-Z0-9-]*[A-Z0-9])\b/i);
        if (manifest) legReference = manifest[1].toUpperCase();
      }
      const block = [
        'Route: ' + routeCell,
        'Date: ' + dateCell,
        'Depart: ' + departCell,
        'Arrive: ' + arriveCell,
      ].join('\n');

      if (tableFlightNumberCell(flightCell)) {
        // A numbered leg: the pivoted block goes through the
        // existing flight pass unchanged, exclusions and all.
        for (const f of parseFlights('Flight #: ' + flightCell + '\n' + block, legReference, knownCities)) {
          pushLeg(f);
        }
        continue;
      }

      // The charter leg: no flight number exists to anchor a chunk,
      // so the booking is assembled from the same readers
      // parseFlights uses, under the gate already checked above.
      const dates = findDates(block, numericDateOrderFor(block));
      const schedule = flightSchedule(block);
      if (dates.length === 0 || schedule === null) continue;
      const dateIso = dates[0];
      const fromCode = places[0].code;
      const toCode = places[1].code;
      const fromCity = resolveFlightCity(places[0].city, fromCode, knownCities);
      const toCity = resolveFlightCity(places[1].city, toCode, knownCities);
      let arriveDateIso: string;
      if (dates.length > 1 && dates[1] >= dates[0] && dates[1] <= addDays(dateIso, 2)) {
        arriveDateIso = dates[1];
      } else {
        const plus = printedPlusDays(block, schedule.arriveEnd);
        arriveDateIso =
          plus !== null
            ? addDays(dateIso, plus)
            : deriveArrivalDate(fromCode, toCode, fromCity, toCity, dateIso, schedule.departMin, schedule.arriveMin);
      }
      const carrierParen = carrierCell.match(/\(([A-Z]{2,3})\)/);
      const carrierLead = flightCell.trim().match(/^([A-Z]{2,3})\b/);
      const carrier = (carrierParen ? carrierParen[1] : carrierLead ? carrierLead[1] : '').toUpperCase();
      const carrierName =
        CARRIER_NAMES[carrier] ??
        (carrierCell !== '' ? carrierCell.replace(/\s*\([^)]*\)\s*$/, '').trim() : '') ??
        carrier;
      const cutoffs = extractCutoffs(block, dateIso, undefined, schedule.departMin);
      const charter: ParsedFlight = {
        kind: 'flight',
        carrier,
        carrierName: carrierName !== '' ? carrierName : carrier,
        flightNumber: '',
        fromCode,
        toCode,
        fromCity,
        toCity,
        dateIso,
        departMin: schedule.departMin,
        arriveMin: schedule.arriveMin,
        arriveDateIso,
        terminal: '',
        reference: legReference,
        departureUtc: flightInstantUtc(fromCode, fromCity, dateIso, schedule.departMin),
        arrivalUtc: flightInstantUtc(toCode, toCity, arriveDateIso, schedule.arriveMin),
      };
      if (cutoffs.length > 0) charter.cutoffs = cutoffs;
      pushLeg(charter);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Extension: stays printed as an HTML table (round 3, Nov 30,
// 2026).
//
// A two property confirmation arrived as one HTML table: a header
// row naming the columns (Component, Property / destination,
// Check-in, Check-out, Nights) and one row per property, each with
// its own dates and night count. No line based shape reads a
// table, and a tag stripped rendering loses the columns entirely.
// The shape is strict, in the file's usual way: a real table whose
// header row names a property column, a check in column, a check
// out column, and a nights column; a data row counts only when
// its two date cells parse and its nights cell equals the
// computed nights. A row that disagrees with itself is skipped,
// never repaired.
// ---------------------------------------------------------------------------

function parseTableStays(text: string, reference: string): ParsedStay[] {
  // Collect all rows with their text offsets so we can detect
  // <table> boundaries between them.
  const allRows: { cells: string[]; index: number }[] = [];
  for (const m of text.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells: string[] = [];
    for (const c of m[1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)) {
      cells.push(c[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
    }
    if (cells.length > 0) allRows.push({ cells, index: m.index ?? 0 });
  }

  // Find every </table> or <table boundary position in the text.
  const tableBoundaries: number[] = [];
  for (const m of text.matchAll(/<\/?table[^>]*>/gi)) {
    tableBoundaries.push(m.index ?? 0);
  }

  // A header row test: does this row look like a stay table header?
  const isHeaderRow = (cells: string[]): boolean => {
    const joined = cells.join(' ').toLowerCase();
    return (
      /check[\s-]?in/.test(joined) &&
      /check[\s-]?out/.test(joined) &&
      /nights?/.test(joined) &&
      /(propert|destination|hotel|accommodation)/.test(joined)
    );
  };

  // Check whether a table boundary (a <table> or </table> tag)
  // falls between two row offsets.
  const hasBoundaryBetween = (startOffset: number, endOffset: number): boolean => {
    return tableBoundaries.some((b) => b > startOffset && b < endOffset);
  };

  const order = numericDateOrderFor(text);
  let provider = 'Hotel';
  if (/hostelworld/i.test(text)) provider = 'Hostelworld';
  else if (/expedia/i.test(text)) provider = 'Expedia';
  else if (/booking\.com/i.test(text)) provider = 'Booking.com';
  const stays: ParsedStay[] = [];

  // Walk through all rows, finding headers and reading data rows
  // under each header independently.
  let r = 0;
  while (r < allRows.length) {
    if (!isHeaderRow(allRows[r].cells)) {
      r++;
      continue;
    }

    // Found a header row: derive column indexes for THIS table.
    const header = allRows[r].cells.map((c) => c.toLowerCase());
    const propCol = header.findIndex((c) => /(propert|destination|hotel|accommodation)/.test(c));
    const inCol = header.findIndex((c) => /check[\s-]?in/.test(c));
    const outCol = header.findIndex((c) => /check[\s-]?out/.test(c));
    const nightsCol = header.findIndex((c) => /nights?/.test(c));
    const headerOffset = allRows[r].index;

    r++;

    // Read data rows until we hit a new header, a table boundary,
    // or the end of the rows.
    while (r < allRows.length) {
      // Stop at a table boundary between the previous row and this one.
      const prevOffset = allRows[r - 1].index;
      if (hasBoundaryBetween(prevOffset, allRows[r].index)) break;

      // Stop at a new header row.
      if (isHeaderRow(allRows[r].cells)) break;

      const cells = allRows[r].cells;
      if (cells.length <= Math.max(propCol, inCol, outCol, nightsCol)) {
        r++;
        continue;
      }
      const name = cells[propCol].split('/')[0].trim();
      const checkInDate = parseDateText(cells[inCol], order);
      const checkOutDate = parseDateText(cells[outCol], order);
      const stated = parseInt(cells[nightsCol], 10);
      if (!name || !checkInDate || !checkOutDate || !Number.isInteger(stated)) {
        r++;
        continue;
      }
      const nights = daysBetween(checkInDate, checkOutDate);
      if (nights !== stated || nights < 1) {
        r++;
        continue;
      }
      stays.push(
        withStayExtras(
          {
            kind: 'hotel',
            propertyName: displayNameCase(name),
            provider,
            checkInDate,
            checkOutDate,
            nights,
            reference,
            roomType: '',
          },
          text,
        ),
      );
      r++;
    }
  }
  return stays;
}

// ---------------------------------------------------------------------------
// Extension: dedicated stay shapes (Airbnb, Booking.com).
//
// Everything above this line is the unchanged legacy tier 1. The shapes below
// are additive. parseTier1 (part 2) calls the legacy parseStay first and falls
// back to these only when it returns null, so any text the legacy rules
// already parsed gives the same result as before. One exception, added
// Nov 29, 2026: the Booking.com shape is tried BEFORE the legacy rules,
// because the legacy reference extractor does not read its "Booking
// number" label and a legacy first match dropped the reference.
//
// Each new shape returns null (a miss) unless every required value is
// printed in the text:
//   - a provider anchor: the word "Airbnb", or "Booking.com" plus a printed
//     booking number,
//   - a property name taken from a fixed label or layout anchor,
//   - a check in date and a check out date taken from labelled positions.
// A date printed without a year can borrow a year only from another printed
// date. When the other date of the pair prints its year, a crossing at the
// year boundary resolves to the year that makes the stay exist (a yearless
// Dec 31 beside Jan 1, 2027 is Dec 31, 2026); any other boundary crossing
// would have to be inferred and is a miss. A printed
// night count that disagrees with the dates is a miss. Numeric dates such as
// 03/04/2025 are ambiguous and are never read. A Booking.com PIN is never
// read or returned.
// ---------------------------------------------------------------------------

const STAY_MONTH_RE =
  '(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Mai|Maj|Mei|Jun(?:e|i|ho)?|Jul(?:y|i|ho)?|Juin|Juil(?:let)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Okt(?:ober)?|Nov(?:ember)?|Dec(?:ember)?|Des(?:ember)?|Dez(?:ember)?|Mär(?:z)?|Set(?:embro)?|Out(?:ubro)?|Fev(?:ereiro)?|Abr(?:il)?|Ago(?:sto)?|Ene(?:ro)?|Dic(?:iembre)?|Fév(?:rier)?|Avr(?:il)?|Aoû(?:t)?|Déc(?:embre)?|Gen(?:naio)?|Mag(?:gio)?|Giu(?:gno)?|Lug(?:lio)?|Ott(?:obre)?)\\.?(?![a-z])';

const STAY_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

// Non English month forms the stay token reader accepts (round 2,
// Nov 30, 2026), keyed as stayMonthIndex reads them. Round 3 adds
// the Portuguese, Spanish, French, and Italian forms, mirroring
// core/time's MONTHS.
const STAY_MONTHS_NON_ENGLISH: Record<string, number> = {
  mai: 5, maj: 5, mei: 5, okt: 10, des: 12, dez: 12, 'mär': 3,
  set: 9, out: 10, fev: 2, abr: 4, ago: 8, ene: 1, dic: 12,
  'fév': 2, avr: 4, 'aoû': 8, 'déc': 12,
  gen: 1, mag: 5, giu: 6, lug: 7, ott: 10,
};

const CHECK_IN_LABEL = /\bcheck[\s-]?in\b/i;
const CHECK_OUT_LABEL = /\bcheck[\s-]?out\b/i;

interface StayDateToken {
  year: number | null;
  month: number;
  day: number;
  start: number;
  end: number;
}

interface StayDates {
  checkInDate: string;
  checkOutDate: string;
  nights: number;
}

function stayMonthIndex(name: string): number {
  const lower = name.toLowerCase();
  // French juin and juillet share their first three letters.
  if (lower.startsWith('juil')) return 7;
  if (lower.startsWith('juin')) return 6;
  const key = name.slice(0, 3).toLowerCase();
  return STAY_MONTHS_NON_ENGLISH[key] ?? (STAY_MONTHS.indexOf(key) + 1);
}

function validCalendarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || year < 2000 || year > 2099) return false;
  if (!Number.isInteger(month) || month < 1 || month > 12) return false;
  if (!Number.isInteger(day) || day < 1) return false;
  return day <= new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function isoFromParts(year: number, month: number, day: number): string {
  return String(year) + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0');
}

// Finds written dates in a chunk: 2025-03-14, Mar 14[, 2025], 14 March [2025].
// Tokens with a printed but impossible year or day are dropped, not repaired.
// Slash numeric dates join only when the caller passes the order the
// source text declared for itself (defect D5, Nov 30, 2026).
function findStayDateTokens(chunk: string, order?: NumericDateOrder | null): StayDateToken[] {
  const raw: StayDateToken[] = [];

  for (const m of chunk.matchAll(/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/g)) {
    const start = m.index ?? 0;
    raw.push({
      year: parseInt(m[1], 10),
      month: parseInt(m[2], 10),
      day: parseInt(m[3], 10),
      start,
      end: start + m[0].length,
    });
  }

  if (order) {
    for (const m of chunk.matchAll(/(?<!\d)(\d{1,2})\/(\d{1,2})\/(\d{4})(?!\d)/g)) {
      const start = m.index ?? 0;
      const first = parseInt(m[1], 10);
      const second = parseInt(m[2], 10);
      raw.push({
        year: parseInt(m[3], 10),
        month: order === 'DMY' ? second : first,
        day: order === 'DMY' ? first : second,
        start,
        end: start + m[0].length,
      });
    }
  }

  // Numeric dates with dot or dash separators, and two digit
  // years (round 2, Nov 30, 2026): "15.05.2027", "13.05.27",
  // "10-09-2027", "15/05/27". The order comes from the caller, or
  // from the chunk itself (numericDateOrderFor: a self
  // disambiguating component, the dot and dash day first
  // convention, a European month name nearby). A token that still
  // has no order drops out: ambiguous stays unread.
  const numericOrder = order ?? numericDateOrderFor(chunk);
  if (numericOrder) {
    for (const m of chunk.matchAll(/(?<!\d)(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})(?!\d)/g)) {
      const start = m.index ?? 0;
      // The ISO form is already read by the first loop above.
      if (m[2] === '-' && m[4].length === 4 && parseInt(m[1], 10) > 31) continue;
      const first = parseInt(m[1], 10);
      const second = parseInt(m[3], 10);
      const rawYear = parseInt(m[4], 10);
      raw.push({
        year: rawYear < 100 ? 2000 + rawYear : rawYear,
        month: numericOrder === 'DMY' ? second : first,
        day: numericOrder === 'DMY' ? first : second,
        start,
        end: start + m[0].length,
      });
    }
  }

  const monthFirst = new RegExp(
    '\\b' + STAY_MONTH_RE + '\\s+(\\d{1,2})(?:st|nd|rd|th)?(?![\\d:])(?:,?\\s+(\\d{4})(?!\\d))?',
    'gi',
  );
  for (const m of chunk.matchAll(monthFirst)) {
    const start = m.index ?? 0;
    raw.push({
      year: m[3] ? parseInt(m[3], 10) : null,
      month: stayMonthIndex(m[1]),
      day: parseInt(m[2], 10),
      start,
      end: start + m[0].length,
    });
  }

  const dayFirst = new RegExp(
    '(?<![\\d:.])(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:(?:of|de)\\s+)?' + STAY_MONTH_RE + '(?:,?\\s+(?:de\\s+)?(\\d{4})(?!\\d))?',
    'gi',
  );
  for (const m of chunk.matchAll(dayFirst)) {
    const start = m.index ?? 0;
    raw.push({
      year: m[3] ? parseInt(m[3], 10) : null,
      month: stayMonthIndex(m[2]),
      day: parseInt(m[1], 10),
      start,
      end: start + m[0].length,
    });
  }

  const valid = raw.filter((t) =>
    t.year !== null
      ? validCalendarDate(t.year, t.month, t.day)
      : validCalendarDate(2000, t.month, t.day), // 2000 is a leap year, so Feb 29 stays possible
  );
  valid.sort((a, b) => a.start - b.start);

  const out: StayDateToken[] = [];
  let lastEnd = -1;
  for (const t of valid) {
    if (t.start < lastEnd) continue;
    out.push(t);
    lastEnd = t.end;
  }
  return out;
}

// Years printed as part of a complete date anywhere in the text.
function explicitYears(text: string): number[] {
  const years = new Set<number>();
  for (const t of findStayDateTokens(text)) {
    if (t.year !== null) years.add(t.year);
  }
  return Array.from(years);
}

// True when the line holds nothing but the given labels and separators,
// which marks a table layout where the values sit on the following line.
function isBareLabelLine(line: string, labels: RegExp[]): boolean {
  let rest = line;
  for (const label of labels) rest = rest.replace(label, '');
  return rest.replace(/[\s:|·•\-–—]+/g, '') === '';
}

// Two column layout: "Check-in   Checkout" followed by a line with exactly
// two dates. Anything other than exactly two dates is a miss.
function pairedLabelledDates(lines: string[], order?: NumericDateOrder | null): [StayDateToken, StayDateToken] | null {
  for (let i = 0; i < lines.length; i++) {
    const inMatch = CHECK_IN_LABEL.exec(lines[i]);
    const outMatch = CHECK_OUT_LABEL.exec(lines[i]);
    if (!inMatch || !outMatch || inMatch.index > outMatch.index) continue;
    if (!isBareLabelLine(lines[i], [CHECK_IN_LABEL, CHECK_OUT_LABEL])) continue;
    for (let j = i + 1; j < lines.length; j++) {
      if (lines[j].trim() === '') continue;
      const tokens = findStayDateTokens(lines[j], order);
      return tokens.length === 2 ? [tokens[0], tokens[1]] : null;
    }
    return null;
  }
  return null;
}

// First labelled line that yields a date: a date after the label on the same
// line, or, for a bare label, the single date on one of the next two
// non-empty lines. Two dates on that line is ambiguous and a miss.
function labelledDate(
  lines: string[],
  label: RegExp,
  order?: NumericDateOrder | null,
): StayDateToken | null {
  for (let i = 0; i < lines.length; i++) {
    const m = label.exec(lines[i]);
    if (!m) continue;
    const sameLine = findStayDateTokens(lines[i].slice(m.index + m[0].length), order);
    if (sameLine.length > 0) return sameLine[0];
    if (!isBareLabelLine(lines[i], [label])) continue;
    let looked = 0;
    for (let j = i + 1; j < lines.length && looked < 2; j++) {
      if (lines[j].trim() === '') continue;
      looked++;
      const next = findStayDateTokens(lines[j], order);
      if (next.length === 1) return next[0];
      if (next.length > 1) return null;
    }
    return null;
  }
  return null;
}

function labelledStayDates(text: string): StayDates | null {
  const lines = text.split(/\r?\n/);
  const order = numericDateOrderFor(text);
  const paired = pairedLabelledDates(lines, order);
  const checkIn = paired ? paired[0] : labelledDate(lines, CHECK_IN_LABEL, order);
  const checkOut = paired ? paired[1] : labelledDate(lines, CHECK_OUT_LABEL, order);
  if (!checkIn || !checkOut) return null;

  let yearIn = checkIn.year;
  let yearOut = checkOut.year;
  let borrowed = false;
  if (yearIn === null && yearOut === null) {
    const years = explicitYears(text);
    if (years.length !== 1) return null;
    yearIn = years[0];
    yearOut = years[0];
    borrowed = true;
  } else if (yearIn === null) {
    yearIn = yearOut;
    borrowed = true;
  } else if (yearOut === null) {
    yearOut = yearIn;
    borrowed = true;
  }
  if (yearIn === null || yearOut === null) return null;

  // A borrowed year cannot cross a year boundary; that would be
  // inference. The one exception is a stay whose other date prints
  // its year: a yearless Dec 31 beside a printed Jan 1, 2027 can only
  // be Dec 31, 2026, the single reading under which the stay exists.
  // The yearless side takes the year that puts it on its own side of
  // the boundary. A same month reversal is not a boundary crossing
  // and stays a miss, as does a crossing where both years were
  // borrowed from elsewhere in the text.
  if (borrowed && checkOut.month < checkIn.month) {
    const oneSideYearless = (checkIn.year === null) !== (checkOut.year === null);
    if (!oneSideYearless) return null;
    if (checkIn.year === null) yearIn = (yearIn as number) - 1;
    else yearOut = (yearOut as number) + 1;
  } else if (
    borrowed &&
    checkOut.month === checkIn.month &&
    checkOut.day <= checkIn.day
  ) {
    return null;
  }
  if (!validCalendarDate(yearIn, checkIn.month, checkIn.day)) return null;
  if (!validCalendarDate(yearOut, checkOut.month, checkOut.day)) return null;

  const checkInDate = isoFromParts(yearIn, checkIn.month, checkIn.day);
  const checkOutDate = isoFromParts(yearOut, checkOut.month, checkOut.day);
  const nights = daysBetween(checkInDate, checkOutDate);
  if (!Number.isInteger(nights) || nights < 1 || nights > 365) return null;

  // fix/stated-nights-contradiction (GPT 14): the lookbehind now
  // also excludes a dot so "1.5 nights" cannot contribute 5, and
  // every distinct stated count must equal the computed nights.
  const stated = Array.from(text.matchAll(/(?<![\d.])(\d{1,3})\s+nights?\b/gi)).map((m) => parseInt(m[1], 10));
  if (stated.length > 0 && !stated.every((n) => n === nights)) return null;

  return { checkInDate, checkOutDate, nights };
}

function cleanStayName(raw: string): string | null {
  // A trailing parenthetical is a descriptor, not part of the
  // name ("Besqala Yurt Camp (Former Shoreline, Western Basin)").
  const name = raw
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\s*\([^)]*\)\s*$/, '')
    .replace(/[\s.!,;:]+$/, '');
  if (name.length < 3 || name.length > 120) return null;
  if (/@|https?:\/\/|www\./i.test(name)) return null;
  if (/^[\d\s.,:/-]+$/.test(name)) return null;
  if (CHECK_IN_LABEL.test(name) || CHECK_OUT_LABEL.test(name)) return null;
  if (findStayDateTokens(name).length > 0) return null;
  if (/(confirmation|booking reference|booking number|reservation|itinerary number|receipt|invoice|total|paid|\bpin\b)/i.test(name)) {
    return null;
  }
  return name;
}

// ----- Airbnb ---------------------------------------------------------------

const AIRBNB_NOISE_LINE =
  /^(?:your (?:reservation|booking|trip|stay)\b|you(?:'|’)?re going\b|you are going\b|reservation (?:is )?confirmed\b|booking confirmed\b|airbnb\b|itinerary\b|receipt\b|get ready\b|confirmation code\b|hosted by\b|check[\s-]?(?:in|out)\b|guests?\b)/i;

// Confirmation code exactly as printed after its label (same or next line):
// 8 to 12 upper case letters and digits with at least one letter.
function airbnbConfirmationCode(text: string): string {
  const label = /confirmation code/i.exec(text);
  if (!label) return '';
  const after = text.slice(label.index + label[0].length);
  const m = after.match(/^[\s:#]*([A-Z0-9]{8,12})(?![A-Za-z0-9])/);
  return m && /[A-Z]/.test(m[1]) ? m[1] : '';
}

// Listing name from a "Listing:" style label, or else the nearest non-empty
// line above the "... hosted by ..." line. If that nearest line is not a
// plausible name, the shape misses rather than searching further up.
function airbnbListing(lines: string[]): { name: string; roomType: string } | null {
  for (const line of lines) {
    const m = line.match(/^\s*(?:listing|property|accommodation)\s*[:\-–]\s*(.+)$/i);
    if (m) {
      const name = cleanStayName(m[1]);
      if (name) return { name, roomType: '' };
    }
  }

  for (let i = 0; i < lines.length; i++) {
    const hosted = lines[i].match(/^(.*?)\bhosted by\b/i);
    if (!hosted) continue;
    const prefix = hosted[1].replace(/[\s,·•\-–—]+$/, '').trim();
    const roomType = prefix.length > 0 && prefix.length < 90 ? prefix : '';
    for (let j = i - 1; j >= 0; j--) {
      const candidate = lines[j].trim();
      if (candidate === '') continue;
      if (AIRBNB_NOISE_LINE.test(candidate)) return null;
      const name = cleanStayName(candidate);
      return name ? { name, roomType } : null;
    }
    return null;
  }
  return null;
}

export function parseAirbnbStay(text: string): ParsedStay | null {
  if (!/\bairbnb\b/i.test(text) || /booking\.com/i.test(text)) return null;
  const lines = text.split(/\r?\n/);
  const listing = airbnbListing(lines);
  if (!listing) return null;
  const dates = labelledStayDates(text);
  if (!dates) return null;
  return withStayExtras(
    {
      kind: 'hotel',
      propertyName: listing.name,
      provider: 'Airbnb',
      checkInDate: dates.checkInDate,
      checkOutDate: dates.checkOutDate,
      nights: dates.nights,
      reference: airbnbConfirmationCode(text),
      roomType: listing.roomType,
    },
    text,
  );
}

// ----- Booking.com ----------------------------------------------------------

// Booking or confirmation number as printed after its label, dots removed,
// 8 to 12 digits. Required: without it the text is not treated as a
// Booking.com confirmation. The PIN label is never matched.
function bookingComNumber(text: string): string | null {
  for (const label of text.matchAll(/\b(?:booking|confirmation)\s+(?:number|no\.?)/gi)) {
    const after = text.slice((label.index ?? 0) + label[0].length);
    const m = after.match(/^[\s:#]*(\d[\d.]*\d)(?!\d)/);
    if (!m) continue;
    const digits = m[1].replace(/\./g, '');
    if (/^\d{8,12}$/.test(digits)) return digits;
  }
  return null;
}

function bookingComPropertyName(lines: string[]): string | null {
  for (const line of lines) {
    const m = line.match(/^\s*(?:property(?: name)?|hotel|accommodation)\s*[:\-–]\s*(.+)$/i);
    if (m) {
      const name = cleanStayName(m[1]);
      if (name) return name;
    }
  }
  for (const line of lines) {
    const m =
      line.match(/^\s*(.+?)\s+is expecting you\b/i) ??
      line.match(/\byour (?:booking|reservation|stay) at (.+?) (?:is|has been) confirmed\b/i);
    if (m) {
      const name = cleanStayName(m[1]);
      if (name) return name;
    }
  }
  // The common paste layout carries the property as a bare line of its
  // own above the check in line ("Casa Alfama Suites" over "Check-in:
  // ..."), with no label at all. The shape's anchor is already strict
  // (Booking.com plus a printed booking number), so the nearest
  // plausible line above the check in label is the property; if that
  // line is not a plausible name the shape misses rather than
  // searching further up. The legacy stay rules read the same layout
  // this way; without this fallback they matched first on such pastes
  // and their reference extractor dropped the booking number (thin
  // input audit, Nov 29, 2026).
  const checkInIdx = lines.findIndex((l) => CHECK_IN_LABEL.test(l));
  if (checkInIdx > 0) {
    for (let i = checkInIdx - 1; i >= 0; i--) {
      const candidate = lines[i].trim();
      if (candidate === '') continue;
      if (/^booking\.com\b/i.test(candidate)) continue;
      return cleanStayName(candidate);
    }
  }
  return null;
}

function bookingComRoomType(lines: string[]): string {
  for (const line of lines) {
    const m = line.match(/^\s*(?:room type|room|unit type|unit)\s*[:\-–]\s*(.+)$/i);
    if (m) {
      const value = m[1].trim();
      if (value.length > 0 && value.length < 90) return value;
    }
  }
  return '';
}

export function parseBookingComStay(text: string): ParsedStay | null {
  if (!/booking\.com/i.test(text) || /\bairbnb\b/i.test(text)) return null;
  const reference = bookingComNumber(text);
  if (!reference) return null;
  const lines = text.split(/\r?\n/);
  const propertyName = bookingComPropertyName(lines);
  if (!propertyName) return null;
  const dates = labelledStayDates(text);
  if (!dates) return null;
  return withStayExtras(
    {
      kind: 'hotel',
      propertyName,
      provider: 'Booking.com',
      checkInDate: dates.checkInDate,
      checkOutDate: dates.checkOutDate,
      nights: dates.nights,
      reference,
      roomType: bookingComRoomType(lines),
    },
    text,
  );
}
// ---------------------------------------------------------------------------
// Extension: train bookings.
//
// ParsedTrain is not added to ParsedBooking (see notes). A train is returned
// only when all of these are printed:
//   - a train anchor (a known operator, or the word train / rail / railway),
//   - exactly one departure line and one arrival line, each with one time,
//   - a departure station and an arrival station (on those lines, or on
//     single "From:" / "To:" lines),
//   - a travel date whose year is printed, or is the only year printed.
// A missing or ambiguous value is a miss. Text that mentions a flight,
// airport, or airline is never read as a train.
// ---------------------------------------------------------------------------

export interface ParsedTrain {
  kind: 'train';
  operator: string;
  trainNumber: string;
  fromStation: string;
  toStation: string;
  dateIso: string;
  departMin: number;
  arriveMin: number;
  arriveDateIso: string;
  coach: string;
  seat: string;
  reference: string;
  // Never set by the train rules today; carried so the shared
  // booking plumbing (apply, reimport diff) reads one shape.
  totalPaidAmount?: number;
  totalPaidCurrency?: string;
  // The booking block's Notes text (AI import blocks only, as on
  // ParsedFlight). Absent for real confirmations.
  notes?: string;
}

// Checked in list order. Carriers come before resellers.
const TRAIN_OPERATORS: [RegExp, string][] = [
  [/\bamtrak\b/i, 'Amtrak'],
  [/\beurostar\b/i, 'Eurostar'],
  [/\bbrightline\b/i, 'Brightline'],
  [/\bvia rail\b/i, 'VIA Rail'],
  [/\btrenitalia\b/i, 'Trenitalia'],
  [/\bitalo\b/i, 'Italo'],
  [/\brenfe\b/i, 'Renfe'],
  [/\bsncf\b/i, 'SNCF'],
  [/\bdeutsche bahn\b/i, 'Deutsche Bahn'],
  [/(?:^|[^A-Za-z])(?:ÖBB|OEBB)(?![A-Za-z])/i, 'ÖBB'],
  [/\bsbb\b/i, 'SBB'],
  [/\bavanti west coast\b/i, 'Avanti West Coast'],
  [/\blner\b/i, 'LNER'],
  [/\bgwr\b/i, 'GWR'],
  [/\birctc\b|\bindian railways\b/i, 'Indian Railways'],
  [/\btrainline\b/i, 'Trainline'],
];

// Bilingual confirmations print the local language label first
// ("Жөнелту / Departure: BEYNEU ...", defect R2-7, round 2, Nov
// 30, 2026): an optional prefix segment ending in a slash or pipe
// may precede the English label. The prefix may not contain a
// colon, so a labeled field of another kind never qualifies.
const DEPART_LINE =
  /^\s*(?:[^:|\/]{1,40}[|/]\s*)?(?:depart(?:s|ure|ing)?|dep\.)(?![a-z])(?:\s+(?:from|station|time))?\s*[:\-–]?\s*(.*)$/i;
const ARRIVE_LINE =
  /^\s*(?:[^:|\/]{1,40}[|/]\s*)?(?:arriv(?:e|es|al|ing)|arr\.)(?![a-z])(?:\s+(?:at|in|station|time))?\s*[:\-–]?\s*(.*)$/i;
const FROM_LINE = /^\s*(?:from|origin|departure station|boarding station)\s*:\s*(.+)$/i;
const TO_LINE = /^\s*(?:to|destination|arrival station)\s*:\s*(.+)$/i;
const TRAVEL_DATE_LINE =
  /^\s*(?:(?:travel|journey|departure)\s+)?date(?:\s+of\s+(?:journey|travel))?\s*[:\-–]?\s*(.*)$/i;
const TIME_TEXT_RE = /\b\d{1,2}:\d{2}(?:\s*[AP]M\b)?/gi;

interface TrainLeg {
  station: string;
  minutes: number;
  date: StayDateToken | null;
}

function cleanStation(raw: string): string | null {
  // Residue the bilingual lines carry (defect R2-10, round 2, Nov
  // 30, 2026): a printed zone offset "(UTC+5)" and a parenthesized
  // local script rendering of the same name ("(БЕЙНЕУ)") are not
  // part of the station's name. A parenthesized segment with no
  // Latin letters is the same name in another script and drops;
  // one with Latin letters may be a real qualifier and stays.
  let s = raw
    .replace(/\((?:UTC|GMT)[^()]*\)/gi, ' ')
    .replace(/\([^()]*\)/g, (m) => (/[A-Za-zÀ-ÿ]/.test(m) ? m : ' '))
    .replace(/\s+/g, ' ')
    .trim();
  s = s.replace(/^[\s,|·•:–—-]*(?:(?:at|from|on)\s+)?/i, '');
  for (let i = 0; i < 3; i++) {
    const next = s.replace(/(?:\s+(?:at|on))?[\s.,|·•:–—-]*$/i, '').trim();
    if (next === s) break;
    s = next;
  }
  if (s.length < 2 || s.length > 80) return null;
  if (!/[A-Za-z]/.test(s) || /@|https?:\/\/|www\./i.test(s)) return null;
  return s;
}

// The single labelled line that carries a time. Zero or several is a miss.
function trainLeg(lines: string[], label: RegExp): TrainLeg | null {
  const hits: string[] = [];
  for (const line of lines) {
    const m = line.match(label);
    if (m && findTimes(m[1]).length > 0) hits.push(m[1]);
  }
  if (hits.length !== 1) return null;
  const rest = hits[0];
  const times = findTimes(rest);
  if (times.length !== 1) return null;
  const dates = findStayDateTokens(rest);
  if (dates.length > 1) return null;
  let station = rest;
  if (dates.length === 1) station = rest.slice(0, dates[0].start) + ' ' + rest.slice(dates[0].end);
  station = station.replace(TIME_TEXT_RE, ' ').replace(/\bplatform\s*[A-Za-z0-9]+/gi, ' ');
  return { station: cleanStation(station) ?? '', minutes: times[0], date: dates[0] ?? null };
}

function singleLabelled(lines: string[], label: RegExp): string | null {
  const hits = lines.map((l) => l.match(label)).filter((m): m is RegExpMatchArray => m !== null);
  return hits.length === 1 ? cleanStation(hits[0][1]) : null;
}

function travelDateToken(lines: string[]): StayDateToken | null {
  const found: StayDateToken[] = [];
  for (const line of lines) {
    const m = line.match(TRAVEL_DATE_LINE);
    if (m) found.push(...findStayDateTokens(m[1]));
  }
  return found.length === 1 ? found[0] : null;
}

function trainDateIso(token: StayDateToken, text: string): string | null {
  let year = token.year;
  if (year === null) {
    const years = explicitYears(text);
    if (years.length !== 1) return null;
    year = years[0];
  }
  return validCalendarDate(year, token.month, token.day) ? isoFromParts(year, token.month, token.day) : null;
}

// Optional field: kept only when exactly one distinct value is printed.
function singleValue(text: string, re: RegExp): string {
  const values = new Set(Array.from(text.matchAll(re)).map((m) => m[1].toUpperCase()));
  return values.size === 1 ? Array.from(values)[0] : '';
}

// A train's reference: an e-ticket number when the text prints
// one ("E-TICKET № 77401928374610", defect R2-11, round 2, Nov 30,
// 2026). The e-ticket label is deliberately NOT in the global
// reference list: flight confirmations print e-ticket numbers too,
// ahead of their PNR, and the global first match must stay the
// PNR. Inside a train reading, the e-ticket number is the
// traveler's reference for the leg.
function trainReference(text: string): string {
  const e = text.match(/\be-?ticket\s*(?:№|no\.?|number|#)?\s*:?\s*(\d{8,})/i);
  if (e) return e[1];
  return extractReference(text) ?? '';
}

// Free flow rail bookings print no Departure/Arrival labels: one line names
// the two stations ("London St Pancras to Paris Gare du Nord", "ICE 1234
// Berlin Hbf → München Hbf") and one line carries the date and a time range
// or a departure and arrival pair. Read only when exactly one station line and
// exactly one such time line exist, so a miss is preferred to a guess.
const STATION_PAIR_RE =
  /^\s*(?:[A-Z]{1,4}\s?\d{1,5}\s+)?([^\d:→>]{3,60}?)\s+(?:to|→|->|–|nach|naar|à|a)\s+([^\d:→>]{3,60}?)\s*$/i;
const RAIL_WORD_RE =
  /\btrains?\b|\brail(?:ways?)?\b|\btrein\b|\bzug\b|\bbahn\b|\bfahrkarte\b|\bICE\s?\d|\bTGV\b|\bcoach\s+\d+\s+seat\b|\bwagen\s+\d+\s+platz\b|\b(?:Hbf|Centraal|Gare)\b/i;

function parseTrainFreeFlow(text: string, lines: string[], operator: string): ParsedTrain | null {
  if (!operator && !RAIL_WORD_RE.test(text)) return null;
  const pairs = lines.map((l) => l.match(STATION_PAIR_RE)).filter((m): m is RegExpMatchArray => m !== null);
  if (pairs.length !== 1) return null;
  const fromStation = cleanStation(pairs[0][1]);
  const toStation = cleanStation(pairs[0][2]);
  if (!fromStation || !toStation || fromStation.toLowerCase() === toStation.toLowerCase()) return null;
  const timeLines = lines.filter((l) => findTimes(l).length === 2 && findStayDateTokens(l).length === 1);
  if (timeLines.length !== 1) return null;
  const [dep, arr] = findTimes(timeLines[0]);
  const token = findStayDateTokens(timeLines[0])[0];
  const dateIso = trainDateIso(token, text);
  if (!dateIso) return null;
  const arriveDateIso = arr < dep ? addDays(dateIso, 1) : dateIso;
  return {
    kind: 'train',
    operator: operator || 'Train',
    trainNumber: '',
    fromStation,
    toStation,
    dateIso,
    departMin: dep,
    arriveMin: arr,
    arriveDateIso,
    coach: singleValue(text, /\b(?:coach|car(?:riage)?|wagen)\s*(?:no\.?|number)?\s*[:#]?\s*([A-Z]?\d{1,3}[A-Z]?)\b/gi),
    seat: singleValue(text, /\b(?:seats?|platz)\s*(?:no\.?|number)?\s*[:#]?\s*(\d{1,3}[A-Z]?)\b/gi),
    reference: trainReference(text),
  };
}

export function parseTrain(text: string): ParsedTrain | null {
  if (/\bflights?\b|\bairports?\b|\bairlines?\b/i.test(text)) return null;
  const operator = TRAIN_OPERATORS.find(([re]) => re.test(text))?.[1] ?? '';
  if (!operator && !RAIL_WORD_RE.test(text)) return null;

  const lines = text.split(/\r?\n/);
  const dep = trainLeg(lines, DEPART_LINE);
  const arr = trainLeg(lines, ARRIVE_LINE);
  if (!dep || !arr) return parseTrainFreeFlow(text, lines, operator);

  const fromStation = dep.station || singleLabelled(lines, FROM_LINE);
  const toStation = arr.station || singleLabelled(lines, TO_LINE);
  if (!fromStation || !toStation || fromStation.toLowerCase() === toStation.toLowerCase()) return null;

  const depToken = dep.date ?? travelDateToken(lines);
  if (!depToken) return null;
  const dateIso = trainDateIso(depToken, text);
  if (!dateIso) return null;

  let arriveDateIso: string;
  if (arr.date) {
    const parsed = trainDateIso(arr.date, text);
    if (!parsed) return null;
    arriveDateIso = parsed;
  } else {
    // Same rule as flights: an earlier clock time on the same date is the next day.
    arriveDateIso = arr.minutes < dep.minutes ? addDays(dateIso, 1) : dateIso;
  }
  const span = daysBetween(dateIso, arriveDateIso);
  if (span < 0 || span > 2) return null;
  if (span === 0 && arr.minutes < dep.minutes) return null;

  return {
    kind: 'train',
    operator: operator || 'Train',
    // The train number's suffix letter may be Cyrillic ("324Щ",
    // defect R2-10): the capture takes any one trailing letter.
    trainNumber: singleValue(text, /\btrain\s*(?:number|no\.?|#)?\s*[:#]?\s*(\d{1,5}\p{L}?)(?![:\d])/giu),
    fromStation,
    toStation,
    dateIso,
    departMin: dep.minutes,
    arriveMin: arr.minutes,
    arriveDateIso,
    coach: singleValue(text, /\b(?:coach|car(?:riage)?)\s*(?:no\.?|number)?\s*[:#]?\s*([A-Z]?\d{1,3}[A-Z]?)\b/gi),
    seat: singleValue(text, /\bseats?\s*(?:no\.?|number)?\s*[:#]?\s*(\d{1,3}[A-Z]?)\b/gi),
    reference: trainReference(text),
  };
}
// ---------------------------------------------------------------------------
// Extension: event tickets.
//
// ParsedEvent is not added to ParsedBooking (see notes). An event is returned
// only when all of these are printed:
//   - an event anchor (a known ticket seller, or "ticket" plus an event word),
//   - exactly one title, from a "Event:" style label or a fixed phrase,
//   - exactly one venue, from a "Venue:" / "Location:" / "Where:" label,
//   - exactly one event date, with its year printed on that date,
//   - exactly one start time, from a start label or the date and time line.
// A doors time is never used as the start. A range such as "7:00 - 10:00 PM",
// where only one side carries AM/PM, is ambiguous and a miss. Text that looks
// like a flight, a train, or a stay (check in and check out) is not read.
// ---------------------------------------------------------------------------

export interface ParsedEvent {
  kind: 'event';
  title: string;
  venue: string;
  provider: string;
  dateIso: string;
  startMin: number;
  endMin: number | null; // passes 1440 when the printed end is after midnight
  doorsMin: number | null;
  section: string;
  row: string;
  seat: string;
  reference: string;
  // Labeled venue address (see extractAddress). Absent when the text
  // prints none, or prints two different ones.
  address?: string;
  // Never set by the event rules today; carried so the shared
  // booking plumbing (apply, reimport diff) reads one shape.
  totalPaidAmount?: number;
  totalPaidCurrency?: string;
  // The booking block's Notes text (AI import blocks only, as on
  // ParsedFlight). Absent for real confirmations.
  notes?: string;
}

// Checked in list order.
const EVENT_PROVIDERS: [RegExp, string][] = [
  [/\bticketmaster\b/i, 'Ticketmaster'],
  [/\blive nation\b/i, 'Live Nation'],
  [/\bfront gate tickets\b/i, 'Front Gate Tickets'],
  [/\bticketweb\b/i, 'TicketWeb'],
  [/\beventbrite\b/i, 'Eventbrite'],
  [/\bseatgeek\b/i, 'SeatGeek'],
  [/\bstubhub\b/i, 'StubHub'],
  [/\baxs\b/i, 'AXS'],
  [/\bdice\.fm\b/i, 'DICE'],
  [/\bsee tickets\b/i, 'See Tickets'],
];

const EVENT_WHEN_LABELS = 'date and time|date & time|event date|date|when';
const EVENT_START_LABELS = 'start time|starts|start|show ?time|event starts|performance time|event time|time';
const EVENT_VENUE_LABELS = 'venue|location|where|place|meeting point|meeting address';
const EVENT_DOORS_LABELS = 'doors(?: open)?(?: at)?';
const EVENT_TITLE_LINE = /^\s*(?:event(?:\s+name)?|show|performance|concert|title)\s*:\s*(.+)$/i;
const EVENT_TITLE_PHRASES: RegExp[] = [
  /^\s*you(?:'|’)?re going to (.+?)[!.]?\s*$/i,
  /^\s*your tickets? for (.+?)(?: (?:are|is) (?:ready|confirmed))?[!.]?\s*$/i,
  /^\s*order confirmation for (.+?)[!.]?\s*$/i,
];
const EVENT_TIME_RANGE =
  /(\d{1,2}:\d{2})(\s*[AP]M)?\s*(?:-|–|—|to|until)\s*(\d{1,2}:\d{2})(\s*[AP]M)?/i;

// Values after "Label: value", or the next non-empty line under a bare label.
function labelledValues(lines: string[], labels: string): string[] {
  const re = new RegExp('^\\s*(?:' + labels + ')\\s*(?::\\s*(.*))?\\s*$', 'i');
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(re);
    if (!m) continue;
    const value = (m[1] ?? '').trim();
    if (value) {
      out.push(value);
      continue;
    }
    for (let j = i + 1; j < lines.length; j++) {
      if (lines[j].trim() !== '') {
        out.push(lines[j].trim());
        break;
      }
    }
  }
  return out;
}

function cleanEventText(raw: string): string | null {
  const s = raw.replace(/\s+/g, ' ').trim().replace(/[\s.!,;:|·•–—-]+$/, '');
  if (s.length < 2 || s.length > 120) return null;
  if (/@|https?:\/\/|www\./i.test(s)) return null;
  if (findTimes(s).length > 0 || findStayDateTokens(s).length > 0) return null;
  return s;
}

function single(values: (string | null)[]): string | null {
  const byKey = new Map<string, string>();
  for (const v of values) if (v) byKey.set(v.toLowerCase(), v);
  return byKey.size === 1 ? Array.from(byKey.values())[0] : null;
}

function readEventTimes(value: string): { start: number; end: number | null } | null {
  const times = findTimes(value);
  if (times.length === 1) return { start: times[0], end: null };
  if (times.length !== 2) return null;
  const range = value.match(EVENT_TIME_RANGE);
  if (!range || Boolean(range[2]) !== Boolean(range[4])) return null;
  return { start: times[0], end: times[1] };
}

// Optional code: kept only when exactly one distinct value is printed.
function printedCode(text: string, re: RegExp, needsDigit: boolean): string {
  const values = new Set(
    Array.from(text.matchAll(re))
      .map((m) => m[1].replace(/\s+/g, ''))
      .filter((v) => !needsDigit || /\d/.test(v)),
  );
  return values.size === 1 ? Array.from(values)[0] : '';
}

function eventReference(text: string): string {
  const m = text.match(/\border\s*(?:number|no\.?|#|id)\s*[:#]?\s*([A-Z0-9][A-Z0-9/-]{4,})/i);
  if (m && /\d/.test(m[1])) return m[1];
  // "Ticket ELW-080827-IR": the code printed directly after the
  // word Ticket, the form tour and activity confirmations use.
  const t = text.match(/\bticket\s+([A-Z0-9][A-Z0-9-]{4,})(?![A-Za-z0-9])/i);
  if (t && /\d/.test(t[1])) return t[1];
  return extractReference(text) ?? '';
}

export function parseEvent(text: string): ParsedEvent | null {
  if (/\bflights?\b|\bairports?\b|\bairlines?\b|\btrains?\b|\brail(?:ways?)?\b/i.test(text)) return null;
  if (CHECK_IN_LABEL.test(text) && CHECK_OUT_LABEL.test(text)) return null;
  const provider = EVENT_PROVIDERS.find(([re]) => re.test(text))?.[1] ?? '';
  const generic =
    /\btickets?\b/i.test(text) &&
    /\b(?:event|show|concert|performance|admission|gig|match|game)\b/i.test(text);
  if (!provider && !generic) return null;

  const lines = text.split(/\r?\n/);

  const titles: (string | null)[] = [];
  for (const line of lines) {
    const labelled = line.match(EVENT_TITLE_LINE);
    if (labelled) titles.push(cleanEventText(labelled[1]));
    for (const re of EVENT_TITLE_PHRASES) {
      const m = line.match(re);
      if (m) titles.push(cleanEventText(m[1]));
    }
  }
  if (titles.some((t) => t === null)) return null;
  const title = single(titles);
  if (!title) return null;

  const venues = labelledValues(lines, EVENT_VENUE_LABELS).map(cleanEventText);
  if (venues.some((v) => v === null)) return null;
  const venue = single(venues);
  if (!venue || /^(?:online(?: event)?|virtual|tba|tbd|to be announced)$/i.test(venue)) return null;

  const whenVals = labelledValues(lines, EVENT_WHEN_LABELS);
  const startVals = labelledValues(lines, EVENT_START_LABELS);

  // Date: every date on the date and start lines must carry a year and agree.
  const tokens = [...whenVals, ...startVals].flatMap((v) => findStayDateTokens(v));
  if (tokens.length === 0 || tokens.some((t) => t.year === null)) return null;
  const isos = new Set<string>();
  for (const t of tokens) {
    if (t.year === null || !validCalendarDate(t.year, t.month, t.day)) return null;
    isos.add(isoFromParts(t.year, t.month, t.day));
  }
  if (isos.size !== 1) return null;
  const dateIso = Array.from(isos)[0];

  // Start: a start label wins; otherwise the date and time line.
  const timed = (vals: string[]) => vals.filter((v) => findTimes(v).length > 0);
  let timeVals = timed(startVals).length > 0 ? timed(startVals) : timed(whenVals);
  if (timeVals.length === 0) {
    // Inline form: the times ride inside a running line rather than
    // under their own labels ("Meet 09:50 | Start 10:00 | Finish
    // approximately 14:00"). The words Start and Finish are the
    // labels wherever they sit on the line.
    const startInline = text.match(/\bstart\s*:?\s*(\d{1,2}:\d{2}(?:\s*[AP]M)?)/i);
    if (startInline) {
      const finishInline = text.match(
        /\bfinish\s+(?:approximately\s+)?:?\s*(\d{1,2}:\d{2}(?:\s*[AP]M)?)/i,
      );
      timeVals = [finishInline ? startInline[1] + ' - ' + finishInline[1] : startInline[1]];
    }
  }
  if (timeVals.length === 0) return null;
  const readings = timeVals.map(readEventTimes);
  if (readings.some((r) => r === null)) return null;
  const starts = new Set(readings.map((r) => r!.start));
  if (starts.size !== 1) return null;
  const startMin = Array.from(starts)[0];
  const ends = new Set(readings.map((r) => r!.end).filter((e): e is number => e !== null));
  let endMin: number | null = ends.size === 1 ? Array.from(ends)[0] : null;
  if (endMin !== null && endMin <= startMin) endMin += 1440;

  const doorTimes = labelledValues(lines, EVENT_DOORS_LABELS).flatMap((v) => findTimes(v));
  const doors = new Set(doorTimes);
  const doorsCandidate = doors.size === 1 ? Array.from(doors)[0] : null;
  const doorsMin = doorsCandidate !== null && doorsCandidate <= startMin ? doorsCandidate : null;

  const event: ParsedEvent = {
    kind: 'event',
    title,
    venue,
    provider: provider || 'Event',
    dateIso,
    startMin,
    endMin,
    doorsMin,
    section: printedCode(text, /\b(?:[Ss]ection|SECTION|[Ss]ec|SEC)\b\.?\s*:?\s*([A-Z0-9]{1,8})(?![A-Za-z0-9])/g, false),
    row: printedCode(text, /\b(?:[Rr]ow|ROW)\b\.?\s*:?\s*([A-Z0-9]{1,4})(?![A-Za-z0-9])/g, false),
    seat: printedCode(
      text,
      /\b(?:[Ss]eats?|SEATS?)\b\.?\s*:?\s*([A-Z0-9]{1,5}(?:\s*[-–]\s*[A-Z0-9]{1,5})?)(?![A-Za-z0-9])/g,
      true,
    ),
    reference: eventReference(text),
  };
  const address = extractAddress(text);
  if (address) event.address = address;
  return event;
}
// Free flow ticket confirmations: no labelled title or venue, just "Summer Concert at Royal Albert
// Hall", one dated line ("Fri 2 Jul 2027, doors 6:30 PM, show 7:30 PM") and a seat line. Strict
// anchors: the text must say tickets, exactly one "<title with an event word> at <Venue>" line must
// exist, there must be one dated line with a year and a show or start time. Anything else is a miss.
const FREE_EVENT_WORD = /\b(?:concert|show|festival|match|game|gig|play|musical|opera|ballet|recital|tour|performance|comedy)\b/i;

function parseEventFreeFlow(text: string): ParsedEvent | null {
  if (/\bflights?\b|\bairports?\b|\bairlines?\b|\btrains?\b|\brail(?:ways?)?\b/i.test(text)) return null;
  if (CHECK_IN_LABEL.test(text) && CHECK_OUT_LABEL.test(text)) return null;
  if (!/\btickets?\b/i.test(text)) return null;
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '');
  const heads: { title: string; venue: string }[] = [];
  for (const line of lines) {
    const m = line.match(/^([A-Z][^,:|]{2,70}?)\s+at\s+([A-Z][^,:|]{2,60})$/);
    if (!m || !FREE_EVENT_WORD.test(m[1])) continue;
    const title = cleanEventText(m[1]);
    const venue = cleanEventText(m[2]);
    if (title && venue) heads.push({ title, venue });
  }
  if (heads.length !== 1) return null;
  const dated = lines.filter((l) => findStayDateTokens(l).length > 0 && findTimes(l).length > 0);
  if (dated.length !== 1) return null;
  const tokens = findStayDateTokens(dated[0]);
  if (tokens.length !== 1 || tokens[0].year === null) return null;
  const t = tokens[0];
  if (!validCalendarDate(t.year!, t.month, t.day)) return null;
  const dateIso = isoFromParts(t.year!, t.month, t.day);
  const line = dated[0];
  const timeAfter = (re: RegExp): number | null => {
    const m = line.match(re);
    if (!m) return null;
    const found = findTimes(m[1]);
    return found.length === 1 ? found[0] : null;
  };
  const doorsMin = timeAfter(/\bdoors?\s*(?:open)?\s*:?\s*(\d{1,2}(?::\d{2})?\s*(?:[AP]M)?)/i);
  const startMin = timeAfter(/\b(?:show|start|starts|curtain|begins?)\s*:?\s*(\d{1,2}(?::\d{2})?\s*(?:[AP]M)?)/i) ?? (doorsMin === null && findTimes(line).length === 1 ? findTimes(line)[0] : null);
  if (startMin === null) return null;
  const event: ParsedEvent = {
    kind: 'event',
    title: heads[0].title,
    venue: heads[0].venue,
    provider: 'Event',
    dateIso,
    startMin,
    endMin: null,
    doorsMin: doorsMin !== null && doorsMin <= startMin ? doorsMin : null,
    section: printedCode(text, /\b(?:[Ss]ection|SECTION|[Ss]ec|SEC)\b\.?\s*:?\s*([A-Z0-9]{1,8})(?![A-Za-z0-9])/g, false),
    row: printedCode(text, /\b(?:[Rr]ow|ROW)\b\.?\s*:?\s*([A-Z0-9]{1,4})(?![A-Za-z0-9])/g, false),
    seat: printedCode(
      text,
      /\b(?:[Ss]eats?|SEATS?)\b\.?\s*:?\s*([A-Z0-9]{1,5}(?:\s*[-–]\s*[A-Z0-9]{1,5})?)(?![A-Za-z0-9])/g,
      true,
    ),
    reference: eventReference(text),
  };
  return event;
}

// ---------------------------------------------------------------------------
// Extension: ground transport and vehicle hire (defect D7, Nov 30,
// 2026), multi leg rail vouchers (defect D9), and guided activities
// (defect D8).
//
// ParsedTransport covers the journeys that are neither flights nor
// classic single trains: ferries, coaches, taxi and transfer legs,
// and hires (a hire is one booking whose start is the collection
// and whose end is the return, at the same place). Each sub parser
// below has its own strict anchor, in the discipline of the rest of
// this file: a labeled field AND its value, and a miss rather than
// a guess when either is absent.
// ---------------------------------------------------------------------------

export interface ParsedTransport {
  kind: 'transport';
  mode: 'ferry' | 'coach' | 'taxi' | 'transfer' | 'hire' | 'air';
  provider: string;
  serviceNumber: string;
  // The thing hired, for hires ("Compact AWD"); '' otherwise.
  label: string;
  fromName: string;
  toName: string;
  dateIso: string;
  departMin: number;
  arriveMin: number | null; // null when the text prints no arrival time
  arriveDateIso: string;
  reference: string;
  departureUtc: string | null;
  arrivalUtc: string | null;
  // Never set by the transport rules today; carried so the shared
  // booking plumbing (apply, reimport diff) reads one shape.
  totalPaidAmount?: number;
  totalPaidCurrency?: string;
  // The booking block's Notes text (AI import blocks only, as on
  // ParsedFlight). Absent for real confirmations.
  notes?: string;
}

function firstTextLine(text: string): string {
  for (const line of text.split(/\r?\n/)) {
    if (line.trim() !== '') return line.trim();
  }
  return '';
}

// A transport endpoint's UTC instant through the catalog city zone
// of the printed place name, when the name is a catalog city (or a
// CITY_ZONES ground transport entry). Null when it is not: a wrong
// instant is worse than none.
function transportInstantUtc(
  placeName: string,
  dateIso: string,
  minutes: number,
): string | null {
  const city = catalogCityFor(placeName) ?? placeName;
  const direct = localToUtcForCity(city, dateIso, minutes);
  if (direct) return direct;
  // A harbour or station name carries its town as a prefix
  // ("Mykines Havn"): fall back to progressively shorter prefixes
  // until one is a known city. A prefix that is not a known city
  // exactly never resolves, so this cannot invent an instant.
  const words = city.split(/\s+/);
  for (let n = words.length - 1; n >= 1; n--) {
    const prefix = words.slice(0, n).join(' ');
    const utc = localToUtcForCity(prefix, dateIso, minutes);
    if (utc) return utc;
    // A place printed with its region ("Narsarsuaq, Greenland")
    // leaves the comma on the town's own prefix; a trailing comma
    // or full stop is punctuation, never part of a city name.
    const bare = prefix.replace(/[,\s.]+$/, '');
    if (bare !== prefix && bare !== '') {
      const bareUtc = localToUtcForCity(bare, dateIso, minutes);
      if (bareUtc) return bareUtc;
    }
  }
  return null;
}

function transportLegDate(
  fromName: string,
  toName: string,
  dateIso: string,
  departMin: number,
  arriveMin: number,
): string {
  // The flight rule, reused: the arrival date is the offset in
  // -1..+2 days whose instants give a plausible leg duration, when
  // both endpoints resolve to zones; else the clock heuristic.
  const dep = transportInstantUtc(fromName, dateIso, departMin);
  if (dep) {
    const depMs = Date.parse(dep);
    const fits = [-1, 0, 1, 2]
      .map((d) => addDays(dateIso, d))
      .filter((iso) => {
        const arr = transportInstantUtc(toName, iso, arriveMin);
        if (!arr) return false;
        const mins = (Date.parse(arr) - depMs) / 60000;
        return mins > 0 && mins <= MAX_FLIGHT_MIN;
      });
    if (fits.length === 1) return fits[0];
  }
  return arriveMin < departMin ? addDays(dateIso, 1) : dateIso;
}

// ----- Ferries ------------------------------------------------------

// A ferry printed as one block with no OUTWARD or RETURN section
// headers and no arrival time (defect R2-8, round 2, Nov 30,
// 2026): a local language block ("Ferja (Ferry) - M/F Jósup") with
// a Rutan route line, a Dato date, and a Fráferð departure time.
// The shape reads only its own block, from the ferry header line
// down, takes its reference from that block when one is printed
// there, and leaves the arrival null when none is printed: a
// missing arrival is honest, an invented one is not.
function parseFerrySingleLeg(text: string, reference: string): ParsedTransport[] {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => /\bferja\b|\bferry\b/i.test(l));
  if (start < 0) return [];
  const section = lines.slice(start).join('\n');
  // The route may also print as a markdown table cell
  // (`| **Route** | A → B |`): label optionally bold, separator
  // `|` or `:` (table paste Fix C, Dec 3, 2026).
  const route = section.match(
    /^\s*\|?\s*\*{0,2}\s*(?:rutan|route)\s*\*{0,2}\s*(?:\||:)\s*(.+?)\s*(?:→|->)\s*(.+?)\s*\|?\s*$/im,
  );
  if (!route) return [];
  const dates = findDates(section, numericDateOrderFor(text));
  if (dates.length === 0) return [];
  // Departure may likewise print as a table cell, whose value can
  // carry its date before the time (`20 Mar 2026, 22:00`); the
  // date itself is read by findDates above, so the cell reader
  // skips everything in the cell up to its first time.
  const dep =
    section.match(/(?:fráferð|departure|departs|depart)\s*:\s*(\d{1,2}:\d{2})/i) ??
    section.match(
      /\|\s*\*{0,2}\s*(?:fráferð|departure|departs|depart)\s*\*{0,2}\s*\|\s*[^|\n]*?(\d{1,2}:\d{2})/i,
    );
  if (!dep) return [];
  const departMin = labelToMinutes(dep[1]);
  if (departMin === null) return [];
  const arr =
    section.match(/(?:koma|arrival|arrives)\s*:\s*(\d{1,2}:\d{2})/i) ??
    section.match(
      /\|\s*\*{0,2}\s*(?:koma|arrival|arrives|arrive)\s*\*{0,2}\s*\|\s*[^|\n]*?(\d{1,2}:\d{2})/i,
    );
  const arriveMin = arr ? labelToMinutes(arr[1]) : null;
  // A table route cell may qualify an endpoint with its pier in
  // parentheses (`Ísafjörður (Sundahöfn Pier)`); the pier is not
  // part of the place name the leg stores or resolves a zone by.
  const fromName = route[1].trim().replace(/\s*\([^)]*\)\s*$/, '');
  const toName = route[2].trim().replace(/\s*\([^)]*\)\s*$/, '').replace(/[.\s]+$/, '');
  const dateIso = dates[0];
  const vessel = lines[start].match(/M\/F\s+\S+/);
  // The arrival instant is converted from the arrival date the leg
  // stores, never from the departure date: an overnight sailing's
  // 00:30 belongs to the day it arrives on.
  const arriveDateIso =
    arriveMin === null
      ? dateIso
      : transportLegDate(fromName, toName, dateIso, departMin, arriveMin);
  return [
    {
      kind: 'transport',
      mode: 'ferry',
      provider: vessel ? vessel[0] : lines[start].trim(),
      serviceNumber: '',
      label: '',
      fromName,
      toName,
      dateIso,
      departMin,
      arriveMin,
      arriveDateIso,
      reference: extractReference(section) ?? reference,
      departureUtc: transportInstantUtc(fromName, dateIso, departMin),
      arrivalUtc:
        arriveMin === null ? null : transportInstantUtc(toName, arriveDateIso, arriveMin),
    },
  ];
}

// A ferry route name as printed may carry its label ("Leið:")
// and a parenthesized region ("Gamlarætt (Streymoy)"): the name
// is the place itself (round 3, Nov 30, 2026).
function cleanFerryPlace(raw: string): string {
  return raw
    .replace(/^(?:leið|route|rutan)\s*:\s*/i, '')
    .replace(/\s*\([^)]*\)\s*$/, '')
    .trim();
}

// Ferry sailing coupons (round 3, Nov 30, 2026): a Greenland
// coastal passage sells each crossing as a numbered coupon with
// its own date line, route line, and labeled Departure and
// Arrival lines, and prints the check in open and close times
// beside them as a trap for a first two times reader. The labeled
// times are the sailing times; the coupon header is the section
// boundary. A coupon whose own section is marked void is not a
// sailing (the paste level blanking already removes the dead
// revision note that travels with these).
function parseFerryCoupons(text: string, reference: string): ParsedTransport[] {
  if (!/\bferry\b|\bferja\b/i.test(text)) return [];
  const lines = text.split(/\r?\n/);
  const headers: number[] = [];
  lines.forEach((line, i) => {
    if (/^\s*coupon\s+\d+\b/i.test(line)) headers.push(i);
  });
  if (headers.length === 0) return [];
  const legs: ParsedTransport[] = [];
  for (let s = 0; s < headers.length; s++) {
    const from = headers[s];
    const to = s + 1 < headers.length ? headers[s + 1] : lines.length;
    const section = lines.slice(from, to).join('\n');
    if (/\bvoid\b/i.test(section)) continue;
    const dates = findDates(section, numericDateOrderFor(text));
    const route = section.match(/^\s*(.+?)\s*(?:→|->)\s*(.+?)\s*$/m);
    const dep = section.match(/(?:departure|departs|depart)\s*:\s*(\d{1,2}:\d{2})/i);
    const arr = section.match(/(?:arrival|arrives)\s*:\s*(\d{1,2}:\d{2})/i);
    if (dates.length === 0 || !route || !dep || !arr) continue;
    const departMin = labelToMinutes(dep[1]);
    const arriveMin = labelToMinutes(arr[1]);
    if (departMin === null || arriveMin === null) continue;
    const dateIso = dates[0];
    const fromName = displayNameCase(route[1].trim());
    const toName = displayNameCase(route[2].trim());
    const vessel = section.match(/\bM\/V\s+[A-Za-zÀ-ÿ ]+/);
    const arriveDateIso = transportLegDate(fromName, toName, dateIso, departMin, arriveMin);
    legs.push({
      kind: 'transport',
      mode: 'ferry',
      provider: vessel ? vessel[0].trim() : firstTextLine(text),
      serviceNumber: '',
      label: '',
      fromName,
      toName,
      dateIso,
      departMin,
      arriveMin,
      arriveDateIso,
      reference,
      departureUtc: transportInstantUtc(fromName, dateIso, departMin),
      arrivalUtc: transportInstantUtc(toName, arriveDateIso, arriveMin),
    });
  }
  return legs;
}

// Returns true when the text carries coupon headers ("Coupon 1",
// "Coupon 2", ...), indicating a coupon shaped document that
// parseFerryCoupons should claim before parseFerrySingleLeg.
function hasCouponHeaders(text: string): boolean {
  const lines = text.split(/\r?\n/);
  return lines.some((line) => /^\s*coupon\s+\d+\b/i.test(line));
}

function parseFerryLegs(text: string, reference: string): ParsedTransport[] {
  if (!/\bferr(?:y|ies)\b|\bferja\b/i.test(text)) return [];
  const lines = text.split(/\r?\n/);
  const headers: number[] = [];
  lines.forEach((line, i) => {
    // Section headers print in English (OUTWARD, RETURN) and in
    // the operator's own language, alone or prefixed before a
    // slash ("ÚTFERÐ / OUTBOUND", "HEIMFERÐ / RETURN"), often
    // inside a ruled frame (round 3, Nov 30, 2026).
    if (
      /^\s*[─—\-=*_ ]*(?:ÚTFERÐ|HEIMFERÐ|OUTWARD|OUTBOUND|RETURN|INBOUND)\b/.test(line) ||
      /^\s*[─—\-=*_ ]*(?:[A-ZÀ-Þ][A-ZÀ-Þ ]*\/\s*)?(?:OUTWARD|OUTBOUND|RETURN|INBOUND)\b/.test(line)
    ) {
      headers.push(i);
    }
  });
  if (headers.length === 0) {
    // fix/ferry-coupon-precedence: when coupon headers are present,
    // parseFerryCoupons claims the document first; parseFerrySingleLeg
    // runs only when no coupon headers exist, so a coupon document can
    // never collapse to its first section.
    if (hasCouponHeaders(text)) {
      const coupons = parseFerryCoupons(text, reference);
      return coupons.length > 0 ? coupons : parseFerrySingleLeg(text, reference);
    }
    const single = parseFerrySingleLeg(text, reference);
    return single.length > 0 ? single : parseFerryCoupons(text, reference);
  }
  const provider = firstTextLine(text);
  const legs: ParsedTransport[] = [];
  for (let s = 0; s < headers.length; s++) {
    const from = headers[s];
    const to = s + 1 < headers.length ? headers[s + 1] : lines.length;
    const sectionLines = lines.slice(from, to);
    const section = sectionLines.join('\n');
    const service = section.match(/\b([A-Z]{2}\d{3})\b/)?.[1] ?? '';
    const dates = findDates(section, numericDateOrderFor(text));
    if (dates.length === 0) continue;
    const dateIso = dates[0];
    const route = section.match(/^\s*(.+?)\s*(?:→|->)\s*(.+?)\s*$/m);
    if (!route) continue;
    // A multi stop section (round 3, Nov 30, 2026): the route
    // line names three or more stops and the times print per stop
    // ("Skúvoy avf. 16.40", "Ank. Gamlarætt 17.55"). One leg per
    // consecutive pair; an intermediate stop's arrival is its own
    // printed departure, the only end time the text states for
    // that call.
    const stops = route[0]
      .split(/\s*(?:→|->)\s*/)
      .map((p) => cleanFerryPlace(p.replace(/^\s*(?:leið|route|rutan)\s*:\s*/i, '')))
      .filter((p) => p !== '');
    if (stops.length >= 3) {
      const stopTimes = new Map<string, number>();
      let finalArrival: { name: string; minutes: number } | null = null;
      for (const l of sectionLines) {
        const depM = l.match(/^\s*(.+?)\s+avf\.\s*(.+)$/i);
        if (depM) {
          const ts = findTimes(depM[2]);
          if (ts.length > 0) {
            stopTimes.set(
              cleanFerryPlace(
                depM[1].replace(/^(?:kl\.?\s*\/\s*time|kl\.|time)\s*[:.]?\s*/i, ''),
              ),
              ts[0],
            );
          }
          continue;
        }
        const arrM = l.match(/^\s*(?:ank\.|arrival)\s+(.+?)\s+(.+)$/i);
        if (arrM) {
          const ts = findTimes(arrM[2]);
          if (ts.length > 0) finalArrival = { name: cleanFerryPlace(arrM[1]), minutes: ts[0] };
        }
      }
      let emitted = 0;
      for (let k = 0; k + 1 < stops.length; k++) {
        const departMin = stopTimes.get(stops[k]);
        if (departMin === undefined) continue;
        const arriveMin =
          k + 2 < stops.length
            ? stopTimes.get(stops[k + 1])
            : finalArrival && finalArrival.name === stops[k + 1]
              ? finalArrival.minutes
              : undefined;
        if (arriveMin === undefined) continue;
        const legArriveDateIso = transportLegDate(
          stops[k],
          stops[k + 1],
          dateIso,
          departMin,
          arriveMin,
        );
        legs.push({
          kind: 'transport',
          mode: 'ferry',
          provider,
          serviceNumber: service,
          label: '',
          fromName: stops[k],
          toName: stops[k + 1],
          dateIso,
          departMin,
          arriveMin,
          arriveDateIso: legArriveDateIso,
          reference,
          departureUtc: transportInstantUtc(stops[k], dateIso, departMin),
          arrivalUtc: transportInstantUtc(stops[k + 1], legArriveDateIso, arriveMin),
        });
        emitted++;
      }
      if (emitted > 0) continue;
    }
    const dep = section.match(/^\s*Departure:\s*(\d{1,2}:\d{2})/im);
    const arr = section.match(/^\s*Arrival:\s*(\d{1,2}:\d{2})/im);
    let departMin = dep ? labelToMinutes(dep[1]) : null;
    let arriveMin = arr ? labelToMinutes(arr[1]) : null;
    if (departMin === null || arriveMin === null) {
      // The operator's own time line ("Kl./Time: 10:20 → 11:35")
      // carries both readings on one line (round 3).
      const kl = section.match(/^\s*(?:kl\.?\s*\/\s*time|kl\.|time)\s*[:.]?\s*(.+)$/im);
      const times = kl ? findTimes(kl[1]) : [];
      if (times.length >= 2) {
        departMin = times[0];
        arriveMin = times[1];
      }
    }
    if (departMin === null || arriveMin === null) continue;
    const fromName = cleanFerryPlace(route[1]);
    const toName = cleanFerryPlace(route[2]);
    const arriveDateIso =
      dates.length > 1 ? dates[1] : transportLegDate(fromName, toName, dateIso, departMin, arriveMin);
    legs.push({
      kind: 'transport',
      mode: 'ferry',
      provider,
      serviceNumber: service,
      label: '',
      fromName,
      toName,
      dateIso,
      departMin,
      arriveMin,
      arriveDateIso,
      reference,
      departureUtc: transportInstantUtc(fromName, dateIso, departMin),
      arrivalUtc: transportInstantUtc(toName, arriveDateIso, arriveMin),
    });
  }
  return legs;
}

// ----- Coaches ------------------------------------------------------

const COACH_CITY_ALIASES: Record<string, string> = {
  lisboa: 'Lisbon',
  lisbon: 'Lisbon',
  madrid: 'Madrid',
  porto: 'Porto',
  oporto: 'Porto',
};

function coachCity(raw: string): string {
  const key = raw.trim().toLowerCase();
  return COACH_CITY_ALIASES[key] ?? raw.trim();
}

function parseCoachLeg(text: string, reference: string): ParsedTransport | null {
  const fromM = text.match(/^\s*BOARDING CITY\s*:\s*(.+)$/im);
  const toM = text.match(/^\s*DESTINATION CITY\s*:\s*(.+)$/im);
  if (!fromM || !toM) return null;
  const lines = text.split(/\r?\n/);
  const depLine = lines.find((l) => /^\s*Departure\s*:/i.test(l));
  const arrLine = lines.find((l) => /^\s*Arrival\s*:/i.test(l));
  if (!depLine || !arrLine) return null;
  const depDates = findDates(depLine, numericDateOrderFor(text));
  const depTimes = findTimes(depLine);
  const arrDates = findDates(arrLine, numericDateOrderFor(text));
  const arrTimes = findTimes(arrLine);
  if (depDates.length === 0 || depTimes.length === 0 || arrTimes.length === 0) return null;
  const fromName = coachCity(fromM[1]);
  const toName = coachCity(toM[1]);
  const dateIso = depDates[0];
  const departMin = depTimes[0];
  const arriveMin = arrTimes[0];
  const arriveDateIso =
    arrDates.length > 0
      ? arrDates[0]
      : transportLegDate(fromName, toName, dateIso, departMin, arriveMin);
  return {
    kind: 'transport',
    mode: 'coach',
    provider: firstTextLine(text),
    serviceNumber: text.match(/\bService\s*:\s*([A-Z]{1,2}\d{2,4}[A-Z]?)/i)?.[1] ?? '',
    label: '',
    fromName,
    toName,
    dateIso,
    departMin,
    arriveMin,
    arriveDateIso,
    reference,
    departureUtc: transportInstantUtc(fromName, dateIso, departMin),
    arrivalUtc: transportInstantUtc(toName, arriveDateIso, arriveMin),
  };
}

// ----- Taxis and transfers ------------------------------------------

function parseTaxiLegs(text: string, reference: string): ParsedTransport[] {
  if (/(dispatch reference|transport order|service order)/i.test(text)) {
    const legs = parseDispatchLegs(text, reference);
    if (legs.length > 0) return legs;
    // An anchor phrase alone is not a booking: a confirmation
    // that names a "Service Order" but prints no dispatch legs
    // still gets read by the transfer shapes below (the Mangystau
    // expedition voucher, round 2, Nov 30, 2026).
  }
  // No dispatch legs: the transfer shapes round 2 prints (defect
  // R2-8, Nov 30, 2026) carry their structure in labeled Pickup,
  // Drop-off, Route, Date, and Time lines instead.
  return parseTransferShapes(text, reference);
}

function parseDispatchLegs(text: string, reference: string): ParsedTransport[] {
  const provider = firstTextLine(text);
  const lines = text.split(/\r?\n/);
  const headers: number[] = [];
  lines.forEach((line, i) => {
    if (/^\s*LEG\s+\d+\s*$/i.test(line) || /^[A-Z]\s+—\s+/.test(line)) headers.push(i);
  });
  const legs: ParsedTransport[] = [];
  const buildLeg = (sectionLines: string[], mode: 'taxi' | 'transfer'): void => {
    const section = sectionLines.join('\n');
    const dates = findDates(section, numericDateOrderFor(text));
    const times = findTimes(section);
    if (dates.length === 0 || times.length === 0) return;
    let fromName = '';
    let toName = '';
    const pickup = section.match(/^\s*Pickup\s*:\s*(.+)$/im);
    const dropoff = section.match(/^\s*Drop-off\s*:\s*(.+)$/im);
    if (pickup) fromName = pickup[1].trim();
    if (dropoff) toName = dropoff[1].trim();
    if (!fromName || !toName) {
      // Bare layout: the pickup place on its own line, then a line
      // starting "to " for the destination.
      const body = sectionLines.filter((l) => l.trim() !== '');
      for (const l of body) {
        const to = l.match(/^\s*to\s+(.+)$/i);
        if (to && !toName) {
          toName = to[1].trim().replace(/,\s*$/, '');
          continue;
        }
        if (
          !fromName &&
          !/^\s*(?:[A-Z]\s+—|LEG\s+\d+)/i.test(l) &&
          findDates(l).length === 0 &&
          !/(fare|price|monitored)/i.test(l)
        ) {
          fromName = l.trim();
        }
      }
    }
    if (!fromName || !toName) return;
    legs.push({
      kind: 'transport',
      mode,
      provider,
      serviceNumber: '',
      label: '',
      fromName,
      toName,
      dateIso: dates[0],
      departMin: times[0],
      arriveMin: null,
      arriveDateIso: dates[0],
      reference,
      departureUtc: transportInstantUtc(fromName, dates[0], times[0]),
      arrivalUtc: null,
    });
  };
  if (headers.length > 0) {
    for (let s = 0; s < headers.length; s++) {
      const from = headers[s];
      const to = s + 1 < headers.length ? headers[s + 1] : lines.length;
      buildLeg(lines.slice(from, to), 'taxi');
    }
    return legs;
  }
  // Single leg transfer order: a date line, a scheduled pickup
  // time, and a Destination block.
  const dateM = text.match(/^\s*Date\s*:\s*(.+)$/im);
  const pickupM = text.match(/\bScheduled pickup\s*:\s*(\d{1,2}:\d{2})/i);
  const destIdx = lines.findIndex((l) => /^\s*Destination\s*:\s*$/.test(l));
  if (!dateM || !pickupM || destIdx < 0) return [];
  const dates = findDates(dateM[1], numericDateOrderFor(text));
  const departMin = labelToMinutes(pickupM[1]);
  if (dates.length === 0 || departMin === null) return [];
  let toName = '';
  for (let j = destIdx + 1; j < lines.length; j++) {
    if (lines[j].trim() !== '') {
      toName = lines[j].trim();
      break;
    }
  }
  if (!toName) return [];
  const hall = text.match(/arrivals hall at\s+([A-Z]{3}\s*T\d+)/i);
  const fromName = hall ? hall[1].replace(/\s+/g, ' ') + ' arrivals hall' : 'Pickup';
  legs.push({
    kind: 'transport',
    mode: 'transfer',
    provider,
    serviceNumber: '',
    label: '',
    fromName,
    toName,
    dateIso: dates[0],
    departMin,
    arriveMin: null,
    arriveDateIso: dates[0],
    reference,
    departureUtc: null,
    arrivalUtc: null,
  });
  return legs;
}

// ----- Hires ----------------------------------------------------------

function parseHire(text: string, reference: string): ParsedTransport | null {
  if (!/(vehicle hire|cycle hire|hire docket|prepaid rental)/i.test(text)) return null;
  const lines = text.split(/\r?\n/);
  const blockAfter = (
    label: RegExp,
  ): { dateIso: string; minutes: number; place: string } | null => {
    const idx = lines.findIndex((l) => label.test(l));
    if (idx < 0) return null;
    for (let j = idx; j < Math.min(lines.length, idx + 5); j++) {
      const dates = findDates(lines[j], numericDateOrderFor(text));
      const times = findTimes(lines[j]);
      if (dates.length === 0 || times.length === 0) continue;
      let place = '';
      for (let k = j + 1; k < Math.min(lines.length, j + 3); k++) {
        if (lines[k].trim() !== '') {
          place = lines[k].trim();
          break;
        }
      }
      return { dateIso: dates[0], minutes: times[0], place };
    }
    return null;
  };
  const collect = blockAfter(/^\s*(?:collect|delivery)\b/i);
  const ret = blockAfter(/^\s*(?:return|collection)\b/i);
  if (!collect || !ret) return null;
  const place = collect.place;
  if (!place) return null;
  // The return place is its own printed line when it differs from
  // the collection place (\"Chatham Islands Airport designated
  // rental spaces\"); \"Same address\" means the collection place.
  const returnPlace = /^same address/i.test(ret.place) ? place : ret.place || place;
  const vehicle =
    text.match(/^\s*Vehicle\s*:\s*(.+)$/im)?.[1] ?? text.match(/^\s*Equipment\s*:\s*(.+)$/im)?.[1] ?? '';
  const label = vehicle.split(',')[0].trim().replace(/^\d+\s+/, '');
  return {
    kind: 'transport',
    mode: 'hire',
    provider: firstTextLine(text),
    serviceNumber: '',
    label,
    fromName: place,
    toName: returnPlace,
    dateIso: collect.dateIso,
    departMin: collect.minutes,
    arriveMin: ret.minutes,
    arriveDateIso: ret.dateIso,
    reference,
    departureUtc: null,
    arrivalUtc: null,
  };
}

// Free flow ferry and coach bookings, the same shape as the rail reader: one
// station pair line ("Ferry Piraeus to Naxos", "Berlin ZOB to Prague ÚAN") and
// one date and time range line, nothing labelled. Read only when the text says
// ferry, or bus/coach, and exactly one pair line and one range line exist. The
// mode word on the pair line ("Ferry ") is not part of the place name.
function parseFreeFlowTransport(text: string, reference: string): ParsedTransport | null {
  const mode: 'ferry' | 'coach' | null = /\bferr(?:y|ies)\b/i.test(text)
    ? 'ferry'
    : /\b(?:bus|coach|flixbus|e-?ticket)\b/i.test(text) && /\b(?:bus|flixbus|zob|coach)\b/i.test(text)
      ? 'coach'
      : null;
  if (mode === null) return null;
  if (/\bflights?\b|\bairports?\b|\btrains?\b/i.test(text)) return null;
  const lines = text.split(/\r?\n/);
  const pairs = lines.map((l) => l.match(STATION_PAIR_RE)).filter((m): m is RegExpMatchArray => m !== null);
  if (pairs.length !== 1) return null;
  const strip = (v: string): string => v.replace(/^\s*(?:ferry|bus|coach)\s+/i, '');
  const fromName = cleanStation(strip(pairs[0][1]));
  const toName = cleanStation(pairs[0][2]);
  if (!fromName || !toName || fromName.toLowerCase() === toName.toLowerCase()) return null;
  const rangeLines = lines.filter((l) => findTimes(l).length === 2 && findStayDateTokens(l).length === 1);
  if (rangeLines.length !== 1) return null;
  const [departMin, arriveMin] = findTimes(rangeLines[0]);
  const dateIso = trainDateIso(findStayDateTokens(rangeLines[0])[0], text);
  if (!dateIso) return null;
  const arriveDateIso = arriveMin < departMin ? addDays(dateIso, 1) : dateIso;
  return {
    kind: 'transport',
    mode,
    provider: firstTextLine(text),
    serviceNumber: '',
    label: '',
    fromName,
    toName,
    dateIso,
    departMin,
    arriveMin,
    arriveDateIso,
    reference,
    departureUtc: transportInstantUtc(fromName, dateIso, departMin),
    arrivalUtc: transportInstantUtc(toName, arriveDateIso, arriveMin),
  };
}

export function parseTransports(text: string, reference: string): ParsedTransport[] {
  const out: ParsedTransport[] = [];
  out.push(...parseFerryLegs(text, reference));
  const coach = parseCoachLeg(text, reference);
  if (coach) out.push(coach);
  out.push(...parseTaxiLegs(text, reference));
  const hire = parseHire(text, reference);
  if (hire) out.push(hire);
  // The labelled shapes come first; the free flow reader runs only when none read anything.
  if (out.length === 0) {
    const free = parseFreeFlowTransport(text, reference);
    if (free) out.push(free);
  }
  // Two shapes can read the same leg (the headerless ferry block
  // is also a labeled Route line): the first reading wins, and a
  // leg is never stored twice.
  const seen = new Set<string>();
  return out.filter((t) => {
    // Central arrival date guard (fix/transport-arrival-date-guard,
    // GPT 5): a leg whose printed arrival date precedes its departure
    // date is physically impossible. parseTrain rejects span < 0
    // outright; this guard gives every transport shape the same
    // discipline centrally, so coach, hire, transfer shape A, and any
    // future printed date shape inherit it. Derived date shapes
    // (transportLegDate's zone fits) are unaffected because their
    // arrival dates are computed, never backwards.
    if (t.arriveDateIso < t.dateIso) return false;
    const key =
      t.dateIso + '|' + t.departMin + '|' + t.fromName.toLowerCase() + '|' + t.toName.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// ---------------------------------------------------------------------------
// Transfer shapes without the dispatch anchor (defect R2-8, round
// 2, Nov 30, 2026).
//
// The taxi rules above key on the words "dispatch reference",
// "transport order", or "service order". Private transfers,
// expeditions, and local legs print none of them; they say Voucher,
// Pickup, Drop-off, Route. Three labeled shapes cover them, each
// as strict as the rest of this file:
//   A. a Pickup line and a Drop-off line that each carry their own
//      date and time (a multi day expedition leg): one transport
//      from the pickup place to the drop-off place;
//   B. a labeled Route line ("Route: A -> B"), read inside a small
//      window around it, with a date in the window and either a
//      Time label (the departure) or an ETA label (the leg's only
//      printed time, stored as the departure with no arrival: the
//      day and the printed time are what the traveler plans by);
//   C. a dated pickup: Date and Time labels plus the word Pickup,
//      the pickup place named on the Time line ("will wait outside
//      Kungrad Railway Station"), and a Stop line for the
//      destination and its first time.
// A window that mentions a helicopter is left to the air leg rules.
// ---------------------------------------------------------------------------

function cleanRoutePlace(raw: string): string {
  return raw
    .replace(/\([^()]*\)\s*$/, '')
    .replace(/[\s.]+$/, '')
    .trim();
}

function parseTransferShapes(text: string, reference: string): ParsedTransport[] {
  const legs: ParsedTransport[] = [];
  const docOrder = numericDateOrderFor(text);
  const provider = firstTextLine(text);
  const lines = text.split(/\r?\n/);

  // Shape A: Pickup and Drop-off lines, each dated and timed.
  const pickupM = text.match(/^\s*Pickup\s*:\s*(.+)$/im);
  const dropoffM = text.match(/^\s*Drop-?off\s*:\s*(.+)$/im);
  if (pickupM && dropoffM) {
    const pDates = findDates(pickupM[1], docOrder);
    const pTimes = findTimes(pickupM[1]);
    const dDates = findDates(dropoffM[1], docOrder);
    const dTimes = findTimes(dropoffM[1]);
    const place = pickupM[1].match(/\(([^)]+)\)/)?.[1]?.split(/[;(]/)[0]?.trim() ?? '';
    const toName = cleanStation(dropoffM[1].replace(/^\s*.*?(\d{1,2}:\d{2})/, '').replace(/^\s*(?:at\s+)?/i, '')) ?? '';
    if (
      pDates.length > 0 &&
      pTimes.length > 0 &&
      dDates.length > 0 &&
      dTimes.length > 0 &&
      place &&
      toName
    ) {
      legs.push({
        kind: 'transport',
        mode: 'transfer',
        provider,
        serviceNumber: '',
        label: '',
        fromName: place,
        toName,
        dateIso: pDates[0],
        departMin: pTimes[0],
        arriveMin: dTimes[0],
        arriveDateIso: dDates[0],
        reference,
        departureUtc: transportInstantUtc(place, pDates[0], pTimes[0]),
        arrivalUtc: transportInstantUtc(toName, dDates[0], dTimes[0]),
      });
      return legs;
    }
  }

  // Shape B: labeled Route lines.
  lines.forEach((line, i) => {
    const route = line.match(/^\s*(?:route|rutan)\s*:\s*(.+?)\s*(?:→|->)\s*(.+?)\s*$/i);
    if (!route) return;
    const from = Math.max(0, i - 3);
    const to = Math.min(lines.length, i + 4);
    const windowText = lines.slice(from, to).join('\n');
    if (/helicopter/i.test(windowText)) return;
    const dates = findDates(windowText, docOrder);
    if (dates.length === 0) return;
    let departMin: number | null = null;
    const timeM = windowText.match(/(?:^|\n)\s*time\s*:\s*~?\s*(\d{1,2}:\d{2})/i);
    const etaM = windowText.match(/\beta\b[^:\n]*:\s*(\d{1,2}:\d{2})/i);
    if (timeM) departMin = labelToMinutes(timeM[1]);
    else if (etaM) departMin = labelToMinutes(etaM[1]);
    if (departMin === null) return;
    const places = (route[1] + ' -> ' + route[2]).split(/\s*(?:→|->)\s*/);
    const fromName = cleanRoutePlace(places[0]);
    const toName = cleanRoutePlace(places[places.length - 1]);
    if (!fromName || !toName) return;
    legs.push({
      kind: 'transport',
      mode: 'transfer',
      provider,
      serviceNumber: '',
      label: '',
      fromName,
      toName,
      dateIso: dates[0],
      departMin,
      arriveMin: null,
      arriveDateIso: dates[0],
      reference: extractReference(windowText) ?? reference,
      departureUtc: transportInstantUtc(fromName, dates[0], departMin),
      arrivalUtc: null,
    });
  });

  // Shape C: a dated pickup with a Stop line. The search runs on
  // the body: a pasted confirmation's own mail header carries a
  // "Date:" line of its own, and the header's date is the day the
  // mail was sent, never the pickup day (defect R2-1 class).
  const body = stripMailHeaders(text);
  const dateM = body.match(/^\s*Date\s*:\s*(.+)$/im);
  const timeM = body.match(/^\s*Time\s*:\s*(.+)$/im);
  if (dateM && timeM && /pickup/i.test(body)) {
    const dates = findDates(dateM[1], docOrder);
    const times = findTimes(timeM[1]);
    const fromName = timeM[1].match(/outside\s+(.+?)(?:\s+by\s|\s*\(|$)/i)?.[1]?.trim() ?? '';
    const stopM = body.match(/^\s*Stop\s*\d*\s*:\s*(.+?)\s*$/im);
    const stopTimes = stopM ? findTimes(stopM[1]) : [];
    const toName = stopM ? cleanRoutePlace(stopM[1].split('(')[0]) : '';
    if (dates.length > 0 && times.length > 0 && fromName && toName) {
      const arriveMin = stopTimes.length > 0 ? stopTimes[0] : null;
      // A stop time earlier than the pickup time is a next day
      // arrival: the stored arrival date rolls, and the arrival
      // instant is converted from that date, as the ferry legs do.
      const arriveDateIso =
        arriveMin === null
          ? dates[0]
          : transportLegDate(fromName, toName, dates[0], times[0], arriveMin);
      legs.push({
        kind: 'transport',
        mode: 'transfer',
        provider,
        serviceNumber: '',
        label: '',
        fromName,
        toName,
        dateIso: dates[0],
        departMin: times[0],
        arriveMin,
        arriveDateIso,
        reference,
        departureUtc: transportInstantUtc(fromName, dates[0], times[0]),
        arrivalUtc:
          arriveMin === null ? null : transportInstantUtc(toName, arriveDateIso, arriveMin),
      });
    }
  }
  // Shape D: bracketed service blocks (round 3, Nov 30, 2026).
  // One confirmation sells several rides as numbered blocks
  // ("[1]06/09/2027" then FROM, TO, and Pickup lines, with an
  // Estimated arrival on some). Two blocks on the same day in
  // opposite directions are separate rides, not duplicates: each
  // block is its own leg, keyed by its own lines, and nothing
  // here dedupes them.
  {
    const starts: number[] = [];
    lines.forEach((line, i) => {
      if (/^\s*\[\d+\]/.test(line)) starts.push(i);
    });
    for (let s = 0; s < starts.length; s++) {
      const from = starts[s];
      const to = s + 1 < starts.length ? starts[s + 1] : lines.length;
      const block = lines.slice(from, to).join('\n');
      const dates = findDates(block, docOrder);
      const fromM = block.match(/^\s*FROM\s*:\s*(.+)$/im);
      const toM = block.match(/^\s*TO\s*:\s*(.+)$/im);
      const pickupM = block.match(/^\s*Pickup\s*:\s*(\d{1,2}:\d{2})/im);
      if (dates.length === 0 || !fromM || !toM || !pickupM) continue;
      const departMin = labelToMinutes(pickupM[1]);
      if (departMin === null) continue;
      const estM = block.match(/^\s*Estimated arrival\s*:\s*(\d{1,2}:\d{2})/im);
      const arriveMin = estM ? labelToMinutes(estM[1]) : null;
      const fromName = fromM[1].replace(/\s*\([A-Z]{3}\)(?:\s*,.*)?$/, '').trim();
      const toName = toM[1].replace(/\s*\([A-Z]{3}\)(?:\s*,.*)?$/, '').trim();
      if (!fromName || !toName) continue;
      // An estimated arrival earlier than the pickup is a next day
      // arrival: the stored arrival date rolls, and the arrival
      // instant is converted from that date.
      const arriveDateIso =
        arriveMin === null
          ? dates[0]
          : transportLegDate(fromName, toName, dates[0], departMin, arriveMin);
      legs.push({
        kind: 'transport',
        mode: 'transfer',
        provider,
        serviceNumber: '',
        label: '',
        fromName,
        toName,
        dateIso: dates[0],
        departMin,
        arriveMin,
        arriveDateIso,
        reference,
        departureUtc: transportInstantUtc(fromName, dates[0], departMin),
        arrivalUtc: arriveMin === null ? null : transportInstantUtc(toName, arriveDateIso, arriveMin),
      });
    }
  }
  return legs;
}

// ----- Multi leg rail vouchers (defect D9) ---------------------------
//
// The classic train parser wants exactly one departure line and one
// arrival line, each opening with its label. Combined day trip
// vouchers print the station BEFORE the label ("Madrid-Puerta de
// Atocha departure: 08:50") and carry two legs under one
// confirmation. Each RAIL VOUCHER section is one leg, with its own
// service number and its own rail locator.
export function parseRailLegs(text: string, reference: string): ParsedTrain[] {
  if (!/rail voucher|rail locator/i.test(text)) return [];
  const lines = text.split(/\r?\n/);
  const headers: number[] = [];
  lines.forEach((line, i) => {
    if (/rail voucher/i.test(line)) headers.push(i);
  });
  if (headers.length === 0) return [];
  const travel = text.match(/^\s*travel date\s*:\s*(.+)$/im);
  const docOrder = numericDateOrderFor(text);
  const travelDates = travel ? findDates(travel[1], docOrder) : findDates(text, docOrder);
  if (travelDates.length === 0) return [];
  const dateIso = travelDates[0];
  const legs: ParsedTrain[] = [];
  for (let s = 0; s < headers.length; s++) {
    const from = headers[s];
    const to = s + 1 < headers.length ? headers[s + 1] : lines.length;
    const section = lines.slice(from, to).join('\n');
    const service = section.match(/\bService\s+([A-Z]{2}\d{2,4})/i)?.[1] ?? '';
    const dep = section.match(/^(.+?)\s+departure\s*:\s*(\d{1,2}:\d{2})/im);
    const arr = section.match(/^(.+?)\s+arrival\s*:\s*(\d{1,2}:\d{2})/im);
    if (!dep || !arr) continue;
    const departMin = labelToMinutes(dep[2]);
    const arriveMin = labelToMinutes(arr[2]);
    if (departMin === null || arriveMin === null) continue;
    const fromStation = cleanStation(dep[1]);
    const toStation = cleanStation(arr[1]);
    if (!fromStation || !toStation) continue;
    const locator = section.match(/\bRail locator\s*:\s*([A-Z0-9-]+)/i)?.[1];
    legs.push({
      kind: 'train',
      operator: '',
      trainNumber: service,
      fromStation,
      toStation,
      dateIso,
      departMin,
      arriveMin,
      arriveDateIso: arriveMin < departMin ? addDays(dateIso, 1) : dateIso,
      coach: singleValue(section, /\b(?:coach|car(?:riage)?)\s*(?:no\.?|number)?\s*[:#]?\s*([A-Z]?\d{1,3}[A-Z]?)\b/gi),
      seat: singleValue(section, /\bseats?\s*(?:no\.?|number)?\s*[:#]?\s*(\d{1,3}[A-Z]?)\b/gi),
      reference: locator ?? reference,
    });
  }
  return legs;
}

// ----- Flight plus train leg sections (Fix B, table paste diagnosis,
// 2026-12-03) -----------------------------------------------------------
//
// A paste that prints one booking per leg section ("**Leg A — ...**",
// "**Leg B — ...**") must be read per section by the flight and train
// readers: read whole, one booking's labeled times land in the other
// booking's flight chunk and the flightSchedule disagreement rule
// kills both, and the classic train shape refuses any text that
// mentions a flight at all. The split is scoped to those two readers
// only; stays and every other shape keep receiving the whole text.

const LEG_SECTION_HEADING = /^\s*\*\*Leg\s+[A-Za-z0-9]+\s*[—–-]/;

function splitLegSections(text: string): string[] | null {
  const lines = text.split(/\r?\n/);
  const starts: number[] = [];
  lines.forEach((line, i) => {
    if (LEG_SECTION_HEADING.test(line)) starts.push(i);
  });
  if (starts.length < 2) return null;
  return starts.map((s, k) =>
    lines.slice(s, k + 1 < starts.length ? starts[k + 1] : lines.length).join('\n'),
  );
}

// The value cell of a markdown table row whose label cell matches:
// "| **Route** | A → B |" yields "A → B". Bold markers are stripped
// from the cells before the label test.
function tableRowValue(text: string, label: RegExp): string | null {
  for (const line of text.split(/\r?\n/)) {
    if (!line.includes('|')) continue;
    const cells = line.split('|').map((c) => c.replace(/\*\*/g, '').trim());
    for (let i = 0; i < cells.length; i++) {
      if (label.test(cells[i])) {
        const value = cells.slice(i + 1).find((c) => c !== '');
        if (value) return value;
      }
    }
  }
  return null;
}

// One section's own reference: its Confirmation table row when it
// carries a validated code (the shared REFERENCE_RE separator
// cannot cross markdown cell furniture; that wider fix is Fix D),
// else the section's prose reference, else none. A combined paste's
// global reference is never borrowed for a section: it belongs to
// whichever booking printed it, not to both.
function legSectionReference(section: string): string {
  const cell = tableRowValue(section, /^confirmation(?:\s+code)?$/i);
  if (cell) {
    const v = cell.replace(/\.$/, '');
    if ((v === v.toUpperCase() && /\d/.test(v)) || /^[A-Z]{6}$/.test(v)) return v;
  }
  return extractReference(section) ?? '';
}

// The markdown table train shape (Fix B): a section whose rows
// provide a Train # (or an Operator beside a train / rail anchor in
// the text), a Route of station names (no airport codes required),
// a Date, Depart and Arrive cells, and a Confirmation. The classic
// parseTrain word gate stays as it is; this reader runs per leg
// section, where a flight heading in the OTHER section cannot
// refuse it, and its row readers never see the flight's times. All
// required rows must be present: a miss is preferred to a guess,
// and an operator row alone (a ferry table) is never a train.
export function parseTableTrain(text: string, reference: string): ParsedTrain | null {
  const trainCell = tableRowValue(text, /^train\s*(?:#|number|no\.?)$/i);
  const operatorCell = tableRowValue(text, /^operator$/i);
  if (!trainCell && !(operatorCell && /\btrains?\b|\brail(?:ways?)?\b/i.test(text))) return null;
  const routeCell = tableRowValue(text, /^route$/i);
  const dateCell = tableRowValue(text, /^date$/i);
  const departCell = tableRowValue(text, /^depart(?:s|ure)?$/i);
  const arriveCell = tableRowValue(text, /^arriv(?:e|es|al)$/i);
  if (!routeCell || !dateCell || !departCell || !arriveCell) return null;
  const routeParts = routeCell.split(/\s*(?:→|->)\s*/);
  if (routeParts.length !== 2) return null;
  const fromStation = cleanStation(routeParts[0].replace(/\([^()]*\)/g, ' '));
  const toStation = cleanStation(routeParts[1].replace(/\([^()]*\)/g, ' '));
  if (!fromStation || !toStation || fromStation.toLowerCase() === toStation.toLowerCase()) return null;
  const dates = findDates(dateCell, numericDateOrderFor(text));
  if (dates.length !== 1) return null;
  const dateIso = dates[0];
  const depTimes = findTimes(departCell);
  const arrTimes = findTimes(arriveCell);
  if (depTimes.length !== 1 || arrTimes.length !== 1) return null;
  const departMin = depTimes[0];
  const arriveMin = arrTimes[0];
  // The printed train number keeps its name ("Alfa Pendular 174");
  // a leading all caps carrier code ("CFP Alfa Pendular 174") is
  // the operator's code, already carried by the Operator row.
  let trainNumber = trainCell ?? '';
  let operatorCode = '';
  const codePrefix = trainNumber.match(/^([A-Z]{2,4})\s+([A-Za-z].*)$/);
  if (codePrefix) {
    operatorCode = codePrefix[1];
    trainNumber = codePrefix[2].trim();
  }
  const operator = operatorCell
    ? operatorCell
        .split(/\s+[—–-]\s+/)[0]
        .replace(/\s*\([A-Za-z]{2,4}\)\s*$/, '')
        .trim()
    : operatorCode || 'Train';
  const ownReference = legSectionReference(text);
  return {
    kind: 'train',
    operator: operator || 'Train',
    trainNumber,
    fromStation,
    toStation,
    dateIso,
    departMin,
    arriveMin,
    arriveDateIso: arriveMin < departMin ? addDays(dateIso, 1) : dateIso,
    coach: singleValue(text, /\b(?:coach|car(?:riage)?)\s*(?:no\.?|number)?\s*[:#]?\s*([A-Z]?\d{1,3}[A-Z]?)\b/gi),
    seat: singleValue(text, /\bseats?\s*(?:no\.?|number)?\s*[:#]?\s*(\d{1,3}[A-Z]?)\b/gi),
    reference: ownReference || reference,
  };
}

// ----- Guided activities (defect D8) ---------------------------------
//
// Tours, excursions, workshops, and guided walks print a different
// label family from ticketed events: a Service or Activity label
// (or a Programme line, or a GUIDED WALK section header) for the
// title, a Meeting point / Meeting address / Check-in address /
// Local label for the venue, and Depart / Sailing / Início style
// start labels, in English or Portuguese, in colon or tabular
// layout. parseEvent keeps its stricter ticketed shape; this
// parser is the activity shape, tried after it.

// A labeled value in any of the three layouts: "Label: value",
// "LABEL     value" (tabular), or a bare "Label:" whose value is
// the next non-empty line.
function activityLabelValue(lines: string[], labels: string): string {
  const re = new RegExp('^\\s*(?:' + labels + ')\\b\\s*(?::\\s*(.*)|\\s{2,}(.*))?$', 'i');
  // Mail header lines at the very top of a paste are not
  // activity fields (round 3, Nov 30, 2026): a paste whose
  // headers run straight into its body with no blank line still
  // carries a "Date:" header, and the date label family read the
  // mail's send date as the activity's date. Only the leading
  // header block is skipped: a booking slip's own body field
  // lines ("Date: Thursday 15 July 2027" under a letterhead) are
  // fields, and skipping them wherever they stand lost a round 1
  // booking outright.
  let headerBlock = true;
  for (let i = 0; i < lines.length; i++) {
    if (headerBlock) {
      const t = lines[i].replace(/^\s+/, '');
      if (t === '' || MAIL_HEADER_LINE.test(t)) continue;
      headerBlock = false;
    }
    const m = lines[i].match(re);
    if (!m) continue;
    const value = (m[1] ?? m[2] ?? '').trim();
    if (value) return value;
    for (let j = i + 1; j < lines.length; j++) {
      if (lines[j].trim() !== '') return lines[j].trim();
    }
  }
  return '';
}

function activityReference(scope: string, whole: string): string {
  const patterns: RegExp[] = [
    /\bfield visit id\s*:\s*(\S+)/i,
    /\btrip docket\s*:\s*(\S+)/i,
    /\bdocket\s*:\s*([A-Z0-9][A-Z0-9/-]{3,})/i,
  ];
  for (const re of patterns) {
    const m = scope.match(re);
    if (m) return m[1];
  }
  return extractReference(scope) ?? extractReference(whole) ?? '';
}

export function parseActivity(text: string): ParsedEvent | null {
  return parseActivityLabels(text) ?? parseActivityDatedBlocks(text);
}

// An evening excursion printed as three dated blocks (round 3,
// Nov 30, 2026): a MEETING block, a DEPARTURE block, and a RETURN
// block, each carrying its own full date and time on one line,
// with the venue on the meeting block's other line. No label
// family in the shape above reads it, and the event is explicitly
// not a stay. The shape is strict: all three headers, exactly one
// date and one time in each block, a venue line in the meeting
// block, and a booking anchor in the text. A return on the
// following calendar day reads as an end past midnight on the
// departure date, the same convention the label shape uses.
function parseActivityDatedBlocks(text: string): ParsedEvent | null {
  if (!/(booking|reference|confirmed)/i.test(text)) return null;
  if (!/(excursion|tour|walk|cruise|activity|atividade|sailing|visit)/i.test(text)) return null;
  const lines = text.split(/\r?\n/);
  const headers: Record<string, number> = {};
  lines.forEach((line, i) => {
    const m = line.match(/^\s*(MEETING|DEPARTURE|RETURN)\s*$/);
    if (m && headers[m[1]] === undefined) headers[m[1]] = i;
  });
  if (headers.MEETING === undefined || headers.DEPARTURE === undefined || headers.RETURN === undefined) {
    return null;
  }
  const order = numericDateOrderFor(text);
  const block = (start: number): string[] => {
    const out: string[] = [];
    for (let j = start + 1; j < lines.length; j++) {
      if (/^\s*(MEETING|DEPARTURE|RETURN)\s*$/.test(lines[j])) break;
      out.push(lines[j]);
    }
    return out;
  };
  const dated = (blockLines: string[]): { dateIso: string; minutes: number } | null => {
    for (const l of blockLines) {
      const dates = findDates(l, order);
      const times = findTimes(l);
      if (dates.length === 1 && times.length === 1) return { dateIso: dates[0], minutes: times[0] };
    }
    return null;
  };
  const meetingBlock = block(headers.MEETING);
  const meeting = dated(meetingBlock);
  const departure = dated(block(headers.DEPARTURE));
  const ret = dated(block(headers.RETURN));
  if (!meeting || !departure || !ret) return null;
  if (meeting.dateIso !== departure.dateIso) return null;
  const venueLine = meetingBlock.find(
    (l) => l.trim() !== '' && findDates(l, order).length === 0 && findTimes(l).length === 0,
  );
  const venue = venueLine ? cleanEventText(venueLine) : null;
  if (!venue) return null;
  const titleRaw = activityLabelValue(lines, 'service|activity|atividade|event');
  const title = titleRaw ? cleanEventText(titleRaw) : null;
  if (!title) return null;
  let endMin = ret.minutes;
  if (ret.dateIso === addDays(departure.dateIso, 1)) endMin += 1440;
  else if (ret.dateIso !== departure.dateIso) return null;
  else if (endMin <= departure.minutes) endMin += 1440;
  const providerLine = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l !== '' && !/^(?:bilhete|ticket|e-ticket)\b/i.test(l));
  const event: ParsedEvent = {
    kind: 'event',
    title,
    venue,
    provider: providerLine ?? '',
    dateIso: departure.dateIso,
    startMin: departure.minutes,
    endMin,
    doorsMin: meeting.minutes <= departure.minutes ? meeting.minutes : null,
    section: '',
    row: '',
    seat: '',
    reference: activityReference(text, text),
  };
  const address = extractAddress(text);
  if (address) event.address = address;
  return event;
}

function parseActivityLabels(text: string): ParsedEvent | null {
  // The flight gate reads the text without its not included
  // lists (round 3, Nov 30, 2026): an excursion that lists
  // "Flights" among what it does not include is not a flight
  // confirmation, and the bare word was enough to refuse it.
  {
    let inExcludedList = false;
    const gateText = text
      .split(/\r?\n/)
      .filter((l) => {
        if (/^\s*not included/i.test(l)) {
          inExcludedList = true;
          return false;
        }
        if (inExcludedList && l.trim() === '') inExcludedList = false;
        return !inExcludedList;
      })
      .join('\n');
    if (/\bflights?\b|\bairlines?\b/i.test(gateText)) return null;
  }
  let scope = text;
  let scoped = false;
  const walkAt = text.search(/^\s*guided\s+(?:walk|tour)\s*$/im);
  if (walkAt >= 0) {
    const rest = text.slice(walkAt);
    const nextAt = rest.slice(12).search(/^\s*(?:rail voucher|outward|return)\b/im);
    scope = nextAt >= 0 ? rest.slice(0, nextAt + 12) : rest;
    scoped = true;
    const travel = text.match(/^\s*travel date\s*:.*$/im);
    if (travel && findDates(scope).length === 0) scope = travel[0] + '\n' + scope;
  }
  const anchored =
    scoped ||
    (/(ticket|docket|booking|reserva|voucher)/i.test(scope) &&
      /(tour|walk|workshop|excursion|visit|sailing|guided|atividade|activity|circuit|expedition)/i.test(scope));
  if (!anchored) return null;

  // The label scans read a header stripped copy (round 3, Nov
  // 30, 2026): a pasted confirmation's own "Date:" header line
  // matches the date label family and dated an excursion by the
  // day its mail was sent. stripMailHeaders only fires when the
  // scope opens with a real header block, so a scoped walk slice
  // passes through unchanged.
  const lines = stripMailHeaders(scope).split(/\r?\n/);
  const order = numericDateOrderFor(text);

  let title =
    activityLabelValue(lines, 'service|activity|atividade|event') ||
    activityLabelValue(lines, 'programme|program');
  if (!title && scoped) title = 'Guided Walk';
  const cleanTitle = title ? cleanEventText(title) : null;
  if (!cleanTitle) return null;

  const venueRaw = activityLabelValue(
    lines,
    'venue|location|where|meeting point|meeting address|check-in address|local|start and finish',
  );
  const venue = venueRaw ? cleanEventText(venueRaw) : null;
  if (!venue) return null;

  const dateRaw = activityLabelValue(lines, 'travel date|data completa|date|data');
  const dateTokens = dateRaw ? findStayDateTokens(dateRaw, order) : [];
  if (dateTokens.length !== 1 || dateTokens[0].year === null) return null;
  const dateToken = dateTokens[0];
  if (!validCalendarDate(dateToken.year as number, dateToken.month, dateToken.day)) return null;
  const dateIso = isoFromParts(dateToken.year as number, dateToken.month, dateToken.day);

  const startRaw = activityLabelValue(lines, 'start|departure|depart|sailing|início|inicio|walk begins|begins');
  const startTimes = startRaw ? findTimes(startRaw) : [];
  if (startTimes.length !== 1) return null;
  const startMin = startTimes[0];

  const endRaw = activityLabelValue(lines, 'finish|end|ends|expected return|return|fim|walk ends');
  const endTimes = endRaw ? findTimes(endRaw) : [];
  let endMin: number | null = endTimes.length === 1 ? endTimes[0] : null;
  if (endMin !== null && endMin <= startMin) endMin += 1440;

  const doorsRaw = activityLabelValue(lines, 'meeting|meet|entrada|check-in');
  const doorsTimes = doorsRaw ? findTimes(doorsRaw) : [];
  const doorsMin =
    doorsTimes.length === 1 && doorsTimes[0] <= startMin ? doorsTimes[0] : null;

  const providerLine = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l !== '' && !/^(?:bilhete|ticket|e-ticket)\b/i.test(l));

  const event: ParsedEvent = {
    kind: 'event',
    title: cleanTitle,
    venue,
    provider: providerLine ?? '',
    dateIso,
    startMin,
    endMin,
    doorsMin,
    section: '',
    row: '',
    seat: '',
    reference: activityReference(scope, text),
  };
  const address = extractAddress(scope);
  if (address) event.address = address;
  return event;
}

// ---------------------------------------------------------------------------
// Air legs without flight numbers (defect R2-8, round 2, Nov 30,
// 2026): helicopter legs print no flight number, so parseFlights
// can never open a chunk for them, and no transport mode covered
// an air leg. Three layouts, all anchored on the word helicopter
// or heliport nearby and on airport codes for the route:
//   A. Origin and Destination label lines carrying "(CODE)", with
//      ETD and ETA labels for the times;
//   B. a route line with parenthesized codes on both ends
//      ("Klaksvík Heliport (KLK) -> Mykines Heliport (MYK)"), with
//      Fráferð and Koma (or Departure and Arrival) lines nearby;
//   C. one line naming the helicopter with bare codes ("Helicopter
//      OBY -> CNP scheduled for 22-MAY-2027 at 13:15"), the date
//      and the single time on the same line.
// Times and dates are read from a small window around the route
// anchor. A leg a numbered flight already claimed (same codes,
// same date) is not read twice. Instants come from the airport
// codes through the IANA zones, as flights compute them.
// ---------------------------------------------------------------------------

function parseAirLegs(
  text: string,
  reference: string,
  flights: ParsedFlight[],
): ParsedTransport[] {
  if (!/helicopter|heliport/i.test(text)) return [];
  const docOrder = numericDateOrderFor(text);
  const lines = text.split(/\r?\n/);
  const legs: ParsedTransport[] = [];
  const seen = new Set<string>();

  const build = (
    fromCode: string,
    toCode: string,
    fromName: string,
    toName: string,
    windowText: string,
    anchorLine: string,
    anchorOffset: number,
  ): void => {
    const dates = findDates(windowText, docOrder);
    if (dates.length === 0) return;
    const dateIso = dates[0];
    const key = fromCode + '|' + toCode + '|' + dateIso;
    if (seen.has(key)) return;
    if (
      flights.some(
        (f) => f.fromCode === fromCode && f.toCode === toCode && f.dateIso === dateIso,
      )
    ) {
      return;
    }
    let departMin: number | null = null;
    let arriveMin: number | null = null;
    // fix/air-leg-window-anchor-scope: read ETD and ETA from the
    // anchor ordered lines (the leg's own route line forward,
    // wrapping) for the primary labeled reads too, so a
    // neighbouring sector's labeled times can never supply this
    // leg's. The round 3 fallback already implemented this search
    // for unlabeled dot times; the fix applies the same anchor
    // ordered search to ALL labeled time reads (ETD, ETA,
    // Departure, Arrival), making the whole window match
    // unreachable for neighbouring sector bleed.
    const windowLines = windowText.split('\n');
    const anchorIdx = Math.max(0, windowLines.findIndex((x) => x === anchorLine));
    const ordered = [...windowLines.slice(anchorIdx), ...windowLines.slice(0, anchorIdx)];
    // The labeled line's own time in any form the scanner reads
    // (round 3, Nov 30, 2026): an ETD printed "08.30 local" is a
    // dot time the colon only label patterns cannot take, so each
    // labeled line is read first for its colon form and then for
    // any time form it carries.
    // Primary ETD read: find the first ETD line in anchor order.
    // A line whose ETD label carries another leg's code ("Heli
    // ETD OBY:") names that leg's departure, not this one's; the
    // multi stop path relabels such a time into a plain appended
    // "ETD:" line for the leg it belongs to, so the coded form is
    // skipped here. The same guard rides the ETA read below.
    if (departMin === null) {
      const etdLine = ordered.find((x) => /\bETD\b(?!\s+[A-Z]{3}\s*:)/i.test(x));
      if (etdLine) {
        const etdM = etdLine.match(/\bETD\s*:?\s*(\d{1,2}:\d{2})/i);
        if (etdM) departMin = labelToMinutes(etdM[1]);
        if (departMin === null) {
          const ts = findTimes(etdLine);
          if (ts.length > 0) departMin = ts[0];
        }
      }
    }
    // Primary departure label read (Fráferð / Departure / Departs).
    if (departMin === null) {
      const depLine = ordered.find((x) => /(?:fráferð|departure|departs)\s*:/i.test(x));
      if (depLine) {
        const depM = depLine.match(/(?:fráferð|departure|departs)\s*:\s*(\d{1,2}:\d{2})/i);
        if (depM) departMin = labelToMinutes(depM[1]);
        if (departMin === null) {
          const ts = findTimes(depLine);
          if (ts.length > 0) departMin = ts[0];
        }
      }
    }
    // Primary ETA read: find the first ETA line in anchor order.
    if (arriveMin === null) {
      const etaLine = ordered.find((x) => /\bETA\b(?!\s+[A-Z]{3}\s*:)/i.test(x));
      if (etaLine) {
        const etaM = etaLine.match(/\bETA\s*:?\s*(\d{1,2}:\d{2})/i);
        if (etaM) arriveMin = labelToMinutes(etaM[1]);
        if (arriveMin === null) {
          const ts = findTimes(etaLine);
          if (ts.length > 0) arriveMin = ts[0];
        }
      }
    }
    // Primary arrival label read (Koma / Arrival / Arrives).
    if (arriveMin === null) {
      const arrLine = ordered.find((x) => /(?:koma|arrival|arrives)\s*:/i.test(x));
      if (arrLine) {
        const arrM = arrLine.match(/(?:koma|arrival|arrives)\s*:\s*(\d{1,2}:\d{2})/i);
        if (arrM) arriveMin = labelToMinutes(arrM[1]);
        if (arriveMin === null) {
          const ts = findTimes(arrLine);
          if (ts.length > 0) arriveMin = ts[0];
        }
      }
    }
    if (departMin === null) {
      const at = anchorLine.match(/\bat\s+(\d{1,2}:\d{2})/i);
      if (at) departMin = labelToMinutes(at[1]);
    }
    if (departMin === null) return;
    seen.add(key);
    const arriveDateIso =
      arriveMin === null
        ? dateIso
        : deriveArrivalDate(fromCode, toCode, fromName, toName, dateIso, departMin, arriveMin);
    legs.push({
      kind: 'transport',
      mode: 'air',
      provider: 'Helicopter',
      serviceNumber: windowText.match(/\bRoute\s+(\d+)\b/)?.[1] ?? '',
      label: '',
      fromName,
      toName,
      dateIso,
      departMin,
      arriveMin,
      arriveDateIso,
      // The leg's reference: one printed inside the window, else
      // the reference printed nearest the leg's anchor line (a
      // manifest voucher printed above the segment headers belongs
      // to the leg it precedes), else the confirmation's.
      reference:
        extractReference(windowText) ?? referenceNearOffset(text, anchorOffset) ?? reference,
      departureUtc: localToUtc(fromCode, dateIso, departMin),
      arrivalUtc: arriveMin === null ? null : localToUtc(toCode, arriveDateIso, arriveMin),
    });
  };

  const lineOffsets: number[] = [];
  {
    let acc = 0;
    for (const l of lines) {
      lineOffsets.push(acc);
      acc += l.length + 1;
    }
  }

  lines.forEach((line, i) => {
    const windowText = lines.slice(Math.max(0, i - 6), Math.min(lines.length, i + 7)).join('\n');
    // A route line may end at its arrow, with the destination on
    // the next line (round 3, Nov 30, 2026); the two lines are
    // read as one.
    const joined =
      /(?:→|->)\s*$/.test(line) && i + 1 < lines.length ? line + ' ' + lines[i + 1].trim() : line;
    const paren = joined.match(
      /([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ .]*?)\s*\(([A-Z]{3})\)\s*(?:→|->)\s*([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ .]*?)\s*\(([A-Z]{3})\)/,
    );
    // Helicopter evidence: in the window, or in the line's own
    // Route label inside a text that passed the helicopter gate
    // above (a sector block's route line sits more than a window
    // away from the nearest heliport mention).
    if (
      paren &&
      (/helicopter|heliport/i.test(windowText) || /^\s*route\s*:/i.test(line))
    ) {
      build(paren[2], paren[4], paren[1].trim(), paren[3].trim(), windowText, line, lineOffsets[i]);
      return;
    }
    if (/helicopter/i.test(line)) {
      const bare = line.match(/\b([A-Z]{3})\s*(?:→|->)\s*([A-Z]{3})\b/);
      if (bare) build(bare[1], bare[2], bare[1], bare[2], line, line, lineOffsets[i]);
    }
  });

  // A multi stop bare route (round 3, Nov 30, 2026): one sector
  // prints "Route: OBY → KUS → RKV" with the first leg's departure
  // on a "Heli ETD OBY:" line and the second leg's times on a
  // "dep ... arr ..." line. Each leg is built from the window
  // with its own times relabeled into the ETD and ETA lines the
  // builder reads; the first leg prints no arrival and carries
  // none.
  const minutesLabel = (mins: number): string =>
    String(Math.floor(mins / 60)) + ':' + String(mins % 60).padStart(2, '0');
  // The sector block a route line sits in, bounded by the ruled
  // separator lines the booking prints between sectors: the
  // generic window would bleed the previous sector's ETA line
  // into this sector's first leg as a printed arrival it never
  // had.
  const sectorWindow = (idx: number): string => {
    let from = Math.max(0, idx - 6);
    for (let j = idx - 1; j >= Math.max(0, idx - 6); j--) {
      if (/^\s*(?:-{3,}|={3,})/.test(lines[j])) {
        from = j;
        break;
      }
      from = j;
    }
    let to = Math.min(lines.length, idx + 7);
    for (let j = idx + 1; j < Math.min(lines.length, idx + 7); j++) {
      if (/^\s*(?:-{3,}|={3,})/.test(lines[j])) {
        to = j;
        break;
      }
    }
    return lines.slice(from, to).join('\n');
  };
  lines.forEach((line, i) => {
    const m = line.match(/\b([A-Z]{3})\s*(?:→|->)\s*([A-Z]{3})\s*(?:→|->)\s*([A-Z]{3})\b/);
    if (!m) return;
    const windowText = sectorWindow(i);
    const heliEtd = windowText.match(/\bHeli\s+ETD\s+([A-Z]{3})\s*:\s*(.+)$/im);
    if (heliEtd && heliEtd[1] === m[1]) {
      const ts = findTimes(heliEtd[2]);
      if (ts.length > 0) {
        build(m[1], m[2], m[1], m[2], 'ETD: ' + minutesLabel(ts[0]) + '\n' + windowText, line, lineOffsets[i]);
      }
    }
    const depArr = windowText.match(/\bdep\s+(\d{1,2}:\d{2})\s+arr\s+(\d{1,2}:\d{2})/i);
    if (depArr) {
      build(
        m[2],
        m[3],
        m[2],
        m[3],
        'ETD: ' + depArr[1] + '\nETA: ' + depArr[2] + '\n' + windowText,
        line,
        lineOffsets[i],
      );
    }
  });

  // Layout A: Origin and Destination labels.
  for (let i = 0; i < lines.length; i++) {
    const origin = lines[i].match(/^\s*Origin\s*:\s*(.+?)\s*\(([A-Z]{3})\)/i);
    if (!origin) continue;
    for (let j = i + 1; j < Math.min(lines.length, i + 7); j++) {
      const dest = lines[j].match(/^\s*Destination\s*:\s*(.+?)\s*\(([A-Z]{3})\)/i);
      if (!dest) continue;
      const windowText = lines
        .slice(Math.max(0, i - 3), Math.min(lines.length, j + 4))
        .join('\n');
      if (/helicopter|heliport/i.test(windowText)) {
        build(origin[2], dest[2], origin[1].trim(), dest[1].trim(), windowText, lines[i], lineOffsets[i]);
      }
      break;
    }
  }
  return legs;
}

// ---------------------------------------------------------------------------
// Events embedded in a stay confirmation (defect R2-8, round 2,
// Nov 30, 2026). parseEvent refuses any text carrying check in and
// check out labels, and parseTier1 tries the event shapes only
// when no stay claimed the text, so an item sold inside a hotel
// confirmation was unreachable. Two narrow shapes run alongside a
// parsed stay:
//   - a cultural pass: a line labeled with "Pass:" naming the
//     place, and an "Entry Date:" line carrying one date and one
//     time; the pass number ("pass #SAV-4091") is its reference;
//   - a labeled moment: a two word label line ("Gear Check:
//     16.05.2027 at 19:00 local time (UTC+0) in the equipment
//     shed.") carrying exactly one year bearing date, one time,
//     and an "in the ..." place. The label blocklist keeps the
//     stay's own labeled fields from reading as moments.
// A multi day inclusion with no printed time and no venue (a dog
// sled expedition sold inside a lodge confirmation) still reads
// as nothing: the event shape needs a start time, and none is
// invented for it.
// ---------------------------------------------------------------------------

const EMBEDDED_LABEL_BLOCKLIST =
  /^(?:date|dates|time|room|room type|total|balance|balance paid|check-in|check-out|check in|check out|accommodation|guest|guests|booking id|confirmation code|entry date|pickup|drop-off|drop off|route|origin|destination|etd|eta|subject|from|to|cc)$/i;

function parseEmbeddedEvents(text: string, reference: string | null): ParsedEvent[] {
  const out: ParsedEvent[] = [];
  const lines = text.split(/\r?\n/);
  const docOrder = numericDateOrderFor(text);

  const entryIdx = lines.findIndex((l) => /^\s*entry\s+date\s*:/i.test(l));
  if (entryIdx >= 0) {
    const tokens = findStayDateTokens(lines[entryIdx], docOrder).filter((t) => t.year !== null);
    const times = findTimes(lines[entryIdx]);
    if (tokens.length === 1 && times.length >= 1) {
      let title = '';
      for (let i = entryIdx - 1; i >= Math.max(0, entryIdx - 4); i--) {
        const m = lines[i].match(/\bpass\s*:\s*(.+)$/i);
        if (m) {
          title = m[1].trim();
          break;
        }
      }
      const clean = title ? cleanEventText(title) : null;
      if (clean) {
        const ref = text.match(/\bpass\s+#\s*([A-Z0-9][A-Z0-9-]{3,})/i);
        out.push({
          kind: 'event',
          title: clean,
          venue: clean,
          provider: 'Event',
          dateIso: isoFromParts(tokens[0].year as number, tokens[0].month, tokens[0].day),
          startMin: times[0],
          endMin: null,
          doorsMin: null,
          section: '',
          row: '',
          seat: '',
          reference: ref ? ref[1] : '',
        });
      }
    }
  }

  for (const line of lines) {
    const m = line.match(/^\s*([A-Z][A-Za-zÀ-ÿ]+(?:\s+[A-Za-zÀ-ÿ]+)+)\s*:\s+(.+)$/);
    if (!m) continue;
    const label = m[1].trim();
    if (EMBEDDED_LABEL_BLOCKLIST.test(label)) continue;
    const rest = m[2];
    const tokens = findStayDateTokens(rest, docOrder).filter((t) => t.year !== null);
    if (tokens.length !== 1) continue;
    const times = findTimes(rest);
    if (times.length !== 1) continue;
    const place = rest.match(/\bin the\s+([^.,(]+)/i);
    if (!place) continue;
    const venue = ('the ' + place[1].trim()).trim();
    const title = cleanEventText(label);
    if (!title || !venue) continue;
    out.push({
      kind: 'event',
      title,
      venue,
      provider: 'Event',
      dateIso: isoFromParts(tokens[0].year as number, tokens[0].month, tokens[0].day),
      startMin: times[0],
      endMin: null,
      doorsMin: null,
      section: '',
      row: '',
      seat: '',
      reference: reference ?? '',
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Entry points.
//
// parseTier1 keeps its result type and its output for any text the legacy
// rules already parse, with two recorded changes: the Booking.com shape
// is tried before the legacy stay rules (its booking number is a field
// the legacy extractor cannot read), and an optional knownCities
// argument extends the gazetteer parsed flight cities are validated
// against (the place catalog is always included). When the legacy stay
// rules return null, the dedicated Airbnb shape is tried.
// Tier1Result.reference is still the legacy extractReference value.
//
// parseTier1Extended returns every tier 1 shape, including trains and events,
// with notes. A train or event reading is dropped, with a note, when another
// shape already claimed the same text, so one paste is never read two ways.
// ---------------------------------------------------------------------------

export type ParsedTier1Booking = ParsedBooking;

export interface Tier1ExtendedResult {
  bookings: ParsedTier1Booking[];
  reference: string | null;
  notes: string[];
}

// Airbnb and Booking.com anchors exclude each other, so at most one matches.
function parseDedicatedStay(text: string): ParsedStay | null {
  return parseAirbnbStay(text) ?? parseBookingComStay(text);
}

// Assigns the one printed total paid to the one booking it belongs
// to. With a single booking kind present that is unambiguous. In a
// combined flight and stay paste, the total belongs to the booking
// whose section most recently started above the total line (a flight
// section starts at its first flight number, a stay section at its
// property name); a total printed above both sections belongs to
// neither and is left unassigned rather than guessed. A flight total
// lands on the first segment only: it covers every segment, and
// stamping each one would multiply it in the cost rollups.
// fix/stay-section-name-lookup: the stay line is located case
// insensitively, so an all caps printed name matches its display
// cased propertyName.
// fix/section-boundary-flight-detector: the flight line finders
// below use lineHasFlightToken, the parser's own flight token rule.
//
// fix/total-paid-multi-stay (GPT 3): with several stays present,
// assignTotalPaid runs its section position rule against the stays'
// sections (and the flight's) instead of defaulting to the flight;
// a total whose section cannot be determined is left unassigned,
// per the function's own header.
function assignTotalPaid(text: string, flights: ParsedFlight[], stays: ParsedStay[]): void {
  const paid = extractTotalPaid(text);
  if (!paid) return;
  const setFlight = (): void => {
    if (flights.length > 0) {
      flights[0].totalPaidAmount = paid.amount;
      flights[0].totalPaidCurrency = paid.currency;
    }
  };
  const setStay = (stay: ParsedStay): void => {
    stay.totalPaidAmount = paid.amount;
    stay.totalPaidCurrency = paid.currency;
  };
  // The paid line is the label line, whether the money sits on it or
  // on the following line under a bare label ending in a colon (the
  // layout extractTotalPaid already reads: "Total paid:" over
  // "USD 240.00"). Requiring the tokens on the label line itself
  // left paidLine at -1 for that layout, so in a combined paste the
  // total was assigned to neither booking.
  const findPaidLine = (lines: string[]): number =>
    lines.findIndex(
      (l, idx) =>
        TOTAL_PAID_PHRASES.some((re) => re.test(l)) &&
        (moneyTokensIn(l).length > 0 ||
          (/:\s*$/.test(l) && idx + 1 < lines.length && moneyTokensIn(lines[idx + 1]).length > 0)),
    );
  // A stay's section starts at its property name line, located case
  // insensitively (fix/stay-section-name-lookup).
  const findStayLine = (lines: string[], stay: ParsedStay): number => {
    const nameLower = stay.propertyName.trim().toLowerCase();
    return lines.findIndex((l) => nameLower !== '' && l.toLowerCase().includes(nameLower));
  };
  if (flights.length === 0 && stays.length === 1) {
    setStay(stays[0]);
    return;
  }
  if (flights.length === 0 && stays.length > 1) {
    // Multiple stays, no flights: run the section position rule
    // against each stay's property name line to find which section
    // the total sits in; a total whose section cannot be determined
    // is left unassigned.
    const lines = text.split(/\r?\n/);
    const paidLine = findPaidLine(lines);
    if (paidLine < 0) return;
    let bestStay: ParsedStay | null = null;
    let bestLine = -1;
    for (const stay of stays) {
      const stayLine = findStayLine(lines, stay);
      if (stayLine >= 0 && stayLine <= paidLine && stayLine > bestLine) {
        bestLine = stayLine;
        bestStay = stay;
      }
    }
    if (bestStay) setStay(bestStay);
    return;
  }
  if (stays.length === 0) {
    setFlight();
    return;
  }
  // At least one stay and flights present.
  const stay = stays.length === 1 ? stays[0] : null;
  if (stay) {
    // Single stay + flights: original section position logic.
    const lines = text.split(/\r?\n/);
    const paidLine = findPaidLine(lines);
    const flightLine = lines.findIndex((l) => lineHasFlightToken(l));
    const stayLine = findStayLine(lines, stay);
    const flightStarts = flightLine >= 0 && flightLine <= paidLine;
    const stayStarts = stayLine >= 0 && stayLine <= paidLine;
    if (flightStarts && stayStarts) {
      if (flightLine > stayLine) setFlight();
      else setStay(stay);
    } else if (flightStarts) {
      setFlight();
    } else if (stayStarts) {
      setStay(stay);
    }
    return;
  }
  // Multiple stays + flights: run the section position rule
  // against each stay's property name line and the flight line.
  const lines = text.split(/\r?\n/);
  const paidLine = findPaidLine(lines);
  if (paidLine < 0) return;
  const flightLine = lines.findIndex((l) => lineHasFlightToken(l));
  // Find the section (flight or stay) whose start line is closest
  // to and at or before the paid line.
  let bestTarget: { kind: 'flight' } | { kind: 'stay'; stay: ParsedStay } | null = null;
  let bestLine = -1;
  if (flightLine >= 0 && flightLine <= paidLine && flightLine > bestLine) {
    bestLine = flightLine;
    bestTarget = { kind: 'flight' };
  }
  for (const s of stays) {
    const sLine = findStayLine(lines, s);
    if (sLine >= 0 && sLine <= paidLine && sLine > bestLine) {
      bestLine = sLine;
      bestTarget = { kind: 'stay', stay: s };
    }
  }
  if (bestTarget) {
    if (bestTarget.kind === 'flight') setFlight();
    else setStay(bestTarget.stay);
  }
}

// ---------------------------------------------------------------------------
// AI import blocks.
//
// A traveler's own AI (ChatGPT, Claude, Gemini, ...) plans the trip in
// chat and hands back one document in the format the prompt in
// parse/ai-prompt.ts teaches: a first line naming the document, then
// one block per booking, blocks separated by a line of three or more
// dashes. The whole text rules below read a paste as ONE confirmation:
// they resolve a stay's name and the document reference across the
// full text, so a multi booking document read whole misnames the stay
// and stamps every booking with the first reference found. The block
// path therefore splits the document first and runs the unchanged
// whole text rules on each block alone, which keeps every block's own
// name, dates, and reference its own.
//
// Each block may end with a "Notes:" section: the AI's reasoning, the
// alternatives it weighed, and the booking link (bookings carry no
// link field, so the link travels in the notes, where the expansion
// renders and linkifies it). The notes are lifted out BEFORE the
// block is parsed, so their prose can never be misread as a booking
// field (a date in a note is not a schedule date), and are stamped on
// every booking the block yields as ParsedBooking.notes; apply then
// stores them as the item's notes. A block that yields no booking
// contributes nothing, notes included.
// ---------------------------------------------------------------------------

export const AI_IMPORT_MARKER = 'Improv Itinerary import';

const AI_BLOCK_SEPARATOR = /^\s*-{3,}\s*$/;
const AI_NOTES_LABEL = /^\s*notes?\s*:\s*(.*)$/i;
const AI_NOTES_CAP = 4000;

export interface AiImportBlock {
  // The block's booking lines, with its Notes section removed.
  text: string;
  // The block's Notes text, '' when the block carries none.
  notes: string;
}

export function splitAiImportBlocks(text: string): AiImportBlock[] | null {
  const lines = text.split('\n');
  const firstIdx = lines.findIndex((l) => l.trim() !== '');
  if (firstIdx < 0) return null;
  if (lines[firstIdx].trim().toLowerCase() !== AI_IMPORT_MARKER.toLowerCase()) return null;
  const rawBlocks: string[][] = [[]];
  for (const line of lines.slice(firstIdx + 1)) {
    if (AI_BLOCK_SEPARATOR.test(line)) rawBlocks.push([]);
    else rawBlocks[rawBlocks.length - 1].push(line);
  }
  const blocks: AiImportBlock[] = [];
  for (const raw of rawBlocks) {
    const notesAt = raw.findIndex((l) => AI_NOTES_LABEL.test(l));
    let notes = '';
    let body = raw;
    if (notesAt >= 0) {
      const first = raw[notesAt].match(AI_NOTES_LABEL)?.[1] ?? '';
      notes = [first, ...raw.slice(notesAt + 1)].join('\n').trim().slice(0, AI_NOTES_CAP);
      body = raw.slice(0, notesAt);
    }
    const blockText = body.join('\n').trim();
    if (blockText === '' && notes === '') continue;
    blocks.push({ text: blockText, notes });
  }
  return blocks;
}

// German stay labels read as the English ones the stay rules know: only a
// whole line that starts with the label and a colon is changed, and a night
// count in words ("2 Nächte") reads as "2 nights". Other languages are
// already covered by their own labels or are filed in
// docs/import-battery-misses.md.
function normalizeStayLabels(text: string): string {
  return text
    .replace(/^([ \t]*)Anreise[ \t]*:/gim, '$1Check-in:')
    .replace(/^([ \t]*)Abreise[ \t]*:/gim, '$1Check-out:')
    .replace(/\b(\d{1,2})[ \t]+N(?:ä|ae)chte?\b/gi, '$1 nights')
    // "à 09h20" (French clock): only after a word that introduces a time, so a
    // duration like "5h30" is never turned into a clock time.
    .replace(/((?:^|[\s,])(?:à|a|um|dès|vers)[ \t]+)([01]?\d|2[0-3])h([0-5]\d)\b/gi, '$1$2:$3')
    // "vertrek 08:12, aankomst 08:55" (Dutch) reads as a time range.
    .replace(/\b(?:vertrek|abfahrt)[ \t]+(\d{1,2}:\d{2})[ \t]*,?[ \t]*(?:aankomst|ankunft)[ \t]+(\d{1,2}:\d{2})/gi, '$1 - $2')
    // "à 09:20, arrivée à 11:00" and "um 09:20, Ankunft um 11:00" read as a time range.
    .replace(/(?:^|[\s,])(?:à|a|um)[ \t]+(\d{1,2}:\d{2})[ \t]*,?[ \t]*(?:arriv[ée]e|ankunft)[ \t]+(?:à|a|um)[ \t]+(\d{1,2}:\d{2})/gim, ' $1 - $2')
    // Ticket receipts print a four digit clock after its own label: "Dep 0645   Arr 1005".
    .replace(/\b(Dep|Depart|Departs|Departure|Arr|Arrive|Arrives|Arrival|ETD|ETA)[ \t]*:?[ \t]+([01]\d|2[0-3])([0-5]\d)\b(?!:)/g, '$1 $2:$3');
}

export function parseTier1(text: string, knownCities: readonly string[] = []): Tier1Result {
  // The paste is normalized before any rule reads it (round 3,
  // Nov 30, 2026): transfer encodings and HTML entities decoded,
  // and sections the mail itself declares dead (superseded,
  // voided, annulled) blanked, so no rule below can import them.
  text = normalizeStayLabels(blankDeadSections(normalizePasteText(text)));
  // An AI import document is read block by block (see above); any
  // other paste takes the whole text path unchanged.
  const blocks = splitAiImportBlocks(text);
  if (blocks !== null) {
    const bookings: ParsedBooking[] = [];
    let reference: string | null = null;
    for (const block of blocks) {
      if (block.text === '') continue;
      const result = parseTier1Whole(block.text, knownCities);
      if (reference === null) reference = result.reference;
      for (const booking of result.bookings) {
        if (block.notes !== '') booking.notes = block.notes;
        bookings.push(booking);
      }
    }
    return { bookings, reference };
  }
  return parseTier1Whole(text, knownCities);
}

function parseTier1Whole(text: string, knownCities: readonly string[] = []): Tier1Result {
  const reference = extractReference(text) ?? '';
  // The flight pass reads a header stripped copy (defect R2-1):
  // mail headers are not itinerary content, and a booking number
  // in a Subject line must never anchor a flight.
  const strippedText = stripMailHeaders(text);
  const flightCities = [...CATALOG_CITY_NAMES, ...knownCities];
  // Fix B: a paste split into leg sections is read per section by
  // the flight and train readers, each section with its own
  // reference, so one booking's labeled times can never enter
  // another booking's chunk. Every other reader below keeps the
  // whole text (split stays resolve names and references whole).
  const legSections = splitLegSections(strippedText);
  const proseFlights = legSections
    ? legSections.flatMap((section) =>
        parseFlights(section, legSectionReference(section), flightCities),
      )
    : parseFlights(strippedText, reference, flightCities);
  // Transposed markdown flight tables (Fix A, Dec 3, 2026) are read
  // by the pivot pre pass above and merged in: a leg printed both in
  // a table and in prose is the same leg, so the merge dedupes on
  // parseFlights' own leg key (flightNumber|date|from|to), prose
  // first, and table legs keep their column order after it.
  const tableFlights = parseTransposedTableFlights(strippedText, reference, flightCities);
  let flights = proseFlights;
  if (tableFlights.length > 0) {
    const legKeyOf = (f: ParsedFlight): string =>
      f.flightNumber + '|' + f.dateIso + '|' + f.fromCode + '|' + f.toCode;
    const merged = [...proseFlights];
    const indexByKey = new Map(merged.map((f, i) => [legKeyOf(f), i] as const));
    for (const f of tableFlights) {
      const key = legKeyOf(f);
      const at = indexByKey.get(key);
      if (at === undefined) {
        indexByKey.set(key, merged.length);
        merged.push(f);
      } else if (merged[at].reference === '' && f.reference !== '') {
        // The same leg read twice: a single leg table is also
        // readable by the prose pass, but only the pivot sees the
        // leg's own Confirmation cell (the table separator defeats
        // the global reference extractor, Fix D's defect), so the
        // table copy's reference wins in place, order unchanged.
        merged[at] = { ...merged[at], reference: f.reference };
      }
    }
    flights = merged;
  }
  // The dedicated Booking.com shape wins over the legacy stay rules
  // when its markers are present (Booking.com plus a printed booking
  // number): the legacy reference extractor does not read the
  // "Booking number" label, so on a paste the legacy shape matched
  // first the booking number was silently dropped before the stay
  // ever reached the vault (thin input audit, Nov 29, 2026). Airbnb
  // keeps the legacy first order; its shape is tried on a legacy miss.
  // A paste carrying two or more stay blocks (a split stay, defect
  // D6) is read block by block when no dedicated shape claims it.
  let stays: ParsedStay[];
  const dedicatedStay = parseBookingComStay(text);
  if (dedicatedStay) {
    stays = [dedicatedStay];
  } else {
    const blocks = parseStayBlocks(text, reference);
    if (blocks.length >= 1) {
      stays = blocks;
    } else {
      const single = parseStay(text, reference) ?? parseDedicatedStay(text);
      stays = single ? [single] : [];
    }
  }
  // Stays printed as an HTML table (round 3, Nov 30, 2026) are
  // read when no line based shape claimed the text.
  if (stays.length === 0) {
    const table = parseTableStays(text, reference);
    if (table.length > 0) stays = table;
  }
  // A multipart paste prints the same stay once per MIME part
  // (round 3, defect R3-16): dedupe on the stay's identity, name
  // and both dates, keeping the first copy, so the duplication is
  // resolved here at parse instead of relying on the apply step.
  {
    const staySeen = new Set<string>();
    stays = stays.filter((s) => {
      const key = s.propertyName + '|' + s.checkInDate + '|' + s.checkOutDate;
      if (staySeen.has(key)) return false;
      staySeen.add(key);
      return true;
    });
  }
  const firstStay = stays.length > 0 ? stays[0] : null;
  // fix/total-paid-multi-stay: pass all stays so the section
  // position rule runs even with several stays present.
  assignTotalPaid(text, flights, stays);
  assignCancellationDeadline(text, flights, stays.length === 1 ? stays[0] : null);
  assignFlightArrival(text, flights, firstStay);

  // Trains: the classic single leg shape, or the multi leg rail
  // voucher shape (defect D9). Never read alongside flights: a
  // flight chunk's times are not a train.
  let trains: ParsedTrain[] = [];
  if (legSections) {
    // Per section the flights.length === 0 guard becomes per
    // section in effect: a section's own flight never suppresses
    // another section's train, and a section that reads as a
    // flight is not re-read as a train (the classic and table
    // shapes both require their own anchors inside the section).
    trains = legSections.flatMap((section) => {
      const sectionReference = legSectionReference(section);
      const classic = parseTrain(section);
      if (classic) return [classic];
      const table = parseTableTrain(section, sectionReference);
      if (table) return [table];
      return parseRailLegs(section, sectionReference);
    });
  } else if (flights.length === 0) {
    const classic = parseTrain(text);
    if (classic) {
      trains = [classic];
    } else {
      const rail = parseRailLegs(text, reference);
      if (rail.length > 0) {
        trains = rail;
      } else {
        const table = parseTableTrain(text, reference);
        trains = table ? [table] : [];
      }
    }
  }
  const transportSeen = new Set<string>();
  const transports = [
    ...parseTransports(text, reference),
    ...parseAirLegs(text, reference, flights),
  ].filter((t) => {
    const key =
      t.dateIso + '|' + t.departMin + '|' + t.fromName.toLowerCase() + '|' + t.toName.toLowerCase();
    if (transportSeen.has(key)) return false;
    transportSeen.add(key);
    return true;
  });
  // Events and guided activities: read only when no flight or stay
  // claimed the text, so a stay confirmation mentioning a tour is
  // not read twice. They coexist with trains and transports: a
  // combined rail and guided walk confirmation is both (Selene's
  // Toledo day trip, Nov 30, 2026).
  let events: ParsedEvent[] = [];
  if (flights.length === 0 && stays.length === 0) {
    const event = parseEvent(text) ?? parseActivity(text) ?? parseEventFreeFlow(text);
    if (event) events = [event];
  }
  // Items embedded in a stay confirmation (a museum pass, a gear
  // check) ride alongside the stay (defect R2-8, round 2).
  if (stays.length > 0) {
    events = [...events, ...parseEmbeddedEvents(text, reference)];
  }

  const bookings: ParsedBooking[] = [
    ...flights,
    ...stays,
    ...trains,
    ...transports,
    ...events,
  ];
  return { bookings, reference: reference || null };
}

export function parseTier1Extended(text: string): Tier1ExtendedResult {
  const base = parseTier1(text);
  const notes: string[] = [];
  if (base.bookings.length === 0) notes.push('Tier 1 rules found no bookings.');
  return { bookings: [...base.bookings], reference: base.reference, notes };
}

// Every tier 1 shape is a ParsedBooking apply.ts can store today
// (trains, events, and transports gained apply branches with the
// simulated traveler fixes, Nov 30, 2026). Kept as the narrowing
// seam services/parse.ts splits applicable bookings from extras by:
// nothing tier 1 reads is an extra any more.
export function isLegacyBooking(b: ParsedTier1Booking): b is ParsedBooking {
  return (
    b.kind === 'flight' ||
    b.kind === 'hotel' ||
    b.kind === 'train' ||
    b.kind === 'event' ||
    b.kind === 'transport'
  );
}

// The local date a booking belongs to, for finding or creating its day.
export function tier1BookingDate(b: ParsedTier1Booking): string {
  switch (b.kind) {
    case 'flight':
      return b.dateIso;
    case 'hotel':
      return b.checkInDate;
    case 'train':
      return b.dateIso;
    case 'event':
      return b.dateIso;
    case 'transport':
      return b.dateIso;
    default: {
      const unhandled: never = b;
      throw new Error('Unhandled booking kind: ' + String((unhandled as { kind?: unknown }).kind));
    }
  }
}

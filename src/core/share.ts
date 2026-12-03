// Sanitized share view for family viewers.
//
// Two layers, and callers must run both:
//   const view = sanitizeTripForShare(trip, days, items);
//   assertShareSafe(view); // throws ShareSafetyError, so the share fails closed
// 1. sanitizeTripForShare builds a fresh ShareTrip field by field from an
//    explicit allowlist. Source objects are never spread, cloned, or iterated,
//    so fields added to types.ts later, or smuggled in at runtime, cannot
//    reach the payload. This includes nested BookingDetails and cutoffs.
// 2. assertShareSafe re-checks the built ShareTrip — never the source objects —
//    against the classes the UI must never publish: prices, booking
//    references, contact details, and street addresses. A finding is a defect
//    in the sanitizer, or a leak through an allowlisted field (a title is
//    allowlisted, so a phone number typed into a title is caught here). This
//    second check exists so a mistake in the allowlist is caught at the
//    boundary, not by a family member.
//
// ShareTrip is frozen. The UI cannot add fields to the shared payload by
// accident; only sanitizeTripForShare can build one.
//
// This module imports types only. It does no fetching, routing, or rendering.
import type { BookingDetails, Day, Item, ItemKind, Trip } from './types';

export type ShareFindingCategory =
  | 'currency'
  | 'reference'
  | 'email'
  | 'phone'
  | 'street-address'
  | 'unexpected-field'
  | 'unserializable';

export interface ShareFinding {
  category: ShareFindingCategory;
  match: string;
}

// Matches are masked in the error message, so assertShareSafe cannot itself
// become a way to print a reference, address, or phone number.
function mask(s: string): string {
  if (s.length <= 4) return '****';
  return s.slice(0, 2) + '*'.repeat(s.length - 4) + s.slice(-2);
}

export class ShareSafetyError extends Error {
  // Full matches are kept here so a test can name the category that failed;
  // the message only carries the (masked) category and a masked sample.
  readonly findings: readonly ShareFinding[];

  constructor(findings: ShareFinding[]) {
    super(
      'Share payload blocked, ' +
        findings.length +
        ' finding(s): ' +
        findings
          .map((f) =>
            f.category === 'unexpected-field' || f.category === 'unserializable'
              ? f.category + ' at ' + f.match
              : f.category + ' "' + mask(f.match) + '"',
          )
          .join(', '),
    );
    this.name = 'ShareSafetyError';
    this.findings = Object.freeze(findings.slice());
  }
}

export interface ShareItem {
  readonly kind: ItemKind;
  readonly title: string;
  readonly startMin: number | null;
  readonly endMin: number | null;
  readonly fromCity: string | null;
  readonly toCity: string | null;
}

export interface ShareDay {
  readonly date: string;
  readonly items: readonly ShareItem[];
}

export interface ShareTrip {
  readonly days: readonly ShareDay[];
}

// Note: Trip.title and Trip.destinations are not on the allowlist and are
// intentionally absent. A trip title like "Japan, budget $4,200" is free text.

// Everything the share view is allowed to show, and nothing else. Add a field
// here only after checking it against the forbidden classes below.
const SHARE_TRIP_KEYS: readonly string[] = ['days'];
const SHARE_DAY_KEYS: readonly string[] = ['date', 'items'];
const SHARE_ITEM_KEYS: readonly string[] = [
  'kind',
  'title',
  'startMin',
  'endMin',
  'fromCity',
  'toCity',
];

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_MINUTE = 2 * 1440;
const MAX_TEXT = 200;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/g;
// Zero width and soft hyphen characters. These are used to split a phone
// number or a reference so a pattern scan misses it. The set also covers
// the combining grapheme joiner (U+034F), the Mongolian vowel separator
// (U+180E), the invisible operators (U+2061 to U+2064), and the Unicode
// tag characters (U+E0000 to U+E007F), which can smuggle text past a scan
// while rendering as nothing.
const INVISIBLE_CHARS = /[\u00AD\u034F\u180E\u200B-\u200D\u2060-\u2064\uFEFF\u{E0000}-\u{E007F}]/gu;

function cleanText(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.replace(INVISIBLE_CHARS, '').replace(CONTROL_CHARS, ' ').trim();
  return t.length > 0 ? t.slice(0, MAX_TEXT) : null;
}

function safeMinute(v: unknown): number | null {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MAX_MINUTE
    ? v
    : null;
}

function safeNumber(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

// This reads exactly one named property and nothing else from the booking.
function cityField(booking: BookingDetails | null, key: 'fromCity' | 'toCity'): string | null {
  if (booking === null || typeof booking !== 'object') return null;
  return cleanText(booking[key]);
}

const ITEM_KINDS: readonly ItemKind[] = ['anchor', 'bench', 'booking'];

// The regex alone accepts month 13. A share payload must carry real dates.
export function isRealIsoDate(v: unknown): v is string {
  if (typeof v !== 'string' || !ISO_DATE.test(v)) return false;
  const y = Number(v.slice(0, 4));
  const mo = Number(v.slice(5, 7));
  const d = Number(v.slice(8, 10));
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

// A present but malformed time means the record is corrupt; withhold the item
// rather than publishing it with a silently nulled time.
function timesWellFormed(item: Item): boolean {
  return (
    (item.startMin === null || safeMinute(item.startMin) !== null) &&
    (item.endMin === null || safeMinute(item.endMin) !== null)
  );
}

function isShareable(item: Item, tripId: string): boolean {
  return (
    timesWellFormed(item) &&
    item.tripId === tripId &&
    // Private items never leave the device, whatever their content.
    item.visibility === 'shared' &&
    // Dropped items would tell family the wrong place.
    (item.status === 'planned' || item.status === 'done') &&
    // Branch items belong to an undecided or alternative plan. Resolving the
    // selected option needs Branch records, which this signature does not
    // take. They are withheld rather than guessed.
    item.branchId == null &&
    ITEM_KINDS.includes(item.kind)
  );
}

function compareItems(a: Item, b: Item): number {
  const sa = safeMinute(a.startMin);
  const sb = safeMinute(b.startMin);
  if (sa !== sb) {
    if (sa === null) return 1;
    if (sb === null) return -1;
    return sa - sb;
  }
  return safeNumber(a.sortOrder) - safeNumber(b.sortOrder);
}

function toShareItem(item: Item): ShareItem {
  const booking = item.kind === 'booking' ? item.booking : null;
  return Object.freeze({
    kind: item.kind,
    title: cleanText(item.title) ?? '',
    startMin: safeMinute(item.startMin),
    endMin: safeMinute(item.endMin),
    fromCity: cityField(booking, 'fromCity'),
    toCity: cityField(booking, 'toCity'),
  });
}

export function sanitizeTripForShare(trip: Trip, days: Day[], items: Item[]): ShareTrip {
  const tripId = trip.id;
  const dayById = new Map<string, Day>();
  for (const day of days) {
    if (day.tripId !== tripId) continue;
    if (!isRealIsoDate(day.date)) continue;
    if (dayById.has(day.id)) continue;
    dayById.set(day.id, day);
  }
  const itemsByDay = new Map<string, Item[]>();
  for (const item of items) {
    if (!isShareable(item, tripId) || !dayById.has(item.dayId)) continue;
    const list = itemsByDay.get(item.dayId);
    if (list) list.push(item);
    else itemsByDay.set(item.dayId, [item]);
  }
  const shareDays: ShareDay[] = [...dayById.values()]
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .map((day) =>
      Object.freeze({
        date: day.date,
        items: Object.freeze(
          (itemsByDay.get(day.id) ?? []).slice().sort(compareItems).map(toShareItem),
        ),
      }),
    );
  return Object.freeze({ days: Object.freeze(shareDays) });
}

// --- The scan: a backstop, not a substitute for the allowlist. -------------

// Everything in the allowlist is assumed to be text until this check proves
// otherwise. Patterns are deliberately broad: they must fail closed, even if
// that means a flight number or a phrase like "2 street food" is blocked.
// The UI cannot publish a payload until assertShareSafe returns.

const CURRENCY_CODES =
  'USD|EUR|GBP|JPY|CNY|RMB|CAD|AUD|NZD|MXN|INR|CHF|SEK|NOK|DKK|KRW|BRL|ZAR|SGD|HKD|THB|VND|KHR';

const PATTERNS: ReadonlyArray<{ category: ShareFindingCategory; re: RegExp }> = [
  // $12, US$ 12, €120, ¥3,800
  { category: 'currency', re: /(?:US|CA|AU|NZ|HK|S|R)?[$€£¥₹₩₽₺₫₱฿¢]\s?\d/gi },
  // 400฿, 250.000₫ (symbol after the amount, common in Southeast Asia)
  { category: 'currency', re: /\d[\d.,]*\s?[$€£¥₹₩₽₺₫₱฿¢]/gi },
  // 120 EUR, 50 dollars, 500 baht
  {
    category: 'currency',
    re: new RegExp(
      '(?<![A-Za-z0-9])\\d[\\d.,]*\\s?(?:' +
        CURRENCY_CODES +
        '|dollars?|bucks|euros?|pounds?|yen|pesos?|rupees?|baht|dong|riel)\\b',
      'gi',
    ),
  },
  // USD 120
  { category: 'currency', re: new RegExp('\\b(?:' + CURRENCY_CODES + ')\\s?\\d', 'gi') },

  // Mixed upper case and digit tokens of 6 or more characters, such as
  // PNRs (K7QX2P) and confirmation codes (HTL-88213). A flight number like
  // UA1234 also trips this. That is accepted, because it fails closed.
  {
    category: 'reference',
    re: /(?<![A-Za-z0-9-])(?=[A-Z0-9-]{6,}(?![A-Za-z0-9-]))(?=[A-Z0-9-]*\d)(?=[A-Z0-9-]*[A-Z])[A-Z0-9]+(?:-[A-Z0-9]+)*(?![A-Za-z0-9-])/gi,
  },
  // Long digit runs, such as hotel confirmations and card fragments.
  { category: 'reference', re: /(?<!\d)\d{7,}(?!\d)/g },
  // Labelled references, such as "conf # ab12cd" or "ref: 4471x"
  {
    category: 'reference',
    re: /\b(?:conf(?:irmation)?|ref(?:erence)?|pnr|record\s+locator|booking\s+(?:code|no|number|ref))\b\s*(?:#|no\.?|number|code)?\s*[#:]\s*=?[A-Za-z0-9-]*\d[A-Za-z0-9-]{4,}/gi,
  },

  { category: 'email', re: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi },

  // +1 (520) 555-0142, 520-555-0142
  { category: 'phone', re: /(?<!\d)(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}(?!\d)/g },
  // +44 20 7946 0958
  { category: 'phone', re: /(?<!\d)\+\d{1,3}(?:[\s.-]?\(?\d{1,4}\)?){2,5}(?!\d)/g },

  // House number first, such as "123 Main St" or "12 Rue de la Paix"
  {
    category: 'street-address',
    re: /\b\d{1,6}[A-Za-z]?\s+(?:[A-Za-z0-9.'-]+\s+){0,4}?(?:street|st|avenue|ave|road|rd|boulevard|blvd|lane|ln|drive|dr|court|ct|place|pl|terrace|ter|highway|hwy|parkway|pkwy|way|square|sq|circle|cir)\b/gi,
  },
  // Street word first, such as "Rue de la Paix" or "Calle Mayor 12"
  {
    category: 'street-address',
    re: /\b(?:rue|calle|carrer|avenida|rua|chemin)\s+(?:de\s+|del\s+|la\s+|des\s+|do\s+|da\s+)?[A-Za-zÀ-ÿ]{2,}/gi,
  },
  // German street names, such as "Friedrichstraße 12"
  { category: 'street-address', re: /\b[A-Za-zÀ-ÿ]+(?:straße|strasse|gasse|weg|platz)\s+\d+/gi },
  // PO Box 123
  { category: 'street-address', re: /\bP\.?\s?O\.?\s+Box\s+\d+/gi },
];

// NFKC folds full width digits and letters onto their ASCII forms, and
// strips the invisible characters that could hide a phone number or reference
// token from a scan, so a title hiding in an allowlisted field is still caught.
function NFKC_FOLD(s: string): string {
  return s.normalize('NFKC').replace(INVISIBLE_CHARS, '');
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function collectStrings(v: unknown, out: string[]): void {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => collectStrings(x, out));
  else if (isObject(v)) {
    for (const k of Object.keys(v)) {
      out.push(k);
      collectStrings(v[k], out);
    }
  }
}

function checkShape(wire: unknown, out: ShareFinding[]): void {
  const bad = (path: string): void => {
    out.push({ category: 'unexpected-field', match: path });
  };
  const extraKeys = (obj: Record<string, unknown>, allowed: readonly string[], path: string): void => {
    for (const k of Object.keys(obj)) {
      if (!allowed.includes(k)) bad(path ? path + '.' + k : k);
    }
  };

  if (!isObject(wire)) return bad('(root)');
  extraKeys(wire, SHARE_TRIP_KEYS, '');
  if (!Array.isArray(wire.days)) return bad('days');

  wire.days.forEach((day: unknown, i: number) => {
    const p = 'days[' + i + ']';
    if (!isObject(day)) return bad(p);
    extraKeys(day, SHARE_DAY_KEYS, p);
    if (typeof day.date !== 'string' || !ISO_DATE.test(day.date)) bad(p + '.date');
    if (!Array.isArray(day.items)) return bad(p + '.items');
    day.items.forEach((item: unknown, j: number) => {
      const q = p + '.items[' + j + ']';
      if (!isObject(item)) return bad(q);
      extraKeys(item, SHARE_ITEM_KEYS, q);
      if (typeof item.kind !== 'string' || !ITEM_KINDS.includes(item.kind as ItemKind)) {
        bad(q + '.kind');
      }
      if (typeof item.title !== 'string') bad(q + '.title');
      if (
        item.startMin !== null &&
        (typeof item.startMin !== 'number' || !Number.isInteger(item.startMin))
      ) {
        bad(q + '.startMin');
      }
      if (
        item.endMin !== null &&
        (typeof item.endMin !== 'number' || !Number.isInteger(item.endMin))
      ) {
        bad(q + '.endMin');
      }
      if (item.fromCity !== null && typeof item.fromCity !== 'string') bad(q + '.fromCity');
      if (item.toCity !== null && typeof item.toCity !== 'string') bad(q + '.toCity');
    });
  });
}

// Runs the scan patterns over one string, with the same NFKC folding and
// invisible character stripping the assertion uses. Other modules (the
// export editions) use this to check free text fields they are about to
// publish under their own rules.
function textFindings(text: string): ShareFinding[] {
  const folded = NFKC_FOLD(text);
  const out: ShareFinding[] = [];
  for (const p of PATTERNS) {
    for (const m of folded.matchAll(p.re)) {
      if (m[0].length > 0) out.push({ category: p.category, match: m[0] });
    }
  }
  return out;
}

// Finding descriptions for one string, in the same masked form the
// ShareSafetyError message uses. An empty array means the text is clean.
export function shareTextFindings(text: string): string[] {
  return textFindings(text).map((f) => f.category + ' "' + mask(f.match) + '"');
}

export function assertShareSafe(shareModel: ShareTrip): void {
  // Serialisation rejects some values before they can be scanned.
  const findings: ShareFinding[] = [];
  let serialized: string | undefined;
  let wire: unknown;
  try {
    serialized = JSON.stringify(shareModel);
    wire = serialized === undefined ? undefined : JSON.parse(serialized);
  } catch {
    throw new ShareSafetyError([{ category: 'unserializable', match: '(root)' }]);
  }
  if (serialized === undefined) {
    throw new ShareSafetyError([{ category: 'unserializable', match: '(root)' }]);
  }
  checkShape(wire, findings);
  // Collect every string in the serialised view, including object keys.
  const strings: string[] = [];
  collectStrings(wire, strings);
  for (const s of strings) {
    findings.push(...textFindings(s));
  }
  if (findings.length > 0) throw new ShareSafetyError(findings);
}

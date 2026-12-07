// Time and date helpers. Times inside a day are minutes after local midnight.

import { getPrefs } from './prefs';

/**
 * A duration spelled in words: 45 is "45 minutes", 60 is "1 hour",
 * 90 is "1 hour 30 minutes", 300 is "5 hours". The one way the app
 * states a length it formats itself (iteration 8, vocabulary pass):
 * the day list standardized on words first, and every other surface
 * that used to print short forms ("2 h", "30 min") now reads from
 * here, so a duration reads the same way on every screen.
 */
export function durationWords(min: number): string {
  const hours = Math.floor(min / 60);
  const rest = min % 60;
  const parts: string[] = [];
  if (hours > 0) parts.push(hours + (hours === 1 ? ' hour' : ' hours'));
  if (rest > 0) parts.push(rest + (rest === 1 ? ' minute' : ' minutes'));
  return parts.length > 0 ? parts.join(' ') : '0 minutes';
}

export function minutesToLabel(min: number): string {
  const wrapped = ((min % 1440) + 1440) % 1440;
  const h24 = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  if (getPrefs().timeFormat === '24') return (h24 < 10 ? '0' + h24 : String(h24)) + ':' + (m < 10 ? '0' + m : String(m));
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const mm = m < 10 ? '0' + m : String(m);
  return h12 + ':' + mm + ' ' + suffix;
}

// A minute count outside the day, labeled with its day relationship
// made explicit: minutesToLabel alone wraps modulo 1440, so a leave by
// of -120 (10:30 PM the previous evening, for a 12:30 AM departure)
// printed as a bare "10:30 PM" reads as that night on the flight's own
// day. In range minutes print exactly as minutesToLabel prints them.
export function minutesToLabelRelative(min: number): string {
  const label = minutesToLabel(min);
  if (min < 0) {
    const days = Math.floor(min / 1440);
    return label + (days === -1 ? ' the day before' : ' ' + -days + ' days before');
  }
  if (min >= 1440) {
    const days = Math.floor(min / 1440);
    return label + (days === 1 ? ' the next day' : ' ' + days + ' days later');
  }
  return label;
}

// "9:40 AM" or "21:40" to minutes after midnight. Returns null on no
// match, and null on an out of range clock reading: minutes past 59
// ("9:70") and hours past 23 without a suffix ("25:30") are typos, not
// times, and storing them silently moves the stop they were typed for.
export function labelToMinutes(text: string): number | null {
  const m = text.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const mins = parseInt(m[2], 10);
  if (mins > 59) return null;
  const suffix = m[3] ? m[3].toUpperCase() : null;
  if (suffix) {
    if (h < 1 || h > 12) return null;
  } else if (h > 23) {
    return null;
  }
  if (suffix === 'PM' && h < 12) h += 12;
  if (suffix === 'AM' && h === 12) h = 0;
  return h * 60 + mins;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
  // Non English month names (round 2 simulated travelers, Nov 30,
  // 2026): a Faroese confirmation prints "15. mai 2027" and every
  // month table in the parser was English only, so the date was
  // invisible. The forms below are the ones European confirmations
  // print; each is unambiguous against the English names (mai, maj
  // and mei are May in Faroese/Norwegian, Danish/Swedish and
  // Dutch/German; okt is October, des and dez are December, mär is
  // March). Keys are the first three letters, as monthNumber reads
  // them.
  mai: 5, maj: 5, mei: 5, okt: 10, des: 12, dez: 12, 'mär': 3,
  // Round 3 (Nov 30, 2026) adds the Portuguese, Spanish, French,
  // German, and Italian first three letters that differ from the
  // English keys: Portuguese fevereiro, abril, agosto, setembro,
  // outubro (fev, abr, ago, set, out); Spanish enero and diciembre
  // (ene, dic); French février, avril, août, décembre (fév, avr,
  // aoû, déc); Italian gennaio, maggio, giugno, luglio, ottobre
  // (gen, mag, giu, lug, ott). Each was checked against the English
  // keys and the round 2 additions: none collides with a different
  // month ("mayo" keys to may, which is also its value; "mars" and
  // "marzo" key to mar). A Portuguese "03 SET 2027" date line was
  // the proven blocker for four whole flights.
  fev: 2, abr: 4, ago: 8, set: 9, out: 10, ene: 1, dic: 12,
  'fév': 2, avr: 4, 'aoû': 8, 'déc': 12,
  gen: 1, mag: 5, giu: 6, lug: 7, ott: 10,
};

export function monthNumber(name: string): number | null {
  const lower = name.trim().toLowerCase();
  // French juin and juillet share their first three letters ("jui").
  if (lower.startsWith('juil')) return 7;
  if (lower.startsWith('jui')) return 6;
  const key = lower.slice(0, 3);
  return MONTHS[key] ?? null;
}

export function isoDate(year: number, month: number, day: number): string {
  const mm = month < 10 ? '0' + month : String(month);
  const dd = day < 10 ? '0' + day : String(day);
  return year + '-' + mm + '-' + dd;
}

export type NumericDateOrder = 'DMY' | 'MDY';

// The numeric date order a text declares about itself, in plain
// words: "Dates above use DD/MM/YYYY", "Dates use day/month/year",
// or the mirror image MM/DD/YYYY forms. A bare numeric date like
// 04/08/2027 is ambiguous and is never read on its own; only a
// declaration printed in the same text licenses reading one, and
// then only in the declared order.
export function declaredNumericDateOrder(text: string): NumericDateOrder | null {
  if (/\bdd\s*\/\s*mm\s*\/\s*yyyy\b/i.test(text) || /\bday\s*\/\s*month\s*\/\s*year\b/i.test(text)) {
    return 'DMY';
  }
  if (/\bmm\s*\/\s*dd\s*\/\s*yyyy\b/i.test(text) || /\bmonth\s*\/\s*day\s*\/\s*year\b/i.test(text)) {
    return 'MDY';
  }
  return null;
}

// Month name alternation for the date patterns below: the English
// names plus the non English forms in MONTHS above. The trailing
// letter class is widened past ASCII so "März" and "mai" complete.
const MONTH_ALT =
  'Jan|Feb|Mar|Mär|Apr|Mai|Maj|Mei|May|Jun|Jul|Aug|Sep|Okt|Oct|Nov|Des|Dez|Dec' +
  '|Fev|Abr|Ago|Set|Out|Ene|Dic|Fév|Avr|Aoû|Déc|Gen|Mag|Giu|Lug|Ott|Jui';
const MONTH_TAIL = '[a-zà-ÿ]*\\.?';
// Romance languages join a date's parts with "de" or "del" ("15 de
// junio de 2027") and French elides "d'" before a vowel: all optional.
const DE = "(?:(?:de|del|d['’])\\s*)?";

// Roman numeral months (round 3, Nov 30, 2026): a Faroese ferry
// confirmation prints "28-III-2025", a form timetables in several
// European countries still use because it is language neutral. No
// reader existed for it anywhere in the parser.
const ROMAN_MONTHS: Record<string, number> = {
  I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6,
  VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12,
};

export function validCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  // Date.UTC maps year arguments 0 to 99 onto 1900 to 1999; pin the
  // literal year before comparing, so a year like 0099 validates
  // against its own calendar rather than 1999's.
  d.setUTCFullYear(year);
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

// One numeric date token: three number groups joined by ONE repeated
// separator (slash, dot, or dash), the year last with two or four
// digits. Digit lookarounds keep the token out of longer digit runs
// (ticket numbers, phone numbers, prices).
const NUMERIC_DATE_RE = /(?<!\d)(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})(?!\d)/g;

interface NumericParts {
  first: number;
  second: number;
  year: number;
  separator: string;
}

function numericParts(m: RegExpMatchArray): NumericParts {
  const rawYear = parseInt(m[4], 10);
  return {
    first: parseInt(m[1], 10),
    second: parseInt(m[3], 10),
    year: rawYear < 100 ? 2000 + rawYear : rawYear,
    separator: m[2],
  };
}

// The order one numeric date proves about itself: a component above
// 12 can only be the day, and equal components read the same both
// ways. Anything else is genuinely ambiguous and proves nothing.
function selfOrder(p: NumericParts): NumericDateOrder | null {
  if (p.first > 12 && p.second <= 12) return 'DMY';
  if (p.second > 12 && p.first <= 12) return 'MDY';
  if (p.first === p.second) return 'DMY';
  return null;
}

function numericIso(p: NumericParts, order: NumericDateOrder): string | null {
  const day = order === 'DMY' ? p.first : p.second;
  const month = order === 'DMY' ? p.second : p.first;
  return validCalendarDate(p.year, month, day) ? isoDate(p.year, month, day) : null;
}

// The numeric date order a whole text supports, for callers that
// read dates out of it (round 2, Nov 30, 2026). In order:
//   1. the order the text declares about itself in words;
//   2. the order a self disambiguating numeric date in the text
//      forces (a component above 12), when every forcing date in
//      the text agrees; conflicting forces prove nothing;
//   3. DMY when the text prints any dot or dash numeric date: with
//      the year last, those separators are a day first convention
//      in every locale that uses them, while slashes are the one
//      genuinely ambiguous family;
//   4. DMY when the text prints a non English month name: the
//      confirmation is written in a European language, and those
//      languages print day first.
// A text with none of these (bare slashes only) yields null, and
// its ambiguous dates stay unread: a miss over a wrong date.
const NON_ENGLISH_MONTH_RE =
  /\b(?:mai|maj|mei|okt|des|dez|märz|mars|avril|juin|juillet|juni|juli|junho|julho|giugno|luglio|septembre|octobre|novembre|décembre|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/i;

export function numericDateOrderFor(text: string): NumericDateOrder | null {
  const declared = declaredNumericDateOrder(text);
  if (declared) return declared;
  let forced: NumericDateOrder | null = null;
  let conflict = false;
  let hasDotOrDash = false;
  for (const m of text.matchAll(NUMERIC_DATE_RE)) {
    const p = numericParts(m);
    // Evidence counts only when the token is a real calendar date
    // under the day first reading (the reading rule 3 asserts).
    if (numericIso(p, 'DMY') === null && numericIso(p, 'MDY') === null) continue;
    if (p.separator === '.' || p.separator === '-') hasDotOrDash = true;
    const f = selfOrder(p);
    if (f) {
      if (forced !== null && forced !== f) conflict = true;
      forced = f;
    }
  }
  if (forced !== null && !conflict) return forced;
  if (hasDotOrDash) return 'DMY';
  if (NON_ENGLISH_MONTH_RE.test(text)) return 'DMY';
  // 5. A named date is itself an order declaration (round 3, Nov
  // 30, 2026): a text that prints "01-APR-2025" writes day first,
  // and one that prints "April 1, 2025" writes month first. When
  // only one named order appears in the text, the numeric dates
  // share it. A Greenland sector block whose only numeric date is
  // "05/04/2025" reads through its sibling "01-APR-2025" this way.
  const namedDmy = new RegExp(
    '\\b\\d{1,2}(?:st|nd|rd|th)?[\\s.-]+' + DE + '(?:' + MONTH_ALT + ')' + MONTH_TAIL + '[\\s.,-]+' + DE + '\\d{4}',
    'i',
  ).test(text);
  const namedMdy = new RegExp(
    '(?:' + MONTH_ALT + ')' + MONTH_TAIL + '\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}',
    'i',
  ).test(text);
  if (namedDmy && !namedMdy) return 'DMY';
  if (namedMdy && !namedDmy) return 'MDY';
  return null;
}

// Parses dates in the shapes confirmations actually use:
// "Dec 29, 2026", "Tue, Dec 29, 2026", "29 Dec 2026", "2026-12-29",
// "22-MAY-2027", and non English month names ("15. mai 2027").
// A numeric date ("04/08/2027", "13.05.27", "10-09-2027") is read
// when its order is known: from the caller's order (the source
// text's declaration or the document level inference in
// numericDateOrderFor), or from the date itself when a component
// above 12, or two equal components, leave only one possible
// reading. A bare ambiguous numeric date is never read on its own.
export function parseDateText(text: string, order?: NumericDateOrder | null): string | null {
  // The ISO form is anchored to a whole token (digit lookarounds,
  // the numeric reader's idiom) so it cannot match part of a longer
  // digit run, and the token must be a real calendar date: an
  // impossible one ("2027-02-31") is skipped, not returned, and the
  // search continues exactly as it does past an unreadable numeric
  // token below.
  for (const iso of text.matchAll(/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/g)) {
    const year = parseInt(iso[1], 10);
    const month = parseInt(iso[2], 10);
    const day = parseInt(iso[3], 10);
    if (validCalendarDate(year, month, day)) return isoDate(year, month, day);
  }
  // Japanese and Chinese style: 2027年6月5日.
  for (const cjk of text.matchAll(/(?<!\d)(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/g)) {
    const year = parseInt(cjk[1], 10);
    const month = parseInt(cjk[2], 10);
    const day = parseInt(cjk[3], 10);
    if (validCalendarDate(year, month, day)) return isoDate(year, month, day);
  }
  // Compact ticket style: 14JUN27 (day, three letter month, two digit year).
  for (const compact of text.matchAll(/(?<![\dA-Za-z])(\d{2})([A-Za-z]{3})(\d{2})(?![\dA-Za-z])/g)) {
    const month = monthNumber(compact[2]);
    if (month && MONTHS[compact[2].toLowerCase()] !== undefined) {
      const year = 2000 + parseInt(compact[3], 10);
      const day = parseInt(compact[1], 10);
      if (validCalendarDate(year, month, day)) return isoDate(year, month, day);
    }
  }
  // Roman numeral month between dashes ("28-III-2025"). Tried
  // before the numeric pattern: its month is letters, so the
  // numeric pattern can never read it, and a digit only reading of
  // the day and year would be a fragment, not a date.
  const roman = text.match(
    /(?<!\d)(\d{1,2})-(XII|XI|X|IX|VIII|VII|VI|V|IV|III|II|I)-(\d{4})(?!\d)/i,
  );
  if (roman) {
    const month = ROMAN_MONTHS[roman[2].toUpperCase()];
    const year = parseInt(roman[3], 10);
    const day = parseInt(roman[1], 10);
    if (month && validCalendarDate(year, month, day)) return isoDate(year, month, day);
    // An invalid Roman date does not end the search: the same string
    // may also carry a numeric or named date below.
  }
  // The second separator may be a space ("28/3 2025", a ferry
  // timetable's same day line): the first separator still has to
  // be a slash, dot, or dash, and the resolved order still gates
  // the reading exactly as for the strict form.
  // Every numeric token gets its chance, in text order (pass 3
  // slice 01, findings 1 and 2): a token that is unreadable or not
  // a real calendar date under the resolved order does not end the
  // search, whether the order came from the caller or from the
  // token itself. A later numeric token may still read, and when
  // none does, the same string may also carry a named date below.
  for (const num of text.matchAll(/(?<!\d)(\d{1,2})([/.-])(\d{1,2})[/.\- ](\d{4}|\d{2})(?!\d)/g)) {
    const p = numericParts(num);
    const resolved = order ?? selfOrder(p);
    if (resolved) {
      const parsed = numericIso(p, resolved);
      if (parsed) return parsed;
    }
  }
  // Named dates accept an ordinal day ("22nd April 2025", "April
  // 22nd, 2025") and an apostrophe two digit year ("27th April
  // '25"), both proven blockers in round 3: without them a flight's
  // own date never registered and its chunk borrowed the mail
  // header's date instead.
  const mdy = text.match(
    new RegExp(
      '(' + MONTH_ALT + ')' + MONTH_TAIL + '\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4}|[\'’]\\d{2})',
      'i',
    ),
  );
  if (mdy) {
    const month = monthNumber(mdy[1]);
    if (month) {
      const year = yearToken(mdy[3]);
      const day = parseInt(mdy[2], 10);
      // A named date that cannot exist ("April 31, 2027") is a
      // miss, never a date: validate like every other path.
      return validCalendarDate(year, month, day) ? isoDate(year, month, day) : null;
    }
  }
  const dmy = text.match(
    new RegExp(
      '(\\d{1,2})(?:st|nd|rd|th)?[\\s.-]+' + DE + '(' + MONTH_ALT + ')' + MONTH_TAIL + '[\\s.,-]+' + DE + '(\\d{4}|[\'’]\\d{2})',
      'i',
    ),
  );
  if (dmy) {
    const month = monthNumber(dmy[2]);
    if (month) {
      const year = yearToken(dmy[3]);
      const day = parseInt(dmy[1], 10);
      return validCalendarDate(year, month, day) ? isoDate(year, month, day) : null;
    }
  }
  return null;
}

// A year as the named date patterns capture it: four digits, or an
// apostrophe and two digits ("'25"), which reads as 20xx, the same
// convention the numeric reader applies to two digit years.
function yearToken(token: string): number {
  return /^\d{4}$/.test(token) ? parseInt(token, 10) : 2000 + parseInt(token.slice(1), 10);
}

export function addDays(iso: string, days: number): string {
  const d = new Date(iso + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(a: string, b: string): number {
  const da = new Date(a + 'T12:00:00Z').getTime();
  const db = new Date(b + 'T12:00:00Z').getTime();
  return Math.round((db - da) / 86400000);
}

export function dateLabel(iso: string): string {
  const d = new Date(iso + 'T12:00:00Z');
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

// dateLabel with the year, for keepsake surfaces (the Wrapped poster)
// where the year is part of the record. dateLabel itself stays yearless:
// day cards and lists repeat dates constantly and the year would be noise.
export function dateLabelWithYear(iso: string): string {
  const d = new Date(iso + 'T12:00:00Z');
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function todayIso(): string {
  const now = new Date();
  const mm = now.getMonth() + 1 < 10 ? '0' + (now.getMonth() + 1) : String(now.getMonth() + 1);
  const dd = now.getDate() < 10 ? '0' + now.getDate() : String(now.getDate());
  return now.getFullYear() + '-' + mm + '-' + dd;
}

export function nowMinutes(): number {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

// Local date plus minutes to a UTC ISO instant, given the airport offset in
// minutes east of UTC. Used for flight departure instants.
export function localToUtcIso(dateIso: string, minutes: number, offsetMin: number): string {
  const base = new Date(dateIso + 'T00:00:00Z').getTime();
  const utc = base + (minutes - offsetMin) * 60000;
  return new Date(utc).toISOString();
}

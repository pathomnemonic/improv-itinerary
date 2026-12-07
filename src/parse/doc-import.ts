// Whole document trip import: reads an itinerary document (the
// traveler's own artifact: a Google Doc export, a markdown plan, a
// pasted itinerary) as ONE trip, instead of the confirmation by
// confirmation paste the rest of parse/ handles.
//
// The document is authoritative for the trip's shape: the title, the
// start and end dates, and the day by day structure all come from its
// text, so the traveler never retypes a date the document already
// states. Bookings inside the document (flights, stays, trains,
// events) are read by tier 1 (parse/tier1.ts) section by section, so
// a flight keeps the reference the document prints for it, and the
// apply step (parse/apply-doc.ts) writes them through the same
// applyParsedBookings path a pasted confirmation takes.
//
// Honesty rules, shared with the rest of the parser: a date the rules
// cannot read is never guessed (a document with no readable trip
// dates imports nothing), and text nothing claims is not dropped: it
// is carried as a note on the day it sits under, or, for the preamble
// before the first day, listed in the result's unparsed lines and
// saved on the first day by apply.

import {
  addDays,
  daysBetween,
  isoDate,
  labelToMinutes,
  monthNumber,
  validCalendarDate,
} from '../core/time';
import { parseTier1, tier1BookingDate, type ParsedBooking } from './tier1';

export interface DocImportItem {
  title: string;
  startMin: number | null;
  endMin: number | null;
}

export interface DocImportDay {
  date: string; // ISO date
  heading: string; // the heading line as written, markers stripped
  city: string; // the day's place as the heading states it, '' when unstated
  items: DocImportItem[];
  notes: string[]; // prose carried onto the day's note, in order
}

export interface ParsedItineraryDocument {
  title: string;
  // Null when the document states no readable dates at all: the
  // import cannot proceed, because the dates are the document's to
  // give, never the traveler's to retype and never ours to invent.
  startDate: string | null;
  endDate: string | null;
  days: DocImportDay[];
  bookings: ParsedBooking[];
  destinations: string[];
  // Lines before the first day heading that are neither the title
  // nor the date range. Apply saves them as a note on the first day.
  unparsed: string[];
  // Plain language notes about readings the review screen shows
  // (a range extended to cover its own day headings, and the like).
  notes: string[];
}

// ---------------------------------------------------------------------
// Text preparation
// ---------------------------------------------------------------------

const ENTITY_MAP: Record<string, string> = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
  '&#39;': "'",
};

// A document file may be an HTML export (the Google Docs download
// shape) rather than plain text. Reduce HTML to the line structure
// the reader below works on: block elements become line breaks, list
// items become bullets, headings keep a markdown marker so the title
// and day headings still read as headings. Plain text and markdown
// pass through untouched.
export function documentToText(raw: string): string {
  if (!/<[a-z][\s\S]*>/i.test(raw)) return raw;
  let text = raw.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '');
  text = text.replace(/<h([1-6])[^>]*>/gi, '\n## ');
  text = text.replace(/<li[^>]*>/gi, '\n- ');
  text = text.replace(/<br\s*\/?>/gi, '\n');
  text = text.replace(/<\/(p|div|li|tr|h[1-6]|table|ul|ol|blockquote)>/gi, '\n');
  text = text.replace(/<[^>]+>/g, '');
  text = text.replace(/&(?:nbsp|amp|lt|gt|quot|apos);|&#39;/g, (m) => ENTITY_MAP[m] ?? m);
  text = text.replace(/&#(\d+);/g, (_m, n: string) => {
    const code = parseInt(n, 10);
    return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
  });
  text = text.replace(/&#x([0-9a-f]+);/gi, (_m, n: string) => {
    const code = parseInt(n, 16);
    return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
  });
  return text;
}

// ---------------------------------------------------------------------
// Date tokens
// ---------------------------------------------------------------------

interface DateToken {
  start: number;
  end: number;
  month: number;
  day: number;
  year: number | null;
}

const MONTH_PATTERN =
  'Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?';

const DATE_TOKEN_RE = new RegExp(
  '(?<isoYear>\\d{4})-(?<isoMonth>\\d{2})-(?<isoDay>\\d{2})' +
    '|(?<mdyMonth>' +
    MONTH_PATTERN +
    ')\\.?(?:\\s+)(?<mdyDay>\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(?<mdyYear>\\d{4}))?' +
    '|(?<dmyDay>\\d{1,2})(?:st|nd|rd|th)?\\s+(?<dmyMonth>' +
    MONTH_PATTERN +
    ')\\.?(?:,?\\s+(?<dmyYear>\\d{4}))?',
  'gi',
);

function findDateTokens(text: string): DateToken[] {
  const tokens: DateToken[] = [];
  for (const m of text.matchAll(DATE_TOKEN_RE)) {
    const g = m.groups ?? {};
    let month: number | null = null;
    let day = 0;
    let year: number | null = null;
    if (g.isoYear) {
      year = parseInt(g.isoYear, 10);
      month = parseInt(g.isoMonth, 10);
      day = parseInt(g.isoDay, 10);
    } else if (g.mdyMonth) {
      month = monthNumber(g.mdyMonth);
      day = parseInt(g.mdyDay, 10);
      year = g.mdyYear ? parseInt(g.mdyYear, 10) : null;
    } else if (g.dmyMonth) {
      month = monthNumber(g.dmyMonth);
      day = parseInt(g.dmyDay, 10);
      year = g.dmyYear ? parseInt(g.dmyYear, 10) : null;
    }
    if (month === null || !validCalendarDate(year ?? 2000, month, day)) continue;
    tokens.push({ start: m.index, end: m.index + m[0].length, month, day, year });
  }
  return tokens;
}

function tokenIso(token: DateToken, year: number): string {
  // A yearless Feb 29 was accepted against a leap year; in a common year it
  // moves to the next leap year rather than becoming an invalid date.
  let y = year;
  for (let i = 0; i < 8 && !validCalendarDate(y, token.month, token.day); i++) y += 1;
  return isoDate(y, token.month, token.day);
}

// Resolve a yearless token against a known range: the reading that
// lands inside (or nearest) the range wins, so "Dec 27" under a
// range ending in January reads as the December before it.
function resolveAgainstRange(
  token: DateToken,
  range: { start: string; end: string },
): string {
  if (token.year !== null) return tokenIso(token, token.year);
  const startYear = parseInt(range.start.slice(0, 4), 10);
  const endYear = parseInt(range.end.slice(0, 4), 10);
  // The nearest reading wins: zero away when inside the range, else the
  // fewest days to the range's edge.
  let best = tokenIso(token, startYear);
  let bestGap = Infinity;
  for (let y = startYear - 1; y <= endYear + 1; y++) {
    const c = tokenIso(token, y);
    const gap = c < range.start ? daysBetween(c, range.start) : c > range.end ? daysBetween(range.end, c) : 0;
    if (gap < bestGap) {
      bestGap = gap;
      best = c;
    }
  }
  return best;
}

const WEEKDAY_PATTERN =
  '(?:Mon(?:day)?|Tue(?:sday)?|Wed(?:nesday)?|Thu(?:rsday)?|Fri(?:day)?|Sat(?:urday)?|Sun(?:day)?)';

// The text between a range's two dates: a separator word or dash,
// with either date's weekday name riding on its side of it ("Jun 5,
// 2027 to Mon, Jun 14, 2027" carries " to Mon, " between the dates).
const RANGE_JOINER_RE = new RegExp(
  '^\\s*(?:' +
    WEEKDAY_PATTERN +
    ',?\\s*)?(?:to|through|until|–|—|-)\\s*(?:' +
    WEEKDAY_PATTERN +
    ',?\\s*)?$',
  'i',
);

function isRangeJoiner(between: string): boolean {
  return RANGE_JOINER_RE.test(between);
}

// The stated range: two date tokens in the preamble joined by "to",
// a dash, or a through word. Years are inherited from the partner
// token when one side omits them, with the December to January
// rollover read the way a traveler means it.
function findStatedRange(
  preamble: string,
): { start: string; end: string; spanStart: number; spanEnd: number } | null {
  const tokens = findDateTokens(preamble);
  for (let i = 0; i + 1 < tokens.length; i++) {
    const a = tokens[i];
    const b = tokens[i + 1];
    const between = preamble.slice(a.end, b.start);
    if (!isRangeJoiner(between)) continue;
    let start: string;
    let end: string;
    if (a.year !== null && b.year !== null) {
      start = tokenIso(a, a.year);
      end = tokenIso(b, b.year);
    } else if (a.year !== null || b.year !== null) {
      const year = (a.year ?? b.year) as number;
      start = tokenIso(a, a.year ?? year);
      end = tokenIso(b, b.year ?? year);
      if (start > end) {
        // The yearless side borrowed the wrong year end of the pair:
        // a December start under a January end belongs to the year
        // before, a January end under a December start to the next.
        if (a.year === null) start = tokenIso(a, year - 1);
        else if (b.year === null) end = tokenIso(b, year + 1);
      }
    } else {
      continue; // a pair with no year anywhere anchors nothing
    }
    if (start > end) continue;
    return { start, end, spanStart: a.start, spanEnd: b.end };
  }
  return null;
}

// ---------------------------------------------------------------------
// Line reading
// ---------------------------------------------------------------------

const WEEKDAYS = new Set([
  'mon', 'monday', 'tue', 'tues', 'tuesday', 'wed', 'wednesday',
  'thu', 'thur', 'thurs', 'thursday', 'fri', 'friday', 'sat', 'saturday',
  'sun', 'sunday',
]);

function stripLineMarkers(line: string): string {
  return line.replace(/^\s*#+\s*/, '').trim();
}

function isDayHeading(line: string, token: DateToken, tokenCount: number): boolean {
  if (/\d{1,2}:\d{2}/.test(line)) return false; // a timed line is an entry, not a day
  if (tokenCount > 1) return false; // two dates on a line make it a range, not a day
  if (BOOKING_LABEL_RE.test(line)) return false; // a booking's own label line
  if (line.length > 110) return false;
  if (token.start > 40) return false;
  if (/^#/.test(line.trim())) return true;
  if (/^day\s+\d+/i.test(line.trim())) return true;
  const firstWord = (line.trim().split(/[\s,]+/)[0] ?? '').toLowerCase();
  if (WEEKDAYS.has(firstWord)) return true;
  if (token.start === 0) return true;
  // "Lisbon — Sat, Jun 5": a short place prefix before the date.
  const before = line.slice(0, token.start).replace(/[\s—–\-:·|]+$/, '').trim();
  return before.length > 0 && before.split(/\s+/).length <= 4;
}

function headingCity(line: string, token: DateToken): string {
  const clean = (raw: string): string => {
    let c = raw
      .replace(/^[\s—–\-:·|]+/, '')
      .replace(/[\s—–\-:·|]+$/, '')
      .replace(/\([^)]*\)\s*$/, '')
      .trim();
    if (c.startsWith(',')) c = c.slice(1).trim();
    return c;
  };
  const after = clean(line.slice(token.end));
  const before = clean(
    line.slice(0, token.start).replace(/^#+\s*/, '').replace(/^day\s+\d+\s*/i, ''),
  );
  for (const candidate of [after, before]) {
    if (!candidate) continue;
    if (candidate.length > 40) continue;
    if (candidate.split(/\s+/).length > 5) continue;
    if (/[.!?]$/.test(candidate)) continue;
    if (WEEKDAYS.has(candidate.toLowerCase())) continue;
    if (findDateTokens(candidate).length > 0) continue;
    return candidate;
  }
  return '';
}

// Field values a booking prints that also identify its source lines,
// so a flight's own lines are not read again as plain entries.
function bookingMarkers(bookings: readonly ParsedBooking[]): string[] {
  const markers = new Set<string>();
  for (const b of bookings) {
    const record = b as unknown as Record<string, unknown>;
    for (const field of ['flightNumber', 'propertyName', 'reference', 'serviceNumber', 'trainNumber', 'title', 'roomType']) {
      const value = record[field];
      if (typeof value === 'string' && value.trim().length >= 3) {
        markers.add(value.trim().toLowerCase());
      }
    }
  }
  return [...markers];
}

function bookingKey(b: ParsedBooking): string {
  switch (b.kind) {
    case 'flight':
      return 'flight|' + b.dateIso + '|' + b.flightNumber + '|' + b.fromCode + '|' + b.toCode;
    case 'hotel':
      return 'hotel|' + b.checkInDate + '|' + b.propertyName.toLowerCase() + '|' + (b.roomType ?? '').toLowerCase();
    case 'train':
      return 'train|' + b.dateIso + '|' + (b.trainNumber ?? '') + '|' + b.fromStation.toLowerCase() + '|' + b.toStation.toLowerCase() + '|' + b.departMin;
    case 'transport':
      return 'transport|' + b.dateIso + '|' + b.departMin + '|' + b.fromName.toLowerCase() + '|' + b.toName.toLowerCase();
    case 'event':
      return 'event|' + b.dateIso + '|' + b.startMin + '|' + b.title.toLowerCase();
  }
}

const BOOKING_LABEL_RE =
  /^(booking reference|booking number|confirmation( code| number)?|reference|passenger|check[- ]?in|check[- ]?out|total paid|free cancellation)\b/i;

const TIMED_LINE_RE =
  /^(\d{1,2}:\d{2}\s*(?:AM|PM)?|\d{1,2}\s*(?:AM|PM))\s*(?:[-–—]\s*(\d{1,2}:\d{2}\s*(?:AM|PM)?|\d{1,2}\s*(?:AM|PM)))?\s*[·:.)-]?\s*(.+)$/i;

// "7 PM" reads as "7:00 PM"; the shared clock reader wants minutes.
function hourOnly(label: string): string {
  return label.replace(/^\s*(\d{1,2})\s*(AM|PM)\s*$/i, '$1:00 $2');
}

interface Section {
  date: string;
  heading: string;
  city: string;
  lines: string[];
}

function readSection(section: Section): { day: DocImportDay; bookings: ParsedBooking[] } {
  const sectionText = section.heading + '\n' + section.lines.join('\n');
  const bookings = parseTier1(sectionText).bookings;
  const markers = bookingMarkers(bookings);
  const items: DocImportItem[] = [];
  const notes: string[] = [];
  const seenItems = new Set<string>();

  const addItem = (title: string, startMin: number | null, endMin: number | null): void => {
    const key = title.toLowerCase() + '|' + String(startMin) + '|' + String(endMin);
    if (seenItems.has(key)) return;
    seenItems.add(key);
    items.push({ title, startMin, endMin });
  };

  for (const rawLine of section.lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const lower = line.toLowerCase();
    // Lines a booking in this section already claims: its schedule
    // lines, its label lines, its route lines. Tier 1 read them;
    // reading them again as plain entries would double the day.
    if (bookings.length > 0) {
      if (markers.some((m) => lower.includes(m))) continue;
      if (BOOKING_LABEL_RE.test(line)) continue;
      if (/^\d+\s+nights?$/i.test(line)) continue;
      if (/\([A-Z]{3}\)/.test(line)) continue;
      if (findDateTokens(line).length > 0 && /\d{1,2}:\d{2}/.test(line)) continue;
    }
    const bullet = line.replace(/^[-*•·]\s+/, '').replace(/^\d+[.)]\s+/, '');
    const timed = bullet.match(TIMED_LINE_RE);
    if (timed) {
      const startMin = labelToMinutes(hourOnly(timed[1]));
      const title = timed[3].trim();
      if (startMin !== null && title) {
        addItem(title, startMin, timed[2] ? labelToMinutes(hourOnly(timed[2])) : null);
        continue;
      }
    }
    if (/^#/.test(line) || (bullet.length < 60 && /:$/.test(bullet))) {
      // A sub heading inside the day: context, carried as a note.
      notes.push(stripLineMarkers(bullet).replace(/:$/, ''));
      continue;
    }
    if (bullet !== line || bullet.length <= 120) {
      // A listed entry, or a short plain line: an untimed entry.
      if (bullet.length <= 200) {
        addItem(bullet, null, null);
        continue;
      }
    }
    // Long prose: carried onto the day's note, never dropped.
    notes.push(bullet);
  }
  return {
    day: { date: section.date, heading: section.heading, city: section.city, items, notes },
    bookings,
  };
}

// ---------------------------------------------------------------------
// The document
// ---------------------------------------------------------------------

export function parseItineraryDocument(raw: string): ParsedItineraryDocument {
  const text = documentToText(raw);
  const lines = text.split(/\r?\n/);

  // First pass: split into the preamble and the day sections. A
  // section's date may need the stated range to resolve its year, so
  // headings are recorded with their tokens and resolved after the
  // range is known.
  interface RawSection {
    token: DateToken;
    lineIndex: number;
    heading: string;
    city: string;
    lines: string[];
  }
  const rawSections: RawSection[] = [];
  const preambleLines: { index: number; text: string }[] = [];
  let current: RawSection | null = null;
  lines.forEach((rawLine, index) => {
    const line = stripLineMarkers(rawLine);
    const tokens = line ? findDateTokens(line) : [];
    if (line && tokens.length > 0 && isDayHeading(line, tokens[0], tokens.length)) {
      current = {
        token: tokens[0],
        lineIndex: index,
        heading: line,
        city: headingCity(line, tokens[0]),
        lines: [],
      };
      rawSections.push(current);
      return;
    }
    if (current) current.lines.push(rawLine);
    else preambleLines.push({ index, text: rawLine });
  });

  // The stated range lives in the preamble (title block). The title
  // is the first heading-shaped or non-empty line that is not itself
  // the range line.
  const preambleText = preambleLines.map((l) => stripLineMarkers(l.text)).join('\n');
  const stated = findStatedRange(preambleText);
  let title = '';
  let titleIndex = -1;
  for (const entry of preambleLines) {
    const line = stripLineMarkers(entry.text);
    if (!line) continue;
    if (stated && entry.index >= 0) {
      // Skip the line carrying the range itself.
      const lineStart = preambleText.indexOf(line);
      if (lineStart >= 0 && lineStart <= stated.spanStart && stated.spanStart < lineStart + line.length) {
        continue;
      }
    }
    title = line.replace(/\*\*/g, '').trim();
    titleIndex = entry.index;
    break;
  }

  // Resolve section dates. The range, once stated, is the year
  // context; without one, the first fully dated token in the
  // document lends its year.
  const range0 = stated ? { start: stated.start, end: stated.end } : null;
  let docYear: number | null = null;
  if (!range0) {
    for (const t of findDateTokens(text)) {
      if (t.year !== null) {
        docYear = t.year;
        break;
      }
    }
  }
  const sections: Section[] = [];
  for (const rawSection of rawSections) {
    let date: string | null = null;
    if (rawSection.token.year !== null) date = tokenIso(rawSection.token, rawSection.token.year);
    else if (range0) date = resolveAgainstRange(rawSection.token, range0);
    else if (docYear !== null) date = tokenIso(rawSection.token, docYear);
    if (date === null) continue;
    sections.push({ date, heading: rawSection.heading, city: rawSection.city, lines: rawSection.lines });
  }
  sections.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  const notes: string[] = [];
  let startDate: string | null = range0?.start ?? null;
  let endDate: string | null = range0?.end ?? null;
  if (sections.length > 0) {
    const firstDay = sections[0].date;
    const lastDay = sections[sections.length - 1].date;
    if (startDate === null || endDate === null) {
      startDate = firstDay;
      endDate = lastDay;
      notes.push(
        'The document does not state a trip date range, so the trip dates are its first and last day headings.',
      );
    } else if (firstDay < startDate || lastDay > endDate) {
      startDate = firstDay < startDate ? firstDay : startDate;
      endDate = lastDay > endDate ? lastDay : endDate;
      notes.push(
        'The day headings run outside the stated date range, so the trip dates follow the day headings.',
      );
    }
  }

  // Read each section, then merge in any booking the whole document
  // reading finds that no section claimed (a bookings block in the
  // preamble, a stay whose lines straddle two sections), provided it
  // belongs to this trip's dates.
  const days: DocImportDay[] = [];
  const bookingsByKey = new Map<string, ParsedBooking>();
  for (const section of sections) {
    const read = readSection(section);
    days.push(read.day);
    for (const b of read.bookings) {
      const key = bookingKey(b);
      if (!bookingsByKey.has(key)) bookingsByKey.set(key, b);
    }
  }
  if (sections.length === 0) {
    for (const b of parseTier1(text).bookings) {
      const key = bookingKey(b);
      if (!bookingsByKey.has(key)) bookingsByKey.set(key, b);
    }
  } else {
    for (const b of parseTier1(text).bookings) {
      const key = bookingKey(b);
      if (bookingsByKey.has(key)) continue;
      const date = tier1BookingDate(b);
      if (startDate && endDate && date >= addDays(startDate, -7) && date <= addDays(endDate, 7)) {
        bookingsByKey.set(key, b);
      }
    }
  }
  const bookings = [...bookingsByKey.values()].sort((a, b) =>
    tier1BookingDate(a) < tier1BookingDate(b) ? -1 : tier1BookingDate(a) > tier1BookingDate(b) ? 1 : 0,
  );

  const destinations: string[] = [];
  const pushDestination = (name: string): void => {
    const trimmed = name.trim();
    if (trimmed && !destinations.some((d) => d.toLowerCase() === trimmed.toLowerCase())) {
      destinations.push(trimmed);
    }
  };
  for (const day of days) if (day.city) pushDestination(day.city);
  for (const b of bookings) {
    if (b.kind === 'flight') {
      pushDestination(b.fromCity);
      pushDestination(b.toCity);
    }
  }

  const unparsed = preambleLines
    .filter((entry) => entry.index !== titleIndex)
    .map((entry) => stripLineMarkers(entry.text))
    .filter((line) => {
      if (!line) return false;
      if (stated) {
        // The range line itself is read, not unparsed.
        const tokens = findDateTokens(line);
        if (tokens.length >= 2 && isRangeJoiner(line.slice(tokens[0].end, tokens[1].start))) {
          return false;
        }
      }
      return true;
    });

  if (!title) title = 'Imported trip';
  // A title line that still carries the range ("Portugal Loop, Jun 5
  // to Jun 14, 2027") keeps only its name half.
  if (stated && titleIndex >= 0) {
    const tokens = findDateTokens(title);
    if (tokens.length > 0) {
      const cut = title.slice(0, tokens[0].start).replace(/[\s,—–\-:·|]+$/, '').trim();
      if (cut) title = cut;
    }
  }

  return { title, startDate, endDate, days, bookings, destinations, unparsed, notes };
}

// The share target test: shared text that reads as a whole itinerary
// document (a title block with dates and at least two day sections)
// is offered the trip import, not only the booking review queue.
export function looksLikeItineraryDocument(raw: string): boolean {
  const parsed = parseItineraryDocument(raw);
  return parsed.startDate !== null && parsed.days.length >= 2;
}

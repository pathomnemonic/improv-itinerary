// Review flags: what the parser is unsure of, stated in plain words at
// the paste review step, before the traveler confirms. Pure: parsed
// bookings plus the source text (and, optionally, the trip's existing
// items) in, flags out. Nothing here writes, and a flag is information,
// never a gate on confirming.
//
// Every flag states only something the parser can actually know from
// the parsed shape or the source text: a code the time zone core does
// not map AND whose instant therefore came out null, a labeled field
// the parser reads for and did not find, an arrival day the parser
// derived because the text never states it. Nothing is a guess dressed
// as a fact: flights carry no seat field in the parsed shape and tier 1
// never reads one, so there is deliberately no flight seat flag.

import { parseDateText } from '../core/time';
import { zoneFor } from '../core/tz';
import type { Item } from '../core/types';
import { bookingCopyDiverged, sameBookingIdentity, sameReferenceBooking } from './apply';
import { REIMPORT_RETENTION_LINE, reimportDifferenceLines } from './reimport-diff';
import type { ParsedFlight, ParsedTier1Booking, ParsedTrain } from './tier1';

export type ReviewFlagKind =
  | 'unknown-time-zone'
  | 'missing-check-in-cutoff'
  | 'missing-seat'
  | 'arrival-day-derived'
  | 'missing-check-in-time'
  | 'event-not-saved'
  | 'train-not-saved'
  | 'already-on-trip'
  | 'already-on-trip-changed';

export interface ReviewFlag {
  kind: ReviewFlagKind;
  // The parsed booking this flag belongs to (the same object the caller
  // passed in, so the review can group flags under their booking).
  booking: ParsedTier1Booking;
  message: string;
  // The booking's own lines of the source paste, the lines the
  // disputed reading was read from (or, for a field that was not
  // read, the booking's own section where it would have appeared).
  // The review opens this excerpt from the flag so the traveler can
  // check the reading against the words it came from without
  // hunting through the whole paste. Absent when no line of the
  // paste can be tied to this booking.
  sourceExcerpt?: string;
  // Extra plain word lines rendered under the message. Set only on
  // already-on-trip-changed: the material differences between the
  // stored copy and this reading (parse/reimport-diff.ts), plus the
  // line stating the traveler's own edits and notes are retained.
  details?: string[];
}

export interface ReviewFlagContext {
  // The trip's current items, with a day id to date map, so a booking
  // that is already on the trip (identically, or as a changed
  // reimport under the same reference) is flagged at review instead
  // of silently skipped or duplicated at apply.
  existingItems?: readonly Item[];
  dateByDayId?: ReadonlyMap<string, string>;
}

const DATE_SCAN_RE =
  /(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}/gi;

function datesIn(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(DATE_SCAN_RE)) {
    const iso = parseDateText(m[0]);
    if (iso) out.push(iso);
  }
  return out;
}

// The flight's own chunk of the source text: from its flight number to
// the next flight number (or the parser's 700 character window). Falls
// back to the whole text when the number cannot be located, which is
// the case for bookings a cloud tier returned.
function flightChunk(sourceText: string, flight: ParsedFlight): string {
  const at = sourceText.indexOf(flight.flightNumber);
  if (at < 0) return sourceText;
  const rest = sourceText.slice(at + flight.flightNumber.length);
  const next = rest.search(/\b[A-Z0-9]{2}\s?\d{3,4}\b/);
  const end = next >= 0 ? at + flight.flightNumber.length + next : Math.min(sourceText.length, at + 700);
  return sourceText.slice(at, end);
}

// Whether the text states the arrival day for a booking whose arrival
// date differs from its departure date: the arrival date is printed,
// a +1/+2 marker is printed, or the words "next day" or "following
// day" appear.
function arrivalDayStated(chunk: string, arriveDateIso: string): boolean {
  if (datesIn(chunk).includes(arriveDateIso)) return true;
  if (/\+\s*[12]\b/.test(chunk)) return true;
  if (/\bnext day\b/i.test(chunk)) return true;
  if (/\bfollowing day\b/i.test(chunk)) return true;
  return false;
}

// The train's own lines of the source text: from the first line that
// names the train (operator, number, or either station) to the last
// such line. The whole paste is the wrong scope for a train's stated
// arrival date: an unrelated hotel line in the same email would
// silence the flag (cross review finding 7, Nov 29, 2026). Falls
// back to the whole text when no line names the train.
function trainChunk(sourceText: string, train: ParsedTrain): string {
  const lines = sourceText.split(/\r?\n/);
  const names = [train.operator, train.fromStation, train.toStation].filter(Boolean);
  const numberRe = train.trainNumber
    ? new RegExp('\\b' + train.trainNumber.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b')
    : null;
  let first = -1;
  let last = -1;
  lines.forEach((line, i) => {
    if (names.some((n) => line.includes(n)) || (numberRe !== null && numberRe.test(line))) {
      if (first < 0) first = i;
      last = i;
    }
  });
  if (first < 0) return sourceText;
  return lines.slice(first, last + 1).join('\n');
}

function flightFlags(booking: ParsedFlight, sourceText: string): ReviewFlag[] {
  const flags: ReviewFlag[] = [];
  const push = (kind: ReviewFlagKind, message: string): void => {
    flags.push({ kind, booking, message });
  };
  // A code with no zone whose instant also came out null: the city
  // fallback in tier 1 converts some unmapped codes, and for those the
  // "times were not converted" statement would be false, so they are
  // not flagged.
  if (zoneFor(booking.fromCode) === null && booking.departureUtc === null) {
    push(
      'unknown-time-zone',
      'Time zone for ' + booking.fromCode + ' is not in the app, so its times were not converted.',
    );
  }
  if (zoneFor(booking.toCode) === null && booking.arrivalUtc === null) {
    push(
      'unknown-time-zone',
      'Time zone for ' + booking.toCode + ' is not in the app, so its times were not converted.',
    );
  }
  const cutoffs = booking.cutoffs ?? [];
  if (!cutoffs.some((c) => /^check[\s-]?in/i.test(c.label))) {
    push('missing-check-in-cutoff', 'No check in cutoff was read from the confirmation.');
  }
  if (booking.arriveDateIso !== booking.dateIso) {
    // The flight's chunk, plus the lines just before the flight
    // number: a header line above the flight ("Itinerary: depart
    // Friday, arrive Saturday 12 June 2027") states the arrival date
    // as plainly as one inside the chunk, and the chunk starts at
    // the flight number (cross review finding 6, Nov 29, 2026).
    // Only dates are read from the header window, never phrases.
    const at = sourceText.indexOf(booking.flightNumber);
    const header = at > 0 ? sourceText.slice(Math.max(0, at - 300), at) : '';
    const stated =
      arrivalDayStated(flightChunk(sourceText, booking), booking.arriveDateIso) ||
      datesIn(header).includes(booking.arriveDateIso);
    if (!stated) {
      push(
        'arrival-day-derived',
        'Arrival day was worked out from the times; the confirmation does not state it.',
      );
    }
  }
  return flags;
}

// Whether a parsed booking that identity matches a stored item differs
// from what is stored, in a field the review can name honestly. A hand
// edit by the traveler is itself such a difference: the flag's point
// is that the stored version, edits included, is what stays.
function differsFromStored(booking: ParsedTier1Booking, item: Item): boolean {
  const d = item.booking;
  if (!d) return false;
  if (booking.kind === 'flight') {
    if (item.startMin !== booking.departMin) return true;
    if ((d.terminal ?? '') !== booking.terminal) return true;
    if ((d.departureUtc ?? null) !== booking.departureUtc) return true;
    if ((d.arrivalUtc ?? null) !== booking.arrivalUtc) return true;
    return false;
  }
  if (booking.kind === 'hotel') {
    if (item.title.trim().toLowerCase() !== booking.propertyName.trim().toLowerCase()) return true;
    if ((d.roomType ?? '') !== booking.roomType) return true;
    if ((d.nights ?? null) !== booking.nights) return true;
    return false;
  }
  return false;
}

function reimportFlag(
  booking: ParsedTier1Booking,
  context: ReviewFlagContext | undefined,
): ReviewFlag | null {
  const existing = context?.existingItems;
  if (!existing || !context?.dateByDayId) return null;
  const dateByDayId = new Map(context.dateByDayId);
  if (booking.kind !== 'flight' && booking.kind !== 'hotel') return null;
  const changedFlag = (item: Item): ReviewFlag => ({
    kind: 'already-on-trip-changed',
    booking,
    message:
      'This booking is already on the trip with different details; your edits to it will be kept, and this copy will not be added.',
    // The differences themselves, stored value to new value, over
    // exactly the fields apply wrote (parse/reimport-diff.ts), and
    // the retention line: the traveler's own edits and notes stay.
    details: [
      ...reimportDifferenceLines(booking, item, dateByDayId),
      REIMPORT_RETENTION_LINE,
    ],
  });
  for (const item of existing) {
    if (item.status === 'dropped') continue;
    if (sameBookingIdentity(booking, item, dateByDayId)) {
      return differsFromStored(booking, item)
        ? changedFlag(item)
        : { kind: 'already-on-trip', booking, message: 'Already on the trip.' };
    }
    if (sameReferenceBooking(booking, item) && bookingCopyDiverged(booking, item, dateByDayId)) {
      // The same gate apply uses: a changed confirmation for a copy
      // the traveler hand edited. An unedited same reference booking
      // on a new date is a separate instance and is not flagged.
      return changedFlag(item);
    }
  }
  return null;
}

// The booking's own lines of the paste, for a flag's source excerpt:
// the lines that name the booking or carry its labeled fields. A
// flight is named by its flight number; a stay by its property name
// and its check in and check out lines; a train by the lines
// trainChunk already scopes; an event by its title, venue, and date
// lines. Capped so a long paste stays a short excerpt.
const EXCERPT_LINE_CAP = 8;

// The lines that identify a booking in the paste, for bounding
// another booking's section: a new section starts where another
// booking is named.
function headerIdentifiers(booking: ParsedTier1Booking): string[] {
  switch (booking.kind) {
    case 'flight':
      return [booking.flightNumber];
    case 'hotel':
      return [booking.propertyName];
    case 'train':
      return [booking.operator, booking.trainNumber, booking.fromStation, booking.toStation];
    case 'transport':
      return [booking.provider, booking.serviceNumber, booking.fromName, booking.toName];
    case 'event':
      return [booking.title, booking.venue];
  }
}

// A booking's own section of the paste: the lines from its property
// or title line (at startIdx) up to the next booking header or
// section boundary. This is the section discipline the parser
// itself uses (staySectionText and flightSectionText in tier1.ts,
// flightChunk and trainChunk above): a stay's or event's labeled
// lines are only ever read inside its own window, so in a combined
// paste one booking's excerpt can never show the neighboring
// booking's dates (cross review finding 1, Nov 29, 2026). A
// boundary is a flight segment header line, a confirmation or
// booking reference header line, another event's title label, or
// any line naming one of the other bookings.
function sectionWindow(
  lines: string[],
  startIdx: number,
  booking: ParsedTier1Booking,
  others: readonly ParsedTier1Booking[],
): string[] {
  let end = lines.length;
  for (let i = startIdx + 1; i < lines.length; i++) {
    const l = lines[i];
    const isBoundary =
      /\b[A-Z0-9]{2}\s?\d{3,4}\b/.test(l) ||
      /(?:booking|order) confirmation/i.test(l) ||
      /^\s*booking reference\s*:/i.test(l) ||
      (booking.kind === 'event' &&
        /^\s*(?:event|title)\s*:/i.test(l) &&
        !l.includes(booking.title)) ||
      others.some((o) =>
        headerIdentifiers(o).some((id) => id !== '' && l.includes(id)),
      );
    if (isBoundary) {
      end = i;
      break;
    }
  }
  return lines.slice(startIdx, end);
}

export function sourceExcerptFor(
  booking: ParsedTier1Booking,
  sourceText: string,
  others: readonly ParsedTier1Booking[] = [],
): string {
  const lines = sourceText.split(/\r?\n/);
  let picked: string[] = [];
  if (booking.kind === 'flight') {
    // The flight number line plus the schedule line under it: the
    // route sits on the first, the date and times the fields were
    // read from on the second.
    picked = [];
    lines.forEach((l, i) => {
      if (!l.includes(booking.flightNumber)) return;
      picked.push(l);
      if (i + 1 < lines.length && lines[i + 1].trim() !== '') picked.push(lines[i + 1]);
    });
  } else if (booking.kind === 'hotel') {
    // Only the stay's own section: its property line through the
    // next booking header. When the property line cannot be
    // located, fall back to the whole paste rather than show
    // nothing (the case for bookings a cloud tier returned).
    const start =
      booking.propertyName !== ''
        ? lines.findIndex((l) => l.includes(booking.propertyName))
        : -1;
    const scope = start >= 0 ? sectionWindow(lines, start, booking, others) : lines;
    picked = scope.filter(
      (l) =>
        (booking.propertyName !== '' && l.includes(booking.propertyName)) ||
        /check[\s-]?in|check[\s-]?out/i.test(l),
    );
  } else if (booking.kind === 'train') {
    picked = trainChunk(sourceText, booking).split(/\r?\n/);
  } else if (booking.kind === 'transport') {
    const names = [booking.provider, booking.serviceNumber, booking.fromName, booking.toName].filter(
      Boolean,
    );
    picked = lines.filter((l) => names.some((n) => l.includes(n)));
  } else {
    // Only the event's own section: its title line through the next
    // booking header, with the same not located fallback as stays.
    const start = lines.findIndex(
      (l) =>
        l.includes(booking.title) || (booking.venue !== '' && l.includes(booking.venue)),
    );
    const scope = start >= 0 ? sectionWindow(lines, start, booking, others) : lines;
    picked = scope.filter(
      (l) =>
        l.includes(booking.title) ||
        (booking.venue !== '' && l.includes(booking.venue)) ||
        /^\s*(?:date|when|start)/i.test(l),
    );
  }
  const cleaned = picked.map((l) => l.trim()).filter((l) => l !== '');
  return cleaned.slice(0, EXCERPT_LINE_CAP).join('\n');
}

export function reviewFlagsFor(
  bookings: readonly ParsedTier1Booking[],
  sourceText: string,
  context?: ReviewFlagContext,
): ReviewFlag[] {
  const flags: ReviewFlag[] = [];
  for (const booking of bookings) {
    if (booking.kind === 'flight') {
      flags.push(...flightFlags(booking, sourceText));
    } else if (booking.kind === 'hotel') {
      // Parsed stays carry no check in time (apply stores startMin
      // null), so no honest gap can be drawn from one. Every parsed
      // stay gets this flag; it states what the confirmation, as read,
      // does not give the app.
      flags.push({
        kind: 'missing-check-in-time',
        booking,
        // Parsed stays carry no check in time field, so the honest
        // claim is about what was read, not about what the
        // confirmation prints (cross review finding 8, Nov 29,
        // 2026): a confirmation can state a time the parser has
        // no field to capture.
        message: 'No check in time was read from the confirmation.',
      });
    } else if (booking.kind === 'train') {
      if (booking.seat === '') {
        flags.push({ kind: 'missing-seat', booking, message: 'No seat was read from the confirmation.' });
      }
      if (
        booking.arriveDateIso !== booking.dateIso &&
        !arrivalDayStated(trainChunk(sourceText, booking), booking.arriveDateIso)
      ) {
        flags.push({
          kind: 'arrival-day-derived',
          booking,
          message: 'Arrival day was worked out from the times; the confirmation does not state it.',
        });
      }
    } else if (booking.kind === 'event') {
      if (booking.seat === '') {
        flags.push({ kind: 'missing-seat', booking, message: 'No seat was read from the confirmation.' });
      }
    }
    const reimport = reimportFlag(booking, context);
    if (reimport) flags.push(reimport);
  }
  // Every flag carries its booking's source excerpt, computed once
  // per booking, so the review can open the exact lines a disputed
  // field was read from.
  const excerptByBooking = new Map<ParsedTier1Booking, string>();
  for (const flag of flags) {
    let excerpt = excerptByBooking.get(flag.booking);
    if (excerpt === undefined) {
      excerpt = sourceExcerptFor(
        flag.booking,
        sourceText,
        bookings.filter((b) => b !== flag.booking),
      );
      excerptByBooking.set(flag.booking, excerpt);
    }
    if (excerpt !== '') flag.sourceExcerpt = excerpt;
  }
  return flags;
}

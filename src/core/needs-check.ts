// Needs a check: the shared certain versus guessed derivation for a
// booking's high consequence fields (ideal form round 2, items 5 and
// 10a: parsed versus confirmed).
//
// A booking arrives in the app parsed, not confirmed: tier 1 read it
// off a pasted confirmation, and some of what it read is stated
// plainly in that text while some of it was worked out, converted
// through a fallback, or never read at all. This module is the one
// place that distinction is drawn, for exactly the fields a traveler
// can be hurt by getting wrong:
//
//   date, time, terminal or station, address, cancellation deadline.
//
// Nothing else is assessed: a seat, a room type, or a provider name
// being absent is an inconvenience, not a needs check. Every field
// that applies to the booking kind gets one certainty:
//
//   certain    stated in (or required by) the reading, safe to rely on
//   guessed    derived rather than stated (an arrival day worked out
//              from the times)
//   unverified present, but its conversion could not be checked (a
//              flight time whose airport zone is unknown, so no UTC
//              instant exists for it)
//   missing    not read at all
//
// The result's `fields` list is only the non certain assessments,
// each with a plain label and a plain sentence. `assessments` keeps
// every applicable field, certain ones included, for callers that
// want the full picture.
//
// Two adapters feed the one derivation, so every surface agrees:
//
//   needsCheckForParsedBooking  a tier 1 reading at the paste review
//                               (src/parse/review-flags.ts flags and
//                               the review list in src/ui/app.ts)
//   needsCheckForItem           a stored booking Item, consumed by
//                               the item expansion (src/ui/expansion.ts)
//                               and exported for the Now screen gate:
//                               a later leg calls needsCheckForItem
//                               on the Now view's next anchor item
//                               (with that day's date) and treats
//                               hasNeedsCheck as "show the needs check
//                               state before the traveler relies on
//                               this anchor". The derivation is
//                               rebuilt from the item every time.
//                               Per field confirmation state (the
//                               schema question, ruled Nov 29, 2026)
//                               now lives in
//                               core/field-confirmations.ts: a caller
//                               that holds stored FieldConfirmation
//                               records passes them through
//                               ItemNeedsCheckOptions.confirmations and
//                               a confirmed field overrides the derived
//                               certainty to 'certain'. Callers that
//                               pass none get the pure derivation,
//                               exactly as before.
//
// Purity: inputs are never mutated, and nothing here writes.

import {
  arrivalDayStatedIn as arrivalDayStated,
  datesStatedIn as datesIn,
} from './stated-arrival';
import { zoneFor } from './tz';
import {
  applyConfirmations,
  fieldConfirmationValue,
  type FieldConfirmation,
} from './field-confirmations';
import type { Item } from './types';
import type {
  ParsedEvent,
  ParsedFlight,
  ParsedStay,
  ParsedTier1Booking,
  ParsedTrain,
} from '../parse/tier1';

export type NeedsCheckFieldKind =
  | 'date'
  | 'time'
  | 'terminal-or-station'
  | 'address'
  | 'cancellation-deadline';

export type FieldCertainty = 'certain' | 'guessed' | 'unverified' | 'missing';

export interface NeedsCheckField {
  field: NeedsCheckFieldKind;
  /** Plain label: Date, Time, Terminal, Station, Address, or
   * Cancellation deadline. */
  label: string;
  certainty: Exclude<FieldCertainty, 'certain'>;
  /** One plain sentence saying what needs checking and why. */
  message: string;
  /** The value as read, when one exists (a derived arrival date, an
   * unconverted airport code). Null for a missing field. */
  value: string | null;
}

export interface FieldAssessment extends Omit<NeedsCheckField, 'certainty'> {
  certainty: FieldCertainty;
}

export interface NeedsCheck {
  /** Only the fields that need a check, in field order. */
  fields: NeedsCheckField[];
  /** Every applicable field, certain ones included. */
  assessments: FieldAssessment[];
  hasNeedsCheck: boolean;
}

const EMPTY: NeedsCheck = { fields: [], assessments: [], hasNeedsCheck: false };

function build(assessments: FieldAssessment[]): NeedsCheck {
  const fields: NeedsCheckField[] = [];
  for (const a of assessments) {
    if (a.certainty !== 'certain') {
      fields.push({
        field: a.field,
        label: a.label,
        certainty: a.certainty,
        message: a.message,
        value: a.value,
      });
    }
  }
  return { fields, assessments, hasNeedsCheck: fields.length > 0 };
}

function assess(
  field: NeedsCheckFieldKind,
  label: string,
  certainty: FieldCertainty,
  message: string,
  value: string | null,
): FieldAssessment {
  return { field, label, certainty, message, value };
}

const CERTAIN = (
  field: NeedsCheckFieldKind,
  label: string,
  value: string | null,
): FieldAssessment => assess(field, label, 'certain', '', value);

// ---------------------------------------------------------------------------
// Arrival day statedness, for parsed flights and trains. This mirrors
// the rule src/parse/review-flags.ts applies for its arrival day flag
// (the arrival date printed, a +1/+2 marker, or "next day" /
// "following day" in the booking's own chunk of the text); the two
// derivations must never disagree about whether a day was stated, so
// the chunk discipline is the same: a flight's chunk runs from its
// flight number, plus the header window just before it for dates
// only, and a train's chunk is its own lines.
// ---------------------------------------------------------------------------

// The date scan and the stated predicate themselves are shared
// with core/now-mode.ts (which scans stored notes instead of
// source chunks) in core/stated-arrival.ts, imported above as
// datesIn and arrivalDayStated: one implementation, so the two
// derivations cannot drift apart.

function flightArrivalStated(sourceText: string, flight: ParsedFlight): boolean {
  const at = sourceText.indexOf(flight.flightNumber);
  if (at < 0) return arrivalDayStated(sourceText, flight.arriveDateIso);
  const rest = sourceText.slice(at + flight.flightNumber.length);
  const next = rest.search(/\b[A-Z0-9]{2}\s?\d{3,4}\b/);
  const end =
    next >= 0 ? at + flight.flightNumber.length + next : Math.min(sourceText.length, at + 700);
  const chunk = sourceText.slice(at, end);
  const header = at > 0 ? sourceText.slice(Math.max(0, at - 300), at) : '';
  return (
    arrivalDayStated(chunk, flight.arriveDateIso) ||
    datesIn(header).includes(flight.arriveDateIso)
  );
}

function trainArrivalStated(sourceText: string, train: ParsedTrain): boolean {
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
  const chunk = first < 0 ? sourceText : lines.slice(first, last + 1).join('\n');
  return arrivalDayStated(chunk, train.arriveDateIso);
}

// ---------------------------------------------------------------------------
// Parsed bookings (the review).
// ---------------------------------------------------------------------------

function parsedFlightNeedsCheck(flight: ParsedFlight, sourceText: string): NeedsCheck {
  const out: FieldAssessment[] = [];
  // Date: the departure date is printed (the parser requires it);
  // an arrival date on a later day that the text never states was
  // worked out from the times, and that is the guessed case.
  if (flight.arriveDateIso !== flight.dateIso && !flightArrivalStated(sourceText, flight)) {
    out.push(
      assess(
        'date',
        'Date',
        'guessed',
        'Arrival day was worked out from the times; the confirmation does not state it.',
        flight.arriveDateIso,
      ),
    );
  } else {
    out.push(CERTAIN('date', 'Date', flight.dateIso));
  }
  // Time: printed on the confirmation, but unverified when an
  // endpoint's zone is unknown and its instant therefore never
  // converted (the city fallback cases converted, so they verify).
  const unconverted: string[] = [];
  if (zoneFor(flight.fromCode) === null && flight.departureUtc === null) {
    unconverted.push(flight.fromCode);
  }
  if (zoneFor(flight.toCode) === null && flight.arrivalUtc === null) {
    unconverted.push(flight.toCode);
  }
  if (unconverted.length > 0) {
    out.push(
      assess(
        'time',
        'Time',
        'unverified',
        'Time zone for ' +
          unconverted.join(' and ') +
          ' is not in the app, so its times were not converted.',
        unconverted.join(', '),
      ),
    );
  } else {
    out.push(CERTAIN('time', 'Time', null));
  }
  if (flight.terminal.trim() === '') {
    out.push(
      assess('terminal-or-station', 'Terminal', 'missing', 'No terminal was read from the confirmation.', null),
    );
  } else {
    out.push(CERTAIN('terminal-or-station', 'Terminal', flight.terminal));
  }
  // Flights carry no property address in the parsed shape, so the
  // address field does not apply to them.
  if (!flight.cancellationDeadlineISO) {
    out.push(
      assess(
        'cancellation-deadline',
        'Cancellation deadline',
        'missing',
        'No cancellation deadline was read from the confirmation.',
        null,
      ),
    );
  } else {
    out.push(CERTAIN('cancellation-deadline', 'Cancellation deadline', flight.cancellationDeadlineISO));
  }
  return build(out);
}

function parsedStayNeedsCheck(stay: ParsedStay): NeedsCheck {
  const out: FieldAssessment[] = [
    // The parser requires both printed dates, so the dates are stated.
    CERTAIN('date', 'Date', stay.checkInDate),
  ];
  // Parsed stays carry no check in time field at all (the same fact
  // the review flag states): the time is missing, not guessed.
  out.push(
    assess('time', 'Time', 'missing', 'No check in time was read from the confirmation.', null),
  );
  if (!stay.address || stay.address.trim() === '') {
    out.push(
      assess('address', 'Address', 'missing', 'No address was read from the confirmation.', null),
    );
  } else {
    out.push(CERTAIN('address', 'Address', stay.address));
  }
  if (!stay.cancellationDeadlineISO) {
    out.push(
      assess(
        'cancellation-deadline',
        'Cancellation deadline',
        'missing',
        'No cancellation deadline was read from the confirmation.',
        null,
      ),
    );
  } else {
    out.push(CERTAIN('cancellation-deadline', 'Cancellation deadline', stay.cancellationDeadlineISO));
  }
  return build(out);
}

function parsedTrainNeedsCheck(train: ParsedTrain, sourceText: string): NeedsCheck {
  const out: FieldAssessment[] = [];
  if (train.arriveDateIso !== train.dateIso && !trainArrivalStated(sourceText, train)) {
    out.push(
      assess(
        'date',
        'Date',
        'guessed',
        'Arrival day was worked out from the times; the confirmation does not state it.',
        train.arriveDateIso,
      ),
    );
  } else {
    out.push(CERTAIN('date', 'Date', train.dateIso));
  }
  // Train times are read as printed and no zone conversion is
  // claimed for them, so a read time is certain.
  out.push(CERTAIN('time', 'Time', null));
  // The parser requires both stations, so they are stated. Tier 1
  // reads no cancellation deadline or address for a train, so those
  // fields do not apply rather than reading as missing.
  out.push(CERTAIN('terminal-or-station', 'Station', train.fromStation + ' to ' + train.toStation));
  return build(out);
}

function parsedEventNeedsCheck(event: ParsedEvent): NeedsCheck {
  const out: FieldAssessment[] = [
    // The parser requires a printed date and start time and venue.
    CERTAIN('date', 'Date', event.dateIso),
    CERTAIN('time', 'Time', null),
    CERTAIN('terminal-or-station', 'Station', event.venue),
  ];
  if (!event.address || event.address.trim() === '') {
    out.push(
      assess('address', 'Address', 'missing', 'No address was read from the confirmation.', null),
    );
  } else {
    out.push(CERTAIN('address', 'Address', event.address));
  }
  // Tier 1 reads no cancellation deadline for an event, so that
  // field does not apply.
  return build(out);
}

/**
 * The needs check for one parsed booking, against the paste it was
 * read from. The source text matters for exactly one judgment:
 * whether an arrival day the reading derived was ever stated.
 */
export function needsCheckForParsedBooking(
  booking: ParsedTier1Booking,
  sourceText: string,
): NeedsCheck {
  switch (booking.kind) {
    case 'flight':
      return parsedFlightNeedsCheck(booking, sourceText);
    case 'hotel':
      return parsedStayNeedsCheck(booking);
    case 'train':
      return parsedTrainNeedsCheck(booking, sourceText);
    case 'event':
      return parsedEventNeedsCheck(booking);
    default:
      return EMPTY;
  }
}

// ---------------------------------------------------------------------------
// Stored booking items (the expansion, and the Now screen gate).
// ---------------------------------------------------------------------------

export interface ItemNeedsCheckOptions {
  /** The ISO date of the day the item sits on, when the caller
   * knows it (the expansion carries it; the Now view derives it). */
  dayDate?: string | null;
  /** Stored per field confirmations (core/field-confirmations.ts).
   * A record naming this item and a field overrides that field's
   * derived certainty to 'certain'. Omit for the pure derivation. */
  confirmations?: readonly FieldConfirmation[];
}

/**
 * The needs check for one stored booking item. A stored item carries
 * no record of how its fields were read, so the derivation works
 * from what the item itself shows: a flight with no stored UTC
 * instant has times that were never converted, a stay with no clock
 * time has no check in time, and a field the booking details leave
 * empty is missing. A hand set time on a stay counts as present:
 * the traveler supplied it, which is the confirmation this
 * derivation exists to distinguish from a parse.
 */
export function needsCheckForItem(item: Item, options?: ItemNeedsCheckOptions): NeedsCheck {
  if (item.kind !== 'booking' || !item.booking) return EMPTY;
  const b = item.booking;
  const dayDate = options?.dayDate ?? null;
  const out: FieldAssessment[] = [];

  // Date.
  const storedDate = b.subtype === 'hotel' ? (b.checkInDate ?? dayDate) : dayDate;
  if (!storedDate) {
    out.push(assess('date', 'Date', 'missing', 'No date is recorded for this booking.', null));
  } else {
    out.push(CERTAIN('date', 'Date', storedDate));
  }

  // Time.
  if (b.subtype === 'flight') {
    if (item.startMin === null) {
      out.push(assess('time', 'Time', 'missing', 'No time is recorded for this booking.', null));
    } else if (!b.departureUtc || !b.arrivalUtc) {
      out.push(
        assess(
          'time',
          'Time',
          'unverified',
          'The flight times were not converted to UTC, so check them against the confirmation.',
          null,
        ),
      );
    } else {
      out.push(CERTAIN('time', 'Time', null));
    }
  } else if (item.startMin === null) {
    out.push(
      assess(
        'time',
        'Time',
        'missing',
        b.subtype === 'hotel'
          ? 'No check in time is recorded for this booking.'
          : 'No time is recorded for this booking.',
        null,
      ),
    );
  } else {
    out.push(CERTAIN('time', 'Time', null));
  }

  // Terminal or station: only flights carry a terminal in the stored
  // model (trains cannot be stored yet, so no station field exists
  // to assess on an item).
  if (b.subtype === 'flight') {
    if (!b.terminal || b.terminal.trim() === '') {
      out.push(
        assess('terminal-or-station', 'Terminal', 'missing', 'No terminal is recorded for this flight.', null),
      );
    } else {
      out.push(CERTAIN('terminal-or-station', 'Terminal', b.terminal));
    }
  }

  // Address: flights navigate by airport, not by a street address,
  // so the field applies to every other booking kind.
  if (b.subtype !== 'flight') {
    if (!b.address || b.address.trim() === '') {
      out.push(
        assess('address', 'Address', 'missing', 'No address is recorded for this booking.', null),
      );
    } else {
      out.push(CERTAIN('address', 'Address', b.address));
    }
  }

  // Cancellation deadline.
  if (!b.cancellationDeadlineISO || b.cancellationDeadlineISO.trim() === '') {
    out.push(
      assess(
        'cancellation-deadline',
        'Cancellation deadline',
        'missing',
        'No cancellation deadline is recorded for this booking.',
        null,
      ),
    );
  } else {
    out.push(CERTAIN('cancellation-deadline', 'Cancellation deadline', b.cancellationDeadlineISO));
  }

  const derived = build(out);
  return options?.confirmations
    ? applyConfirmations(derived, options.confirmations, item.id, (field) =>
        fieldConfirmationValue(item, field),
      )
    : derived;
}

/** The Now screen gate's one question, as a plain boolean. */
export function hasNeedsCheck(item: Item, options?: ItemNeedsCheckOptions): boolean {
  return needsCheckForItem(item, options).hasNeedsCheck;
}

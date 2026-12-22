// Now mode core. Pure, no I/O. Derives the single card the traveler
// needs while a trip is running (ideal form round 1, proposals 1, 2,
// and the Now side of 26): the next anchor on today's day, how long
// until it starts and until the traveler must leave for it, and the
// few facts that must be readable at a glance in a street or a taxi:
// the booking reference, the address exactly as stored, one arrival
// or transit hint taken only from existing data, a balance due line
// for a stay, and whether that booking carries a Plan B.
//
// Nothing here invents data. An address is the booking's stored
// address (which may itself be written in a local script; it is
// carried verbatim, never transliterated or guessed). The hint for a
// flight is the leg card's own content (route, carrier and flight
// number, terminal), read off the booking fields the leg card in
// ui/leg-card.ts renders; for a stay it is a labeled check in
// instruction line from the notes when one exists, else the notes
// themselves; for anything else it is the item's notes. Absent data
// stays absent: the field is null, and the screen shows nothing.
//
// Modes. The suggested mode is derived, and the traveler can correct
// it on the screen (the correction is a device local override, kept
// by the UI layer, never on the trip model):
// - 'prepare': a next anchor remains today and the leave by window
//   has not opened yet (or no leave by is known and it has not
//   started).
// - 'go': inside the travel window: at or after the leave by time
//   and before the anchor ends, or, with no leave by known, once the
//   anchor has started and not yet ended.
// - 'rest': no anchors left today: after the day's last anchor, a
//   day with no anchors at all, or a now outside the trip's days.

import type { Branch, Check, Day, Item, Trip } from './types';
import type { LeaveByResult } from './leaveby';
import { catalogPlaceForItem } from './location-line';
import { visibleUnderBranch } from './derive';
import { buildMoneyView } from './money';
import { buildPlanB } from './plan-b';
import { shareTextFindings } from './share';
import { arrivalDayStatedIn } from './stated-arrival';
import { utcToLocal, utcToLocalForCity, utcToLocalInZone, zoneFor } from './tz';

// --- The Now gate (round 2, rider) ------------------------------------------
// An ambiguous booking must not become a confident instruction. The
// gate is a small local seam: a function that, given a booking item,
// returns the fields that still need checking. A parallel leg
// (r2-parse-confirm) is building a shared needs check derivation;
// when it lands the coordinator can rewire NowViewInput.needsCheck
// to that module without touching the imperative derivation, the
// screen, or any test of the gate's behaviour. Until then the
// conservative default below is wired in: it re-derives, from the
// stored booking alone, the high consequence subset of the parse
// review flags that already exist on master
// (src/parse/review-flags.ts): an unknown time zone whose instant
// never converted, a flight with no check in cutoff read, and an
// arrival day that was derived rather than stated. A stored stay's
// missing check in time is reported too, but it is not high
// consequence on its own: parsed stays never carry one, so gating
// every stay on it would make the gate useless.

export interface BookingNeedsCheck {
  /** Stable kind, matching the review flag kind where one exists. */
  kind: string;
  /** The field that needs checking, in plain words. */
  field: string;
  /** What is missing or uncertain, in plain words. No question. */
  detail: string;
  /** True when acting on the booking without checking could strand
   * the traveler or send them on the wrong day or at the wrong time.
   * Only a high consequence entry gates the imperative. */
  highConsequence: boolean;
}

export type BookingNeedsCheckFn = (booking: Item) => readonly BookingNeedsCheck[];

// The local calendar date of an instant at one flight endpoint,
// through the tz machinery: by airport code first, then by the
// catalog city fallback tier 1 itself uses. Null when neither
// resolves a zone, so no local date is claimed.
function localDateAtEndpoint(
  code: string | undefined,
  city: string | undefined,
  utc: string,
): string | null {
  if (code && code.trim() !== '') {
    const byCode = utcToLocal(code, utc);
    if (byCode) return byCode.dateIso;
  }
  if (city && city.trim() !== '') {
    const byCity = utcToLocalForCity(city, utc);
    if (byCity) return byCity.dateIso;
  }
  return null;
}

// Whether the stored notes state the arrival day: the shared
// stated-arrival scan (core/stated-arrival.ts), with review-flags
// semantics as far as the stored item honestly allows. The notes
// are all the stored item carries (not the source chunk), so the
// check stays conservative: the arrival local date printed in any
// ordinary format, a +1 or +2 marker, or the words next day or
// following day.
function arrivalDayStatedInNotes(notes: string, arriveLocalIso: string): boolean {
  return arrivalDayStatedIn(notes, arriveLocalIso);
}

export function defaultBookingNeedsCheck(booking: Item): BookingNeedsCheck[] {
  const out: BookingNeedsCheck[] = [];
  if (booking.kind !== 'booking' || !booking.booking) return out;
  const b = booking.booking;
  if (b.subtype === 'flight') {
    for (const [label, code, utc] of [
      ['departure', b.fromCode, b.departureUtc],
      ['arrival', b.toCode, b.arrivalUtc],
    ] as const) {
      if (code && code.trim() !== '' && zoneFor(code) === null && !utc) {
        out.push({
          kind: 'unknown-time-zone',
          field: label + ' time zone',
          detail: 'Time zone for ' + code.trim() + ' is not in the app, so its times were not converted',
          highConsequence: true,
        });
      }
    }
    if (!(b.cutoffs ?? []).some((c) => /^check[\s-]?in/i.test(c.label))) {
      out.push({
        kind: 'missing-check-in-cutoff',
        field: 'check in cutoff',
        detail: 'No check in cutoff was read from the confirmation',
        highConsequence: true,
      });
    }
    if (b.departureUtc && b.arrivalUtc) {
      // Compare LOCAL dates at the two endpoints, not UTC calendar
      // dates (finding 2): a red eye can share a UTC date while its
      // local days differ (LAX to JFK), and a same local day flight
      // can straddle two UTC dates (HND to CTS). The local dates are
      // computed from the instants through the tz machinery, the
      // same way review-flags compares dateIso with arriveDateIso.
      // When a local date cannot be computed (an endpoint zone the
      // app does not know and no catalog city fallback), no local
      // day difference is established, so this flag does not fire
      // on UTC dates alone.
      const depLocal = localDateAtEndpoint(b.fromCode, b.fromCity, b.departureUtc);
      const arrLocal = localDateAtEndpoint(b.toCode, b.toCity, b.arrivalUtc);
      if (depLocal !== null && arrLocal !== null && arrLocal !== depLocal) {
        const notes = booking.notes ?? '';
        if (!arrivalDayStatedInNotes(notes, arrLocal)) {
          out.push({
            kind: 'arrival-day-derived',
            field: 'arrival day',
            detail: 'Arrival day was worked out from the times; the confirmation does not state it',
            highConsequence: true,
          });
        }
      }
    }
  }
  if (b.subtype === 'hotel' && booking.startMin === null) {
    out.push({
      kind: 'missing-check-in-time',
      field: 'check in time',
      detail: 'No check in time was read from the confirmation',
      highConsequence: false,
    });
  }
  return out;
}

// --- Destination address (UI phase 2) ---------------------------------------
// What a driver can actually act on, stated explicitly. A stored
// address is street level when it carries a number (in any script's
// digits) or one of its comma separated parts ends in a street
// suffix: the same test core/editions.ts applies when it decides an
// address is street level. Plenty of bookings carry only a place
// name or an area as their address ("Alfama, Lisbon", "London
// Heathrow"): that is area level data, and the Now surfaces must say
// so plainly instead of letting a bare place name imply a street
// address exists. When no address is stored at all, the area is
// whatever else the data honestly holds: a flight's arrival city
// (or airport code), or the city of the catalog place the item
// resolves to (core/location-line.ts catalogPlaceForItem, over
// src/data/places.ts). Nothing is geocoded, transliterated, or
// guessed: an unknown area stays null and the surfaces say no
// street address is recorded.

const STREET_SUFFIX =
  /^(street|st|avenue|ave|road|rd|boulevard|blvd|lane|ln|drive|dr|court|ct|place|pl|terrace|ter|highway|hwy|parkway|pkwy|way|square|sq|circle|cir)$/i;

export function isStreetLevelAddress(address: string): boolean {
  if (/\p{N}/u.test(address)) return true;
  return address.split(',').some((part) => {
    const words = part.trim().split(/\s+/).filter(Boolean);
    const last = (words[words.length - 1] ?? '').replace(/\.$/, '');
    return STREET_SUFFIX.test(last);
  });
}

export interface DestinationInfo {
  /** The booking's stored address, verbatim. Null when none is
   * stored (always null for a non booking). */
  address: string | null;
  /** True when the stored address is street level. False when it
   * is area level only, or absent. */
  streetLevelAddress: boolean;
  /** The area to name when there is no street address: the stored
   * address itself when it is area level, else a flight's arrival
   * city or code, else the resolved catalog place's city. Null
   * when a street address exists or no area is known. */
  area: string | null;
  /** The meeting point from the booking's arrival details (the
   * last 200 metres data, core/types.ts ArrivalDetails): where a
   * driver or host meets the traveler, when a source stated one.
   * Null when none was stated. */
  meetingPoint: string | null;
}

export function destinationInfoFor(item: Item): DestinationInfo {
  const b = item.booking;
  const address = b ? nonEmpty(b.address) : null;
  const streetLevelAddress = address !== null && isStreetLevelAddress(address);
  let area: string | null = null;
  if (!streetLevelAddress) {
    if (address !== null) {
      area = address;
    } else if (b && b.subtype === 'flight') {
      area = nonEmpty(b.toCity) ?? nonEmpty(b.toCode);
    } else {
      const place = catalogPlaceForItem(item);
      area = place ? place.city : null;
    }
  }
  return {
    address,
    streetLevelAddress,
    area,
    meetingPoint: b ? nonEmpty(b.arrival?.meetingPoint) : null,
  };
}

// --- Show to driver card (round 2, item 2) ----------------------------------
// The pure driver card: the destination name, the address, and the
// stay phone, and nothing else. The name in local script is used
// only where the data carries it: a labeled local name line in the
// notes. The phone is read only from a labeled contact line in the
// notes, the same discipline core/recovery.ts uses. Absent data
// stays absent; nothing is transliterated, guessed, or invented.
//
// UI phase 2: the card also carries the destination statement from
// destinationInfoFor above (street level flag, area, meeting
// point), so the screen can state the address a driver can act on,
// or say plainly that only the area is known, instead of showing a
// bare place name that implies a street address exists.

export interface DriverCard {
  bookingId: string;
  /** The destination name as stored (the item title). */
  name: string;
  /** The destination name in local script, from a labeled local
   * name line in the notes. Null when the data carries none. */
  localName: string | null;
  /** The name the driver reads first: the local name when the data
   * carries one, else the stored name. */
  displayName: string;
  /** The stored address, verbatim. Null when none is stored. */
  address: string | null;
  /** True when the stored address is street level (see
   * destinationInfoFor). False when it is area level or absent. */
  streetLevelAddress: boolean;
  /** The area to name when there is no street address (see
   * DestinationInfo.area). Null when a street address exists or
   * no area is known. */
  area: string | null;
  /** The stated meeting point from the booking's arrival details.
   * Null when none was stated. */
  meetingPoint: string | null;
  /** The stay phone from a labeled contact line. Null when none. */
  phone: string | null;
}

// A labeled value segment that names itself a reference is never
// a phone (finding 4): "Contact: reference 12345678 only" carries
// a reference, not a number to call. The labeled value is read in
// comma or semicolon segments; a segment naming a reference is
// skipped whole, and a genuinely phone shaped value in a clean
// segment is preferred.
const REFERENCE_NAMED_RE =
  /\b(?:reference|ref|confirmation|conf|pnr|record\s+locator|booking\s+(?:code|no|number|ref))\b/i;

function phoneInLabeledNotes(notes: string): string | null {
  const labeled = labeledNoteValue(notes, [
    'Phone', 'Contact', 'Tel', 'Hotel phone', 'Stay phone', 'Property phone',
    'Reception', 'Front desk', 'Driver',
  ]);
  if (labeled === null) return null;
  for (const segment of labeled.split(/[,;]+/)) {
    if (REFERENCE_NAMED_RE.test(segment)) continue;
    const matches = segment.match(/\+?\d[\d\s().-]{5,}\d/g) ?? [];
    for (const raw of matches) {
      const candidate = raw.trim();
      if (/^\d{4}-\d{2}-\d{2}/.test(candidate)) continue;
      if (candidate.replace(/\D/g, '').length < 7) continue;
      return candidate;
    }
  }
  return null;
}

// The local name must be a name only (finding 1): a labeled value
// carrying secret shaped content, a reference or a price, is
// contaminated, and the card falls back to no local name rather
// than rendering a cleaned guess. The detection reuses the share
// scan's discipline (shareTextFindings: reference shaped tokens,
// long digit runs, and currency patterns), plus an explicit
// reference naming, the labeled segment rule the phone reader
// above already applies.
function localNameInNotes(notes: string): string | null {
  const raw = labeledNoteValue(notes, [
    'Local name', 'Local script name', 'Name in local script', 'Name (local)', 'Local script',
  ]);
  if (raw === null) return null;
  if (shareTextFindings(raw).length > 0) return null;
  if (REFERENCE_NAMED_RE.test(raw)) return null;
  return raw;
}

export function buildDriverCard(item: Item): DriverCard | null {
  if (item.kind !== 'booking' || !item.booking) return null;
  const name = item.title.trim();
  if (!name) return null;
  const localName = localNameInNotes(item.notes);
  const destination = destinationInfoFor(item);
  return {
    bookingId: item.id,
    name,
    localName,
    displayName: localName ?? name,
    address: destination.address,
    streetLevelAddress: destination.streetLevelAddress,
    area: destination.area,
    meetingPoint: destination.meetingPoint,
    phone: phoneInLabeledNotes(item.notes),
  };
}

// --- Show this document (round 2, rider) ------------------------------------
// A core helper that resolves the document for the active booking
// from vault document metadata (the structural slice of
// services/vault.ts VaultDocument the resolution needs, so core
// stays free of the service layer). Linked documents win: an
// explicit linkedItemId match first, then the itemId fallback the
// vault itself uses. Among linked documents a ticket class document
// is the one a gate or a driver asks for, so it wins. With no linked
// document, the traveler's own trip level passport, visa, or
// insurance document is the document that travels with the booking;
// a trip level ticket with no link names no booking and is never
// claimed for one.

export interface NowDocumentLike {
  id: string;
  name: string;
  itemId?: string | null;
  linkedItemId?: string | null;
}

export type NowDocumentKind = 'ticket' | 'passport' | 'visa' | 'insurance' | 'other';

export interface NowDocument {
  documentId: string;
  name: string;
  kind: NowDocumentKind;
  /** True when the document is linked to the active booking itself.
   * False for a trip level travel document resolved as a fallback. */
  linked: boolean;
}

export function classifyNowDocument(name: string): NowDocumentKind {
  if (/\bpassport\b/i.test(name)) return 'passport';
  if (/\bvisa\b/i.test(name)) return 'visa';
  if (/\binsurance\b/i.test(name)) return 'insurance';
  if (/\b(boarding|ticket|e[-\s]?ticket|pass|qr|barcode)\b/i.test(name)) return 'ticket';
  return 'other';
}

const LINKED_KIND_ORDER: Record<NowDocumentKind, number> = {
  ticket: 0, passport: 1, visa: 2, insurance: 3, other: 4,
};
const TRIP_KIND_ORDER: Partial<Record<NowDocumentKind, number>> = {
  passport: 0, visa: 1, insurance: 2,
};

export function resolveDocumentForBooking(
  booking: Item,
  documents: readonly NowDocumentLike[],
): NowDocument | null {
  if (booking.kind !== 'booking') return null;
  const linked = documents
    .filter((d) => (d.linkedItemId ?? null) === booking.id || (d.linkedItemId == null && d.itemId === booking.id))
    .map((d) => ({
      documentId: d.id,
      name: d.name,
      kind: classifyNowDocument(d.name),
      linked: true,
      explicit: (d.linkedItemId ?? null) === booking.id ? 0 : 1,
    }))
    .sort((a, b) => a.explicit - b.explicit || LINKED_KIND_ORDER[a.kind] - LINKED_KIND_ORDER[b.kind] || a.name.localeCompare(b.name));
  if (linked.length > 0) {
    const { documentId, name, kind } = linked[0];
    return { documentId, name, kind, linked: true };
  }
  const tripLevel = documents
    .filter((d) => d.linkedItemId == null && d.itemId == null)
    .map((d) => ({ documentId: d.id, name: d.name, kind: classifyNowDocument(d.name), linked: false }))
    .filter((d) => TRIP_KIND_ORDER[d.kind] !== undefined)
    .sort((a, b) => (TRIP_KIND_ORDER[a.kind] as number) - (TRIP_KIND_ORDER[b.kind] as number) || a.name.localeCompare(b.name));
  if (tripLevel.length > 0) return tripLevel[0];
  return null;
}

export type NowMode = 'prepare' | 'go' | 'rest';

export const NOW_MODES: readonly NowMode[] = ['prepare', 'go', 'rest'];

export interface NowViewInput {
  trip: Trip;
  days: readonly Day[];
  /** The trip's items (any day); only today's day shapes the view. */
  items: readonly Item[];
  /**
   * The trip's decision branches, modeled exactly as app.ts and
   * core/rollup.ts model them: each branch carries its own
   * selectedOptionId, the selections map is built from the branches,
   * and candidates are filtered through derive.visibleUnderBranch,
   * the same visibility rule Today uses. An item on an unchosen
   * branch option is never the next anchor (nor the untimed
   * fallback). Optional: without branches nothing is hidden.
   */
  branches?: readonly Branch[];
  /** The trip's checks, for the Plan B derivation. Optional. */
  checks?: readonly Check[];
  /** The now instant. A string is parsed with Date.parse semantics. */
  now: Date | string;
  /**
   * The place zone (IANA) the now instant is read in, when the caller
   * can resolve one for the trip's current day (ui/journey
   * dayZoneFor): the day pick and the minute of the day then follow
   * the place the traveler is in, not the device zone, which lags
   * behind whenever the device has not switched zones. Without it,
   * the device frame reading stands.
   */
  zone?: string | null;
  /**
   * The leave by minute (after local midnight) for the next anchor,
   * when a leave by engine supplies one: either the plain minute, or
   * a core/leaveby.ts result (its local leaveByMin is read; a UTC
   * frame result carries no local minute, so it supplies none here).
   * Null or absent means unknown, never zero.
   */
  leaveByMin?: number | null;
  leaveBy?: LeaveByResult | null;
  /**
   * The Now gate seam (see BookingNeedsCheckFn above). Omit to use
   * the conservative defaultBookingNeedsCheck. The coordinator can
   * rewire this to the shared needs check derivation from
   * r2-parse-confirm at merge time; nothing else changes.
   */
  needsCheck?: BookingNeedsCheckFn;
  /** Vault document metadata for the active booking's document
   * (see resolveDocumentForBooking). Omit for no document. */
  documents?: readonly NowDocumentLike[];
}

export interface NowAnchorSummary {
  item: Item;
  dayId: string;
  date: string;
  /** Whole minutes until the anchor starts; negative once started,
   * null for an untimed anchor. */
  minutesUntilStart: number | null;
  /** Whole minutes until the leave by time; null when no leave by
   * is known. Negative once it has passed. */
  minutesUntilLeaveBy: number | null;
  leaveByMin: number | null;
  /** The booking's reference, as stored. Null for non bookings and
   * for bookings that carry none. */
  bookingReference: string | null;
  /** The booking's stored address, verbatim (local script included
   * when the stored address carries it). Null when none is stored. */
  address: string | null;
  /** True when the stored address is street level. False when it
   * is area level only, or absent (see destinationInfoFor). */
  streetLevelAddress: boolean;
  /** The area to name when there is no street address: the stored
   * address itself when area level, else a flight's arrival city
   * or code, else the resolved catalog place's city. Null when a
   * street address exists or no area is known. */
  area: string | null;
  /** The stated meeting point from the booking's arrival details.
   * Null when none was stated. */
  meetingPoint: string | null;
  /** One arrival or transit hint from existing data only (see the
   * header). Null when the data carries none. */
  hint: string | null;
  /** A stay's balance due line, from core/money.ts's derivation.
   * Null when the next anchor is not a stay with a balance due. */
  balanceDueLine: string | null;
  /** True when core/plan-b.ts finds at least one Plan B alternative
   * for this anchor. Always false for non bookings. */
  hasPlanB: boolean;
  /** The pure Show to driver card for this anchor, or null for a
   * non booking. See buildDriverCard. */
  driverCard: DriverCard | null;
}

export interface NowView {
  /** The trip the view is about. The screen keys its device local
   * mode overrides by this id plus the day id. */
  tripId: string;
  /** The ISO date of the day the view is about; null when now falls
   * outside every day of the trip. */
  date: string | null;
  dayId: string | null;
  /** Minutes after local midnight of the now instant. */
  nowMin: number;
  suggestedMode: NowMode;
  nextAnchor: NowAnchorSummary | null;
  /** Planned anchors and bookings still to come (or running) today,
   * the next anchor included. */
  anchorsLeftToday: number;
  /**
   * The one imperative instruction at the top of the Now view: a
   * single instruction telling the traveler what to do next, derived
   * from the active anchor and the suggested mode. It never asks a
   * question. When the gate fires it degrades to a check this line
   * naming the field to verify, and carries no confident instruction.
   */
  imperative: string;
  /** True when the imperative was gated by a high consequence
   * needs check entry on the active booking. */
  imperativeGated: boolean;
  /** The needs check entries for the active booking, empty when
   * there is no active booking or nothing needs checking. */
  needsCheck: BookingNeedsCheck[];
  /** The pure Show to driver card for the active anchor. */
  driverCard: DriverCard | null;
  /** The active booking's document, resolved from the vault
   * metadata handed in. Null when the vault carries none. */
  document: NowDocument | null;
  /** The recovery view's first action for the active booking (the
   * Plan B's first alternative line, or its honest no alternative
   * line), so This went wrong can land on it directly. Null when
   * there is no active booking or its Plan B carries no such line. */
  recoveryFirstAction: string | null;
}

function nowParts(
  now: Date | string,
  zone?: string | null,
): { date: string; nowMin: number } {
  const d = now instanceof Date ? now : new Date(now);
  if (zone) {
    const local = utcToLocalInZone(zone, d);
    if (local) return { date: local.dateIso, nowMin: local.minutes };
  }
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return {
    date: d.getFullYear() + '-' + mm + '-' + dd,
    nowMin: d.getHours() * 60 + d.getMinutes(),
  };
}

function nonEmpty(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

// The value of a labeled line in the notes ("Check in instructions:
// ..."), read the same way the type expansions read labeled lines:
// segments split on lines or sentence ends, label matched case
// insensitively at a segment start, trailing sentence punctuation
// dropped. Null when no such line exists; never inferred.
function labeledNoteValue(notes: string, labels: readonly string[]): string | null {
  const wanted = labels.map((l) => l.trim().toLowerCase());
  const segments = notes.split(/\n+/).flatMap((line) => line.split(/(?<=[.!?])\s+/));
  for (const segment of segments) {
    const match = segment.match(/^\s*([^:]{1,40}):\s*(.+)$/);
    if (!match) continue;
    if (!wanted.includes(match[1].trim().toLowerCase())) continue;
    const value = match[2].trim().replace(/[.!?]+$/, '').trim();
    if (value) return value;
  }
  return null;
}

// The flight hint: the leg card's content, read off the booking
// itself (carrier and flight number, the route, the terminal). The
// leg card's leave by line is not part of the hint: without travel
// minutes it is honestly "unknown", and the Now card carries the
// leave by countdown separately when an engine supplies one.
function flightHint(item: Item): string | null {
  const b = item.booking;
  if (!b) return nonEmpty(item.notes);
  const parts: string[] = [];
  const flight = [b.carrierName || b.carrier || '', b.flightNumber ?? '']
    .filter((p) => p.trim() !== '')
    .join(' ')
    .trim();
  if (flight) parts.push(flight);
  const from = b.fromCity || b.fromCode || '';
  const to = b.toCity || b.toCode || '';
  if (from && to) parts.push(from + ' to ' + to);
  else if (from || to) parts.push(from || to);
  if (b.terminal && b.terminal.trim() !== '') parts.push('Terminal ' + b.terminal.trim());
  if (parts.length > 0) return parts.join(' · ');
  return nonEmpty(item.notes);
}

function hintFor(item: Item): string | null {
  const subtype = item.booking?.subtype;
  if (item.kind === 'booking' && subtype === 'flight') return flightHint(item);
  if (item.kind === 'booking' && subtype === 'hotel') {
    const instructions = labeledNoteValue(item.notes, [
      'Check in instructions',
      'Check-in instructions',
      'Check in',
      'Check-in',
      'Arrival instructions',
      'Arrival',
    ]);
    return instructions ?? nonEmpty(item.notes);
  }
  return nonEmpty(item.notes);
}

function formatAmount(amount: number): string {
  return amount.toFixed(2);
}

/** The mode the data suggests. Exported so the derivation is
 * testable without building a whole view. */
export function suggestNowMode(input: {
  hasNextToday: boolean;
  /** True when the next anchor has started and not yet ended. */
  nextRunning: boolean;
  leaveByMin: number | null;
  nowMin: number;
}): NowMode {
  if (!input.hasNextToday) return 'rest';
  if (input.nextRunning) return 'go';
  if (input.leaveByMin !== null) {
    return input.nowMin >= input.leaveByMin ? 'go' : 'prepare';
  }
  return 'prepare';
}

// --- The imperative (round 2, item 1) ---------------------------------------
// One instruction, no questions. The destination words come only
// from the booking's own fields: a flight heads for its arrival
// city, a stay is named by its title, anything else by its title.

// Interpolated data cannot introduce a question mark into the
// imperative (finding 5): the templates never ask a question, and
// a title or city carrying one must not put one on the Now screen.
// Question marks in interpolated words are stripped, and the
// spacing they leave behind is tidied; templates are unchanged.
function withoutQuestionMarks(text: string): string {
  return text.replace(/\?/g, '').replace(/\s{2,}/g, ' ').trim();
}

function destinationWords(item: Item): string {
  const b = item.booking;
  if (b && b.subtype === 'flight') {
    return withoutQuestionMarks((b.toCity || b.toCode || item.title).trim() || item.title);
  }
  return withoutQuestionMarks(item.title.trim() || item.title);
}

export function buildImperative(input: {
  mode: NowMode;
  next: Item | null;
  needsCheck: readonly BookingNeedsCheck[];
}): { text: string; gated: boolean } {
  const gate = input.needsCheck.find((c) => c.highConsequence) ?? null;
  if (input.next && gate) {
    // The detail may already end its sentence (the shared needs check
    // messages in core/needs-check.ts all do): strip any trailing
    // period before adding this sentence's own, so the imperative
    // never prints a double period.
    return {
      text: 'Check this first: ' + withoutQuestionMarks(gate.detail).replace(/\.+$/, '') + '.',
      gated: true,
    };
  }
  if (!input.next) return { text: 'Rest now. There is nothing left today.', gated: false };
  const item = input.next;
  const dest = destinationWords(item);
  const title = withoutQuestionMarks(item.title);
  if (input.mode === 'rest') return { text: 'Rest now. There is nothing left today.', gated: false };
  if (input.mode === 'go') {
    if (item.kind === 'booking' && item.booking?.subtype === 'hotel') {
      return {
        text: item.booking.address && item.booking.address.trim() !== ''
          ? 'Go to ' + dest + ' now. Show this address to the driver.'
          : 'Go to ' + dest + ' now.',
        gated: false,
      };
    }
    if (item.kind === 'booking' && item.booking?.subtype === 'flight') {
      return { text: 'Head to the airport now for ' + title + '.', gated: false };
    }
    if (item.kind === 'booking' && item.booking?.address && item.booking.address.trim() !== '') {
      return { text: 'Go to ' + dest + ' now. Show this address to the driver.', gated: false };
    }
    return { text: 'Go to ' + dest + ' now.', gated: false };
  }
  // prepare
  if (item.kind === 'booking' && item.booking?.subtype === 'flight') {
    return { text: 'Get ready for ' + title + '.', gated: false };
  }
  return { text: 'Get ready to go to ' + dest + '.', gated: false };
}

function recoveryFirstActionOf(planB: { alternatives: unknown[]; noAlternativeLine: string | null; lines: string[] } | null): string | null {
  if (!planB) return null;
  if (planB.alternatives.length > 0) return planB.lines.find((l) => l.startsWith('Instead: ')) ?? null;
  if (planB.noAlternativeLine) return planB.lines.includes(planB.noAlternativeLine) ? planB.noAlternativeLine : null;
  return null;
}

export function buildNowView(input: NowViewInput): NowView {
  const { date, nowMin } = nowParts(input.now, input.zone);
  const days = [...input.days]
    .filter((d) => d.tripId === input.trip.id)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const day = days.find((d) => d.date === date) ?? null;
  if (!day) {
    return {
      tripId: input.trip.id, date: null, dayId: null, nowMin, suggestedMode: 'rest', nextAnchor: null, anchorsLeftToday: 0,
      imperative: 'Rest now. There is nothing left today.', imperativeGated: false, needsCheck: [], driverCard: null, document: null, recoveryFirstAction: null,
    };
  }

  // Today's remaining anchors and bookings: planned, not bench, and
  // not already over. A timed item counts until it ends (a point
  // item until a minute past its start, matching derive.nextAnchor);
  // an untimed item counts all day, as the day's fallback anchor when
  // nothing timed remains.
  const todays = input.items.filter((i) => i.dayId === day.id && i.tripId === input.trip.id);
  // Branch visibility, the same rule Today applies: the selections
  // map is built from the branches' selectedOptionId (as in app.ts
  // and rollup.ts), and candidates pass through visibleUnderBranch
  // before anything is picked, so an anchor on an unchosen option
  // can be neither the next anchor nor the untimed fallback.
  const branchSelections = new Map<string, string | null>();
  for (const branch of input.branches ?? []) {
    if (branch.tripId === input.trip.id) {
      branchSelections.set(branch.id, branch.selectedOptionId);
    }
  }
  const visible = visibleUnderBranch(todays, branchSelections);
  const remaining = visible
    .filter((i) => i.kind !== 'bench' && i.status === 'planned')
    .filter((i) => {
      if (i.startMin === null) return true;
      const end = Math.max(i.endMin ?? i.startMin, i.startMin + 1);
      return end > nowMin;
    })
    .sort((a, b) => {
      const aTimed = a.startMin === null ? 1 : 0;
      const bTimed = b.startMin === null ? 1 : 0;
      if (aTimed !== bTimed) return aTimed - bTimed;
      return (a.startMin ?? 0) - (b.startMin ?? 0) || a.sortOrder - b.sortOrder;
    });
  const next = remaining[0] ?? null;

  const suppliedLeaveBy =
    input.leaveByMin !== undefined
      ? input.leaveByMin
      : input.leaveBy &&
          typeof input.leaveBy.leaveByMin === 'number' &&
          next !== null &&
          input.leaveBy.itemId === next.id
        ? input.leaveBy.leaveByMin
        : null;
  // A leave by belongs to the next anchor only when that anchor is
  // timed; an untimed anchor has no travel window to be inside.
  const leaveByMin = next !== null && next.startMin !== null ? suppliedLeaveBy : null;

  const nextRunning =
    next !== null && next.startMin !== null && nowMin >= next.startMin;
  const suggestedMode = suggestNowMode({
    hasNextToday: next !== null,
    nextRunning,
    leaveByMin,
    nowMin,
  });

  if (!next) {
    return {
      tripId: input.trip.id,
      date: day.date,
      dayId: day.id,
      nowMin,
      suggestedMode,
      nextAnchor: null,
      anchorsLeftToday: 0,
      imperative: 'Rest now. There is nothing left today.',
      imperativeGated: false,
      needsCheck: [],
      driverCard: null,
      document: null,
      recoveryFirstAction: null,
    };
  }

  // Balance due, from the money core's own derivation: the stay's
  // StayBalance row, formatted as a due at check in line. A stay
  // whose booking carries no balance gets no line.
  let balanceDueLine: string | null = null;
  if (next.kind === 'booking' && next.booking?.subtype === 'hotel') {
    const money = buildMoneyView({ trip: input.trip, days, items: [...input.items] });
    const stay = money.balancesDue.find((s) => s.itemId === next.id) ?? null;
    if (stay && stay.balanceDue !== null && stay.balanceDue > 0) {
      balanceDueLine =
        formatAmount(stay.balanceDue) +
        (stay.balanceCurrency ? ' ' + stay.balanceCurrency : '') +
        ' due at check in';
    }
  }

  const planB =
    next.kind === 'booking'
      ? buildPlanB({
          booking: next,
          days,
          items: input.items,
          checks: input.checks ?? [],
        })
      : null;

  const needsCheck: BookingNeedsCheck[] =
    next.kind === 'booking' ? [...(input.needsCheck ?? defaultBookingNeedsCheck)(next)] : [];
  const imperative = buildImperative({ mode: suggestedMode, next, needsCheck });
  const driverCard = buildDriverCard(next);
  const destination = destinationInfoFor(next);

  return {
    tripId: input.trip.id,
    date: day.date,
    dayId: day.id,
    nowMin,
    suggestedMode,
    nextAnchor: {
      item: next,
      dayId: day.id,
      date: day.date,
      minutesUntilStart: next.startMin !== null ? Math.floor(next.startMin - nowMin) : null,
      minutesUntilLeaveBy: leaveByMin !== null ? Math.floor(leaveByMin - nowMin) : null,
      leaveByMin,
      bookingReference: next.booking ? nonEmpty(next.booking.reference) : null,
      address: destination.address,
      streetLevelAddress: destination.streetLevelAddress,
      area: destination.area,
      meetingPoint: destination.meetingPoint,
      hint: hintFor(next),
      balanceDueLine,
      hasPlanB: planB !== null && planB.alternatives.length > 0,
      driverCard,
    },
    anchorsLeftToday: remaining.length,
    imperative: imperative.text,
    imperativeGated: imperative.gated,
    needsCheck,
    driverCard,
    document: resolveDocumentForBooking(next, input.documents ?? []),
    recoveryFirstAction: recoveryFirstActionOf(planB),
  };
}

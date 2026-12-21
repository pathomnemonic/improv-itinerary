// Applies parsed bookings to a trip: finds or creates the day each booking
// belongs to, writes a booking item, logs a created event, and raises a
// check where the confirmation left something unverified (a missing flight
// terminal, for example).

import type { Repo } from '../services/repo';
import type { ParsedBooking, ParsedFlight, ParsedStay, ParsedTrain, ParsedTransport } from './tier1';
import { CATALOG_CITY_NAMES, resolveFlightCity, tier1BookingDate } from './tier1';
import type { BookingDetails, Check, Day, Item, Trip } from '../core/types';
import { newId } from '../core/types';
import { addDays, daysBetween, validCalendarDate } from '../core/time';
import { localToUtc } from '../core/tz';
import { reimportDifferenceLines } from './reimport-diff';

export interface ApplyResult {
  items: Item[];
  checks: Check[];
  // Bookings skipped because an identical booking is already in the trip
  // (the same confirmation imported twice, or twice in one paste). A skip
  // creates no item and no event. It does reconcile the booking's checks
  // against the stored item (see reconcileBookingChecks): when an
  // earlier apply saved the item and then failed before its checks were
  // created, the retry lands here as a duplicate, and reconciling here
  // is what completes the missing checks instead of skipping them
  // forever (slice 19a, GPT A9).
  skippedDuplicates: ParsedBooking[];
  // Bookings skipped because the same booking (same reference, and for
  // a flight the same flight number) is already in the trip with
  // different details: a changed confirmation reimported after the
  // traveler edited the stored copy by hand. The stored copy, edits
  // included, is kept; the changed version is never applied over it
  // and never added as a second copy.
  skippedChanged: ParsedBooking[];
}

// Two references are compatible when they agree, or when either side has
// none recorded. A schedule change reforwarded under the same reference
// therefore still counts as the same booking, while two travelers on the
// same flight with different references stay separate.
function refsCompatible(a: string | undefined, b: string | undefined): boolean {
  return !a || !b || a === b;
}

// Whether one trip item is the same booking as a parsed booking:
// the stable identifying fields apply uses for duplicate booking
// detection. Status is deliberately not judged here: the duplicate
// check below excludes dropped items (a dropped booking may be
// applied again), while the cancellation check dedupe must match a
// dropped booking's item, because that is the item its check names.
export function sameBookingIdentity(
  booking: ParsedBooking,
  it: Item,
  dateByDayId: Map<string, string>,
): boolean {
  const d = it.booking;
  if (it.kind !== 'booking' || !d) return false;
  if (booking.kind === 'flight') {
    return (
      d.subtype === 'flight' &&
      d.flightNumber === booking.flightNumber &&
      d.fromCode === booking.fromCode &&
      d.toCode === booking.toCode &&
      dateByDayId.get(it.dayId) === booking.dateIso &&
      refsCompatible(booking.reference, d.reference)
    );
  }
  if (booking.kind === 'train') {
    return (
      d.subtype === 'transport' &&
      d.serviceNumber === booking.trainNumber &&
      d.fromName === booking.fromStation &&
      d.toName === booking.toStation &&
      dateByDayId.get(it.dayId) === booking.dateIso &&
      it.startMin === booking.departMin &&
      refsCompatible(booking.reference, d.reference)
    );
  }
  if (booking.kind === 'transport') {
    return (
      d.subtype === 'transport' &&
      d.serviceNumber === booking.serviceNumber &&
      d.fromName === booking.fromName &&
      d.toName === booking.toName &&
      dateByDayId.get(it.dayId) === booking.dateIso &&
      it.startMin === booking.departMin &&
      refsCompatible(booking.reference, d.reference)
    );
  }
  if (booking.kind === 'event') {
    return (
      d.subtype === 'tour' &&
      it.title === booking.title &&
      dateByDayId.get(it.dayId) === booking.dateIso &&
      it.startMin === booking.startMin &&
      refsCompatible(booking.reference, d.reference)
    );
  }
  if (d.subtype !== 'hotel') return false;
  if (d.checkInDate !== booking.checkInDate || d.checkOutDate !== booking.checkOutDate) return false;
  if (!refsCompatible(booking.reference, d.reference)) return false;
  const refHit = booking.reference !== '' && booking.reference === d.reference;
  const nameHit = it.title.trim().toLowerCase() === booking.propertyName.trim().toLowerCase();
  return refHit || nameHit;
}

function isDuplicateBooking(
  booking: ParsedBooking,
  existing: Item[],
  dateByDayId: Map<string, string>,
): boolean {
  return existing.some(
    (it) => it.status !== 'dropped' && sameBookingIdentity(booking, it, dateByDayId),
  );
}

// Whether one trip item is the same booking as a parsed booking under
// the booking's reference alone (plus, for a flight, its flight
// number, because one reference covers every segment of a
// confirmation). A booking with no reference can never match this
// way: a reference is the only evidence that two different readings
// are one booking.
export function sameReferenceBooking(booking: ParsedBooking, it: Item): boolean {
  const d = it.booking;
  if (it.kind !== 'booking' || !d) return false;
  if (!booking.reference || !d.reference || booking.reference !== d.reference) return false;
  if (booking.kind === 'flight') {
    return d.subtype === 'flight' && d.flightNumber === booking.flightNumber;
  }
  if (booking.kind === 'train' || booking.kind === 'transport') {
    return d.subtype === 'transport';
  }
  if (booking.kind === 'event') {
    return d.subtype === 'tour';
  }
  return d.subtype === 'hotel';
}

// Whether a stored booking item no longer matches what apply itself
// wrote for it, which is how a hand edit is visible at all: the model
// carries no edited marker, so the test is internal consistency
// against the item's own stored booking details (a flight's title is
// generated from its stored route, its start minute is its stored
// departure instant in its stored zone), plus the fields that carry
// money, place, day, or schedule, compared against the new reading:
// apply wrote those from the original reading of the same
// confirmation, so a stored value that no longer matches the fresh
// reading of it is a hand edit (cost, address, end time). A stay's
// title is deliberately NOT compared: a provider reforward can read
// the same property's name differently (a location suffix the first
// reading dropped), and that case is indistinguishable from a title
// edit; the panel31 rule wins, because a swallowed legitimate
// booking is worse than an unprotected title edit (cross review
// finding 2, Nov 29, 2026). A pristine copy is consistent by
// construction; any divergence means a hand touched it.
export function bookingCopyDiverged(
  booking: ParsedBooking,
  it: Item,
  dateByDayId: Map<string, string>,
): boolean {
  const d = it.booking;
  if (!d) return false;
  // Notes: apply wrote the item's notes from the reading (an AI
  // import block's Notes text; '' for every other reading), so a
  // stored note that differs from the fresh reading's is a hand
  // edit, exactly as a confirmation's own notes never were before
  // the block path existed.
  if (it.notes !== (booking.notes ?? '')) return true;
  // Money: apply wrote the item's cost from the reading's printed
  // total (first segment only for a multi segment flight, so the
  // other segments compare null against null).
  if ((it.costAmount ?? null) !== (booking.totalPaidAmount ?? null)) return true;
  if ((it.costCurrency ?? null) !== (booking.totalPaidCurrency ?? null)) return true;
  if (booking.kind === 'flight') {
    const route =
      d.fromCity && d.toCity ? d.fromCity + ' to ' + d.toCity : d.fromCity || d.toCity;
    const expectedTitle = route ? d.flightNumber + ' ' + route : (d.flightNumber ?? '');
    if (it.title !== expectedTitle) return true;
    if (d.departureUtc && d.fromCode) {
      // Round trip the stored day and start minute through the same
      // conversion apply wrote the instant with. Back converting the
      // instant instead (utcToLocal) falsely diverges a pristine copy
      // whose printed departure falls in a daylight saving gap: the
      // core shifts such a nonexistent wall time forward when writing
      // the instant, so the back converted minutes never match the
      // printed start minute (cross review, Nov 29, 2026).
      const dayDate = dateByDayId.get(it.dayId);
      if (dayDate !== undefined && it.startMin !== null) {
        const roundTrip = localToUtc(d.fromCode, dayDate, it.startMin);
        if (roundTrip !== null && roundTrip !== d.departureUtc) return true;
      }
    }
    // Schedule: apply wrote the end minute from the reading's
    // arrival minute and the printed date span, so a stored end that
    // no longer matches the fresh reading's is a hand edit.
    if (it.endMin !== null) {
      const expectedEnd =
        booking.arriveMin + 1440 * daysBetween(booking.dateIso, booking.arriveDateIso);
      if (it.endMin !== expectedEnd) return true;
    }
    return false;
  }
  // Trains, transports, and events carry no divergence reading:
  // apply's duplicate identity check still protects a plain
  // reimport, but a changed confirmation for one of these is
  // applied as its own booking rather than kept back, because no
  // field by field comparison was ever defined for them.
  if (booking.kind !== 'hotel') return false;
  // Stay: apply writes no clock times, so clock times on the item
  // mean a hand touched the copy. The item's day is the check in
  // date apply read, so an item moved to another day no longer
  // matching its own stored check in date is a hand move. The
  // stored address is compared against the new reading's (finding
  // 5: place carries divergence). The title is NOT compared (see
  // the header comment), and nights and room are NOT compared: a
  // changed confirmation legitimately changes them itself.
  if (it.startMin !== null || it.endMin !== null) return true;
  const stayDay = dateByDayId.get(it.dayId);
  if (stayDay !== undefined && d.checkInDate && stayDay !== d.checkInDate) return true;
  if ((d.address ?? '') !== (booking.address ?? '')) return true;
  return false;
}

// A changed reimport: the same booking under the same reference, the
// identity fields no longer matching because the confirmation changed
// (a new date), AND the stored copy diverged from what apply wrote,
// i.e. the traveler edited it by hand. Only then is the changed
// version refused: an unedited same reference booking on a new date
// is a separate instance the traveler may genuinely be taking again
// (the standing duplicate behavior), while an edited copy is never
// silently overwritten and never silently duplicated.
function isChangedReimport(
  booking: ParsedBooking,
  existing: Item[],
  dateByDayId: Map<string, string>,
): boolean {
  return existing.some(
    (it) =>
      it.status !== 'dropped' &&
      sameReferenceBooking(booking, it) &&
      bookingCopyDiverged(booking, it, dateByDayId),
  );
}

// The cancellation deadline check for one applied booking, linked
// the way the readiness generator links its checks to their cause
// (core/readiness-gen.ts): itemId names the booking item, dayId its
// day, generated is set, and sourceRef names what caused the check,
// here the booking item itself. Check.deadline is a whole calendar
// day, so a deadline printed with a time lands on its date.
//
// Dedupe is on booking identity plus deadline, not on the item id:
// a booking that is dropped and reapplied is applied again under a
// NEW item id (the duplicate skip above excludes dropped items), so
// an id keyed guard can never match its old check and a second one
// appears beside it. Instead, a generated cancellation check whose
// item is the same booking (sameBookingIdentity, the duplicate
// detection fields) with the same deadline date blocks a new check,
// whatever state the old check is in (open, done, or dismissed). A
// genuinely different deadline for the same booking still creates
// its own check.
async function cancellationCheckFor(
  repo: Repo,
  trip: Trip,
  day: Day,
  item: Item,
  booking: ParsedBooking,
  deadlineISO: string,
  createdBy: string,
  now: string,
  known: Check[],
  items: Item[],
  dateByDayId: Map<string, string>,
): Promise<Check | null> {
  const deadline = deadlineISO.slice(0, 10);
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(deadline);
  // Digit shape alone is not enough: "2027-13-40" matches the
  // pattern but is not a calendar date, and a check carrying it
  // could never land on a real day. Validate the date itself.
  if (!dm || !validCalendarDate(+dm[1], +dm[2], +dm[3])) return null;
  const existing = known.some((c) => {
    if (
      c.tripId !== trip.id ||
      c.generated !== true ||
      c.deadline !== deadline ||
      !c.title.startsWith('Cancellation deadline:')
    ) {
      return false;
    }
    if (c.sourceRef === item.id || c.itemId === item.id) return true;
    const prior = items.find((it) => it.id === c.itemId || it.id === c.sourceRef);
    return prior !== undefined && sameBookingIdentity(booking, prior, dateByDayId);
  });
  if (existing) return null;
  const check: Check = {
    id: newId('check'),
    tripId: trip.id,
    dayId: day.id,
    itemId: item.id,
    title: 'Cancellation deadline: ' + item.title,
    deadline,
    done: false,
    createdBy,
    createdAtISO: now,
    generated: true,
    sourceRef: item.id,
  };
  await repo.saveCheck(check);
  known.push(check);
  return check;
}

// The terminal check for one applied flight: raised when the
// confirmation named no departure terminal. Dedupe is on the item
// the check names plus its title, in any state (open, done, or
// dismissed): the fresh apply, the changed apply, and the duplicate
// reconciliation below all mint the identical check through here,
// so a repeat of any of them can never raise a second one for the
// same item.
async function terminalCheckFor(
  repo: Repo,
  trip: Trip,
  day: Day,
  item: Item,
  flight: ParsedFlight,
  createdBy: string,
  now: string,
  known: Check[],
): Promise<Check | null> {
  const title = 'Confirm the departure terminal for ' + flight.flightNumber;
  if (known.some((c) => c.itemId === item.id && c.title === title)) return null;
  const check: Check = {
    id: newId('check'),
    tripId: trip.id,
    dayId: day.id,
    itemId: item.id,
    title,
    deadline: addDays(flight.dateIso, -1),
    done: false,
    createdBy,
    createdAtISO: now,
  };
  await repo.saveCheck(check);
  known.push(check);
  return check;
}

// Creates whichever of a booking's checks are missing from what is
// actually stored, and only those: the terminal check for a flight
// that named no terminal, and the cancellation deadline check for a
// flight or stay that printed one. Both underlying creators dedupe
// against the stored checks, so calling this for an item whose
// checks are complete creates nothing. The fresh apply runs it for
// the item it just saved; the duplicate path runs it for the stored
// item, which is the recovery for a partial apply failure: the item
// was saved, a later step threw, and every retry since has identity
// matched the saved item and skipped it as a duplicate before any
// check logic ran (slice 19a, GPT A9).
//
// The terminal question is judged against the stored item as well
// as the new reading: a flight whose original reading named a
// terminal stands on the trip with that terminal in its stored
// details and no check ever minted, and a later reforward of the
// same confirmation that drops the terminal must not raise a
// "Confirm the departure terminal" check asking the traveler to
// confirm a fact the trip already holds (code pass round 2 slice
// 3, R6). Only a flight with no terminal on either side gains the
// check here.
async function reconcileBookingChecks(
  repo: Repo,
  trip: Trip,
  booking: ParsedBooking,
  item: Item,
  day: Day,
  createdBy: string,
  now: string,
  knownChecks: Check[],
  items: Item[],
  dateByDayId: Map<string, string>,
  into: Check[],
): Promise<void> {
  if (booking.kind === 'flight' && !booking.terminal && !item.booking?.terminal) {
    const check = await terminalCheckFor(
      repo, trip, day, item, booking, createdBy, now, knownChecks,
    );
    if (check) into.push(check);
  }
  if (
    (booking.kind === 'flight' || booking.kind === 'hotel') &&
    booking.cancellationDeadlineISO
  ) {
    const cancelCheck = await cancellationCheckFor(
      repo, trip, day, item, booking, booking.cancellationDeadlineISO, createdBy, now,
      knownChecks, items, dateByDayId,
    );
    if (cancelCheck) into.push(cancelCheck);
  }
}

// Builds the item a fresh apply writes for one parsed booking, on the
// given day. Shared by applyParsedBookings and applyChangedConfirmation,
// so a changed confirmation applied on the traveler's say so builds
// exactly the item a fresh apply would (cities rechecked against the
// gazetteer, endMin from the printed date span, cost from the reading,
// sortOrder 10 for flights and 90 for stays, leaveByBufferMin 120 for
// flights). The caller owns saving, events, and checks, and may
// override identity and traveler owned fields on the result.
function buildParsedBookingItem(
  trip: Trip,
  booking: ParsedBooking,
  day: Day,
  createdBy: string,
  now: string,
): Item {
  if (booking.kind === 'flight') {
    const f: ParsedFlight = booking;
    // The parsed cities are rechecked here against the gazetteer
    // only this layer knows in full: the trip's own destinations
    // plus the place catalog. A name the parser kept as printed
    // takes the destination's canonical spelling, and a name no
    // gazetteer corroborates follows the parser's rule (see
    // resolveFlightCity in tier1.ts).
    const knownCities = [...trip.destinations, ...CATALOG_CITY_NAMES];
    const fromCity = resolveFlightCity(f.fromCity, f.fromCode, knownCities);
    const toCity = resolveFlightCity(f.toCity, f.toCode, knownCities);
    const route =
      fromCity && toCity ? fromCity + ' to ' + toCity : fromCity || toCity;
    const details: BookingDetails = {
      subtype: 'flight',
      provider: f.carrierName,
      reference: f.reference,
      address: '',
      cutoffs: f.cutoffs ?? [],
      carrier: f.carrier,
      carrierName: f.carrierName,
      flightNumber: f.flightNumber,
      fromCode: f.fromCode,
      toCode: f.toCode,
      fromCity,
      toCity,
      terminal: f.terminal,
      departureUtc: f.departureUtc ?? undefined,
      arrivalUtc: f.arrivalUtc ?? undefined,
      ...(f.cancellationDeadlineISO
        ? {
            cancellationDeadlineISO: f.cancellationDeadlineISO,
            cancellationPolicy: f.cancellationPolicy,
          }
        : {}),
      ...(f.arrival ? { arrival: f.arrival } : {}),
    };
    return {
      id: newId('item'),
      tripId: trip.id,
      dayId: day.id,
      kind: 'booking',
      title: route ? f.flightNumber + ' ' + route : f.flightNumber,
      // The reading's own notes (AI import blocks only): the AI's
      // reasoning and the booking link, stored as the item's notes.
      notes: f.notes ?? '',
      startMin: f.departMin,
      // Arrival minutes are measured from the departure day, so a
      // flight landing one, two, or (across the date line) minus one
      // days later shifts by the real number of days between the
      // printed dates, not a flat one day whenever the dates differ.
      endMin: f.arriveMin + 1440 * daysBetween(f.dateIso, f.arriveDateIso),
      durationMin: null,
      leaveByBufferMin: 120,
      conditions: null,
      booking: details,
      branchId: null,
      branchOptionId: null,
      status: 'planned',
      sortOrder: 10,
      // The confirmation's printed total paid, when tier 1 read one
      // for this booking (it is set on the first segment only, so a
      // multi segment total is counted once). Null when unstated.
      costAmount: f.totalPaidAmount ?? null,
      costCurrency: f.totalPaidCurrency ?? null,
      createdBy,
      visibility: 'private',
      createdAtISO: now,
    };
  }
  if (booking.kind === 'train' || booking.kind === 'transport') {
    const t = booking;
    const serviceNumber = t.kind === 'train' ? t.trainNumber : t.serviceNumber;
    const fromName = t.kind === 'train' ? t.fromStation : t.fromName;
    const toName = t.kind === 'train' ? t.toStation : t.toName;
    const details: BookingDetails = {
      subtype: 'transport',
      provider: t.kind === 'train' ? t.operator || 'Train' : t.provider,
      reference: t.reference,
      address: '',
      cutoffs: [],
      serviceNumber,
      fromName,
      toName,
      ...(t.kind === 'train' ? { coach: t.coach, seat: t.seat } : {}),
      ...transportKindFields(t),
      ...(t.kind === 'transport' && t.departureUtc ? { departureUtc: t.departureUtc } : {}),
      ...(t.kind === 'transport' && t.arrivalUtc ? { arrivalUtc: t.arrivalUtc } : {}),
    };
    return {
      id: newId('item'),
      tripId: trip.id,
      dayId: day.id,
      kind: 'booking',
      // A hire's route is one place twice; its name is the thing
      // hired (the vehicle or equipment label). Every other
      // transport is named by its service and route.
      title:
        t.kind === 'transport' && t.label
          ? t.label
          : (serviceNumber ? serviceNumber + ' ' : '') + fromName + ' to ' + toName,
      notes: t.notes ?? '',
      startMin: t.departMin,
      endMin:
        t.arriveMin !== null
          ? t.arriveMin + 1440 * daysBetween(t.dateIso, t.arriveDateIso)
          : null,
      durationMin: null,
      leaveByBufferMin: null,
      conditions: null,
      booking: details,
      branchId: null,
      branchOptionId: null,
      status: 'planned',
      sortOrder: 10,
      // The confirmation's printed total paid, when a producer read
      // one for this booking (the rules never set it today, but the
      // shape carries it, so the plumbing propagates it the way the
      // flight and stay branches do). Null when unstated.
      costAmount: t.totalPaidAmount ?? null,
      costCurrency: t.totalPaidCurrency ?? null,
      createdBy,
      visibility: 'private',
      createdAtISO: now,
    };
  }
  if (booking.kind === 'event') {
    const e = booking;
    const details: BookingDetails = {
      subtype: 'tour',
      provider: e.provider,
      reference: e.reference,
      address: e.address ?? '',
      cutoffs: [],
      bookingKind: 'event',
      venue: e.venue,
      section: e.section,
      row: e.row,
      seat: e.seat,
    };
    return {
      id: newId('item'),
      tripId: trip.id,
      dayId: day.id,
      kind: 'booking',
      title: e.title,
      notes: e.notes ?? '',
      startMin: e.startMin,
      endMin: e.endMin,
      durationMin: null,
      leaveByBufferMin: null,
      conditions: null,
      booking: details,
      branchId: null,
      branchOptionId: null,
      status: 'planned',
      sortOrder: 50,
      // Printed total paid, propagated like every other branch (see
      // the train and transport branch). Null when unstated.
      costAmount: e.totalPaidAmount ?? null,
      costCurrency: e.totalPaidCurrency ?? null,
      createdBy,
      visibility: 'private',
      createdAtISO: now,
    };
  }
  const s: ParsedStay = booking;
  const details: BookingDetails = {
    subtype: 'hotel',
    provider: s.provider,
    reference: s.reference,
    address: s.address ?? '',
    cutoffs: s.cutoffs ?? [],
    checkInDate: s.checkInDate,
    checkOutDate: s.checkOutDate,
    nights: s.nights,
    roomType: s.roomType,
    balanceDueAmount: s.balanceDueAmount,
    balanceDueCurrency: s.balanceDueCurrency,
    ...(s.cancellationDeadlineISO
      ? {
          cancellationDeadlineISO: s.cancellationDeadlineISO,
          cancellationPolicy: s.cancellationPolicy,
        }
      : {}),
    ...(s.arrival ? { arrival: s.arrival } : {}),
  };
  return {
    id: newId('item'),
    tripId: trip.id,
    dayId: day.id,
    kind: 'booking',
    title: s.propertyName,
    notes: s.notes ?? '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: details,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 90,
    costAmount: s.totalPaidAmount ?? null,
    costCurrency: s.totalPaidCurrency ?? null,
    createdBy,
    visibility: 'private',
    createdAtISO: now,
  };
}

export async function dayForDate(
  repo: Repo,
  trip: Trip,
  date: string,
  knownDays?: Day[],
): Promise<Day> {
  // Pass 3, slice 27: the apply paths call this once per booking while
  // already holding the trip's day list, and the unmodified code
  // re-read the whole list from storage on every call. A caller that
  // passes its list gets it read and extended in place instead; a
  // day created here is pushed onto the list so the next call in the
  // same apply finds it. Callers without a list keep the storage
  // read.
  const days = knownDays ?? (await repo.listDays(trip.id));
  const found = days.find((d) => d.date === date);
  if (found) return found;
  const day: Day = {
    id: newId('day'),
    tripId: trip.id,
    date,
    title: '',
    note: '',
  };
  await repo.saveDay(day);
  if (knownDays) knownDays.push(day);
  return day;
}

// Pass 3, slice 27: applies for one trip are serialized. The apply
// reads the trip's items once and dedupes against that snapshot, so
// two applies running at the same time (the paste flow and the
// startup flow are both live callers) each saw an empty trip and
// both wrote every booking. Chaining each trip's applies on the
// previous one's promise makes the second apply's snapshot include
// the first apply's items, which is all the duplicate check needs.
// Applies for different trips still run in parallel.
const applyChainByTrip = new Map<string, Promise<unknown>>();

export function applyParsedBookings(
  repo: Repo,
  trip: Trip,
  bookings: ParsedBooking[],
  createdBy: string,
): Promise<ApplyResult> {
  const prior = applyChainByTrip.get(trip.id) ?? Promise.resolve();
  const run = prior.then(() => applyParsedBookingsSerial(repo, trip, bookings, createdBy));
  // The chain itself must never reject, or one failed apply would
  // poison every later apply for the trip; the caller still gets the
  // real outcome through `run`.
  applyChainByTrip.set(
    trip.id,
    run.then(
      () => undefined,
      () => undefined,
    ),
  );
  return run;
}

async function applyParsedBookingsSerial(
  repo: Repo,
  trip: Trip,
  bookings: ParsedBooking[],
  createdBy: string,
): Promise<ApplyResult> {
  const items: Item[] = [];
  const checks: Check[] = [];
  const skippedDuplicates: ParsedBooking[] = [];
  const skippedChanged: ParsedBooking[] = [];
  const now = new Date().toISOString();

  const existing: Item[] = await repo.listTripItems(trip.id);
  const knownChecks: Check[] = await repo.listChecks(trip.id);
  const daysAtStart = await repo.listDays(trip.id);
  const dateByDayId = new Map(daysAtStart.map((d) => [d.id, d.date]));
  const dayById = new Map(daysAtStart.map((d) => [d.id, d]));
  // The changed reimport test below reads divergence from what
  // apply wrote as evidence of a hand edit, which is only true of
  // copies that were already on the trip before this batch: a
  // sibling segment applied moments ago from the same paste (a
  // carrier reusing one flight number for two legs under one
  // reference, round 3, Nov 30, 2026) diverges from the next
  // segment's reading by construction, and judging it a changed
  // copy swallowed the second leg. The duplicate test keeps the
  // growing list, so an exact repeat inside one paste still
  // dedupes against its just applied sibling.
  const preExisting = existing.slice();

  for (const booking of bookings) {
    if (isDuplicateBooking(booking, existing, dateByDayId)) {
      skippedDuplicates.push(booking);
      // A duplicate skip still reconciles the booking's checks
      // against the stored item: if the apply that saved this item
      // failed after the save (a storage failure at the event or a
      // check write), the item stands and its checks do not, and
      // without this the retry that lands here would skip the
      // booking before any check logic runs, leaving the checks
      // missing permanently (slice 19a, GPT A9). Reconciliation is
      // driven by what is stored, so a complete item gains nothing.
      for (const prior of existing) {
        if (prior.status === 'dropped') continue;
        if (!sameBookingIdentity(booking, prior, dateByDayId)) continue;
        const day = dayById.get(prior.dayId);
        if (!day) continue;
        await reconcileBookingChecks(
          repo, trip, booking, prior, day, createdBy, now,
          knownChecks, existing, dateByDayId, checks,
        );
      }
      continue;
    }
    if (isChangedReimport(booking, preExisting, dateByDayId)) {
      // A changed confirmation for a booking already on the trip:
      // the stored copy (with any hand edits) is kept untouched, and
      // no second copy is created. The review flags this before the
      // traveler confirms (parse/review-flags.ts).
      skippedChanged.push(booking);
      continue;
    }
    const day = await dayForDate(repo, trip, tier1BookingDate(booking), daysAtStart);
    dateByDayId.set(day.id, day.date);
    dayById.set(day.id, day);
    const item = buildParsedBookingItem(trip, booking, day, createdBy, now);
    await repo.saveItem(item);
    await repo.logEvent(trip.id, item.id, 'created', 'Parsed from a pasted confirmation');
    items.push(item);
    existing.push(item);
    await reconcileBookingChecks(
      repo, trip, booking, item, day, createdBy, now,
      knownChecks, existing, dateByDayId, checks,
    );
  }
  return { items, checks, skippedDuplicates, skippedChanged };
}

// The stored item a changed reimport targets, once the booking is
// known not to be a duplicate: the first non dropped item under the
// same reference whose identity no longer matches AND whose stored
// copy diverged from what apply wrote. An identity matching copy is
// excluded individually, not only by the booking level duplicate
// check: it is the booking's duplicate, never its changed
// target, even when it has diverged in a field identity does not
// read (a changed cost, say). Shared with parse/reimport-diff.ts:
// the kept back notice must name the item this selection names, so
// the two can never drift into naming different copies (code pass
// round 2 slice 3, claim 8). findChangedReimportItem below is this
// selection behind the booking level duplicate check.
export function changedReimportTargetFor(
  booking: ParsedBooking,
  existing: readonly Item[],
  dateByDayId: Map<string, string>,
): Item | null {
  for (const it of existing) {
    if (it.status === 'dropped') continue;
    if (!sameReferenceBooking(booking, it)) continue;
    if (sameBookingIdentity(booking, it, dateByDayId)) continue;
    if (!bookingCopyDiverged(booking, it, dateByDayId)) continue;
    return it;
  }
  return null;
}

// The stored item a changed reimport would be kept back against, or
// null when this booking is not a changed reimport at all. This agrees
// with the effective two step behavior of applyParsedBookings: the
// duplicate check runs first (an identical reimport, identity fields
// matching a non dropped item, is a duplicate and never a change, even
// when another stored copy has diverged), then the changed check:
// a non dropped item under the same reference whose identity no longer
// matches AND whose stored copy diverged from what apply wrote.
export function findChangedReimportItem(
  booking: ParsedBooking,
  existing: Item[],
  dateByDayId: Map<string, string>,
): Item | null {
  if (isDuplicateBooking(booking, existing, dateByDayId)) return null;
  return changedReimportTargetFor(booking, existing, dateByDayId);
}

export interface ChangedConfirmationResult {
  // The stored item, updated in place from the new reading (same id).
  item: Item;
  // A snapshot of the stored item as it was before the change.
  previous: Item;
  previousDayId: string;
  // Whether the booking moved to a different day.
  dayChanged: boolean;
  // Same day start shift in minutes (new minus previous), when both
  // starts are known and the day did not change; otherwise null. A
  // positive value is the delay a replan can be offered for.
  replanDeltaMin: number | null;
}

// Applies a changed confirmation to the booking already on the trip,
// in place, on the traveler's explicit say so from the review. This
// is the only path that overwrites a stored booking copy, and it
// protects the traveler's hand edits concretely: the item keeps its
// id, its notes (a confirmation never carries the traveler's own
// words), its status, its sort order, its creator and creation time,
// and its visibility; its branch membership (branchId and
// branchOptionId), its bench conditions, and its hand set duration,
// none of which a confirmation reading can speak for; and a leave by
// buffer the traveler changed from the built default. When the new
// reading states no total, the stored cost stays rather than being
// erased. A stay's clock times stand too: apply writes none when it
// builds a stay, so any on the stored copy are hand set, and they
// are the very edit that earns a stay its keep back. Everything
// else (times, dates, route, details) comes from the new reading,
// built exactly the way a fresh apply builds it.
// Returns null when the booking is not a changed reimport against
// any stored item.
export async function applyChangedConfirmation(
  repo: Repo,
  trip: Trip,
  booking: ParsedBooking,
  createdBy: string,
): Promise<ChangedConfirmationResult | null> {
  const now = new Date().toISOString();
  const existing: Item[] = await repo.listTripItems(trip.id);
  const dateByDayId = new Map((await repo.listDays(trip.id)).map((d) => [d.id, d.date]));
  const target = findChangedReimportItem(booking, existing, dateByDayId);
  if (!target) return null;
  const previous: Item = {
    ...target,
    booking: target.booking ? { ...target.booking } : null,
    conditions: target.conditions ? { ...target.conditions } : null,
  };
  const previousDayId = target.dayId;

  // The difference lines are read against the stored copy before
  // anything changes, for the event detail.
  const diffLines = reimportDifferenceLines(booking, previous, dateByDayId);

  const targetDate = tier1BookingDate(booking);
  const day = await dayForDate(repo, trip, targetDate);
  dateByDayId.set(day.id, day.date);

  const built = buildParsedBookingItem(trip, booking, day, createdBy, now);
  const hasNewCost = booking.totalPaidAmount !== undefined && booking.totalPaidAmount !== null;
  const item: Item = {
    ...built,
    id: previous.id,
    notes: previous.notes,
    status: previous.status,
    sortOrder: previous.sortOrder,
    createdBy: previous.createdBy,
    createdAtISO: previous.createdAtISO,
    visibility: previous.visibility,
    // Traveler owned placement and bench state: the fresh build
    // writes nulls for all of these, but a changed confirmation says
    // nothing about which branch the booking belongs to, what
    // conditions gate it, or how long the traveler set it to run,
    // so the stored values stand (the retention line the review
    // shows above the apply button promises exactly this).
    branchId: previous.branchId,
    branchOptionId: previous.branchOptionId,
    conditions: previous.conditions,
    durationMin: previous.durationMin,
    // A stay's clock times, for the same reason: the fresh build
    // writes null for both (a confirmation states dates, not clock
    // times), so times on the stored copy can only be the
    // traveler's own, set by hand. They stand; the rebuild must
    // not erase the edit that earned the keep back. Each stands
    // only where the fresh build carries none, which for a stay
    // is always.
    startMin:
      booking.kind === 'hotel' && built.startMin === null ? previous.startMin : built.startMin,
    endMin: booking.kind === 'hotel' && built.endMin === null ? previous.endMin : built.endMin,
    // A leave by buffer the traveler changed from the built default
    // (120 for a flight, none otherwise), including clearing it, is
    // theirs and stands; one still at the default takes the built
    // value, which is the same number either way.
    leaveByBufferMin:
      previous.leaveByBufferMin !== built.leaveByBufferMin
        ? previous.leaveByBufferMin
        : built.leaveByBufferMin,
    costAmount: hasNewCost ? (booking.totalPaidAmount as number) : previous.costAmount,
    costCurrency: hasNewCost ? (booking.totalPaidCurrency ?? null) : previous.costCurrency,
  };
  await repo.saveItem(item);

  let detail = 'Confirmation changed: ' + diffLines.join('; ');
  if (detail.length > 280) detail = detail.slice(0, 277) + '...';
  await repo.logEvent(trip.id, item.id, 'moved', detail);

  const knownChecks: Check[] = await repo.listChecks(trip.id);
  const itemsForDedupe = [...existing.filter((it) => it.id !== item.id), item];
  if (
    (booking.kind === 'flight' || booking.kind === 'hotel') &&
    booking.cancellationDeadlineISO
  ) {
    await cancellationCheckFor(
      repo, trip, day, item, booking, booking.cancellationDeadlineISO, createdBy, now,
      knownChecks, itemsForDedupe, dateByDayId,
    );
  }
  if (booking.kind === 'flight' && !booking.terminal) {
    await terminalCheckFor(repo, trip, day, item, booking, createdBy, now, knownChecks);
  }

  const dayChanged = previousDayId !== day.id;
  const replanDeltaMin =
    !dayChanged && previous.startMin !== null && item.startMin !== null
      ? item.startMin - previous.startMin
      : null;
  return { item, previous, previousDayId, dayChanged, replanDeltaMin };
}

const TRANSPORT_MODE_KIND = {
  ferry: 'ferry',
  coach: 'bus',
  taxi: 'taxi',
  transfer: 'transfer',
  hire: 'car',
} as const;

/** The booking kind (and, for a hire, the vehicle) a parsed train or transport stands for. */
function transportKindFields(t: ParsedTrain | ParsedTransport): Partial<BookingDetails> {
  if (t.kind === 'train') return { bookingKind: 'train' };
  const kind = t.mode === 'air' ? undefined : TRANSPORT_MODE_KIND[t.mode];
  if (!kind) return {};
  return { bookingKind: kind, ...(kind === 'car' && t.label ? { vehicle: t.label } : {}) };
}

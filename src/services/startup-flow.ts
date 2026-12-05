// Startup flow orchestration over the repo. Every write goes through
// the app's real machinery: pasted confirmations run the tiered parser
// and land through parse/apply (the same path as a paste on a trip
// page), manual bookings are ordinary booking items, and place picks
// become ordinary bench items from the place catalog. There is no
// parallel startup data path and no sample data: a skipped flow creates
// one empty trip, nothing more.

import type { Repo } from './repo';
import type { ParseService, ParseOutcome } from './parse';
import { applyParsedBookings, dayForDate, type ApplyResult } from '../parse/apply';
import type { Day, Item, Trip } from '../core/types';
import { newId } from '../core/types';
import { addDays, daysBetween, todayIso } from '../core/time';
import { candidatesForCity } from '../data/places';
import {
  benchItemForCandidate,
  manualBookingItem,
  primaryCity,
  type ManualBookingInput,
} from '../core/startup';

export const STARTUP_PLACEHOLDER_TITLE = 'My trip';
const MAX_SPAN_DAYS = 120;

/** One in flight ensure per repository, shared by overlapping calls.
 * Without it, two calls that both observe an empty repository each
 * mint their own placeholder trip (slice 16 completion addendum,
 * GPT 47). The entry clears as soon as the call settles, success or
 * failure, so a later call always re reads the store; the KeyVault
 * key() promise is the same shape. */
const inFlightEnsure = new WeakMap<Repo, Promise<Trip>>();

/** The trip the startup flow writes into: the existing first trip when
 * one exists, otherwise a one day placeholder starting today. Creating
 * it is what makes the flow's skip path real: an empty trip whose days
 * are untimed until a booking is added, as screen 2's skip copy says. */
export function ensureStartupTrip(
  repo: Repo,
  createdBy: string,
  today: string = todayIso(),
): Promise<Trip> {
  const inFlight = inFlightEnsure.get(repo);
  if (inFlight) return inFlight;
  const pending = ensureStartupTripOnce(repo, createdBy, today);
  inFlightEnsure.set(repo, pending);
  const clear = (): void => {
    if (inFlightEnsure.get(repo) === pending) inFlightEnsure.delete(repo);
  };
  pending.then(clear, clear);
  return pending;
}

async function ensureStartupTripOnce(
  repo: Repo,
  createdBy: string,
  today: string,
): Promise<Trip> {
  const trips = await repo.listTrips();
  if (trips.length) {
    const trip = trips[0];
    // Repair (GPT 48): creation saves the trip before its first day,
    // so a failed day write leaves a trip with no days at all, and
    // completeStartup reads days[0] as null and silently ignores
    // every pick. Heal it here: a returned trip with no days gets
    // its first day, on its start date, before it is handed back.
    const days = await repo.listDays(trip.id);
    if (!days.length) {
      await repo.saveDay({
        id: newId('day'),
        tripId: trip.id,
        date: trip.startDate,
        title: '',
        note: '',
      });
    }
    return trip;
  }
  const trip: Trip = {
    id: newId('trip'),
    title: STARTUP_PLACEHOLDER_TITLE,
    startDate: today,
    endDate: today,
    destinations: [],
    createdBy,
    createdAtISO: new Date().toISOString(),
  };
  await repo.saveTrip(trip);
  await repo.saveDay({ id: newId('day'), tripId: trip.id, date: today, title: '', note: '' });
  return trip;
}

/** The event log is an audit trail, not part of the write it records.
 * A log failure must not reject a call whose item already saved, nor
 * abort the picks still to come (GPT 52): the item stands, and the
 * log write is simply lost. */
async function logStartupEvent(
  repo: Repo,
  tripId: string,
  itemId: string,
  detail: string,
): Promise<void> {
  try {
    await repo.logEvent(tripId, itemId, 'created', detail);
  } catch {
    // The item is durably saved; a failed audit write changes nothing
    // the traveler sees and must not surface as a failed creation.
  }
}

/** After bookings land, stretch the trip to cover them: every date
 * between the first and last booking gets a Day (screen 3 shows the
 * blank days between anchors, on purpose), the span and destinations
 * on the Trip record follow the bookings, and a placeholder title is
 * replaced by the destination's name. Trips the traveler already named
 * are never retitled. */
export async function syncTripSpanToBookings(repo: Repo, trip: Trip): Promise<Trip> {
  const items = await repo.listTripItems(trip.id);
  const days = await repo.listDays(trip.id);
  // The span is set by the bookings themselves: the days their items
  // sit on, plus stay check in and out dates. An empty placeholder day
  // from before any booking existed does not stretch the trip; once
  // the span is known, empty days outside it are removed.
  const dayDateById = new Map(days.map((d) => [d.id, d.date]));
  const dates = new Set<string>();
  for (const item of items) {
    const dayDate = dayDateById.get(item.dayId);
    if (dayDate) dates.add(dayDate);
    if (item.booking?.checkInDate) dates.add(item.booking.checkInDate);
    if (item.booking?.checkOutDate) dates.add(item.booking.checkOutDate);
  }
  if (!dates.size) return trip;
  const sorted = [...dates].sort();
  const start = sorted[0];
  const end = sorted[sorted.length - 1];
  const span = Math.min(daysBetween(start, end), MAX_SPAN_DAYS);
  // The last date that actually gets a Day record. When a booking
  // span runs past the cap, days are only created up to lastDay.
  const lastDay = addDays(start, span);
  const existingDayDates = new Set(days.map((d) => d.date));
  // Missing days are created directly from the day list already
  // read above (pass 3 slice 19): dayForDate re reads the trip's
  // whole day list for every missing date, so a span needing N new
  // days paid N full list reads on top of the N writes, on the
  // traveler's first run path. The created shape is dayForDate's:
  // an empty day on the date, nothing more.
  for (let i = 0; i <= span; i++) {
    const date = addDays(start, i);
    if (!existingDayDates.has(date)) {
      await repo.saveDay({ id: newId('day'), tripId: trip.id, date, title: '', note: '' });
    }
  }
  const busyDayIds = new Set(items.map((i) => i.dayId));
  // A day with no items can still carry the traveler's own records: a
  // branch is keyed by dayId and a check can name a day directly.
  // Removing such a day would orphan them in the store (and in sync,
  // where the tombstone for the day travels but the branch and check
  // stay behind pointing at it). Only a day nothing references is
  // removed; Repo.removeDay itself stays a bare remove, mirroring
  // removeBranch and removeCheck.
  const checks = await repo.listChecks(trip.id);
  const referencedDayIds = new Set(checks.map((c) => c.dayId).filter((id) => id !== null));
  // One read of the trip's branches, grouped by day here, instead of
  // a listBranches round trip per empty day (Claude 5.5).
  const branches = await repo.listTripBranches(trip.id);
  const branchDayIds = new Set(branches.map((b) => b.dayId));
  for (const day of days) {
    if (busyDayIds.has(day.id) || referencedDayIds.has(day.id)) continue;
    if (branchDayIds.has(day.id)) continue;
    // A day whose title or note is non empty carries traveler content
    // that must not be silently discarded (GPT 5, deletion half).
    if (day.title || day.note) continue;
    if (day.date < start || day.date > lastDay) {
      await repo.removeDay(day.id);
    }
  }
  // GPT 6 fix: derive the saved endDate from the days that survive
  // the removal pass, never earlier than a retained day. The old code
  // used lastDay (the span cap boundary), but the removal loop above
  // keeps busy, check-referenced, and branch-referenced days past
  // lastDay alive; saving endDate: lastDay disowned those days.
  const survivingDays = await repo.listDays(trip.id);
  const survivingEnd = survivingDays.length
    ? survivingDays.reduce((latest, d) => (d.date > latest ? d.date : latest), survivingDays[0].date)
    : lastDay;
  const destinations = [...trip.destinations];
  for (const item of items) {
    for (const city of [item.booking?.toCity, item.booking?.fromCity]) {
      if (city && !destinations.includes(city)) destinations.push(city);
    }
  }
  const city = primaryCity(destinations, items);
  const next: Trip = {
    ...trip,
    startDate: start,
    endDate: survivingEnd,
    destinations,
    title:
      trip.title === STARTUP_PLACEHOLDER_TITLE && city ? city + ' trip' : trip.title,
  };
  if (
    next.startDate !== trip.startDate ||
    next.endDate !== trip.endDate ||
    next.title !== trip.title ||
    next.destinations.join('|') !== trip.destinations.join('|')
  ) {
    await repo.saveTrip(next);
    return next;
  }
  return trip;
}

export interface StartupPasteResult {
  trip: Trip;
  outcome: ParseOutcome;
  applied: ApplyResult;
}

/** The paste card's note for one apply result, in the traveler's
 * words. A paste whose bookings were all kept back as changed
 * reimports (the stored copies carry the traveler's hand edits) must
 * never read as "no bookings found": the bookings were found, and
 * deliberately not added (ideal form round 1 cross review finding
 * 4, Nov 29, 2026). */
export function startupPasteNote(applied: ApplyResult): string {
  if (applied.items.length) {
    return (
      'Found ' +
      applied.items.length +
      ' booking' +
      (applied.items.length === 1 ? '' : 's') +
      '. Added from your booking confirmation. They are your Booked plans on the next screen.'
    );
  }
  if (applied.skippedChanged.length) {
    return (
      'Those bookings are already on your trip with your edits, so your edited versions were kept and the new copies were not added.'
    );
  }
  if (applied.skippedDuplicates.length) {
    return 'Those bookings are already on your trip. Nothing new was added.';
  }
  return 'No bookings found in that text. Add by hand, or skip for now.';
}

/** Screen 2, paste card: the real parse path. The text runs the tiered
 * parser and the bookings it finds are applied to the startup trip
 * through applyParsedBookings, duplicates and checks included. Text
 * with no bookings in it changes nothing but the trip's existence. */
export async function applyStartupPaste(
  repo: Repo,
  parser: ParseService,
  text: string,
  createdBy: string,
  today: string = todayIso(),
): Promise<StartupPasteResult> {
  let trip = await ensureStartupTrip(repo, createdBy, today);
  const outcome = await parser.parse(text, trip.destinations);
  const applied = await applyParsedBookings(repo, trip, outcome.bookings, createdBy);
  trip = await syncTripSpanToBookings(repo, trip);
  return { trip, outcome, applied };
}

/** Screen 2, add by hand: one tap creates a real booking item with
 * default times on the chosen date (the trip's first day by default). */
export async function addStartupManualBooking(
  repo: Repo,
  input: Omit<ManualBookingInput, 'date'> & { date?: string },
  createdBy: string,
  today: string = todayIso(),
): Promise<{ trip: Trip; item: Item }> {
  let trip = await ensureStartupTrip(repo, createdBy, today);
  const date = input.date ?? trip.startDate;
  const day = await dayForDate(repo, trip, date);
  const existing = await repo.listItems(day.id);
  const item = manualBookingItem(
    { subtype: input.subtype, date, title: input.title, startMin: input.startMin, endMin: input.endMin },
    {
      tripId: trip.id,
      dayId: day.id,
      createdBy,
      sortOrder: existing.length ? Math.max(...existing.map((i) => i.sortOrder)) + 1 : 0,
    },
  );
  await repo.saveItem(item);
  await logStartupEvent(repo, trip.id, item.id, 'Added by hand during startup');
  trip = await syncTripSpanToBookings(repo, trip);
  return { trip, item };
}

export interface StartupCompletion {
  trip: Trip;
  firstDay: Day | null;
  benchItems: Item[];
}

/** Screen 4's build action: the traveler's catalog picks become bench
 * items on the trip's first day (so the first day's gaps can offer
 * them, the way screen 5 draws them), skipping any pick already on the
 * bench. Completing with no picks is the mockup's skip path and writes
 * nothing. Returns the first day the traveler lands on. */
export async function completeStartup(
  repo: Repo,
  tripId: string,
  pickIds: readonly string[],
  createdBy: string,
): Promise<StartupCompletion> {
  const trip = await repo.getTrip(tripId);
  if (!trip) throw new Error('Startup trip not found: ' + tripId);
  const days = await repo.listDays(tripId);
  const firstDay = days[0] ?? null;
  const benchItems: Item[] = [];
  if (firstDay && pickIds.length) {
    const items = await repo.listTripItems(tripId);
    const city = primaryCity(trip.destinations, items);
    const candidates = city ? candidatesForCity(city) : [];
    const existingTitles = new Set(
      items.filter((i) => i.kind === 'bench').map((i) => i.title.trim().toLowerCase()),
    );
    let sortOrder = items.length
      ? Math.max(...items.filter((i) => i.dayId === firstDay.id).map((i) => i.sortOrder), -1) + 1
      : 0;
    for (const id of pickIds) {
      const candidate = candidates.find((c) => c.id === id);
      if (!candidate) continue;
      if (existingTitles.has(candidate.name.trim().toLowerCase())) continue;
      const item = benchItemForCandidate(candidate, {
        tripId,
        dayId: firstDay.id,
        createdBy,
        sortOrder: sortOrder++,
      });
      await repo.saveItem(item);
      await logStartupEvent(repo, tripId, item.id, 'Picked during startup');
      benchItems.push(item);
      existingTitles.add(candidate.name.trim().toLowerCase());
    }
  }
  return { trip, firstDay, benchItems };
}

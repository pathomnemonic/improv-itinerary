// Departure readiness core: the per trip checklist shown in the
// days before departure, generated from the trip's own data.
//
// Every entry is one of three states, and the distinction is the
// honesty rule of the feature:
// - 'done': the trip's own data proves it (a booking reference on
//   file, a document in the vault, a first day plan that exists).
//   The entry carries its evidence line, naming what proved it.
// - 'open': the data proves it is NOT done yet (a booking with no
//   reference, a night with no stay). Also evidence lined.
// - 'manual': the data cannot prove it either way (checking in for
//   a flight happens on the airline's side). The traveler ticks it
//   by hand; the tick is stored by the caller and merged back
//   through resolveDepartureReadiness.
// Nothing is ever marked done on a guess.

import type { Day, Item, Trip } from './types';

export interface ReadinessDocument {
  id: string;
  name: string;
}

export type ReadinessState = 'done' | 'open' | 'manual';

export interface ReadinessEntry {
  id: string;
  label: string;
  state: ReadinessState;
  /** What the data says, in one plain line. Null for manual entries. */
  evidence: string | null;
}

/** Readiness shows from this many days before the trip starts. */
export const READINESS_WINDOW_DAYS = 14;

/** Whether today falls in the window where readiness is shown. */
export function isReadinessWindow(trip: Trip, todayISO: string): boolean {
  if (todayISO > trip.endDate) return false;
  // The window closes after departure day: readiness is for the days
  // before departure, not for the trip itself.
  if (todayISO > trip.startDate) return false;
  const start = Date.parse(trip.startDate + 'T00:00:00Z');
  const today = Date.parse(todayISO + 'T00:00:00Z');
  if (Number.isNaN(start) || Number.isNaN(today)) return false;
  return start - today <= READINESS_WINDOW_DAYS * 24 * 60 * 60_000;
}

function nightsBetween(startDate: string, endDate: string): string[] {
  const nights: string[] = [];
  const start = Date.parse(startDate + 'T00:00:00Z');
  const end = Date.parse(endDate + 'T00:00:00Z');
  if (Number.isNaN(start) || Number.isNaN(end)) return nights;
  for (let t = start; t < end; t += 24 * 60 * 60_000) {
    nights.push(new Date(t).toISOString().slice(0, 10));
  }
  return nights;
}

/**
 * Build the checklist from the trip's data. Bookings are the items
 * with kind 'booking' that are not dropped; a booking counts as
 * confirmed when its details carry a reference, which is the only
 * confirmation evidence the app holds.
 */
export function buildDepartureReadiness(input: {
  trip: Trip;
  days: readonly Day[];
  items: readonly Item[];
  documents: readonly ReadinessDocument[];
}): ReadinessEntry[] {
  const { trip } = input;
  const entries: ReadinessEntry[] = [];
  const tripItems = input.items.filter((i) => i.tripId === trip.id);
  // A booking marked done is still a booking: it keeps its reference
  // line and its stay coverage. Only a dropped one leaves the list.
  const bookings = tripItems.filter((i) => i.kind === 'booking' && i.status !== 'dropped');

  // Travel documents in the vault.
  if (input.documents.length > 0) {
    entries.push({
      id: 'documents',
      label: 'Travel documents in the vault',
      state: 'done',
      evidence:
        input.documents.length === 1
          ? 'On file: ' + input.documents[0].name + '.'
          : input.documents.length + ' documents on file in the vault.',
    });
  } else {
    entries.push({
      id: 'documents',
      label: 'Add your travel documents to the vault',
      state: 'open',
      evidence: 'The vault holds no documents for this trip yet.',
    });
  }

  // Each booking: confirmed means a reference is on file.
  for (const booking of bookings) {
    const reference = booking.booking?.reference?.trim() ?? '';
    if (reference !== '') {
      entries.push({
        id: 'booking-' + booking.id,
        label: booking.title,
        state: 'done',
        evidence: 'Reference ' + reference + ' is on file.',
      });
    } else {
      entries.push({
        id: 'booking-' + booking.id,
        label: booking.title,
        state: 'open',
        evidence: 'No booking reference is recorded for this one yet.',
      });
    }
  }

  // Every night under a roof: stay bookings cover their check in to
  // check out span. Nights are the trip's dates before the last day.
  const nights = nightsBetween(trip.startDate, trip.endDate);
  if (nights.length > 0) {
    const stays = bookings.filter((b) => b.booking?.subtype === 'hotel');
    const covered = new Set<string>();
    for (const stay of stays) {
      const inDate = stay.booking?.checkInDate;
      const outDate = stay.booking?.checkOutDate;
      if (!inDate || !outDate) continue;
      for (const night of nightsBetween(inDate, outDate)) covered.add(night);
    }
    const missing = nights.filter((n) => !covered.has(n));
    if (stays.length > 0 && missing.length === 0) {
      entries.push({
        id: 'stays',
        label: 'A stay booked for every night',
        state: 'done',
        evidence:
          'Stays on file cover all ' + nights.length + ' nights of the trip.',
      });
    } else {
      entries.push({
        id: 'stays',
        label: 'Book a stay for every night',
        state: 'open',
        evidence:
          stays.length === 0
            ? 'No stay bookings are on file for this trip yet.'
            : missing.length +
              ' of ' +
              nights.length +
              ' nights have no stay on file yet.',
      });
    }
  }

  // The first day has an arrival plan: a timed anchor or booking on
  // day one (a flight in, a transfer, a first stop with a time).
  const firstDay = [...input.days]
    .filter((d) => d.tripId === trip.id)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  if (firstDay) {
    const planned = tripItems
      .filter(
        (i) =>
          i.dayId === firstDay.id &&
          i.status === 'planned' &&
          i.kind !== 'bench' &&
          i.startMin !== null,
      )
      .sort((a, b) => (a.startMin as number) - (b.startMin as number));
    if (planned.length > 0) {
      entries.push({
        id: 'first-day',
        label: 'First day arrival plan',
        state: 'done',
        evidence:
          'Day one starts with ' + planned[0].title + ', already on the plan.',
      });
    } else {
      entries.push({
        id: 'first-day',
        label: 'Give day one an arrival plan',
        state: 'open',
        evidence: 'Nothing timed is on the first day yet.',
      });
    }
  }

  // The way home: a transport booking (anything but a stay) on the
  // trip's last day proves it; its absence proves nothing (a drive, a
  // lift), so that case is the traveler's to tick.
  const lastDay = [...input.days]
    .filter((d) => d.tripId === trip.id)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  if (lastDay && firstDay && lastDay.id !== firstDay.id) {
    const home = bookings.find(
      (b) => b.dayId === lastDay.id && b.booking?.subtype !== 'hotel',
    );
    if (home) {
      entries.push({
        id: 'return-travel',
        label: 'Your way home on the last day',
        state: 'done',
        evidence: home.title + ' is booked for the last day.',
      });
    } else {
      entries.push({
        id: 'return-travel',
        label: 'Plan your way home on the last day',
        state: 'manual',
        evidence: null,
      });
    }
  }

  // Flight check in happens on the airline's side: manual, and only
  // offered when the trip has a flight at all.
  const hasFlight = bookings.some((b) => b.booking?.subtype === 'flight');
  if (hasFlight) {
    entries.push({
      id: 'flight-check-in',
      label: 'Check in for your flights',
      state: 'manual',
      evidence: null,
    });
  }

  return entries;
}

/**
 * Merge the traveler's manual ticks into a built checklist: a
 * manual entry whose id is in manualDoneIds reads 'done'. Data
 * entries are never touched by ticks: the data outranks the hand.
 */
export function resolveDepartureReadiness(
  entries: readonly ReadinessEntry[],
  manualDoneIds: ReadonlySet<string>,
): ReadinessEntry[] {
  return entries.map((entry) =>
    entry.state === 'manual' && manualDoneIds.has(entry.id)
      ? { ...entry, state: 'done' as ReadinessState }
      : entry,
  );
}

/** The one line summary: "4 of 6 ready". */
export function readinessSummary(entries: readonly ReadinessEntry[]): string {
  const done = entries.filter((e) => e.state === 'done').length;
  return done + ' of ' + entries.length + ' ready';
}

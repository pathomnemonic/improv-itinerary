// Reimport differences: for a booking kept back as a changed reimport
// (parse/apply.ts, skippedChanged), the material fields that differ
// between the stored copy and the new reading, each rendered stored
// value to new value in plain words. Pure: a parsed booking, its
// stored item, and a day id to date map in, lines out. Nothing here
// writes, and nothing here decides: the keep back decision stays with
// apply's divergence gate, untouched.
//
// Only fields apply itself wrote are ever compared, exactly the
// divergence discipline of bookingCopyDiverged: a flight's date (the
// day its item sits on), departure minute, arrival minute and day,
// a stay's check in and check out dates and address, and the cost
// amount and currency either kind carries. Presentational fields
// (visibility, conditions, sortOrder) never appear, and neither do
// fields apply never writes: the traveler's notes and hand set clock
// times on a stay are theirs, so instead of a difference line they
// are covered by the retention line every kept back booking carries.

import { addDays, dateLabel, minutesToLabel } from '../core/time';
import type { Item } from '../core/types';
import { changedReimportTargetFor } from './apply';
import type { ParsedBooking } from './tier1';

// The explicit retention line: the kept back rule keeps the stored
// copy exactly as the traveler left it, edits and notes included.
export const REIMPORT_RETENTION_LINE =
  'Your own edits and notes on the copy already on the trip are kept.';

export interface ReimportDiff {
  // The parsed booking that was kept back (the same object the caller
  // passed in, so consumers can group lines under their booking).
  booking: ParsedBooking;
  // The stored item the booking was kept back against.
  itemId: string;
  // Material difference lines, stored value to new value, followed
  // always by REIMPORT_RETENTION_LINE (which may be the only line,
  // when the traveler's divergence is in a field apply never wrote,
  // such as their notes).
  lines: string[];
}

// A short name for a booking, for consumers that list several kept
// back bookings' lines in one place (the trip page notice).
export function reimportBookingLabel(booking: ParsedBooking): string {
  switch (booking.kind) {
    case 'flight':
      return booking.flightNumber + ' ' + booking.fromCity + ' to ' + booking.toCity;
    case 'hotel':
      return booking.propertyName;
    case 'train':
      return (
        (booking.trainNumber ? booking.trainNumber + ' ' : '') +
        booking.fromStation +
        ' to ' +
        booking.toStation
      );
    case 'transport':
      return (
        (booking.serviceNumber ? booking.serviceNumber + ' ' : '') +
        booking.fromName +
        ' to ' +
        booking.toName
      );
    case 'event':
      return booking.title;
  }
}

function costSide(amount: number | null, currency: string | null): string {
  if (amount === null) return 'no cost read';
  return (amount.toFixed(2) + ' ' + (currency ?? '')).trim();
}

function costLine(booking: ParsedBooking, item: Item): string | null {
  const storedAmount = item.costAmount ?? null;
  const storedCurrency = item.costCurrency ?? null;
  const newAmount = booking.totalPaidAmount ?? null;
  const newCurrency = booking.totalPaidCurrency ?? null;
  if (storedAmount === newAmount && storedCurrency === newCurrency) return null;
  if (newAmount === null) {
    // The new reading states no cost, and a changed apply in that
    // case keeps the stored cost rather than erasing it
    // (applyChangedConfirmation's hasNewCost rule). The line is
    // rendered in that apply's context, so it must say the cost was
    // not read this time and the stored one stays, not that the
    // cost becomes "no cost read".
    return (
      'Cost: ' +
      costSide(storedAmount, storedCurrency) +
      ' (no cost read this time; the stored cost stays)'
    );
  }
  return (
    'Cost: ' +
    costSide(storedAmount, storedCurrency) +
    ' to ' +
    costSide(newAmount, newCurrency)
  );
}

// The material difference lines for one kept back booking against its
// stored item, without the retention line. Exported for the review
// flags path, which groups lines under the booking it already shows.
export function reimportDifferenceLines(
  booking: ParsedBooking,
  item: Item,
  dateByDayId: ReadonlyMap<string, string>,
): string[] {
  const d = item.booking;
  if (!d) return [];
  const lines: string[] = [];
  const storedDate = dateByDayId.get(item.dayId);
  if (booking.kind === 'flight') {
    if (storedDate !== undefined && storedDate !== booking.dateIso) {
      lines.push('Date: ' + dateLabel(storedDate) + ' to ' + dateLabel(booking.dateIso));
    }
    if (item.startMin !== null && item.startMin !== booking.departMin) {
      lines.push(
        'Departure time: ' +
          minutesToLabel(item.startMin) +
          ' to ' +
          minutesToLabel(booking.departMin),
      );
    }
    if (item.endMin !== null && storedDate !== undefined) {
      // The stored end minute is measured from the stored day, the
      // same way apply wrote it, so its day and minute come back out
      // by the same arithmetic (floor division, so a date line
      // arrival before the departure day still lands right).
      const storedArriveDate = addDays(storedDate, Math.floor(item.endMin / 1440));
      const storedArriveMin = ((item.endMin % 1440) + 1440) % 1440;
      if (storedArriveDate !== booking.arriveDateIso || storedArriveMin !== booking.arriveMin) {
        lines.push(
          storedArriveDate !== booking.arriveDateIso
            ? 'Arrival: ' +
                dateLabel(storedArriveDate) +
                ', ' +
                minutesToLabel(storedArriveMin) +
                ' to ' +
                dateLabel(booking.arriveDateIso) +
                ', ' +
                minutesToLabel(booking.arriveMin)
            : 'Arrival time: ' +
                minutesToLabel(storedArriveMin) +
                ' to ' +
                minutesToLabel(booking.arriveMin),
        );
      }
    }
  } else if (booking.kind === 'hotel') {
    if (d.checkInDate && d.checkInDate !== booking.checkInDate) {
      lines.push(
        'Check in date: ' + dateLabel(d.checkInDate) + ' to ' + dateLabel(booking.checkInDate),
      );
    }
    if (d.checkOutDate && d.checkOutDate !== booking.checkOutDate) {
      lines.push(
        'Check out date: ' +
          dateLabel(d.checkOutDate) +
          ' to ' +
          dateLabel(booking.checkOutDate),
      );
    }
    const storedAddress = d.address ?? '';
    const newAddress = booking.address ?? '';
    if (storedAddress !== newAddress) {
      lines.push(
        'Address: ' +
          (storedAddress || 'no address read') +
          ' to ' +
          (newAddress || 'no address read'),
      );
    }
  }
  const cost = costLine(booking, item);
  if (cost) lines.push(cost);
  return lines;
}

// The stored item a booking was kept back against: apply's own
// changed reimport target selection (parse/apply.ts,
// changedReimportTargetFor), the same resolver the explicit changed
// apply uses, so this notice names the item that apply would update:
// a non dropped item under the same reference whose identity no
// longer matches (an identity matching copy is the booking's
// duplicate, never its changed target, even when it has diverged in
// a field identity does not read) and whose stored copy diverged
// from what apply wrote. Callers pass the item set as it stood
// BEFORE the apply that produced the kept back bookings, the set
// apply itself judged against: a sibling applied from the same
// paste sits in the post apply set and diverges from a kept back
// segment's reading by construction, so resolving against the post
// apply set can name the sibling instead of the pre existing copy
// (code pass round 2 slice 3, claim 8). Null when no item matches,
// which for a booking out of ApplyResult.skippedChanged cannot
// happen against the pre apply set.
export function keptBackItemFor(
  booking: ParsedBooking,
  existingItems: readonly Item[],
  dateByDayId: ReadonlyMap<string, string>,
): Item | null {
  return changedReimportTargetFor(booking, existingItems, new Map(dateByDayId));
}

// Difference lines for a set of kept back bookings (an apply result's
// skippedChanged, in order), each against its stored item, each
// ending with the retention line. existingItems is the pre apply set
// (see keptBackItemFor). A booking whose stored item cannot be found
// in the given set is skipped rather than guessed at.
export function keptBackDiffs(
  bookings: readonly ParsedBooking[],
  existingItems: readonly Item[],
  dateByDayId: ReadonlyMap<string, string>,
): ReimportDiff[] {
  const diffs: ReimportDiff[] = [];
  for (const booking of bookings) {
    const item = keptBackItemFor(booking, existingItems, dateByDayId);
    if (!item) continue;
    diffs.push({
      booking,
      itemId: item.id,
      lines: [...reimportDifferenceLines(booking, item, dateByDayId), REIMPORT_RETENTION_LINE],
    });
  }
  return diffs;
}

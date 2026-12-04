import { describe, expect, it } from 'vitest';
import { parseTier1 } from '../src/parse/tier1';
import { applyParsedBookings } from '../src/parse/apply';
import { reviewFlagsFor } from '../src/parse/review-flags';
import {
  REIMPORT_RETENTION_LINE,
  keptBackDiffs,
  keptBackItemFor,
  reimportBookingLabel,
  reimportDifferenceLines,
} from '../src/parse/reimport-diff';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import type { Trip } from '../src/core/types';

// All samples fictional. Ideal form round 2, item 9c: a kept back
// changed reimport shows its material differences, stored value to
// new value, over exactly the fields apply itself wrote, plus the
// line that the traveler's own edits and notes are retained.

const TRIP: Trip = {
  id: 'trip_reimport_diff',
  title: 'Lisbon long weekend',
  startDate: '2027-06-01',
  endDate: '2027-06-30',
  destinations: ['Lisbon'],
  createdBy: 'tester',
  createdAtISO: '2027-01-01T00:00:00.000Z',
};

const FLIGHT_PAID = [
  'ZZ Airways booking confirmation',
  'Booking reference: FLAG01',
  'ZZ100 Lisbon (LIS) to London Heathrow (LHR)',
  'Friday 11 June 2027 10:35 AM - 1:05 PM, Terminal 3',
  'Total paid: USD 240.00',
].join('\n');

// The same confirmation, changed: a day later, later times, more money.
const FLIGHT_CHANGED = [
  'ZZ Airways booking confirmation',
  'Booking reference: FLAG01',
  'ZZ100 Lisbon (LIS) to London Heathrow (LHR)',
  'Saturday 12 June 2027 11:40 AM - 2:25 PM, Terminal 3',
  'Total paid: USD 265.00',
].join('\n');

// The paid flight again on a later date at the same times and the
// same price: a separate instance of the same flight under the same
// reference, matching the stored copy in every field apply wrote.
const FLIGHT_LATER_DATE = FLIGHT_PAID.replace(
  'Friday 11 June 2027',
  'Monday 14 June 2027',
);

const OVERNIGHT = [
  'ZZ Airways booking confirmation',
  'Booking reference: FLAG02',
  'ZZ101 London Heathrow (LHR) to Lisbon (LIS)',
  'Friday 11 June 2027 10:35 PM - 1:05 AM, Terminal 5',
].join('\n');

// The same overnight confirmation, a day later: it still lands the
// day after it leaves, so both arrival days are stated in its line.
const OVERNIGHT_CHANGED = OVERNIGHT.replace('Friday 11 June 2027', 'Saturday 12 June 2027');

// The paid flight with only its date changed: every field apply
// wrote still matches the stored copy, so nothing about it can be
// read as a hand edit.
const FLIGHT_NEW_DATE = FLIGHT_PAID.replace(
  'Friday 11 June 2027',
  'Saturday 12 June 2027',
);

const STAY = [
  'Hostelworld booking confirmation',
  'Booking reference: 11111-222222222',
  'Probe House Lisbon',
  'Check-in: Fri, Jun 11, 2027',
  'Check-out: Mon, Jun 14, 2027',
  '3 nights',
  'Double Room',
  'Address: 12 Palm Street, Lisbon',
  'Total paid: USD 300.00',
].join('\n');

// The same stay, changed: both dates a day later, more money. The
// printed address is the original one; the stored copy's address was
// edited by hand, so the stored side of the line is the edited one.
const STAY_CHANGED = STAY.replace('Jun 11, 2027', 'Jun 12, 2027')
  .replace('Jun 14, 2027', 'Jun 15, 2027')
  .replace('USD 300.00', 'USD 320.00');

async function setup() {
  const store = new MemoryStore();
  await store.init();
  return new Repo(store);
}

async function diffContext(repo: Repo) {
  const items = await repo.listTripItems(TRIP.id);
  const days = await repo.listDays(TRIP.id);
  return { items, dateByDayId: new Map(days.map((d) => [d.id, d.date])) };
}

describe('flight differences', () => {
  it('a kept back flight shows date, departure, arrival, and cost, stored to new', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(FLIGHT_PAID).bookings, 'tester');
    await repo.saveItem({ ...first.items[0], title: 'My edited flight' });
    const changed = parseTier1(FLIGHT_CHANGED).bookings;
    const second = await applyParsedBookings(repo, TRIP, changed, 'tester');
    expect(second.skippedChanged).toHaveLength(1);
    const { items, dateByDayId } = await diffContext(repo);
    const diffs = keptBackDiffs(second.skippedChanged, items, dateByDayId);
    expect(diffs).toHaveLength(1);
    expect(diffs[0].itemId).toBe(first.items[0].id);
    expect(diffs[0].lines).toEqual([
      'Date: Fri, Jun 11 to Sat, Jun 12',
      'Departure time: 10:35 AM to 11:40 AM',
      'Arrival: Fri, Jun 11, 1:05 PM to Sat, Jun 12, 2:25 PM',
      'Cost: 240.00 USD to 265.00 USD',
      REIMPORT_RETENTION_LINE,
    ]);
    // The stored copy is untouched, edits included.
    const stored = await repo.listTripItems(TRIP.id);
    expect(stored).toHaveLength(1);
    expect(stored[0].title).toBe('My edited flight');
    expect(stored[0].startMin).toBe(first.items[0].startMin);
  });

  it('an arrival that moves to another day states both days', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(OVERNIGHT).bookings, 'tester');
    await repo.saveItem({ ...first.items[0], notes: 'Window seat if I can' });
    const changed = parseTier1(OVERNIGHT_CHANGED).bookings;
    const second = await applyParsedBookings(repo, TRIP, changed, 'tester');
    expect(second.skippedChanged).toHaveLength(1);
    const { items, dateByDayId } = await diffContext(repo);
    const diffs = keptBackDiffs(second.skippedChanged, items, dateByDayId);
    expect(diffs[0].lines).toEqual([
      'Date: Fri, Jun 11 to Sat, Jun 12',
      'Arrival: Sat, Jun 12, 1:05 AM to Sun, Jun 13, 1:05 AM',
      REIMPORT_RETENTION_LINE,
    ]);
  });

  it('a divergence only in a field apply never wrote yields the retention line alone', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(FLIGHT_PAID).bookings, 'tester');
    await repo.saveItem({ ...first.items[0], notes: 'Ask about the meal' });
    // Same reference, same flight number, same date and times and
    // cost, but a different arrival airport: identity no longer
    // matches, the notes make the stored copy diverged, and no
    // compared field differs, so no material line is invented.
    const rerouted = parseTier1(
      FLIGHT_PAID.replace('London Heathrow (LHR)', 'Porto (OPO)'),
    ).bookings;
    const second = await applyParsedBookings(repo, TRIP, rerouted, 'tester');
    expect(second.skippedChanged).toHaveLength(1);
    const { items, dateByDayId } = await diffContext(repo);
    const diffs = keptBackDiffs(second.skippedChanged, items, dateByDayId);
    expect(diffs[0].lines).toEqual([REIMPORT_RETENTION_LINE]);
  });
});

describe('stay differences', () => {
  it('a kept back stay shows check in, check out, address, and cost, stored to new', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(STAY).bookings, 'tester');
    const item = first.items[0];
    await repo.saveItem({
      ...item,
      booking: { ...item.booking!, address: '99 Edited Road, Lisbon' },
    });
    const changed = parseTier1(STAY_CHANGED).bookings;
    const second = await applyParsedBookings(repo, TRIP, changed, 'tester');
    expect(second.skippedChanged).toHaveLength(1);
    const { items, dateByDayId } = await diffContext(repo);
    const diffs = keptBackDiffs(second.skippedChanged, items, dateByDayId);
    expect(diffs[0].lines).toEqual([
      'Check in date: Fri, Jun 11 to Sat, Jun 12',
      'Check out date: Mon, Jun 14 to Tue, Jun 15',
      'Address: 99 Edited Road, Lisbon to 12 Palm Street, Lisbon',
      'Cost: 300.00 USD to 320.00 USD',
      REIMPORT_RETENTION_LINE,
    ]);
    const stored = await repo.listTripItems(TRIP.id);
    expect(stored).toHaveLength(1);
    expect(stored[0].booking?.address).toBe('99 Edited Road, Lisbon');
  });
});

describe('the gate is not widened', () => {
  it('presentational edits alone never keep a booking back and produce no diff', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(FLIGHT_PAID).bookings, 'tester');
    await repo.saveItem({
      ...first.items[0],
      visibility: 'shared',
      sortOrder: 42,
      conditions: null,
    });
    const changed = parseTier1(FLIGHT_NEW_DATE).bookings;
    const second = await applyParsedBookings(repo, TRIP, changed, 'tester');
    // The standing behavior stands: an unedited (in every field apply
    // wrote) same reference booking on a new date imports as a
    // separate instance.
    expect(second.skippedChanged).toHaveLength(0);
    expect(second.items).toHaveLength(1);
    const { items, dateByDayId } = await diffContext(repo);
    expect(keptBackItemFor(changed[0], items, dateByDayId)).toBeNull();
    expect(keptBackDiffs(changed, items, dateByDayId)).toEqual([]);
  });

  it('reimportDifferenceLines on an identical reading is empty', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(FLIGHT_PAID).bookings, 'tester');
    const { items, dateByDayId } = await diffContext(repo);
    const same = parseTier1(FLIGHT_PAID).bookings;
    expect(reimportDifferenceLines(same[0], items[0], dateByDayId)).toEqual([]);
    expect(first.items[0].id).toBe(items[0].id);
  });
});

describe('the review flags path carries the same lines', () => {
  it('the already-on-trip-changed flag details are the diff lines plus retention', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(FLIGHT_PAID).bookings, 'tester');
    await repo.saveItem({ ...first.items[0], title: 'My edited flight' });
    const { items, dateByDayId } = await diffContext(repo);
    const flags = reviewFlagsFor(parseTier1(FLIGHT_CHANGED).bookings, FLIGHT_CHANGED, {
      existingItems: items,
      dateByDayId,
    });
    const changed = flags.filter((f) => f.kind === 'already-on-trip-changed');
    expect(changed).toHaveLength(1);
    expect(changed[0].details).toEqual([
      'Date: Fri, Jun 11 to Sat, Jun 12',
      'Departure time: 10:35 AM to 11:40 AM',
      'Arrival: Fri, Jun 11, 1:05 PM to Sat, Jun 12, 2:25 PM',
      'Cost: 240.00 USD to 265.00 USD',
      REIMPORT_RETENTION_LINE,
    ]);
  });

  it('an unedited same reference booking on a new date gets no changed flag and no details', async () => {
    const repo = await setup();
    await applyParsedBookings(repo, TRIP, parseTier1(FLIGHT_PAID).bookings, 'tester');
    const { items, dateByDayId } = await diffContext(repo);
    const flags = reviewFlagsFor(parseTier1(FLIGHT_NEW_DATE).bookings, FLIGHT_NEW_DATE, {
      existingItems: items,
      dateByDayId,
    });
    expect(flags.map((f) => f.kind)).not.toContain('already-on-trip-changed');
  });
});

describe('labels', () => {
  it('names a flight by number and route and a stay by property', () => {
    expect(reimportBookingLabel(parseTier1(FLIGHT_PAID).bookings[0])).toBe(
      'ZZ100 Lisbon to London Heathrow',
    );
    expect(reimportBookingLabel(parseTier1(STAY).bookings[0])).toBe('Probe House Lisbon');
  });
});

// Code pass round 2 slice 3, claim 8: the kept back notice must name
// the item apply's own changed target selection names. Two halves:
// the resolver excludes identity matching copies, and the resolution
// runs against the pre apply item set, not a post apply re read.
describe('target parity with apply', () => {
  it('a kept back segment names the pre-existing copy, not a sibling applied from the same paste', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(FLIGHT_PAID).bookings, 'tester');
    const original = first.items[0];
    // The set the paste will be judged against, captured before it
    // runs: the notice is resolved against this set.
    const before = await diffContext(repo);
    // One paste, two readings under the original's reference and
    // flight number: a later instance of the same flight, which
    // applies as its own booking, and the changed reading, which is
    // kept back against the original (its cost and arrival no longer
    // match what apply wrote there).
    const sibling = parseTier1(FLIGHT_LATER_DATE).bookings;
    const changed = parseTier1(FLIGHT_CHANGED).bookings;
    const second = await applyParsedBookings(repo, TRIP, [...sibling, ...changed], 'tester');
    expect(second.items).toHaveLength(1);
    expect(second.skippedChanged).toHaveLength(1);
    // The sibling really is on the trip now: the post apply set a
    // re read would feed contains it, and it diverges from the kept
    // back reading by construction (a different date and arrival).
    const after = await diffContext(repo);
    expect(after.items).toHaveLength(2);
    expect(after.items.map((i) => i.id)).toContain(second.items[0].id);
    const diffs = keptBackDiffs(second.skippedChanged, before.items, before.dateByDayId);
    expect(diffs).toHaveLength(1);
    expect(diffs[0].itemId).toBe(original.id);
    expect(diffs[0].lines).toEqual([
      'Date: Fri, Jun 11 to Sat, Jun 12',
      'Departure time: 10:35 AM to 11:40 AM',
      'Arrival: Fri, Jun 11, 1:05 PM to Sat, Jun 12, 2:25 PM',
      'Cost: 240.00 USD to 265.00 USD',
      REIMPORT_RETENTION_LINE,
    ]);
  });

  it('an identity matching diverged copy is never the target: the non identity matching copy is named', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(FLIGHT_PAID).bookings, 'tester');
    const identityCopy = first.items[0];
    const second = await applyParsedBookings(
      repo,
      TRIP,
      parseTier1(FLIGHT_LATER_DATE).bookings,
      'tester',
    );
    expect(second.items).toHaveLength(1);
    const changedCopy = second.items[0];
    const { dateByDayId } = await diffContext(repo);
    // A fresh reading that identity matches the first copy (same
    // flight, route, and date) but diverges from both copies on
    // cost, a field identity does not read. Apply's target selection
    // skips the identity matching copy (it is the reading's
    // duplicate, never its changed target) and names the later copy;
    // the kept back resolver must agree, in either listing order.
    const reading = parseTier1(FLIGHT_PAID.replace('USD 240.00', 'USD 265.00')).bookings[0];
    expect(keptBackItemFor(reading, [identityCopy, changedCopy], dateByDayId)?.id).toBe(
      changedCopy.id,
    );
    expect(keptBackItemFor(reading, [changedCopy, identityCopy], dateByDayId)?.id).toBe(
      changedCopy.id,
    );
    const diffs = keptBackDiffs([reading], [identityCopy, changedCopy], dateByDayId);
    expect(diffs).toHaveLength(1);
    expect(diffs[0].itemId).toBe(changedCopy.id);
  });
});

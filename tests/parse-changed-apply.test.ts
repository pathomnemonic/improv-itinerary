import { describe, expect, it } from 'vitest';
import { parseTier1, type ParsedFlight } from '../src/parse/tier1';
import {
  applyChangedConfirmation,
  applyParsedBookings,
  findChangedReimportItem,
} from '../src/parse/apply';
import { planReplanForChangedConfirmation } from '../src/services/apply-changed';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import type { Item, Trip } from '../src/core/types';

// All samples fictional. The changed confirmation apply path: a
// changed reimport is still kept back by default, and only the
// traveler's explicit apply from the review updates the stored
// booking in place, hand edits protected, with a replan offered when
// the booking moved later on the same day.

const TRIP: Trip = {
  id: 'trip_changed_apply',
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

// The changed confirmation with no total printed.
const FLIGHT_CHANGED_NO_TOTAL = FLIGHT_CHANGED.replace('Total paid: USD 265.00\n', '').replace(
  'Total paid: USD 265.00',
  '',
);

// The changed confirmation carrying a cancellation deadline.
const FLIGHT_CHANGED_DEADLINE = FLIGHT_CHANGED + '\nFree cancellation until Jun 5, 2027';

// The paid flight with only its date changed: nothing apply wrote
// diverges, so an unedited copy is a separate instance, not a change.
const FLIGHT_NEW_DATE = FLIGHT_PAID.replace('Friday 11 June 2027', 'Saturday 12 June 2027');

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

const STAY_CHANGED = STAY.replace('Jun 11, 2027', 'Jun 12, 2027')
  .replace('Jun 14, 2027', 'Jun 15, 2027')
  .replace('USD 300.00', 'USD 320.00');

async function setup() {
  const store = new MemoryStore();
  await store.init();
  return new Repo(store);
}

async function context(repo: Repo) {
  const items = await repo.listTripItems(TRIP.id);
  const days = await repo.listDays(TRIP.id);
  return { items, days, dateByDayId: new Map(days.map((d) => [d.id, d.date])) };
}

function flightOf(text: string): ParsedFlight {
  const found = parseTier1(text).bookings.filter((b): b is ParsedFlight => b.kind === 'flight');
  expect(found).toHaveLength(1);
  return found[0];
}

describe('applyChangedConfirmation: the in place update', () => {
  it('(a) a hand edited flight is kept back by default, then applied in place with edits preserved', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(FLIGHT_PAID).bookings, 'tester');
    const stored = first.items[0];
    await repo.saveItem({
      ...stored,
      notes: 'Window seat if I can',
      status: 'done',
      sortOrder: 42,
      visibility: 'shared',
    });

    const changed = flightOf(FLIGHT_CHANGED);
    // The default does not change: the changed reimport is kept back.
    const second = await applyParsedBookings(repo, TRIP, [changed], 'tester');
    expect(second.skippedChanged).toEqual([changed]);
    expect(second.items).toHaveLength(0);
    expect((await repo.listTripItems(TRIP.id))).toHaveLength(1);

    const { items, dateByDayId } = await context(repo);
    expect(findChangedReimportItem(changed, items, dateByDayId)?.id).toBe(stored.id);

    const result = await applyChangedConfirmation(repo, TRIP, changed, 'tester');
    expect(result).not.toBeNull();
    const item = result!.item;
    // In place: same id, new times and details from the reading.
    expect(item.id).toBe(stored.id);
    expect(item.startMin).toBe(11 * 60 + 40);
    expect(item.endMin).toBe(14 * 60 + 25);
    expect(item.title).toBe(stored.title);
    expect(item.costAmount).toBe(265);
    expect(item.costCurrency).toBe('USD');
    // Hand edit protection: the traveler's own fields survive.
    expect(item.notes).toBe('Window seat if I can');
    expect(item.status).toBe('done');
    expect(item.sortOrder).toBe(42);
    expect(item.visibility).toBe('shared');
    expect(item.createdBy).toBe(stored.createdBy);
    expect(item.createdAtISO).toBe(stored.createdAtISO);
    // The snapshot is the stored copy as it was.
    expect(result!.previous.id).toBe(stored.id);
    expect(result!.previous.startMin).toBe(10 * 60 + 35);
    expect(result!.previous.notes).toBe('Window seat if I can');
    expect(result!.previousDayId).toBe(stored.dayId);
    // Still exactly one item on the trip, and it is the updated one.
    const all = await repo.listTripItems(TRIP.id);
    expect(all).toHaveLength(1);
    expect(all[0].startMin).toBe(11 * 60 + 40);
  });

  it('a hand edited stay is applied in place: new dates, notes kept', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(STAY).bookings, 'tester');
    const stored = first.items[0];
    await repo.saveItem({
      ...stored,
      notes: 'Ask for a quiet room',
      booking: { ...stored.booking!, address: '99 Edited Road, Lisbon' },
    });
    const changed = parseTier1(STAY_CHANGED).bookings[0];
    const second = await applyParsedBookings(repo, TRIP, [changed], 'tester');
    expect(second.skippedChanged).toHaveLength(1);
    const result = await applyChangedConfirmation(repo, TRIP, changed, 'tester');
    expect(result).not.toBeNull();
    expect(result!.item.id).toBe(stored.id);
    expect(result!.item.booking?.checkInDate).toBe('2027-06-12');
    expect(result!.item.booking?.checkOutDate).toBe('2027-06-15');
    expect(result!.item.booking?.address).toBe('12 Palm Street, Lisbon');
    expect(result!.item.notes).toBe('Ask for a quiet room');
    expect(result!.item.costAmount).toBe(320);
    expect(result!.dayChanged).toBe(true);
  });

  it('a stay with hand set clock times keeps them through a changed apply', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(STAY).bookings, 'tester');
    const stored = first.items[0];
    // Apply writes no clock times for a stay, so these can only be
    // the traveler's own: check in at 3 PM, check out at 11 AM.
    // Clock times alone are the divergence that earns the keep back.
    await repo.saveItem({ ...stored, notes: 'Late arrival, keep the key', startMin: 15 * 60, endMin: 11 * 60 });
    const changed = parseTier1(STAY_CHANGED).bookings[0];
    const second = await applyParsedBookings(repo, TRIP, [changed], 'tester');
    expect(second.skippedChanged).toHaveLength(1);
    const result = await applyChangedConfirmation(repo, TRIP, changed, 'tester');
    expect(result).not.toBeNull();
    const item = result!.item;
    expect(item.id).toBe(stored.id);
    // The new reading lands: new dates, new cost.
    expect(item.booking?.checkInDate).toBe('2027-06-12');
    expect(item.booking?.checkOutDate).toBe('2027-06-15');
    expect(item.costAmount).toBe(320);
    // The hand set clock times and the traveler's notes survive.
    expect(item.startMin).toBe(15 * 60);
    expect(item.endMin).toBe(11 * 60);
    expect(item.notes).toBe('Late arrival, keep the key');
    // And the saved copy carries them too.
    const all = await repo.listTripItems(TRIP.id);
    expect(all).toHaveLength(1);
    expect(all[0].startMin).toBe(15 * 60);
    expect(all[0].endMin).toBe(11 * 60);
  });

  it('a stay with only a hand set start time keeps it, end stays unset', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(STAY).bookings, 'tester');
    const stored = first.items[0];
    await repo.saveItem({ ...stored, startMin: 14 * 60 + 30 });
    const changed = parseTier1(STAY_CHANGED).bookings[0];
    const second = await applyParsedBookings(repo, TRIP, [changed], 'tester');
    expect(second.skippedChanged).toHaveLength(1);
    const result = await applyChangedConfirmation(repo, TRIP, changed, 'tester');
    expect(result).not.toBeNull();
    expect(result!.item.startMin).toBe(14 * 60 + 30);
    expect(result!.item.endMin).toBeNull();
  });

  it('a stay without hand set times is unchanged: clock times stay null', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(STAY).bookings, 'tester');
    const stored = first.items[0];
    // Diverged by the address edit only; no clock times were set.
    await repo.saveItem({
      ...stored,
      booking: { ...stored.booking!, address: '99 Edited Road, Lisbon' },
    });
    const changed = parseTier1(STAY_CHANGED).bookings[0];
    const second = await applyParsedBookings(repo, TRIP, [changed], 'tester');
    expect(second.skippedChanged).toHaveLength(1);
    const result = await applyChangedConfirmation(repo, TRIP, changed, 'tester');
    expect(result).not.toBeNull();
    expect(result!.item.startMin).toBeNull();
    expect(result!.item.endMin).toBeNull();
    expect(result!.item.booking?.checkInDate).toBe('2027-06-12');
  });

  it('returns null when there is no changed reimport target', async () => {
    const repo = await setup();
    const changed = flightOf(FLIGHT_CHANGED);
    expect(await applyChangedConfirmation(repo, TRIP, changed, 'tester')).toBeNull();
    expect(await repo.listTripItems(TRIP.id)).toHaveLength(0);
  });
});

describe('findChangedReimportItem agrees with applyParsedBookings', () => {
  // The pin: findChangedReimportItem is non null exactly when
  // applyParsedBookings keeps the booking back as skippedChanged,
  // across the duplicate / changed / separate instance cases.
  async function agreement(
    seed: (repo: Repo) => Promise<void>,
    bookingText: string,
  ): Promise<{ found: Item | null; skippedChanged: number; skippedDuplicates: number; applied: number }> {
    const repo = await setup();
    await seed(repo);
    const booking = parseTier1(bookingText).bookings[0];
    const { items, dateByDayId } = await context(repo);
    const found = findChangedReimportItem(booking, items, dateByDayId);
    const applied = await applyParsedBookings(repo, TRIP, [booking], 'tester');
    return {
      found,
      skippedChanged: applied.skippedChanged.length,
      skippedDuplicates: applied.skippedDuplicates.length,
      applied: applied.items.length,
    };
  }

  const seedFlight = async (repo: Repo) => {
    await applyParsedBookings(repo, TRIP, parseTier1(FLIGHT_PAID).bookings, 'tester');
  };
  const seedEditedFlight = async (repo: Repo) => {
    const first = await applyParsedBookings(repo, TRIP, parseTier1(FLIGHT_PAID).bookings, 'tester');
    await repo.saveItem({ ...first.items[0], notes: 'My own note' });
  };

  it('(b) an identical reimport is a duplicate, never a change', async () => {
    const r = await agreement(seedFlight, FLIGHT_PAID);
    expect(r.found).toBeNull();
    expect(r.skippedDuplicates).toBe(1);
    expect(r.skippedChanged).toBe(0);
  });

  it('a hand edited copy reimported identically is still a duplicate (duplicate check first)', async () => {
    const r = await agreement(seedEditedFlight, FLIGHT_PAID);
    expect(r.found).toBeNull();
    expect(r.skippedDuplicates).toBe(1);
    expect(r.skippedChanged).toBe(0);
  });

  it('a hand edited copy with a changed confirmation is the changed case', async () => {
    const r = await agreement(seedEditedFlight, FLIGHT_CHANGED);
    expect(r.found).not.toBeNull();
    expect(r.skippedChanged).toBe(1);
    expect(r.skippedDuplicates).toBe(0);
  });

  it('(c) an unedited copy reimported on a new date is a separate instance, not a change', async () => {
    const r = await agreement(seedFlight, FLIGHT_NEW_DATE);
    expect(r.found).toBeNull();
    expect(r.skippedChanged).toBe(0);
    expect(r.skippedDuplicates).toBe(0);
    expect(r.applied).toBe(1);
  });

  it('a dropped stored copy is no target: the changed reading applies fresh', async () => {
    const r = await agreement(async (repo) => {
      const first = await applyParsedBookings(repo, TRIP, parseTier1(FLIGHT_PAID).bookings, 'tester');
      await repo.saveItem({ ...first.items[0], notes: 'My own note', status: 'dropped' });
    }, FLIGHT_CHANGED);
    expect(r.found).toBeNull();
    expect(r.skippedChanged).toBe(0);
    expect(r.applied).toBe(1);
  });
});

describe('day changes and the replan delta', () => {
  it('(d) a flight moved to a different date lands on the new day, with no replan delta', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(FLIGHT_PAID).bookings, 'tester');
    await repo.saveItem({ ...first.items[0], notes: 'My own note' });
    const changed = flightOf(FLIGHT_CHANGED);
    const result = await applyChangedConfirmation(repo, TRIP, changed, 'tester');
    expect(result).not.toBeNull();
    expect(result!.dayChanged).toBe(true);
    expect(result!.replanDeltaMin).toBeNull();
    expect(result!.previousDayId).toBe(first.items[0].dayId);
    const { days } = await context(repo);
    const newDay = days.find((d) => d.id === result!.item.dayId);
    expect(newDay?.date).toBe('2027-06-12');
    expect(await planReplanForChangedConfirmation(repo, TRIP, result!)).toBeNull();
  });

  // A same day change that also breaks the booking identity (here
  // the arrival airport changed), so it is a changed reimport rather
  // than a duplicate, with a later departure.
  function sameDayLater(original: ParsedFlight): ParsedFlight {
    return {
      ...original,
      toCode: 'OPO',
      toCity: 'Porto',
      departMin: original.departMin + 65,
      arriveMin: original.arriveMin + 65,
      departureUtc: '2027-06-11T10:40:00.000Z',
      arrivalUtc: '2027-06-11T13:30:00.000Z',
    };
  }

  async function seedSameDay(repo: Repo, shift: (f: ParsedFlight) => ParsedFlight) {
    const first = await applyParsedBookings(repo, TRIP, parseTier1(FLIGHT_PAID).bookings, 'tester');
    const stored = first.items[0];
    await repo.saveItem({ ...stored, notes: 'My own note' });
    const anchor: Item = {
      id: 'item_museum',
      tripId: TRIP.id,
      dayId: stored.dayId,
      kind: 'anchor',
      title: 'Museum',
      notes: '',
      startMin: 16 * 60,
      endMin: 17 * 60,
      durationMin: null,
      leaveByBufferMin: null,
      conditions: null,
      booking: null,
      branchId: null,
      branchOptionId: null,
      status: 'planned',
      sortOrder: 20,
      costAmount: null,
      costCurrency: null,
      createdBy: 'tester',
      visibility: 'private',
      createdAtISO: '2027-01-01T00:00:00.000Z',
    };
    await repo.saveItem(anchor);
    const changed = shift(flightOf(FLIGHT_PAID));
    const kept = await applyParsedBookings(repo, TRIP, [changed], 'tester');
    expect(kept.skippedChanged).toHaveLength(1);
    return { stored, changed };
  }

  it('(e) a same day later departure yields the exact delta and a delay plan that never moves the booking', async () => {
    const repo = await setup();
    const { stored, changed } = await seedSameDay(repo, sameDayLater);
    const result = await applyChangedConfirmation(repo, TRIP, changed, 'tester');
    expect(result).not.toBeNull();
    expect(result!.dayChanged).toBe(false);
    expect(result!.replanDeltaMin).toBe(65);
    expect(result!.item.startMin).toBe(10 * 60 + 35 + 65);

    const plan = await planReplanForChangedConfirmation(repo, TRIP, result!);
    expect(plan).not.toBeNull();
    expect(plan!.kind).toBe('delay');
    expect(plan!.targetItemId).toBe(stored.id);
    const plannedFlight = plan!.result.items.find((i) => i.id === stored.id);
    expect(plannedFlight?.startMin).toBe(result!.item.startMin);
    const shift = plan!.result.shifts.find((s) => s.itemId === 'item_museum');
    expect(shift).toBeDefined();
    expect(shift!.fromStartMin).toBe(16 * 60);
    expect(shift!.toStartMin).toBe(16 * 60 + 65);
    expect(plan!.result.shifts.some((s) => s.itemId === stored.id)).toBe(false);
  });

  it('(e) a same day earlier departure yields a negative delta and no replan', async () => {
    const repo = await setup();
    const { changed } = await seedSameDay(repo, (original) => ({
      ...original,
      toCode: 'OPO',
      toCity: 'Porto',
      departMin: original.departMin - 65,
      arriveMin: original.arriveMin - 65,
      departureUtc: '2027-06-11T08:30:00.000Z',
      arrivalUtc: '2027-06-11T11:00:00.000Z',
    }));
    const result = await applyChangedConfirmation(repo, TRIP, changed, 'tester');
    expect(result).not.toBeNull();
    expect(result!.dayChanged).toBe(false);
    expect(result!.replanDeltaMin).toBe(-65);
    expect(await planReplanForChangedConfirmation(repo, TRIP, result!)).toBeNull();
  });
});

describe('cost, events, and checks', () => {
  it('(f) a reforward that omits the total keeps the stored cost; one that states it replaces it', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(FLIGHT_PAID).bookings, 'tester');
    await repo.saveItem({ ...first.items[0], notes: 'My own note' });
    const noTotal = flightOf(FLIGHT_CHANGED_NO_TOTAL);
    expect(noTotal.totalPaidAmount).toBeUndefined();
    const result = await applyChangedConfirmation(repo, TRIP, noTotal, 'tester');
    expect(result).not.toBeNull();
    expect(result!.item.costAmount).toBe(240);
    expect(result!.item.costCurrency).toBe('USD');
    // The with total case is pinned in (a): 240 USD became 265 USD.
  });

  it('(g) the change is logged as a moved event naming the differences', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(FLIGHT_PAID).bookings, 'tester');
    await repo.saveItem({ ...first.items[0], notes: 'My own note' });
    const result = await applyChangedConfirmation(repo, TRIP, flightOf(FLIGHT_CHANGED), 'tester');
    expect(result).not.toBeNull();
    const events = await repo.listEvents(TRIP.id);
    const moved = events.filter((e) => e.type === 'moved' && e.itemId === result!.item.id);
    expect(moved).toHaveLength(1);
    expect(moved[0].detail).toContain('Confirmation changed:');
    expect(moved[0].detail).toContain('Departure time: 10:35 AM to 11:40 AM');
  });

  it('(h) a changed cancellation deadline produces its check once, and reapplying does not duplicate it', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(FLIGHT_PAID).bookings, 'tester');
    await repo.saveItem({ ...first.items[0], notes: 'My own note' });
    const changed = flightOf(FLIGHT_CHANGED_DEADLINE);
    expect(changed.cancellationDeadlineISO).toBe('2027-06-05');
    const result = await applyChangedConfirmation(repo, TRIP, changed, 'tester');
    expect(result).not.toBeNull();
    const checks = await repo.listChecks(TRIP.id);
    const deadlineChecks = checks.filter((c) => c.title.startsWith('Cancellation deadline:'));
    expect(deadlineChecks).toHaveLength(1);
    expect(deadlineChecks[0].deadline).toBe('2027-06-05');
    expect(deadlineChecks[0].itemId).toBe(result!.item.id);
    // Reapplying the same reading finds no changed target anymore
    // (the stored copy now matches it), and no second check appears.
    const again = await applyChangedConfirmation(repo, TRIP, changed, 'tester');
    expect(again).toBeNull();
    const after = await repo.listChecks(TRIP.id);
    expect(after.filter((c) => c.title.startsWith('Cancellation deadline:'))).toHaveLength(1);
  });

  it('a missing terminal on the new reading raises its check once, against the same item', async () => {
    const noTerminal = FLIGHT_PAID.replace(', Terminal 3', '');
    const changedNoTerminal = FLIGHT_CHANGED.replace(', Terminal 3', '');
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(noTerminal).bookings, 'tester');
    // The fresh apply already raised the terminal check for this item.
    const before = await repo.listChecks(TRIP.id);
    expect(before.filter((c) => c.title.startsWith('Confirm the departure terminal'))).toHaveLength(1);
    await repo.saveItem({ ...first.items[0], notes: 'My own note' });
    const result = await applyChangedConfirmation(repo, TRIP, flightOf(changedNoTerminal), 'tester');
    expect(result).not.toBeNull();
    const after = await repo.listChecks(TRIP.id);
    const terminalChecks = after.filter((c) =>
      c.title.startsWith('Confirm the departure terminal'),
    );
    expect(terminalChecks).toHaveLength(1);
    expect(terminalChecks[0].itemId).toBe(first.items[0].id);
  });
});

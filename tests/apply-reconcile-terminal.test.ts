import { describe, expect, it } from 'vitest';
import { parseTier1 } from '../src/parse/tier1';
import { applyParsedBookings } from '../src/parse/apply';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import type { Check, Trip } from '../src/core/types';

// Code pass round 2 slice 3, R6: reconcileBookingChecks judged the
// terminal question from the new reading alone. A flight whose
// original reading named a terminal stands on the trip with that
// terminal in its stored details and no check ever minted; a later
// reforward of the same confirmation that drops the terminal was
// duplicate skipped into reconciliation, which then raised a
// "Confirm the departure terminal" check asking the traveler to
// confirm a fact the trip already holds. The fix consults the
// stored item's booking.terminal alongside the new reading's.
// Every fixture below is fictional.

const TRIP: Trip = {
  id: 'trip_reconcile_terminal',
  title: 'Fictional reconcile terminal trip',
  startDate: '2027-05-15',
  endDate: '2027-05-16',
  destinations: ['Lisbon'],
  createdBy: 'tester',
  createdAtISO: '2027-01-01T00:00:00.000Z',
};

// The same flight twice over: the first reading names Terminal 2,
// the reforward drops it. Same reference, flight number, and times,
// so the second reading identity matches the stored item and lands
// on the duplicate path.
const FLIGHT_WITH_TERMINAL = [
  'ZZ Airways booking confirmation',
  'Booking reference: TESTF9',
  'Passenger: Alex Rivera',
  'ZZ200 Porto (OPO) to Lisbon (LIS)',
  'Sat, May 15, 2027 8:00 AM - 9:40 AM, Terminal 2',
].join('\n');

const FLIGHT_NO_TERMINAL = FLIGHT_WITH_TERMINAL.replace(', Terminal 2', '');

// A Repo whose check writes fail on the chosen 1 based call numbers,
// simulating the storage failure that strands a saved item without
// its checks (the slice 19a shape), so the retry reaches the checks
// only through reconciliation.
class FlakyRepo extends Repo {
  saveCheckCalls = 0;
  failSaveCheckOnCalls = new Set<number>();

  override async saveCheck(check: Check): Promise<void> {
    this.saveCheckCalls += 1;
    if (this.failSaveCheckOnCalls.has(this.saveCheckCalls)) {
      throw new Error('simulated storage failure on check write');
    }
    return super.saveCheck(check);
  }
}

async function newRepo(): Promise<Repo> {
  const store = new MemoryStore();
  await store.init();
  return new Repo(store);
}

async function newFlakyRepo(): Promise<FlakyRepo> {
  const store = new MemoryStore();
  await store.init();
  return new FlakyRepo(store);
}

function terminalChecks(checks: Check[]): Check[] {
  return checks.filter((c) => c.title.startsWith('Confirm the departure terminal'));
}

describe('reconcile judges the terminal question against the stored item (round 2 slice 3, R6)', () => {
  it('mints no terminal check when the stored item names a terminal the reforward dropped', async () => {
    const repo = await newRepo();
    const withTerminal = parseTier1(FLIGHT_WITH_TERMINAL).bookings;
    const noTerminal = parseTier1(FLIGHT_NO_TERMINAL).bookings;
    expect(withTerminal).toHaveLength(1);
    expect(noTerminal).toHaveLength(1);
    if (withTerminal[0].kind === 'flight') expect(withTerminal[0].terminal).toBeTruthy();
    if (noTerminal[0].kind === 'flight') expect(noTerminal[0].terminal).toBeFalsy();

    // The original apply: the confirmation named a terminal, so the
    // item stands with the terminal stored and no check raised.
    const first = await applyParsedBookings(repo, TRIP, withTerminal, 'tester');
    expect(first.items).toHaveLength(1);
    expect(first.checks).toHaveLength(0);
    const stored = await repo.listTripItems(TRIP.id);
    expect(stored).toHaveLength(1);
    expect(stored[0].booking?.terminal).toBeTruthy();
    expect(await repo.listChecks(TRIP.id)).toHaveLength(0);

    // The terminal-less reforward is a duplicate skip, and its
    // reconciliation must not ask the traveler to confirm a
    // terminal the trip already holds.
    const retry = await applyParsedBookings(repo, TRIP, noTerminal, 'tester');
    expect(retry.items).toHaveLength(0);
    expect(retry.skippedDuplicates).toHaveLength(1);
    expect(retry.checks).toHaveLength(0);
    expect(terminalChecks(await repo.listChecks(TRIP.id))).toHaveLength(0);
    expect(await repo.listChecks(TRIP.id)).toHaveLength(0);
  });

  it('still mints the terminal check on reconciliation when no terminal is stored anywhere', async () => {
    const repo = await newFlakyRepo();
    const bookings = parseTier1(FLIGHT_NO_TERMINAL).bookings;
    expect(bookings).toHaveLength(1);
    if (bookings[0].kind === 'flight') expect(bookings[0].terminal).toBeFalsy();

    // The first check write fails after the item is saved, stranding
    // a terminal-less item with no checks.
    repo.failSaveCheckOnCalls.add(1);
    await expect(applyParsedBookings(repo, TRIP, bookings, 'tester')).rejects.toThrow(
      'simulated storage failure',
    );
    const stranded = await repo.listTripItems(TRIP.id);
    expect(stranded).toHaveLength(1);
    expect(stranded[0].booking?.terminal).toBeFalsy();
    expect(await repo.listChecks(TRIP.id)).toHaveLength(0);

    // The retry reconciles: neither the stored item nor the reading
    // names a terminal, so the check is minted, linked to the
    // stored item.
    const retry = await applyParsedBookings(repo, TRIP, bookings, 'tester');
    expect(retry.items).toHaveLength(0);
    expect(retry.skippedDuplicates).toHaveLength(1);
    expect(retry.checks).toHaveLength(1);
    expect(terminalChecks(retry.checks)).toHaveLength(1);
    expect(retry.checks[0].itemId).toBe(stranded[0].id);
    expect(terminalChecks(await repo.listChecks(TRIP.id))).toHaveLength(1);

    // A third import adds nothing.
    const third = await applyParsedBookings(repo, TRIP, bookings, 'tester');
    expect(third.checks).toHaveLength(0);
    expect(await repo.listChecks(TRIP.id)).toHaveLength(1);
  });
});

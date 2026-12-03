import { describe, expect, it } from 'vitest';
import { parseTier1 } from '../src/parse/tier1';
import { applyParsedBookings } from '../src/parse/apply';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import type { Check, ItemEvent, Trip } from '../src/core/types';

// Slice 19a, GPT A9: applyParsedBookings saves the item before its
// checks, so a storage failure after the save left the item standing
// with its checks missing, and every retry identity matched the
// saved item and skipped it as a duplicate before any check logic
// ran: the missing checks were never reconciled. The fix reconciles
// the booking's checks against the stored item on the duplicate
// path, driven by what is actually stored. These tests pin the
// partial failure then retry path with a repo whose writes fail on
// chosen calls. Every fixture below is fictional.

const TRIP: Trip = {
  id: 'trip_apply_atomicity',
  title: 'Fictional apply atomicity trip',
  startDate: '2027-05-15',
  endDate: '2027-05-16',
  destinations: ['Lisbon'],
  createdBy: 'tester',
  createdAtISO: '2027-01-01T00:00:00.000Z',
};

// A flight that named no terminal and printed a cancellation
// deadline: its apply raises both checks (terminal, cancellation).
const FLIGHT_NO_TERMINAL = [
  'ZZ Airways booking confirmation',
  'Booking reference: TESTF9',
  'Passenger: Alex Rivera',
  'ZZ200 Porto (OPO) to Lisbon (LIS)',
  'Sat, May 15, 2027 8:00 AM - 9:40 AM',
  'Free cancellation until May 10, 2027',
].join('\n');

const STAY_DEADLINE = [
  'Harbor Lights Hotel',
  'Check-in: Fri, Mar 12, 2027',
  'Check-out: Sun, Mar 14, 2027',
  '2 nights',
  'Double Room, Sea View',
  'Free cancellation before Mar 9, 2027',
].join('\n');

// A Repo whose check writes fail on the chosen 1 based call numbers,
// and whose event writes fail a chosen number of times, simulating
// the storage failure that strands a saved item without its checks.
class FlakyRepo extends Repo {
  saveCheckCalls = 0;
  failSaveCheckOnCalls = new Set<number>();
  failLogEventTimes = 0;

  override async saveCheck(check: Check): Promise<void> {
    this.saveCheckCalls += 1;
    if (this.failSaveCheckOnCalls.has(this.saveCheckCalls)) {
      throw new Error('simulated storage failure on check write');
    }
    return super.saveCheck(check);
  }

  override async logEvent(
    tripId: string,
    itemId: string,
    type: ItemEvent['type'],
    detail: string,
  ): Promise<void> {
    if (this.failLogEventTimes > 0) {
      this.failLogEventTimes -= 1;
      throw new Error('simulated storage failure on event write');
    }
    return super.logEvent(tripId, itemId, type, detail);
  }
}

async function newFlakyRepo(): Promise<FlakyRepo> {
  const store = new MemoryStore();
  await store.init();
  return new FlakyRepo(store);
}

function terminalChecks(checks: Check[]): Check[] {
  return checks.filter((c) => c.title.startsWith('Confirm the departure terminal'));
}

function cancelChecks(checks: Check[]): Check[] {
  return checks.filter((c) => c.title.startsWith('Cancellation deadline:'));
}

describe('apply check creation recovers after a partial failure (slice 19a A9)', () => {
  it('completes both checks on the retry when the first check write failed', async () => {
    const repo = await newFlakyRepo();
    const bookings = parseTier1(FLIGHT_NO_TERMINAL).bookings;
    expect(bookings).toHaveLength(1);
    expect(bookings[0].kind).toBe('flight');
    if (bookings[0].kind === 'flight') expect(bookings[0].terminal).toBeFalsy();

    // The terminal check is the first check write of the apply; it
    // fails after the item (and its event) are already saved.
    repo.failSaveCheckOnCalls.add(1);
    await expect(applyParsedBookings(repo, TRIP, bookings, 'tester')).rejects.toThrow(
      'simulated storage failure',
    );
    const stranded = await repo.listTripItems(TRIP.id);
    expect(stranded).toHaveLength(1);
    expect(await repo.listChecks(TRIP.id)).toHaveLength(0);

    // The retry identity matches the saved item, so it is a
    // duplicate skip for the item, but it must complete the checks
    // the failure left behind, linked to the stored item.
    const retry = await applyParsedBookings(repo, TRIP, bookings, 'tester');
    expect(retry.items).toHaveLength(0);
    expect(retry.skippedDuplicates).toHaveLength(1);
    expect(retry.checks).toHaveLength(2);
    expect(terminalChecks(retry.checks)).toHaveLength(1);
    expect(cancelChecks(retry.checks)).toHaveLength(1);
    for (const check of retry.checks) {
      expect(check.itemId).toBe(stranded[0].id);
      expect(check.dayId).toBe(stranded[0].dayId);
    }
    expect(await repo.listChecks(TRIP.id)).toHaveLength(2);

    // A third import creates nothing: reconciliation is driven by
    // what is stored, and both checks are already there.
    const third = await applyParsedBookings(repo, TRIP, bookings, 'tester');
    expect(third.items).toHaveLength(0);
    expect(third.checks).toHaveLength(0);
    expect(await repo.listChecks(TRIP.id)).toHaveLength(2);
  });

  it('creates only the missing check when the failure hit the second check write', async () => {
    const repo = await newFlakyRepo();
    const bookings = parseTier1(FLIGHT_NO_TERMINAL).bookings;

    // The terminal check (first write) lands; the cancellation
    // check (second write) fails.
    repo.failSaveCheckOnCalls.add(2);
    await expect(applyParsedBookings(repo, TRIP, bookings, 'tester')).rejects.toThrow(
      'simulated storage failure',
    );
    const partial = await repo.listChecks(TRIP.id);
    expect(terminalChecks(partial)).toHaveLength(1);
    expect(cancelChecks(partial)).toHaveLength(0);

    const retry = await applyParsedBookings(repo, TRIP, bookings, 'tester');
    expect(retry.skippedDuplicates).toHaveLength(1);
    expect(retry.checks).toHaveLength(1);
    expect(cancelChecks(retry.checks)).toHaveLength(1);
    const stored = await repo.listChecks(TRIP.id);
    expect(terminalChecks(stored)).toHaveLength(1);
    expect(cancelChecks(stored)).toHaveLength(1);
    // The surviving terminal check is the original, not a re-mint.
    expect(terminalChecks(stored)[0].id).toBe(terminalChecks(partial)[0].id);
  });

  it('completes the checks on the retry when the event write failed after the save', async () => {
    const repo = await newFlakyRepo();
    const bookings = parseTier1(FLIGHT_NO_TERMINAL).bookings;

    // logEvent runs between the item save and the check writes, so
    // its failure strands the item with no checks at all.
    repo.failLogEventTimes = 1;
    await expect(applyParsedBookings(repo, TRIP, bookings, 'tester')).rejects.toThrow(
      'simulated storage failure',
    );
    expect(await repo.listTripItems(TRIP.id)).toHaveLength(1);
    expect(await repo.listChecks(TRIP.id)).toHaveLength(0);

    const retry = await applyParsedBookings(repo, TRIP, bookings, 'tester');
    expect(retry.skippedDuplicates).toHaveLength(1);
    expect(retry.checks).toHaveLength(2);
    expect(await repo.listChecks(TRIP.id)).toHaveLength(2);
  });

  it('completes a stay cancellation check on the retry after a failed check write', async () => {
    const repo = await newFlakyRepo();
    const bookings = parseTier1(STAY_DEADLINE).bookings;
    expect(bookings).toHaveLength(1);

    repo.failSaveCheckOnCalls.add(1);
    await expect(applyParsedBookings(repo, TRIP, bookings, 'tester')).rejects.toThrow(
      'simulated storage failure',
    );
    const stranded = await repo.listTripItems(TRIP.id);
    expect(stranded).toHaveLength(1);
    expect(await repo.listChecks(TRIP.id)).toHaveLength(0);

    const retry = await applyParsedBookings(repo, TRIP, bookings, 'tester');
    expect(retry.items).toHaveLength(0);
    expect(retry.skippedDuplicates).toHaveLength(1);
    expect(retry.checks).toHaveLength(1);
    expect(retry.checks[0].title).toBe('Cancellation deadline: Harbor Lights Hotel');
    expect(retry.checks[0].deadline).toBe('2027-03-09');
    expect(retry.checks[0].itemId).toBe(stranded[0].id);

    const third = await applyParsedBookings(repo, TRIP, bookings, 'tester');
    expect(third.checks).toHaveLength(0);
    expect(cancelChecks(await repo.listChecks(TRIP.id))).toHaveLength(1);
  });

  it('reconciles within one paste when a repeated booking follows its stranded sibling', async () => {
    const repo = await newFlakyRepo();
    const bookings = parseTier1(FLIGHT_NO_TERMINAL).bookings;

    // First apply strands the item. A later paste carrying the same
    // confirmation twice reconciles on its first (duplicate) entry
    // and adds nothing for the second.
    repo.failSaveCheckOnCalls.add(1);
    await expect(applyParsedBookings(repo, TRIP, bookings, 'tester')).rejects.toThrow(
      'simulated storage failure',
    );
    const retry = await applyParsedBookings(repo, TRIP, [...bookings, ...bookings], 'tester');
    expect(retry.items).toHaveLength(0);
    expect(retry.skippedDuplicates).toHaveLength(2);
    expect(retry.checks).toHaveLength(2);
    expect(await repo.listChecks(TRIP.id)).toHaveLength(2);
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import type { Branch, Day, Item, Trip } from '../src/core/types';
import { candidatesForCity } from '../src/data/places';
import {
  addStartupManualBooking,
  completeStartup,
  ensureStartupTrip,
  syncTripSpanToBookings,
} from '../src/services/startup-flow';

// Slice 16 completion addendum fixes in services/startup-flow.ts:
// GPT 47 (concurrent ensures mint two placeholder trips), GPT 48 (a
// failed first day write is never repaired), GPT 52 (a logEvent
// failure rejects an already saved item and aborts the remaining
// picks), Claude 5.5 (syncTripSpanToBookings reads branches once per
// empty day). All data here is fictional.

const TODAY = '2027-05-01';

let store: MemoryStore;
let repo: Repo;

beforeEach(async () => {
  store = new MemoryStore();
  await store.init();
  repo = new Repo(store);
});

function trip(partial: Partial<Trip> = {}): Trip {
  return {
    id: 'trip_1',
    title: 'Lisbon trip',
    startDate: '2027-05-15',
    endDate: '2027-05-17',
    destinations: ['Lisbon'],
    createdBy: 'user_1',
    createdAtISO: '2027-05-01T00:00:00.000Z',
    ...partial,
  };
}

function day(id: string, date: string): Day {
  return { id, tripId: 'trip_1', date, title: '', note: '' };
}

function booking(id: string, dayId: string): Item {
  return {
    id,
    tripId: 'trip_1',
    dayId,
    kind: 'booking',
    title: 'Booking ' + id,
    notes: '',
    startMin: 600,
    endMin: 660,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: { subtype: 'flight', provider: '', reference: '', address: '', cutoffs: [], toCity: 'Lisbon' },
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'private',
    createdAtISO: '2027-05-01T00:00:00.000Z',
  };
}

/** A repo whose day writes fail while the flag is set: the GPT 48
 * first run, where the trip lands and its day does not. */
class FlakyDayRepo extends Repo {
  failDays = true;
  override async saveDay(d: Day): Promise<void> {
    if (this.failDays) throw new Error('day write failed');
    return super.saveDay(d);
  }
}

/** A repo whose event log always fails: the GPT 52 seam. */
class BrokenLogRepo extends Repo {
  override async logEvent(): Promise<void> {
    throw new Error('event log failed');
  }
}

/** Counts the per day branch reads Claude 5.5 flagged, and the one
 * batched read that replaces them. */
class CountingBranchRepo extends Repo {
  listBranchesCalls = 0;
  listTripBranchesCalls = 0;
  override async listBranches(dayId: string): Promise<Branch[]> {
    this.listBranchesCalls++;
    return super.listBranches(dayId);
  }
  override async listTripBranches(tripId: string): Promise<Branch[]> {
    this.listTripBranchesCalls++;
    return super.listTripBranches(tripId);
  }
}

describe('GPT 48: a trip whose first day write failed is repaired', () => {
  it('the next ensure creates the missing first day instead of returning a dayless trip', async () => {
    const flakyStore = new MemoryStore();
    await flakyStore.init();
    const flaky = new FlakyDayRepo(flakyStore);

    await expect(ensureStartupTrip(flaky, 'user_1', TODAY)).rejects.toThrow('day write failed');
    expect(await flaky.listTrips()).toHaveLength(1);
    expect(await flaky.listDays((await flaky.listTrips())[0].id)).toEqual([]);

    flaky.failDays = false;
    const repaired = await ensureStartupTrip(flaky, 'user_1', TODAY);
    const days = await flaky.listDays(repaired.id);
    expect(days).toHaveLength(1);
    expect(days[0].date).toBe(repaired.startDate);
    // And a third call changes nothing further.
    const again = await ensureStartupTrip(flaky, 'user_1', TODAY);
    expect(again.id).toBe(repaired.id);
    expect(await flaky.listDays(repaired.id)).toHaveLength(1);
  });

  it('a pre existing trip saved with no days is repaired, and completeStartup picks land again', async () => {
    await repo.saveTrip(trip());
    expect(await repo.listDays('trip_1')).toEqual([]);

    const ensured = await ensureStartupTrip(repo, 'user_1', TODAY);
    expect(ensured.id).toBe('trip_1');
    const days = await repo.listDays('trip_1');
    expect(days).toHaveLength(1);
    expect(days[0].date).toBe('2027-05-15');

    const candidates = candidatesForCity('Lisbon');
    expect(candidates.length).toBeGreaterThan(0);
    const done = await completeStartup(repo, 'trip_1', candidates.map((c) => c.id), 'user_1');
    expect(done.firstDay?.id).toBe(days[0].id);
    expect(done.benchItems.length).toBe(candidates.length);
  });

  it('a trip that already has days is returned untouched', async () => {
    await repo.saveTrip(trip());
    await repo.saveDay(day('d1', '2027-05-15'));
    await repo.saveDay(day('d2', '2027-05-16'));
    const ensured = await ensureStartupTrip(repo, 'user_1', TODAY);
    expect(ensured.id).toBe('trip_1');
    expect((await repo.listDays('trip_1')).map((d) => d.id)).toEqual(['d1', 'd2']);
  });
});

describe('GPT 47: concurrent ensures share one creation', () => {
  it('two overlapping calls on an empty repo mint one trip and one day', async () => {
    const first = ensureStartupTrip(repo, 'user_1', TODAY);
    const second = ensureStartupTrip(repo, 'user_1', TODAY);
    const [a, b] = await Promise.all([first, second]);
    expect(b.id).toBe(a.id);
    expect(await repo.listTrips()).toHaveLength(1);
    expect(await repo.listDays(a.id)).toHaveLength(1);
    // After settlement the sharing clears: a later call re reads the
    // store and returns the same trip without creating anything.
    const later = await ensureStartupTrip(repo, 'user_1', TODAY);
    expect(later.id).toBe(a.id);
    expect(await repo.listTrips()).toHaveLength(1);
  });

  it('a failed ensure does not poison the next call', async () => {
    const flakyStore = new MemoryStore();
    await flakyStore.init();
    const flaky = new FlakyDayRepo(flakyStore);
    const first = ensureStartupTrip(flaky, 'user_1', TODAY);
    const second = ensureStartupTrip(flaky, 'user_1', TODAY);
    await expect(first).rejects.toThrow('day write failed');
    await expect(second).rejects.toThrow('day write failed');
    flaky.failDays = false;
    const retried = await ensureStartupTrip(flaky, 'user_1', TODAY);
    expect(await flaky.listTrips()).toHaveLength(1);
    expect(await flaky.listDays(retried.id)).toHaveLength(1);
  });
});

describe('GPT 52: an event log failure never fails a saved item', () => {
  it('addStartupManualBooking resolves with its item saved when logEvent throws', async () => {
    const brokenStore = new MemoryStore();
    await brokenStore.init();
    const broken = new BrokenLogRepo(brokenStore);
    const result = await addStartupManualBooking(
      broken,
      { subtype: 'hotel', title: 'Harbor Light Guesthouse' },
      'user_1',
      TODAY,
    );
    const items = await broken.listTripItems(result.trip.id);
    expect(items.map((i) => i.id)).toEqual([result.item.id]);
    expect(await broken.listEvents(result.trip.id)).toEqual([]);
  });

  it('completeStartup lands every pick when logEvent throws', async () => {
    const brokenStore = new MemoryStore();
    await brokenStore.init();
    const broken = new BrokenLogRepo(brokenStore);
    const created = await ensureStartupTrip(broken, 'user_1', TODAY);
    // Give the trip a destination so the catalog has picks to offer.
    const named = { ...created, destinations: ['Lisbon'] };
    await broken.saveTrip(named);
    const candidates = candidatesForCity('Lisbon');
    expect(candidates.length).toBeGreaterThan(1);
    const done = await completeStartup(broken, created.id, candidates.map((c) => c.id), 'user_1');
    expect(done.benchItems.length).toBe(candidates.length);
    const items = await broken.listTripItems(created.id);
    expect(items.filter((i) => i.kind === 'bench')).toHaveLength(candidates.length);
  });
});

describe('Claude 5.5: the span sync reads branches once per trip', () => {
  it('keeps a branch referenced day outside the span with no per day branch reads', async () => {
    const countingStore = new MemoryStore();
    await countingStore.init();
    const counting = new CountingBranchRepo(countingStore);
    await counting.saveTrip(trip());
    await counting.saveDay(day('d1', '2027-05-15'));
    await counting.saveDay(day('d2', '2027-05-10'));
    await counting.saveDay(day('d3', '2027-05-20'));
    await counting.saveItem(booking('b1', 'd1'));
    await counting.saveBranch({
      id: 'br1',
      tripId: 'trip_1',
      dayId: 'd3',
      label: 'Rain plan',
      scope: 'day',
      options: [{ id: 'o1', label: 'Museum' }],
      selectedOptionId: null,
      createdBy: 'user_1',
    });

    await syncTripSpanToBookings(counting, trip());

    expect(counting.listBranchesCalls).toBe(0);
    expect(counting.listTripBranchesCalls).toBe(1);
    // d2 (empty, unreferenced, outside the span) is removed; d3
    // survives on its branch alone; d1 carries the booking.
    expect((await counting.listDays('trip_1')).map((d) => d.id).sort()).toEqual(['d1', 'd3']);
  });
});

describe('GPT 5: span sync never removes a day carrying a title or note', () => {
  it('keeps an out of span day that has a title', async () => {
    await repo.saveTrip(trip());
    await repo.saveDay(day('d1', '2027-05-15'));
    // An out of span day with a hand written title and no items,
    // branches, or checks referencing it. Before the fix this day
    // was removed; after the fix it must survive.
    await repo.saveDay({ id: 'day_titled', tripId: 'trip_1', date: '2027-06-10', title: 'Free day in Sintra', note: '' });
    await repo.saveItem(booking('b1', 'd1'));

    await syncTripSpanToBookings(repo, trip());

    const dates = (await repo.listDays('trip_1')).map((d) => d.date);
    expect(dates).toContain('2027-06-10');
  });

  it('keeps an out of span day that has a note', async () => {
    await repo.saveTrip(trip());
    await repo.saveDay(day('d1', '2027-05-15'));
    await repo.saveDay({ id: 'day_noted', tripId: 'trip_1', date: '2027-06-10', title: '', note: 'Remember to visit the castle' });
    await repo.saveItem(booking('b1', 'd1'));

    await syncTripSpanToBookings(repo, trip());

    const dates = (await repo.listDays('trip_1')).map((d) => d.date);
    expect(dates).toContain('2027-06-10');
  });

  it('still removes an out of span day with no title, note, items, branches, or checks', async () => {
    await repo.saveTrip(trip());
    await repo.saveDay(day('d1', '2027-05-15'));
    await repo.saveDay({ id: 'day_bare', tripId: 'trip_1', date: '2027-06-10', title: '', note: '' });
    await repo.saveItem(booking('b1', 'd1'));

    await syncTripSpanToBookings(repo, trip());

    const dates = (await repo.listDays('trip_1')).map((d) => d.date);
    expect(dates).not.toContain('2027-06-10');
  });
});

describe('GPT 6: saved endDate covers every retained day past the span cap', () => {
  it('a branch referenced day past the cap extends endDate to cover it', async () => {
    await repo.saveTrip(trip());
    await repo.saveDay(day('d1', '2027-05-15'));
    await repo.saveDay(day('d2', '2027-05-20'));
    await repo.saveItem(booking('b1', 'd1'));
    await repo.saveBranch({
      id: 'br1',
      tripId: 'trip_1',
      dayId: 'd2',
      label: 'Rain plan',
      scope: 'day',
      options: [{ id: 'o1', label: 'Museum' }],
      selectedOptionId: null,
      createdBy: 'user_1',
    });

    const next = await syncTripSpanToBookings(repo, trip());

    // d2 at 2027-05-20 is past the booking span (which is just
    // 2027-05-15) but survives on its branch reference. The saved
    // endDate must cover it, not stop at the span cap boundary.
    expect(next.endDate).toBe('2027-05-20');
    const stored = await repo.getTrip('trip_1');
    expect(stored?.endDate).toBe('2027-05-20');
  });

  it('a check referenced day past the cap extends endDate to cover it', async () => {
    await repo.saveTrip(trip());
    await repo.saveDay(day('d1', '2027-05-15'));
    await repo.saveDay(day('d2', '2027-05-25'));
    await repo.saveItem(booking('b1', 'd1'));
    await repo.saveCheck({
      id: 'check_1',
      tripId: 'trip_1',
      dayId: 'd2',
      itemId: null,
      title: 'Book museum tickets',
      deadline: '2027-05-20',
      done: false,
      createdBy: 'user_1',
      createdAtISO: '2027-05-01T00:00:00.000Z',
    });

    const next = await syncTripSpanToBookings(repo, trip());

    expect(next.endDate).toBe('2027-05-25');
    const stored = await repo.getTrip('trip_1');
    expect(stored?.endDate).toBe('2027-05-25');
  });

  it('endDate stops at the cap when no retained day reaches past it', async () => {
    // When nothing survives past the cap, endDate is the last
    // created day, same as before the fix.
    await repo.saveTrip(trip());
    await repo.saveDay(day('d1', '2027-05-15'));
    await repo.saveItem(booking('b1', 'd1'));

    const next = await syncTripSpanToBookings(repo, trip());

    expect(next.endDate).toBe('2027-05-15');
    const stored = await repo.getTrip('trip_1');
    expect(stored?.endDate).toBe('2027-05-15');
  });
});

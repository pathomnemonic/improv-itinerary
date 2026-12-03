// Pass 3, slice 27 (parse/apply and grounding): the verified critical
// and major findings from the Claude Opus 4.6 review of slice 27,
// each with a negative control that fails on the unmodified code.
// Every fixture below is fictional.

import { describe, expect, it } from 'vitest';
import { parseTier1 } from '../src/parse/tier1';
import { applyParsedBookings } from '../src/parse/apply';
import { applyCalendarEvents } from '../src/parse/apply-ics';
import type { IcsEvent } from '../src/parse/ics';
import { groundModelBookings, verifyModelBookings } from '../src/parse/model-grounding';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import type { Trip } from '../src/core/types';

const TRIP: Trip = {
  id: 'trip_pass3_slice27',
  title: 'Fictional pass 3 slice 27 trip',
  startDate: '2027-05-15',
  endDate: '2027-05-17',
  destinations: ['Lisbon'],
  createdBy: 'tester',
  createdAtISO: '2027-01-01T00:00:00.000Z',
};

const FLIGHT_DAY1 = [
  'ZZ Airways booking confirmation',
  'Booking reference: TESTF9',
  'Passenger: Alex Rivera',
  'ZZ200 Porto (OPO) to Lisbon (LIS)',
  'Sat, May 15, 2027 8:00 AM - 9:40 AM',
].join('\n');

const FLIGHT_DAY2 = [
  'ZZ Airways booking confirmation',
  'Booking reference: TESTG2',
  'Passenger: Alex Rivera',
  'ZZ201 Lisbon (LIS) to Porto (OPO)',
  'Sun, May 16, 2027 6:00 PM - 7:05 PM',
].join('\n');

async function newRepo<T extends Repo>(make: (store: MemoryStore) => T): Promise<T> {
  const store = new MemoryStore();
  await store.init();
  return make(store);
}

// A repo that holds the first apply's item snapshot until a second
// reader arrives, so two applies started together deterministically
// read the same pre-write state: that is the overlap a real store
// (IndexedDB, SQLite) gives two concurrent applies, and the one the
// plain memory store masks by returning live data. The wait has a
// timeout because a serialized apply never sends a second reader
// while the first is in flight; it then reads on its own.
class BarrierRepo extends Repo {
  private reads = 0;
  private release!: () => void;
  private gate = new Promise<void>((resolve) => {
    this.release = resolve;
  });

  override async listTripItems(tripId: string) {
    this.reads += 1;
    if (this.reads === 2) this.release();
    await Promise.race([
      this.gate,
      new Promise((resolve) => setTimeout(resolve, 750)),
    ]);
    return super.listTripItems(tripId);
  }
}

class CountingRepo extends Repo {
  listDaysCalls = 0;
  override async listDays(tripId: string) {
    this.listDaysCalls += 1;
    return super.listDays(tripId);
  }
}

describe('concurrent applies for one trip (finding 1)', () => {
  it('apply the same bookings once, not twice', async () => {
    const repo = await newRepo((store) => new BarrierRepo(store));
    const bookings = parseTier1(FLIGHT_DAY1).bookings;
    expect(bookings).toHaveLength(1);

    const [first, second] = await Promise.all([
      applyParsedBookings(repo, TRIP, bookings, 'tester'),
      applyParsedBookings(repo, TRIP, bookings, 'tester'),
    ]);

    // On the unmodified code both calls read an empty trip and both
    // wrote the booking: two items, no duplicates reported.
    expect(first.items).toHaveLength(1);
    expect(second.items).toHaveLength(0);
    expect(second.skippedDuplicates).toHaveLength(1);
    expect(await repo.listTripItems(TRIP.id)).toHaveLength(1);
  });
});

describe('day list reads during an apply (finding 4)', () => {
  it('reads the day list once for a multi booking apply', async () => {
    const repo = await newRepo((store) => new CountingRepo(store));
    const bookings = [
      ...parseTier1(FLIGHT_DAY1).bookings,
      ...parseTier1(FLIGHT_DAY2).bookings,
      ...parseTier1(FLIGHT_DAY1.replace('TESTF9', 'TESTH3')).bookings,
    ];
    expect(bookings).toHaveLength(3);
    const applied = await applyParsedBookings(repo, TRIP, bookings, 'tester');
    expect(applied.items).toHaveLength(3);
    // The unmodified code read the list once in the apply and once
    // more per booking inside dayForDate (4 reads here).
    expect(repo.listDaysCalls).toBe(1);
  });

  it('reads the day list once for a multi event calendar apply', async () => {
    const repo = await newRepo((store) => new CountingRepo(store));
    const event = (dateIso: string, summary: string): IcsEvent =>
      ({
        uid: 'uid-' + summary,
        summary,
        dateIso,
        endDateIso: dateIso,
        startMin: 600,
        endMin: 660,
        timeKind: 'floating',
        tzid: null,
        timeNote: null,
        location: '',
        description: '',
        recurrenceNote: null,
      }) as unknown as IcsEvent;
    const applied = await applyCalendarEvents(
      repo,
      TRIP,
      [event('2027-05-15', 'Fictional museum visit'), event('2027-05-16', 'Fictional market morning')],
      'tester',
    );
    expect(applied.items).toHaveLength(2);
    expect(repo.listDaysCalls).toBe(1);
  });
});

describe('grounding drop report (finding 12)', () => {
  const TEXT = [
    'Pacific Express itinerary.',
    '',
    'Booking reference XPAC01.',
    'Flight PX 88, 2027-07-10.',
    'Departs 18:00 Tokyo Narita (NRT); arrives 08:30 Honolulu (HNL).',
  ].join('\n');

  const FLIGHT = {
    kind: 'flight',
    carrier: 'PX',
    carrierName: 'Pacific Express',
    flightNumber: 'PX88',
    fromCode: 'NRT',
    toCode: 'HNL',
    fromCity: 'Tokyo Narita',
    toCity: 'Honolulu',
    dateIso: '2027-07-10',
    departMin: 1080,
    arriveMin: 510,
    arriveDateIso: '2027-07-10',
    terminal: '',
    reference: 'XPAC01',
    departureUtc: null,
    arrivalUtc: null,
  };

  it('counts the candidates that did not land, by kind', () => {
    const train = { kind: 'train', trainNumber: 'PX88' };
    const event = { kind: 'event', title: 'Fictional luau' };
    const result = groundModelBookings([FLIGHT, FLIGHT, train, event, 'not an object'], TEXT);
    expect(result.bookings).toHaveLength(1);
    // On the unmodified code groundModelBookings did not exist and
    // the train, the event, the malformed candidate, and the
    // duplicate all vanished without a trace.
    expect(result.droppedByKind).toEqual({ flight: 1, train: 1, event: 1, malformed: 1 });
  });

  it('keeps verifyModelBookings returning exactly the accepted bookings', () => {
    expect(verifyModelBookings([FLIGHT, { kind: 'train' }], TEXT)).toHaveLength(1);
  });
});

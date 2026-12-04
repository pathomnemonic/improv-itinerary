import { describe, expect, it } from 'vitest';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { parseTier1 } from '../src/parse/tier1';
import { applyParsedBookings } from '../src/parse/apply';
import { Repo } from '../src/services/repo';
import { MemoryStore, SqliteStore } from '../src/services/store';
import { sanitizeTripForShare } from '../src/core/share';
import {
  buildFamilyEdition,
  buildSafetyBuddyEdition,
  buildPrintEssentials,
  buildShareItinerary,
  sharePresetSelection,
} from '../src/core/editions';
import type { Item, Trip } from '../src/core/types';

// The train and event BookingDetails fields (serviceNumber, fromName,
// toName, venue, coach, seat, section, row) are stored by tier 1 apply,
// round trip through both store engines, and never reach the share view
// or the edition builders. All samples fictional.

const TRIP: Trip = {
  id: 'trip_train_event_fields',
  title: 'Fictional rail weekend',
  startDate: '2027-06-01',
  endDate: '2027-06-30',
  destinations: ['Springfield'],
  createdBy: 'tester',
  createdAtISO: '2027-01-01T00:00:00.000Z',
};

const TRAIN = [
  'Amtrak booking confirmation',
  'Booking reference: RAIL27',
  'Train number: 49',
  'Date: Fri, Jun 11, 2027',
  'Departs: New York Penn Station 3:40 PM',
  'Arrives: Chicago Union Station 9:50 AM',
  'Coach: 2',
  'Seat: 18A',
].join('\n');

const EVENT = [
  'Ticketmaster order confirmation',
  'Event: The Fictional Quartet Live',
  'Venue: Riverside Hall',
  'Date: Sat, Jun 19, 2027',
  'Start time: 7:30 PM',
  'Section: GA',
  'Row: 4',
  'Seat: 12',
].join('\n');

interface Ctx {
  repo: Repo;
  items: Item[];
}

async function applyWith(store: MemoryStore | SqliteStore): Promise<Ctx> {
  await store.init();
  const repo = new Repo(store);
  await repo.saveTrip(TRIP);
  const parsed = [...parseTier1(TRAIN).bookings, ...parseTier1(EVENT).bookings];
  const result = await applyParsedBookings(repo, TRIP, parsed, 'tester');
  return { repo, items: result.items };
}

describe('parser output lands in BookingDetails', () => {
  it('stores the train fields', async () => {
    const { items } = await applyWith(new MemoryStore());
    const train = items.find((i) => i.booking?.coach);
    expect(train).toBeDefined();
    expect(train!.booking).toMatchObject({
      subtype: 'transport',
      serviceNumber: '49',
      fromName: 'New York Penn Station',
      toName: 'Chicago Union Station',
      coach: '2',
      seat: '18A',
    });
  });

  it('stores the event fields', async () => {
    const { items } = await applyWith(new MemoryStore());
    const event = items.find((i) => i.booking?.venue);
    expect(event).toBeDefined();
    expect(event!.booking).toMatchObject({
      subtype: 'tour',
      venue: 'Riverside Hall',
      section: 'GA',
      row: '4',
    });
  });
});

describe('persistence round trips the fields', () => {
  async function check(store: MemoryStore | SqliteStore): Promise<void> {
    const { repo, items } = await applyWith(store);
    const reread = await repo.listTripItems(TRIP.id);
    expect(reread).toHaveLength(2);
    for (const written of items) {
      expect(reread.find((i) => i.id === written.id)).toEqual(written);
    }
    expect(reread.some((i) => i.booking?.coach === '2' && i.booking.seat === '18A')).toBe(true);
    expect(reread.some((i) => i.booking?.venue === 'Riverside Hall' && i.booking.row === '4')).toBe(true);
  }

  it('memory store', async () => {
    await check(new MemoryStore());
  });

  it('sqlite store', async () => {
    await check(
      new SqliteStore({
        persist: false,
        locateWasm: (file: string) =>
          join(dirname(createRequire(import.meta.url).resolve('sql.js')), file),
      }),
    );
  });

  it('a record stored before these fields existed reads back unchanged, without them', async () => {
    const store = new MemoryStore();
    await store.init();
    const legacy: Item = {
      id: 'item_legacy',
      tripId: TRIP.id,
      dayId: 'day_legacy',
      kind: 'booking',
      title: 'Old train',
      notes: '',
      startMin: 600,
      endMin: null,
      durationMin: null,
      leaveByBufferMin: null,
      conditions: null,
      booking: { subtype: 'transport', provider: 'ZZ Rail', reference: 'OLD01', address: '', cutoffs: [] },
      branchId: null,
      branchOptionId: null,
      status: 'planned',
      sortOrder: 10,
      costAmount: null,
      costCurrency: null,
      createdBy: 'tester',
      visibility: 'private',
      createdAtISO: '2027-01-01T00:00:00.000Z',
    };
    await store.put('items', legacy);
    const back = await store.get<Item>('items', legacy.id);
    expect(back).toEqual(legacy);
    expect(back!.booking!.coach).toBeUndefined();
    expect(back!.booking!.venue).toBeUndefined();
  });
});

describe('the new fields never leak', () => {
  async function sharedFixture() {
    const { repo, items } = await applyWith(new MemoryStore());
    const shared = items.map((i) => ({ ...i, visibility: 'shared' as const }));
    const days = await repo.listDays(TRIP.id);
    return { items: shared, days };
  }

  // Station names are not listed: the item title (allowlisted) is built from
  // them, so they appear in a payload legitimately. Seat and venue are
  // only reachable through the new fields (the reference is an existing
  // allowed field in the buddy edition, so it is not asserted here).
  const VALUES = ['18A', 'Riverside Hall'];
  const KEYS = [
    '"coach"',
    '"seat"',
    '"section"',
    '"row"',
    '"venue"',
    '"serviceNumber"',
    '"fromName"',
    '"toName"',
  ];

  it('the share sanitizer output carries none of them', async () => {
    const { items, days } = await sharedFixture();
    const shared = sanitizeTripForShare(TRIP, days, items);
    const flat = shared.days.flatMap((d) => d.items);
    expect(flat.length).toBe(2);
    for (const item of flat) {
      expect(Object.keys(item).sort()).toEqual(
        ['endMin', 'fromCity', 'kind', 'startMin', 'title', 'toCity'].sort(),
      );
    }
    const payload = JSON.stringify(shared);
    for (const v of VALUES) expect(payload).not.toContain(v);
    for (const k of KEYS) expect(payload).not.toContain(k);
  });

  it('the family, buddy, print and configurable share builds carry none of them', async () => {
    const { items, days } = await sharedFixture();
    const input = { trip: TRIP, days, items, checks: [], emergencyContacts: [] };
    const payloads = [
      JSON.stringify(buildFamilyEdition(input)),
      JSON.stringify(buildSafetyBuddyEdition(input)),
      JSON.stringify(buildPrintEssentials(input)),
      JSON.stringify(buildShareItinerary(input, sharePresetSelection('family'))),
      JSON.stringify(buildShareItinerary(input, sharePresetSelection('everything'))),
    ];
    for (const p of payloads) {
      for (const v of VALUES) expect(p).not.toContain(v);
      for (const k of KEYS) expect(p).not.toContain(k);
    }
  });
});

// Day and block snapshots (core/day-snapshot.ts): the sanitized
// slice behind a /d/<token> share link. The fixture carries exactly
// what must never cross: a booking reference, a cost, a private item
// (the vault adjacent stand in), and a dropped item.
import { describe, expect, it } from 'vitest';
import {
  buildBlockSnapshot,
  buildDaySnapshot,
  daySnapshotLines,
  parseDaySnapshot,
  serializeDaySnapshot,
} from '../src/core/day-snapshot';
import type { BookingDetails, Day, Item, Trip } from '../src/core/types';

const TRIP: Trip = {
  id: 'trip_1',
  title: 'Lisbon long weekend',
  startDate: '2027-05-15',
  endDate: '2027-05-16',
  destinations: ['Lisbon'],
  createdBy: 'user_1',
  createdAtISO: '2026-11-01T00:00:00Z',
};

const DAY: Day = {
  id: 'day_1',
  tripId: TRIP.id,
  date: '2027-05-15',
  title: 'Belém day',
  note: '',
};

let seq = 0;
function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
    tripId: TRIP.id,
    dayId: DAY.id,
    kind: 'anchor',
    title: 'Untitled',
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: seq,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'shared',
    createdAtISO: '2026-11-01T00:00:00Z',
    ...overrides,
  };
}

const BOOKING: BookingDetails = {
  subtype: 'hotel',
  provider: 'Hostelworld',
  reference: 'HTL-88213',
  address: 'Rua Augusta 24, Lisbon',
  cutoffs: [],
  checkInDate: '2027-05-15',
  checkOutDate: '2027-05-16',
  nights: 1,
};

const ANCHOR = makeItem({ title: 'Jerónimos Monastery', startMin: 540, endMin: 660 });
const STAY = makeItem({
  kind: 'booking',
  title: 'Riverside hostel',
  startMin: 1200,
  endMin: null,
  booking: BOOKING,
  costAmount: 4200,
  costCurrency: 'EUR',
});
const PRIVATE_ITEM = makeItem({
  title: 'Passport scan and vault codes',
  startMin: 700,
  endMin: 730,
  visibility: 'private',
});
const DROPPED = makeItem({ title: 'Old plan museum', startMin: 600, endMin: 700, status: 'dropped' });
const ITEMS = [ANCHOR, STAY, PRIVATE_ITEM, DROPPED];

describe('buildDaySnapshot', () => {
  it('keeps the shareable items and strips references, costs, and private items', () => {
    const snap = buildDaySnapshot(TRIP, [DAY], ITEMS, '2027-05-15');
    expect(snap).not.toBeNull();
    expect(snap!.items.map((i) => i.title)).toEqual(['Jerónimos Monastery', 'Riverside hostel']);
    const wire = serializeDaySnapshot(snap!);
    expect(wire).not.toContain('HTL-88213');
    expect(wire).not.toContain('Passport');
    expect(wire).not.toContain('4200');
    expect(wire).not.toContain('Rua Augusta');
    expect(wire).not.toContain('Old plan museum');
  });

  it('returns null for a day the trip does not have', () => {
    expect(buildDaySnapshot(TRIP, [DAY], ITEMS, '2027-06-01')).toBeNull();
    expect(buildDaySnapshot(TRIP, [DAY], ITEMS, 'not-a-date')).toBeNull();
  });

  it('renders plain lines with times', () => {
    const snap = buildDaySnapshot(TRIP, [DAY], ITEMS, '2027-05-15');
    const lines = daySnapshotLines(snap!);
    expect(lines[0]).toContain('Jerónimos Monastery');
    expect(lines).toHaveLength(2);
  });
});

describe('buildBlockSnapshot', () => {
  it('shares exactly one block', () => {
    const snap = buildBlockSnapshot(TRIP, [DAY], ITEMS, ANCHOR.id);
    expect(snap).not.toBeNull();
    expect(snap!.singleBlock).toBe(true);
    expect(snap!.items).toHaveLength(1);
    expect(snap!.items[0].title).toBe('Jerónimos Monastery');
  });

  it('refuses a private or dropped block', () => {
    expect(buildBlockSnapshot(TRIP, [DAY], ITEMS, PRIVATE_ITEM.id)).toBeNull();
    expect(buildBlockSnapshot(TRIP, [DAY], ITEMS, DROPPED.id)).toBeNull();
    expect(buildBlockSnapshot(TRIP, [DAY], ITEMS, 'item_missing')).toBeNull();
  });
});

describe('parseDaySnapshot', () => {
  it('round trips a built snapshot', () => {
    const snap = buildDaySnapshot(TRIP, [DAY], ITEMS, '2027-05-15');
    const parsed = parseDaySnapshot(serializeDaySnapshot(snap!));
    expect(parsed).toEqual(snap);
  });

  it('refuses tampered or foreign payloads', () => {
    const snap = buildDaySnapshot(TRIP, [DAY], ITEMS, '2027-05-15');
    const wire = JSON.parse(serializeDaySnapshot(snap!)) as Record<string, unknown>;
    expect(parseDaySnapshot({ ...wire, reference: 'HTL-88213' })).toBeNull();
    expect(parseDaySnapshot({ ...wire, date: '2027-02-30' })).toBeNull();
    expect(parseDaySnapshot({ ...wire, v: 2 })).toBeNull();
    expect(parseDaySnapshot('not json')).toBeNull();
    expect(parseDaySnapshot(null)).toBeNull();
  });
});

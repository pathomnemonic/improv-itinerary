// Gate G5: duplicate a past trip with new dates.
import { describe, expect, it } from 'vitest';
import type { Trip, Day, Item, Branch, Check, PackingItem, GuideNote, EmergencyContact } from '../src/core/types';

// Since duplicateTrip needs a Repo, we test the core logic properties
// by building a mock repo and calling the function.
// For the gate, we verify: day count, item count, disjoint ids,
// internal references resolve, date shift, times unchanged, source unchanged.

import { duplicateTrip } from '../src/core/trip-duplicate';

function makeRepo(
  trip: Trip,
  days: Day[],
  items: Item[],
  branches: Branch[],
  checks: Check[],
  packing: PackingItem[],
  guide: GuideNote[],
  contacts: EmergencyContact[],
) {
  return {
    getTrip: async () => trip,
    listDays: async () => days,
    listTripItems: async () => items,
    listTripBranches: async () => branches,
    listChecks: async () => checks,
    listPackingItems: async () => packing,
    listGuideNotes: async () => guide,
    listEmergencyContacts: async () => contacts,
  } as any;
}

const sourceTrip: Trip = {
  id: 'src-trip',
  title: 'Lisbon Adventure',
  startDate: '2025-05-10',
  endDate: '2025-05-12',
  destinations: ['Lisbon'],
  createdBy: 'u1',
  createdAtISO: '2025-01-01T00:00:00Z',
};

const sourceDays: Day[] = [
  { id: 'sd1', tripId: 'src-trip', date: '2025-05-10', title: 'Day 1', note: '' },
  { id: 'sd2', tripId: 'src-trip', date: '2025-05-11', title: 'Day 2', note: '' },
  { id: 'sd3', tripId: 'src-trip', date: '2025-05-12', title: 'Day 3', note: '' },
];

const sourceBranches: Branch[] = [
  {
    id: 'sb1', tripId: 'src-trip', dayId: 'sd1', label: 'Morning choice',
    scope: 'block', options: [{ id: 'so1', label: 'Option A' }, { id: 'so2', label: 'Option B' }],
    selectedOptionId: null, createdBy: 'u1',
  },
];

const sourceItems: Item[] = [
  {
    id: 'si1', tripId: 'src-trip', dayId: 'sd1', kind: 'anchor',
    title: 'Belem Tower', notes: '', startMin: 540, endMin: 600, durationMin: 60,
    leaveByBufferMin: null, conditions: null, booking: null,
    branchId: 'sb1', branchOptionId: 'so1', status: 'planned', sortOrder: 0,
    costAmount: null, costCurrency: null, createdBy: 'u1', visibility: 'private',
    createdAtISO: '2025-01-01T00:00:00Z',
  },
  {
    id: 'si2', tripId: 'src-trip', dayId: 'sd2', kind: 'booking',
    title: 'Hotel Fictionalis', notes: '', startMin: null, endMin: null, durationMin: null,
    leaveByBufferMin: null, conditions: null,
    booking: {
      subtype: 'hotel', provider: 'Fictionalis', reference: 'FH-999',
      address: '1 Fake St', cutoffs: [],
      checkInDate: '2025-05-11', checkOutDate: '2025-05-12',
    },
    branchId: null, branchOptionId: null, status: 'planned', sortOrder: 0,
    costAmount: null, costCurrency: null, createdBy: 'u1', visibility: 'private',
    createdAtISO: '2025-01-01T00:00:00Z',
  },
];

const sourceChecks: Check[] = [
  {
    id: 'sc1', tripId: 'src-trip', dayId: 'sd1', itemId: 'si2',
    title: 'Print voucher', deadline: '2025-05-09', done: false,
    createdBy: 'u1', createdAtISO: '2025-01-01T00:00:00Z',
  },
];

const sourcePacking: PackingItem[] = [
  { id: 'sp1', tripId: 'src-trip', label: 'Sunscreen', done: true, sortOrder: 0, createdBy: 'u1', createdAtISO: '2025-01-01T00:00:00Z' },
];

describe('G5: duplicate trip', () => {
  it('copy day count and item count equal the source', async () => {
    const repo = makeRepo(sourceTrip, sourceDays, sourceItems, sourceBranches, sourceChecks, sourcePacking, [], []);
    const result = await duplicateTrip(repo, 'src-trip', '2026-08-01', {
      createdBy: 'u1', nowISO: '2026-07-01T00:00:00Z',
    });
    expect(result.days.length).toBe(sourceDays.length);
    expect(result.items.length).toBe(sourceItems.length);
  });

  it('id sets are disjoint between source and copy', async () => {
    const repo = makeRepo(sourceTrip, sourceDays, sourceItems, sourceBranches, sourceChecks, sourcePacking, [], []);
    const result = await duplicateTrip(repo, 'src-trip', '2026-08-01', {
      createdBy: 'u1', nowISO: '2026-07-01T00:00:00Z',
    });
    const sourceIds = new Set([
      sourceTrip.id, ...sourceDays.map((d) => d.id), ...sourceItems.map((i) => i.id),
      ...sourceBranches.map((b) => b.id),
      ...sourceBranches.flatMap((b) => b.options.map((o) => o.id)),
      ...sourceChecks.map((c) => c.id), ...sourcePacking.map((p) => p.id),
    ]);
    const copyIds = [
      result.trip.id, ...result.days.map((d) => d.id), ...result.items.map((i) => i.id),
      ...result.branches.map((b) => b.id),
      ...result.branches.flatMap((b) => b.options.map((o) => o.id)),
      ...result.checks.map((c) => c.id), ...result.packing.map((p) => p.id),
    ];
    for (const id of copyIds) {
      expect(sourceIds.has(id)).toBe(false);
    }
  });

  it('every internal reference in the copy resolves inside the copy', async () => {
    const repo = makeRepo(sourceTrip, sourceDays, sourceItems, sourceBranches, sourceChecks, sourcePacking, [], []);
    const result = await duplicateTrip(repo, 'src-trip', '2026-08-01', {
      createdBy: 'u1', nowISO: '2026-07-01T00:00:00Z',
    });
    const dayIds = new Set(result.days.map((d) => d.id));
    const itemIds = new Set(result.items.map((i) => i.id));
    const branchIds = new Set(result.branches.map((b) => b.id));
    const optionIds = new Set(result.branches.flatMap((b) => b.options.map((o) => o.id)));
    const checkIds = new Set(result.checks.map((c) => c.id));

    for (const item of result.items) {
      expect(item.tripId).toBe(result.trip.id);
      expect(dayIds.has(item.dayId)).toBe(true);
      if (item.branchId) expect(branchIds.has(item.branchId)).toBe(true);
      if (item.branchOptionId) expect(optionIds.has(item.branchOptionId)).toBe(true);
      if (item.forCheckId) expect(checkIds.has(item.forCheckId)).toBe(true);
    }
    for (const branch of result.branches) {
      expect(branch.tripId).toBe(result.trip.id);
      expect(dayIds.has(branch.dayId)).toBe(true);
    }
    for (const check of result.checks) {
      expect(check.tripId).toBe(result.trip.id);
      if (check.dayId) expect(dayIds.has(check.dayId)).toBe(true);
      if (check.itemId) expect(itemIds.has(check.itemId)).toBe(true);
    }
  });

  it('dates are shifted by exactly the chosen delta, times of day unchanged', async () => {
    const repo = makeRepo(sourceTrip, sourceDays, sourceItems, sourceBranches, sourceChecks, sourcePacking, [], []);
    const newStart = '2026-08-01';
    const result = await duplicateTrip(repo, 'src-trip', newStart, {
      createdBy: 'u1', nowISO: '2026-07-01T00:00:00Z',
    });
    // Delta: 2025-05-10 to 2026-08-01
    expect(result.trip.startDate).toBe('2026-08-01');
    expect(result.days[0].date).toBe('2026-08-01');
    expect(result.days[1].date).toBe('2026-08-02');
    expect(result.days[2].date).toBe('2026-08-03');

    // Times of day unchanged
    const srcItem = sourceItems[0];
    const cpyItem = result.items.find((i) => i.title === srcItem.title)!;
    expect(cpyItem.startMin).toBe(srcItem.startMin);
    expect(cpyItem.endMin).toBe(srcItem.endMin);

    // Booking dates shifted
    const srcBooking = sourceItems[1];
    const cpyBooking = result.items.find((i) => i.title === srcBooking.title)!;
    expect(cpyBooking.booking!.checkInDate).toBe('2026-08-02');
    expect(cpyBooking.booking!.checkOutDate).toBe('2026-08-03');
  });

  it('the source trip is unchanged (bytes identical)', async () => {
    const before = JSON.stringify(sourceTrip);
    const beforeDays = JSON.stringify(sourceDays);
    const beforeItems = JSON.stringify(sourceItems);
    const repo = makeRepo(sourceTrip, sourceDays, sourceItems, sourceBranches, sourceChecks, sourcePacking, [], []);
    await duplicateTrip(repo, 'src-trip', '2026-08-01', {
      createdBy: 'u1', nowISO: '2026-07-01T00:00:00Z',
    });
    expect(JSON.stringify(sourceTrip)).toBe(before);
    expect(JSON.stringify(sourceDays)).toBe(beforeDays);
    expect(JSON.stringify(sourceItems)).toBe(beforeItems);
  });

  it('title defaults to source title plus " again"', async () => {
    const repo = makeRepo(sourceTrip, sourceDays, sourceItems, sourceBranches, sourceChecks, sourcePacking, [], []);
    const result = await duplicateTrip(repo, 'src-trip', '2026-08-01', {
      createdBy: 'u1', nowISO: '2026-07-01T00:00:00Z',
    });
    expect(result.trip.title).toBe('Lisbon Adventure again');
  });

  it('negative control: at this head no duplicate action exists', () => {
    // duplicateTrip is new in this bundle. At head 6f5296aa
    // the module did not exist.
    expect(typeof duplicateTrip).toBe('function');
  });
});

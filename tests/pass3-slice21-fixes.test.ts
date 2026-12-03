import { beforeEach, describe, expect, it } from 'vitest';
import type { Day, Item, Trip } from '../src/core/types';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import { planMultiDayDisruption } from '../src/core/multiday-disruption';
import { applyMultiDayDisruptionPlan } from '../src/services/apply-disruption';
import {
  confirmDisruptionReview,
  prepareDisruptionReview,
} from '../src/services/disruption-review';
import type { VerifiedDisruptionChange } from '../src/parse/model-grounding';

// Pass 3 slice 21 fixes. All data fictional.

// ---------------------------------------------------------------------
// Finding 2: the multi day apply wrote through the legacy overload,
// so an edit made while the plan was being reviewed was silently
// overwritten on the later days.
// ---------------------------------------------------------------------

const day1: Day = { id: 'day_1', tripId: 'trip_1', date: '2025-05-10', title: 'Lisbon', note: '' };
const day2: Day = { id: 'day_2', tripId: 'trip_1', date: '2025-05-11', title: 'Porto', note: '' };

function item(over: Partial<Item> & Pick<Item, 'id' | 'kind' | 'title' | 'dayId'>): Item {
  return {
    tripId: 'trip_1',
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
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'private',
    createdAtISO: '2025-05-01T00:00:00.000Z',
    ...over,
  };
}

function fixture(): Item[] {
  return [
    item({ id: 'flight', dayId: 'day_1', kind: 'booking', title: 'Flight to Porto', startMin: 1320, endMin: 1380, sortOrder: 1, booking: { subtype: 'flight', provider: 'Test Air', reference: 'TEST1', address: '', cutoffs: [] } }),
    item({ id: 'night', dayId: 'day_1', kind: 'anchor', title: 'Night market', startMin: 1380, endMin: 1440, sortOrder: 2 }),
    item({ id: 'breakfast', dayId: 'day_2', kind: 'anchor', title: 'Breakfast', startMin: 540, endMin: 600, sortOrder: 1 }),
    item({ id: 'museum', dayId: 'day_2', kind: 'anchor', title: 'Museum', startMin: 660, endMin: 720, sortOrder: 2 }),
  ];
}

const byId = (items: Item[], id: string) => items.find((i) => i.id === id) as Item;

describe('applyMultiDayDisruptionPlan revision check (pass 3 slice 21)', () => {
  let repo: Repo;
  beforeEach(async () => {
    const store = new MemoryStore();
    await store.init();
    repo = new Repo(store);
    await repo.saveDay(day1);
    await repo.saveDay(day2);
    for (const it of fixture()) await repo.saveItem(it);
  });

  it('leaves a day edited after the preview exactly as edited, and reports it stale', async () => {
    const all = [...(await repo.listItems(day1.id)), ...(await repo.listItems(day2.id))];
    const multi = planMultiDayDisruption({
      days: [day1, day2],
      items: all,
      disruption: { kind: 'missed', itemId: 'flight', delayMin: 60 },
      options: { atISO: '2025-05-10T08:00:00.000Z', makeId: (p: string) => p + '_x' },
    });
    expect(multi.dayPlans).toHaveLength(2);

    // The traveler retimes the museum by hand while the multi day
    // plan sits in review.
    const museum = byId(await repo.listItems(day2.id), 'museum');
    await repo.saveItem({ ...museum, startMin: 675, endMin: 735 });

    const { undos, staleDays } = await applyMultiDayDisruptionPlan(repo, all, multi);

    // Day 1 applied; day 2 was left alone and reported.
    expect(undos.map((u) => u.dayId)).toEqual(['day_1']);
    expect(staleDays).toEqual([{ dayId: 'day_2', staleIds: ['museum'] }]);
    const after1 = await repo.listItems(day1.id);
    expect(byId(after1, 'night')).toMatchObject({ startMin: 1440, endMin: 1500 });
    const after2 = await repo.listItems(day2.id);
    // The traveler's own retime stands; even the day's other item
    // was not shifted under it.
    expect(byId(after2, 'museum')).toMatchObject({ startMin: 675, endMin: 735 });
    expect(byId(after2, 'breakfast')).toMatchObject({ startMin: 540, endMin: 600 });
  });
});

// ---------------------------------------------------------------------
// Finding 11: the confirmed arrival kept the OLD arrival's day span,
// so a delay pushing arrival past midnight produced an arrival
// before the new departure.
// ---------------------------------------------------------------------

const TRIP: Trip = {
  id: 'trip_1',
  title: 'Lisbon long weekend',
  startDate: '2027-06-01',
  endDate: '2027-06-30',
  destinations: ['Lisbon'],
  createdBy: 'tester',
  createdAtISO: '2027-01-01T00:00:00.000Z',
};

describe('confirmDisruptionReview arrival across midnight (pass 3 slice 21)', () => {
  it('rolls the new arrival into the next day when the delay crosses midnight', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    await repo.saveTrip(TRIP);
    await repo.saveDay({ id: 'day_1', tripId: TRIP.id, date: '2027-06-11', title: '', note: '' });
    // A same day flight, 10:00 to 12:00.
    await repo.saveItem(
      item({
        id: 'flight_1',
        dayId: 'day_1',
        kind: 'booking',
        title: 'ZZ100 to London',
        startMin: 600,
        endMin: 720,
        booking: {
          subtype: 'flight',
          provider: 'ZZ Airways',
          reference: 'FLAG01',
          address: '',
          cutoffs: [],
          flightNumber: 'ZZ100',
          terminal: '3',
        },
      }),
    );

    // The verified change: departure 23:30, arrival 01:30. Both are
    // plain minutes of day, exactly as the grounding layer passes
    // them; the arrival belongs to the next day.
    const change: VerifiedDisruptionChange = {
      flightNumber: 'ZZ100',
      dateIso: '2027-06-11',
      newDepartMin: 1410,
      newArriveMin: 90,
      newGate: null,
      cancelled: false,
    };
    const review = await prepareDisruptionReview(repo, TRIP, change);
    expect(review).not.toBeNull();

    const result = await confirmDisruptionReview(repo, TRIP, review!);
    expect(result).not.toBeNull();
    expect(result!.item.startMin).toBe(1410);
    // 01:30 the next day is minute 1530 of the flight's day, never
    // minute 90, which is before the 23:30 departure.
    expect(result!.item.endMin).toBe(1530);
    const stored = (await repo.listTripItems(TRIP.id))[0]!;
    expect(stored.endMin).toBe(1530);
  });
});

import { describe, expect, it } from 'vitest';
import type { Day, Item, Trip } from '../src/core/types';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import { buildLearnPlan } from '../src/core/learn';
import { mount as mountLearn } from '../src/ui/learn';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// Wiring test for the learn route: the trip is read back through the
// repo (the seam renderLearn is built on) and the view mounts with
// exactly the { trip, days, items } the route hands it, rendering the
// lessons the core plan builds from that data.

const trip: Trip = {
  id: 'trip_1',
  title: 'Siam in January',
  startDate: '2027-01-01',
  endDate: '2027-01-01',
  destinations: ['Thailand'],
  createdBy: 'user_1',
  createdAtISO: '2026-11-01T00:00:00.000Z',
};

function makeDay(overrides: Partial<Day> = {}): Day {
  return {
    id: 'day_1',
    tripId: 'trip_1',
    date: '2027-01-01',
    title: 'Bangkok',
    note: '',
    ...overrides,
  };
}

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'item_1',
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Single-dish wok shop',
    notes: 'Dish: Pad Thai (ผัดไทย phat thai). Order: Pad thai goong (prawn).',
    startMin: 720,
    endMin: 780,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 1,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'shared',
    createdAtISO: '2026-11-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('learn route wiring', () => {
  it('builds the plan from repo data and renders the lessons', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    await repo.saveTrip(trip);
    await repo.saveDay(makeDay());
    await repo.saveItem(makeItem());
    await repo.saveItem(
      makeItem({
        id: 'flight_in',
        kind: 'booking',
        title: 'Flight to Bangkok',
        sortOrder: 0,
        booking: {
          subtype: 'flight',
          provider: 'Test Air',
          reference: 'TESTF1',
          address: '',
          cutoffs: [],
          fromCity: 'Phoenix',
          toCity: 'Bangkok',
        },
      }),
    );

    const days = await repo.listDays(trip.id);
    const items = await repo.listTripItems(trip.id);
    const plan = buildLearnPlan(trip, days, items);
    expect(plan.days).toHaveLength(1);
    expect(plan.coveredCountries).toEqual(['Thailand']);
    expect(plan.days[0].lessons.length).toBeGreaterThan(0);

    installFakeDocument();
    const container = new FakeElement('div');
    const handle = mountLearn(container as unknown as HTMLElement, { trip, days, items });
    const headings = findAll(container, 'H3');
    expect(headings).toHaveLength(1);
    expect(headings[0].textContent).toContain('Day 1');
    const cards = findAll(container, 'LI');
    expect(cards.length).toBe(plan.days[0].lessons.length);
    expect(cards.map((c) => c.textContent).join(' ')).toContain('Pad Thai');
    handle.destroy();
    expect(container.children.length).toBe(0);
  });
});

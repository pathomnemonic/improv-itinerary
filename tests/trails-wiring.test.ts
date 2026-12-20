import { describe, expect, it } from 'vitest';
import type { Day, Item, Trip } from '../src/core/types';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import { buildGhostTrail } from '../src/core/trails';
import { buildLinePoster } from '../src/core/line-poster';
import { mount as mountTrails } from '../src/ui/trails';
import { FakeElement, findAll } from './fake-dom';

// Wiring test for the trails route: the trip is read back through the
// repo (the seam renderTrails is built on), the trail and poster are
// built from that data, and the view renders the stops and the poster
// download.

function installFakeDom(): void {
  const doc = {
    createElement: (tag: string) => new FakeElement(tag),
    createElementNS: (_ns: string, tag: string) => new FakeElement(tag),
  };
  (globalThis as { document?: unknown }).document = doc;
}

const trip: Trip = {
  id: 'trip_1',
  title: 'Iberia in spring',
  startDate: '2027-04-03',
  endDate: '2027-04-05',
  destinations: ['Lisbon'],
  createdBy: 'user_1',
  createdAtISO: '2027-03-01T00:00:00Z',
};

function makeDay(overrides: Partial<Day> = {}): Day {
  return {
    id: 'day_1',
    tripId: 'trip_1',
    date: '2027-04-03',
    title: 'Lisbon',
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
    title: 'Alfama walk',
    notes: '',
    startMin: 600,
    endMin: 660,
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
    createdAtISO: '2027-03-01T00:00:00Z',
    ...overrides,
  };
}

describe('trails route wiring', () => {
  it('builds the trail and poster from repo data and renders them', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    await repo.saveTrip(trip);
    await repo.saveDay(makeDay());
    await repo.saveDay(makeDay({ id: 'day_2', date: '2027-04-04' }));
    await repo.saveDay(makeDay({ id: 'day_3', date: '2027-04-05' }));
    await repo.saveItem(
      makeItem({
        id: 'flight_in',
        kind: 'booking',
        title: 'Flight to Lisbon',
        booking: {
          subtype: 'flight',
          provider: 'Test Air',
          reference: 'TESTF1',
          address: '',
          cutoffs: [],
          fromCity: 'Madrid',
          toCity: 'Lisbon',
        },
      }),
    );
    await repo.saveItem(makeItem({ id: 'walk', dayId: 'day_2', title: 'Alfama walk' }));

    const days = await repo.listDays(trip.id);
    const items = await repo.listTripItems(trip.id);
    const trail = buildGhostTrail(trip, days, items);
    const poster = buildLinePoster(trip, days, items);
    expect(trail.stops.map((s) => s.city)).toEqual(['Madrid', 'Lisbon']);

    installFakeDom();
    const container = new FakeElement('div');
    const handle = mountTrails(container as unknown as HTMLElement, { trail, poster });
    const stops = findAll(container, 'LI');
    expect(stops.length).toBe(2);
    expect(stops[0].textContent).toContain('Madrid');
    expect(stops[1].textContent).toContain('Lisbon');
    expect(stops[1].textContent).toContain('Days 1 to 3');
    // Defect 12 remainder: the poster download is a button wired to
    // the platform download helper, not a blob/data anchor.
    expect(findAll(container, 'A')).toHaveLength(0);
    const buttons = findAll(container, 'BUTTON').filter((b) => b.className === 'trails__download');
    expect(buttons).toHaveLength(1);
    handle.destroy();
    expect(container.children.length).toBe(0);
  });
});

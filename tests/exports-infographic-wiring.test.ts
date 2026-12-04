import { describe, expect, it } from 'vitest';
import type { Branch, Day, Item, Trip } from '../src/core/types';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import { buildInfographicEdition } from '../src/core/editions';
import { renderInfographicSvg } from '../src/core/infographic';

// Wiring test for the infographic in the exports view: the trip is read
// back through the repo (the seam renderExports is built on) and the
// exact calls the view makes, buildInfographicEdition(trip, days,
// items) then renderInfographicSvg, produce the one page SVG the card
// previews and offers as a download.

const trip: Trip = {
  id: 'trip_1',
  title: 'Iberia in spring',
  startDate: '2027-04-03',
  endDate: '2027-04-04',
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

describe('exports infographic wiring', () => {
  it('renders the one page SVG from repo data, with no booking secrets', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    await repo.saveTrip(trip);
    await repo.saveDay(makeDay());
    await repo.saveDay(makeDay({ id: 'day_2', date: '2027-04-04' }));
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
    const svg = renderInfographicSvg(buildInfographicEdition(trip, days, items));
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('Iberia in spring');
    expect(svg).toContain('Flight to Lisbon');
    expect(svg).toContain('Alfama walk');
    expect(svg).not.toContain('TESTF1');
    expect(svg).not.toContain('Test Air');
  });

  it('fails closed like the other editions when a title embeds a reference', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    await repo.saveTrip(trip);
    await repo.saveDay(makeDay());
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
    await repo.saveItem(makeItem({ id: 'leak', title: 'Note TESTF1 here' }));

    const days = await repo.listDays(trip.id);
    const items = await repo.listTripItems(trip.id);
    expect(() => buildInfographicEdition(trip, days, items)).toThrow();
  });

  it('includes a resolved branch member when branches are passed (fix/infographic-branch-input)', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    await repo.saveTrip(trip);
    await repo.saveDay(makeDay());
    await repo.saveDay(makeDay({ id: 'day_2', date: '2027-04-04' }));

    // A branch with two hotel options on day 1.
    const branchId = 'branch_hotel';
    const optA = 'opt_hotel_a';
    const optB = 'opt_hotel_b';

    await repo.saveItem(
      makeItem({
        id: 'hotel_a',
        kind: 'booking',
        title: 'Hotel Alpha',
        startMin: 840,
        endMin: 900,
        branchId,
        branchOptionId: optA,
        booking: {
          subtype: 'hotel',
          provider: '',
          reference: '',
          address: '',
          cutoffs: [],
          fromCity: 'Lisbon',
          toCity: 'Lisbon',
        },
      }),
    );
    await repo.saveItem(
      makeItem({
        id: 'hotel_b',
        kind: 'booking',
        title: 'Hotel Beta',
        startMin: 840,
        endMin: 900,
        branchId,
        branchOptionId: optB,
        booking: {
          subtype: 'hotel',
          provider: '',
          reference: '',
          address: '',
          cutoffs: [],
          fromCity: 'Lisbon',
          toCity: 'Lisbon',
        },
      }),
    );
    await repo.saveItem(makeItem({ id: 'walk', dayId: 'day_1', title: 'Alfama walk' }));

    const branch: Branch = {
      id: branchId,
      tripId: trip.id,
      dayId: 'day_1',
      label: 'Hotel choice',
      scope: 'day',
      selectedOptionId: optA,
      createdBy: 'u1',
      options: [
        { id: optA, label: 'Alpha' },
        { id: optB, label: 'Beta' },
      ],
    };
    await repo.saveBranch(branch);

    const days = await repo.listDays(trip.id);
    const items = await repo.listTripItems(trip.id);
    const branches = (await Promise.all(days.map((d) => repo.listBranches(d.id)))).flat();

    // Without branches: both hotel items are withheld.
    const editionNoBranches = buildInfographicEdition(trip, days, items);
    const titlesNoBranches = editionNoBranches.days[0].items.map((i) => i.title);
    expect(titlesNoBranches).not.toContain('Hotel Alpha');
    expect(titlesNoBranches).not.toContain('Hotel Beta');

    // With branches: the selected member appears, the other is withheld.
    const editionWithBranches = buildInfographicEdition(trip, days, items, branches);
    const titlesWithBranches = editionWithBranches.days[0].items.map((i) => i.title);
    expect(titlesWithBranches).toContain('Hotel Alpha');
    expect(titlesWithBranches).not.toContain('Hotel Beta');
    expect(titlesWithBranches).toContain('Alfama walk');

    // The SVG carries the selected member.
    const svg = renderInfographicSvg(editionWithBranches);
    expect(svg).toContain('Hotel Alpha');
    expect(svg).not.toContain('Hotel Beta');
  });
});

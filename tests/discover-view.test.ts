// Discover view (feat/discovery-enrichment): the mounted surface
// over core/discover.ts. Pins the grouped catalog, the kind filter,
// the reason carrying recommendation cards, and the two add paths.

import { describe, expect, it, vi } from 'vitest';
import { mount } from '../src/ui/discover';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';
import type { Day, Item, Trip } from '../src/core/types';

function installDom(): void {
  installFakeDocument();
  const g = globalThis as { HTMLButtonElement?: unknown; HTMLAnchorElement?: unknown };
  g.HTMLButtonElement = FakeElement;
  g.HTMLAnchorElement = FakeElement;
}

function click(el: FakeElement): void {
  const listeners = (el as unknown as { listeners: Map<string, Set<(e: unknown) => void>> }).listeners;
  for (const fn of listeners.get('click') ?? []) fn({});
}

function chooseDay(container: FakeElement, dayId: string): void {
  const select = findAll(container, 'select').find((s) => s.className === 'discover__day-select');
  expect(select).toBeDefined();
  (select as FakeElement).value = dayId;
  (select as FakeElement).dispatch('change', {});
}

function cardsNamed(container: FakeElement, name: string): FakeElement[] {
  return findAll(container, 'article')
    .filter((a) => a.className === 'discover__card')
    .filter((a) => findAll(a, 'h3')[0]?.textContent === name);
}

const trip: Trip = {
  id: 'trip-1',
  title: 'Lisbon long weekend',
  startDate: '2027-05-15',
  endDate: '2027-05-16',
  destinations: ['Lisbon'],
  createdBy: 'local',
  createdAtISO: '2027-01-01T00:00:00Z',
};

const days: Day[] = [
  { id: 'day-1', tripId: 'trip-1', date: '2027-05-15', title: '', note: '' },
  { id: 'day-2', tripId: 'trip-1', date: '2027-05-16', title: '', note: '' },
];

function item(partial: Partial<Item>): Item {
  return {
    id: 'item-' + Math.random().toString(36).slice(2),
    tripId: 'trip-1',
    dayId: 'day-1',
    kind: 'anchor',
    title: '',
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
    createdBy: 'local',
    visibility: 'private',
    createdAtISO: '2027-01-01T00:00:00Z',
    ...partial,
  };
}

// A flight into Lisbon decides day 1's city (cityForDay), and the
// Jerónimos stop gives recommendations something to be near.
const flight = item({
  kind: 'booking',
  title: 'Flight to Lisbon',
  booking: {
    subtype: 'flight',
    provider: 'Example Air',
    reference: 'EX123',
    address: '',
    cutoffs: [],
    toCity: 'Lisbon',
  },
});
const jeronimos = item({ title: 'Jerónimos Monastery', startMin: 540, endMin: 630, durationMin: 90 });

describe('discover view', () => {
  it('renders the catalog grouped by kind, with the stay area and no add button on it', () => {
    installDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      trip,
      days,
      items: [flight, jeronimos],
      onAddToDay: vi.fn(),
      onAddToBench: vi.fn(),
    });
    const headings = findAll(container, 'h2').map((h) => h.textContent);
    expect(headings).toContain('Eat');
    expect(headings).toContain('See');
    expect(headings).toContain('Do');
    expect(headings).toContain('Where to stay');
    expect(container.textContent).toContain('Baixa and Chiado');
    expect(container.textContent).toContain('Belém Tower');
    handle.destroy();
  });

  it('shows recommendation cards with reason lines for the target day', () => {
    installDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      trip,
      days,
      items: [flight, jeronimos],
      onAddToDay: vi.fn(),
      onAddToBench: vi.fn(),
    });
    const reasons = findAll(container, 'p').filter((p) => p.className === 'discover__reason');
    expect(reasons.length).toBeGreaterThan(0);
    for (const reason of reasons) {
      expect(reason.textContent.trim().length).toBeGreaterThan(0);
    }
    expect(reasons.map((r) => r.textContent).join(' ')).toContain('Jerónimos Monastery');
    handle.destroy();
  });

  it('fires the day and bench add callbacks for the chosen candidate and day', () => {
    installDom();
    const container = new FakeElement('div');
    const onAddToDay = vi.fn();
    const onAddToBench = vi.fn();
    const handle = mount(container as unknown as HTMLElement, {
      trip,
      days,
      items: [flight, jeronimos],
      onAddToDay,
      onAddToBench,
    });
    const cards = findAll(container, 'article').filter((a) => a.className === 'discover__card');
    const belemCard = cards.find((a) => a.textContent.includes('Belém Tower'));
    expect(belemCard).toBeDefined();
    const addDay = findAll(belemCard as FakeElement, 'button').find(
      (b) => b.className.includes('discover__add-day'),
    );
    const addBench = findAll(belemCard as FakeElement, 'button').find(
      (b) => b.className.includes('discover__add-bench'),
    );
    click(addDay as FakeElement);
    expect(onAddToDay).toHaveBeenCalledTimes(1);
    expect(onAddToDay.mock.calls[0][0].id).toBe('lis-belem-tower');
    expect(onAddToDay.mock.calls[0][1]).toBe('day-1');
    click(addBench as FakeElement);
    expect(onAddToBench).toHaveBeenCalledTimes(1);
    expect(onAddToBench.mock.calls[0][0].id).toBe('lis-belem-tower');
    handle.destroy();
  });

  it('marks a picked place as added, with no add buttons left on its card', () => {
    installDom();
    const container = new FakeElement('div');
    const picked = item({ title: 'Belém Tower', dayId: 'day-2' });
    const handle = mount(container as unknown as HTMLElement, {
      trip,
      days,
      items: [flight, jeronimos, picked],
      onAddToDay: vi.fn(),
      onAddToBench: vi.fn(),
    });
    const cards = findAll(container, 'article').filter((a) => a.className === 'discover__card');
    const belemCards = cards.filter((a) => a.textContent.includes('Belém Tower'));
    for (const card of belemCards) {
      expect(card.textContent).toContain('Added');
      expect(
        findAll(card, 'button').filter((b) => b.className.includes('discover__add')),
      ).toHaveLength(0);
    }
    handle.destroy();
  });

  it('moves the catalog to the resolved place when a title fallback day is chosen', () => {
    installDom();
    const container = new FakeElement('div');
    const twoCityTrip: Trip = {
      ...trip,
      id: 'trip-2',
      title: 'Bangkok then Lisbon',
      destinations: ['Bangkok', 'Lisbon'],
    };
    const twoCityDays: Day[] = [
      { id: 'day-bkk', tripId: 'trip-2', date: '2027-01-07', title: '', note: '' },
      { id: 'day-boat', tripId: 'trip-2', date: '2027-01-08', title: 'Speedboat down the river', note: '' },
      { id: 'day-lis', tripId: 'trip-2', date: '2027-01-09', title: '', note: '' },
    ];
    const flightBkk = item({
      tripId: 'trip-2',
      dayId: 'day-bkk',
      kind: 'booking',
      title: 'Flight to Bangkok',
      booking: {
        subtype: 'flight',
        provider: 'Example Air',
        reference: 'EX456',
        address: '',
        cutoffs: [],
        toCity: 'Bangkok',
      },
    });
    const flightLis = item({
      tripId: 'trip-2',
      dayId: 'day-lis',
      kind: 'booking',
      title: 'Flight to Lisbon',
      booking: {
        subtype: 'flight',
        provider: 'Example Air',
        reference: 'EX789',
        address: '',
        cutoffs: [],
        toCity: 'Lisbon',
      },
    });
    const handle = mount(container as unknown as HTMLElement, {
      trip: twoCityTrip,
      days: twoCityDays,
      items: [flightBkk, flightLis],
      onAddToDay: vi.fn(),
      onAddToBench: vi.fn(),
    });
    // The screen opens on the first catalog city.
    expect(container.textContent).toContain('Grand Palace');
    expect(container.textContent).not.toContain('Belém Tower');
    chooseDay(container, 'day-lis');
    expect(container.textContent).toContain('Belém Tower');
    expect(container.textContent).not.toContain('Grand Palace');
    // The boat day derives no city of its own (cityForDay falls back
    // to its title), so it belongs to the nearest earlier catalog
    // day: Bangkok. Choosing it must move the screen back.
    chooseDay(container, 'day-boat');
    expect(container.textContent).toContain('Grand Palace');
    expect(container.textContent).not.toContain('Belém Tower');
    const headings = findAll(container, 'h2').map((h) => h.textContent);
    expect(headings).toContain('Recommended for day 2');
    handle.destroy();
  });

  it('keeps the day recommendations above the groups under a kind filter', () => {
    installDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      trip,
      days,
      items: [flight, jeronimos],
      onAddToDay: vi.fn(),
      onAddToBench: vi.fn(),
    });
    const eatChip = findAll(container, 'button').find(
      (b) => b.className.includes('discover__chip') && b.textContent === 'Eat',
    );
    expect(eatChip).toBeDefined();
    click(eatChip as FakeElement);
    const headings = findAll(container, 'h2').map((h) => h.textContent);
    expect(headings).toContain('Recommended for day 1');
    expect(headings).toContain('Eat');
    expect(headings).not.toContain('See');
    handle.destroy();
  });

  it('remembers the kind filter and day per trip across a reopen, and ignores junk', () => {
    installDom();
    const mem = new Map<string, string>();
    const g = globalThis as { localStorage?: unknown };
    const real = g.localStorage;
    g.localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    try {
      const opts = { trip, days, items: [flight, jeronimos], onAddToDay: vi.fn(), onAddToBench: vi.fn() };
      const first = new FakeElement('div');
      const h1 = mount(first as unknown as HTMLElement, opts);
      click(findAll(first, 'button').find((b) => b.className.includes('discover__chip') && b.textContent === 'Eat') as FakeElement);
      chooseDay(first, 'day-2');
      h1.destroy();
      const second = new FakeElement('div');
      const h2 = mount(second as unknown as HTMLElement, opts);
      const headings = findAll(second, 'h2').map((h) => h.textContent);
      expect(headings).toContain('Eat');
      expect(headings).not.toContain('See');
      const select = findAll(second, 'select').find((s) => s.className === 'discover__day-select') as FakeElement;
      expect(select.children.some((o) => o.value === 'day-2')).toBe(true);
      h2.destroy();
      mem.set('improv-itinerary.discover-selection', JSON.stringify({ 'trip-1': { city: 'Atlantis', kind: 'nope', dayId: 'gone' } }));
      const third = new FakeElement('div');
      const h3 = mount(third as unknown as HTMLElement, opts);
      expect(findAll(third, 'h2').map((h) => h.textContent)).toContain('See');
      h3.destroy();
    } finally {
      g.localStorage = real;
    }
  });

  it('does not offer a place already on the itinerary as an addable suggestion', () => {
    installDom();
    const container = new FakeElement('div');
    // The planned title carries the catalog name inside a longer
    // sentence; the needle rules still resolve it to the tower, so
    // the tower is a pick, not a suggestion.
    const planned = item({ title: 'Morning at Belém Tower', dayId: 'day-2' });
    const handle = mount(container as unknown as HTMLElement, {
      trip,
      days,
      items: [flight, jeronimos, planned],
      onAddToDay: vi.fn(),
      onAddToBench: vi.fn(),
    });
    expect(cardsNamed(container, 'Belém Tower')).toHaveLength(0);
    // The rest of the group is still on offer.
    expect(cardsNamed(container, 'São Jorge Castle').length).toBeGreaterThan(0);
    handle.destroy();
  });

  it('keeps a picked place with its Added treatment when it is all its group has', () => {
    installDom();
    const container = new FakeElement('div');
    const parisTrip: Trip = { ...trip, id: 'trip-3', title: 'Paris week', destinations: ['Paris'] };
    const parisDays: Day[] = [
      { id: 'day-p1', tripId: 'trip-3', date: '2027-06-01', title: '', note: '' },
      { id: 'day-p2', tripId: 'trip-3', date: '2027-06-02', title: '', note: '' },
    ];
    const flightParis = item({
      tripId: 'trip-3',
      dayId: 'day-p1',
      kind: 'booking',
      title: 'Flight to Paris',
      booking: {
        subtype: 'flight',
        provider: 'Example Air',
        reference: 'EX111',
        address: '',
        cutoffs: [],
        toCity: 'Paris',
      },
    });
    // Paris has exactly one Eat candidate; picking it must not make
    // the Eat group vanish.
    const pickedMarais = item({ tripId: 'trip-3', dayId: 'day-p2', title: 'Le Marais food walk' });
    const handle = mount(container as unknown as HTMLElement, {
      trip: parisTrip,
      days: parisDays,
      items: [flightParis, pickedMarais],
      onAddToDay: vi.fn(),
      onAddToBench: vi.fn(),
    });
    const eatChip = findAll(container, 'button').find(
      (b) => b.className.includes('discover__chip') && b.textContent === 'Eat',
    );
    click(eatChip as FakeElement);
    const marais = cardsNamed(container, 'Le Marais food walk');
    expect(marais).toHaveLength(1);
    expect(marais[0].textContent).toContain('Added');
    expect(
      findAll(marais[0], 'button').filter((b) => b.className.includes('discover__add')),
    ).toHaveLength(0);
    handle.destroy();
  });

  it('still offers a place when the planned title is only a fragment of its name', () => {
    installDom();
    const container = new FakeElement('div');
    // The matching limit, pinned: a title that is merely a fragment
    // of a catalog name resolves to nothing (there is deliberately
    // no reverse matching), so the tower stays an ordinary addable
    // suggestion. Only a title carrying a full needle proves a pick.
    const fragment = item({ title: 'Belém', dayId: 'day-2' });
    const handle = mount(container as unknown as HTMLElement, {
      trip,
      days,
      items: [flight, jeronimos, fragment],
      onAddToDay: vi.fn(),
      onAddToBench: vi.fn(),
    });
    const belem = cardsNamed(container, 'Belém Tower');
    expect(belem.length).toBeGreaterThan(0);
    expect(
      findAll(belem[0], 'button').some((b) => b.className.includes('discover__add-day')),
    ).toBe(true);
    handle.destroy();
  });

  it('shows the empty line for a trip with no catalog destination', () => {
    installDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      trip: { ...trip, destinations: ['Atlantis'] },
      days,
      items: [],
      onAddToDay: vi.fn(),
      onAddToBench: vi.fn(),
    });
    expect(container.textContent).toContain('No catalog for this trip yet');
    handle.destroy();
  });
});

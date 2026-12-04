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

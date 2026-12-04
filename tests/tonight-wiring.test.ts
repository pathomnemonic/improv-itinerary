import { describe, expect, it } from 'vitest';
import type { Day, Item, Trip } from '../src/core/types';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import { cityForDay } from '../src/core/jit';
import {
  TonightRegistry,
  tonightRegistry,
  type TonightCandidate,
  type TonightProvider,
} from '../src/services/tonight';
import { mount as mountTonightCard } from '../src/ui/tonight-card';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// Wiring test for the Tonight mount in Today: renderToday hands the
// card the day's place (cityForDay), the day's date, all of the trip's
// days, the day's items, and its bench. With a registered provider and
// a surviving candidate the card appears; with the shipped empty
// registry it renders nothing at all.

const trip: Trip = {
  id: 'trip_1',
  title: 'Iberia in spring',
  startDate: '2027-01-10',
  endDate: '2027-01-10',
  destinations: ['Lisbon'],
  createdBy: 'user_1',
  createdAtISO: '2027-03-01T00:00:00Z',
};

const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2027-01-10', title: 'Lisbon', note: '' };

function item(over: Partial<Item> & { id: string }): Item {
  return {
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Item ' + over.id,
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
    createdAtISO: '2027-03-01T00:00:00.000Z',
    ...over,
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('Tonight card mount in Today (the renderToday seam)', () => {
  it('appears with a fake registered provider and a surviving candidate', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    await repo.saveTrip(trip);
    await repo.saveDay(day);
    const planned = item({ id: 'item_walk', title: 'Alfama walk', startMin: 600, endMin: 660 });
    const benchItem = item({ id: 'item_bench', kind: 'bench', title: 'Sunset River Cruise' });
    await repo.saveItem(planned);
    await repo.saveItem(benchItem);

    const days = await repo.listDays(trip.id);
    const items = await repo.listItems(day.id);

    const seen: { place: string; dateISO: string }[] = [];
    const provider: TonightProvider = {
      name: 'Fake Listings',
      fetchTonight: async (place: string, dateISO: string) => {
        seen.push({ place, dateISO });
        const candidates: TonightCandidate[] = [
          {
            title: 'Rooftop Cinema',
            kind: 'Film',
            place: 'Hilltop Arena',
            startsAtISO: '2027-01-10T20:00:00',
            sourceUrl: 'https://listings.example.test/rooftop-cinema',
          },
          // Already on the bench: excluded by the filter, by construction.
          {
            title: 'Sunset River Cruise',
            kind: 'Boat',
            place: 'River Pier',
            startsAtISO: '2027-01-10T18:00:00',
            sourceUrl: 'https://listings.example.test/cruise',
          },
        ];
        return candidates;
      },
    };
    const registry = new TonightRegistry();
    registry.register(provider);

    installFakeDocument();
    const container = new FakeElement('div');
    // Exactly the options renderToday passes, with the test registry
    // standing in for the shared one the shell uses by default.
    const handle = mountTonightCard(container as unknown as HTMLElement, {
      place: cityForDay(day, items)?.city ?? day.title,
      dateISO: day.date,
      days,
      items,
      bench: items.filter((i) => i.kind === 'bench'),
      registry,
    });
    await flush();

    expect(seen).toEqual([{ place: 'Lisbon', dateISO: '2027-01-10' }]);
    const sections = findAll(container, 'SECTION');
    expect(sections).toHaveLength(1);
    expect(sections[0].className).toBe('tonight-card');
    expect(container.textContent).toContain('Tonight near you');
    expect(container.textContent).toContain('Rooftop Cinema');
    expect(container.textContent).toContain('From Fake Listings');
    expect(container.textContent).not.toContain('Sunset River Cruise');
    handle.destroy();
    expect(container.children).toHaveLength(0);
  });

  it('renders nothing with the shipped empty registry', async () => {
    expect(tonightRegistry.hasProviders()).toBe(false);
    installFakeDocument();
    const container = new FakeElement('div');
    // No registry passed: the shared registry the shell mounts with.
    const handle = mountTonightCard(container as unknown as HTMLElement, {
      place: 'Lisbon',
      dateISO: day.date,
      days: [day],
      items: [],
      bench: [],
    });
    await flush();
    expect(container.children).toHaveLength(0);
    expect(container.textContent).toBe('');
    handle.destroy();
  });
});

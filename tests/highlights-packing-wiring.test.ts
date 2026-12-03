import { describe, expect, it } from 'vitest';
import type { Day, Item, Trip } from '../src/core/types';
import { buildDefaultPackingItems } from '../src/core/packing';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import { promoteHighlight } from '../src/core/highlights';
import { mount as mountHighlights } from '../src/ui/highlights';
import { mount as mountPacking } from '../src/ui/packing';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// Wiring tests for the two new views: the highlights view renders the
// place groups from repo data and its promote button hands the core
// promotion's target day to the caller; the caller then saves the
// patched bench item through the repo, which is the seam the app
// route uses. The packing view renders the seeded list and reports
// add, toggle, and remove taps.

const trip: Trip = {
  id: 'trip_1',
  title: 'Portugal in March',
  startDate: '2027-03-12',
  endDate: '2027-03-13',
  destinations: ['Lisbon'],
  createdBy: 'user_1',
  createdAtISO: '2026-11-01T00:00:00.000Z',
};

const days: Day[] = [
  { id: 'day_1', tripId: 'trip_1', date: '2027-03-12', title: 'Lisbon', note: '' },
  { id: 'day_2', tripId: 'trip_1', date: '2027-03-13', title: 'Lisbon', note: '' },
];

function benchItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'item_1',
    tripId: 'trip_1',
    dayId: 'day_2',
    kind: 'bench',
    title: 'Belém Tower',
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: 60,
    leaveByBufferMin: null,
    conditions: {},
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 10,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'shared',
    createdAtISO: '2026-11-01T00:00:00.000Z',
    ...overrides,
  };
}

function buttonsByAction(root: FakeElement, action: string): FakeElement[] {
  return findAll(root, 'BUTTON').filter((b) => b.dataset.action === action);
}

describe('highlights view wiring', () => {
  it('renders place groups and promotes into today through the repo seam', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    await repo.saveTrip(trip);
    for (const day of days) await repo.saveDay(day);
    await repo.saveItem(benchItem());

    const items = await repo.listTripItems(trip.id);
    installFakeDocument();
    const container = new FakeElement('div');
    const promoted: { itemId: string; targetDayId: string }[] = [];
    const handle = mountHighlights(container as unknown as HTMLElement, {
      trip,
      days,
      items,
      currentDayId: 'day_1',
      onPromote: (itemId, targetDayId) => promoted.push({ itemId, targetDayId }),
    });

    const headings = findAll(container, 'H3');
    expect(headings.map((h) => h.textContent)).toEqual(['Lisbon']);
    expect(findAll(container, 'LI')).toHaveLength(1);
    const promoteButtons = buttonsByAction(container, 'highlight-promote');
    expect(promoteButtons).toHaveLength(1);
    promoteButtons[0].dispatch('click', {});
    expect(promoted).toEqual([{ itemId: 'item_1', targetDayId: 'day_1' }]);
    handle.destroy();
    expect(container.children.length).toBe(0);

    // The route's half of the seam: apply the core promotion and save.
    const target = days.find((d) => d.id === promoted[0].targetDayId)!;
    const promotion = promoteHighlight(await repo.listTripItems(trip.id), 'item_1', target);
    await repo.saveItem(promotion!.item);
    await repo.logEvent(trip.id, 'item_1', 'promoted', 'Promoted from Highlights');
    const dayOneBench = (await repo.listItems('day_1')).filter((i) => i.kind === 'bench');
    expect(dayOneBench.map((i) => i.id)).toEqual(['item_1']);
    const events = await repo.listEvents(trip.id);
    expect(events.map((e) => e.type)).toEqual(['promoted']);
  });

  it('shows the empty state when a trip has no highlights', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const handle = mountHighlights(container as unknown as HTMLElement, {
      trip,
      days,
      items: [],
      currentDayId: null,
    });
    expect(container.textContent).toContain('No highlights yet');
    handle.destroy();
  });
});

describe('packing view wiring', () => {
  it('renders the seeded list with the budget and reports taps', () => {
    let n = 0;
    const items = buildDefaultPackingItems('trip_1', 'user_1', {
      makeId: (p) => p + '_' + ++n,
      atISO: '2026-11-01T00:00:00.000Z',
    });
    installFakeDocument();
    const container = new FakeElement('div');
    const calls: string[] = [];
    const handle = mountPacking(container as unknown as HTMLElement, {
      items,
      onAdd: (label) => calls.push('add:' + label),
      onToggle: (id) => calls.push('toggle:' + id),
      onRemove: (id) => calls.push('remove:' + id),
    });

    expect(container.textContent).toContain('Light packing budget: 7 kg');
    expect(container.textContent).toContain('0 of ' + items.length + ' packed');
    expect(findAll(container, 'LI')).toHaveLength(items.length);

    buttonsByAction(container, 'packing-toggle')[0].dispatch('click', {});
    buttonsByAction(container, 'packing-remove')[0].dispatch('click', {});
    expect(calls).toEqual(['toggle:pack_1', 'remove:pack_1']);

    const input = findAll(container, 'INPUT')[0];
    input.value = 'Rain cover';
    buttonsByAction(container, 'packing-add')[0].dispatch('click', {});
    expect(calls[2]).toBe('add:Rain cover');
    handle.destroy();
    expect(container.children.length).toBe(0);
  });

  it('duplicate guard: clears input and disables button so a second tap is ignored', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const calls: string[] = [];
    const handle = mountPacking(container as unknown as HTMLElement, {
      items: [],
      onAdd: (label) => calls.push('add:' + label),
    });

    const input = findAll(container, 'INPUT')[0];
    const addBtn = buttonsByAction(container, 'packing-add')[0];

    // Type a label and click Add.
    input.value = 'Sunscreen';
    addBtn.dispatch('click', {});
    expect(calls).toEqual(['add:Sunscreen']);

    // The input must now be empty and the button disabled, so a
    // second click before the host's update() re-render is harmless.
    expect(input.value).toBe('');
    expect(addBtn.disabled).toBe(true);

    // A second click must not produce a duplicate call.
    addBtn.dispatch('click', {});
    expect(calls).toEqual(['add:Sunscreen']);

    // After the host round-trips and calls update(), the UI rebuilds
    // fresh and the button is enabled again with an empty input.
    handle.update({
      items: [
        {
          id: 'pk_new',
          tripId: 'trip_1',
          label: 'Sunscreen',
          done: false,
          sortOrder: 0,
          createdBy: 'user_1',
          createdAtISO: '2026-12-01T00:00:00.000Z',
          updatedAtISO: '2026-12-01T00:00:00.000Z',
        } as never,
      ],
      onAdd: (label) => calls.push('add:' + label),
    });

    const freshInput = findAll(container, 'INPUT')[0];
    const freshBtn = buttonsByAction(container, 'packing-add')[0];
    expect(freshInput.value).toBe('');
    expect(freshBtn.disabled).toBeFalsy();

    handle.destroy();
  });
});

// Defect 30 swap gate: the swap driven through the real dispatcher
// (substitute-open, swap-in, swap-in-confirm), as one undoable act
// recorded through the edit undo seam, its undo through applyEditUndo
// restoring both items, booking preservation, conditions untouched,
// the note carrying the target's day date, and the multi-target
// reduction. Fictional data.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../src/ui/app';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { applyEditUndo } from '../src/services/apply-edit-undo';
import { editUndoFromEntry } from '../src/core/undo';
import type { Day, Item, Trip } from '../src/core/types';
import type { ParseService } from '../src/services/parse';
import type { LocateService, NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';

class StubRoot {
  innerHTML = '';
  querySelector(): null {
    return null;
  }
  querySelectorAll(): unknown[] {
    return [];
  }
}

type AppActions = {
  handleAction(data: Record<string, string>, el: unknown): Promise<void>;
};

const TRIP: Trip = {
  id: 'trip_sw',
  title: 'Swap Gate Trip',
  startDate: '2027-08-01',
  endDate: '2027-08-02',
  destinations: [],
  createdBy: 'user_1',
  createdAtISO: '2027-01-01T00:00:00Z',
};

const DAY: Day = { id: 'day_sw', tripId: TRIP.id, date: '2027-08-01', title: 'Swap day', note: '' };

function mkItem(over: Partial<Item> & { id: string }): Item {
  return {
    tripId: TRIP.id,
    dayId: DAY.id,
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
    createdAtISO: '2027-01-01T00:00:00Z',
    ...over,
  };
}

let repo: Repo;
let app: App;
let views: AppActions;
let root: StubRoot;

beforeEach(async () => {
  (globalThis as { location?: unknown }).location = { hash: '#/trip/trip_sw' };
  (globalThis as { window?: unknown }).window = {
    scrollTo: () => undefined,
    addEventListener: () => undefined,
  };
  const backing = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => backing.get(k) ?? null,
    setItem: (k: string, v: string) => { backing.set(k, v); },
    removeItem: (k: string) => { backing.delete(k); },
  };
  const store = new MemoryStore();
  await store.init();
  repo = new Repo(store);
  await repo.saveTrip(TRIP);
  await repo.saveDay(DAY);
  root = new StubRoot();
  app = new App(
    root as unknown as HTMLElement,
    repo,
    {} as unknown as ParseService,
    { directionsUrl: (q: string) => 'https://maps.example/?q=' + encodeURIComponent(q) } as unknown as LocateService,
    { notify: async () => undefined } as unknown as NotifyService,
    {} as unknown as VaultService,
  );
  views = app as unknown as AppActions;
});

afterEach(() => {
  delete (globalThis as { location?: unknown }).location;
  delete (globalThis as { window?: unknown }).window;
  delete (globalThis as { localStorage?: unknown }).localStorage;
});

describe('substitute swap through the dispatcher', () => {
  it('substitute-open renders the idea row with a Swap in button', async () => {
    const target = mkItem({ id: 'sw_tgt', title: 'River cruise', startMin: 600, endMin: 720, sortOrder: 10 });
    const idea = mkItem({
      id: 'sw_idea',
      title: 'Lake boat',
      kind: 'bench',
      startMin: null,
      durationMin: 90,
      sortOrder: 20,
      substituteForIds: ['sw_tgt'],
      conditions: { weather: 'rain' },
    });
    await repo.saveItem(target);
    await repo.saveItem(idea);
    await app.render();
    // Open the chip
    await views.handleAction({ action: 'substitute-open', item: 'sw_idea', target: 'sw_tgt' }, null);
    expect(root.innerHTML).toContain('Swap in');
    expect(root.innerHTML).toContain('Lake boat');
  });

  it('swap-in arms but changes no data', async () => {
    const target = mkItem({ id: 'sw_tgt2', title: 'River cruise', startMin: 600, endMin: 720, sortOrder: 10 });
    const idea = mkItem({
      id: 'sw_idea2',
      title: 'Lake boat',
      kind: 'bench',
      startMin: null,
      durationMin: 90,
      sortOrder: 20,
      substituteForIds: ['sw_tgt2'],
      conditions: { weather: 'rain' },
    });
    await repo.saveItem(target);
    await repo.saveItem(idea);
    await app.render();
    await views.handleAction({ action: 'substitute-open', item: 'sw_idea2', target: 'sw_tgt2' }, null);
    await views.handleAction({ action: 'swap-in', item: 'sw_idea2', target: 'sw_tgt2' }, null);
    // Nothing changed in the store
    const items = await repo.listTripItems(TRIP.id);
    const freshIdea = items.find((i) => i.id === 'sw_idea2')!;
    const freshTarget = items.find((i) => i.id === 'sw_tgt2')!;
    expect(freshIdea.kind).toBe('bench');
    expect(freshTarget.status).toBe('planned');
  });

  it('swap-in-confirm executes the swap correctly', async () => {
    const bookingDetails = { subtype: 'tour' as const, provider: 'Fictionville Tours', reference: 'FV-123', address: '1 River St', cutoffs: [] };
    const target = mkItem({
      id: 'sw_tgt3',
      title: 'River cruise',
      startMin: 600,
      endMin: 720,
      sortOrder: 10,
      kind: 'booking',
      booking: bookingDetails,
      notes: 'Bring sunscreen.',
    });
    const idea = mkItem({
      id: 'sw_idea3',
      title: 'Lake boat',
      kind: 'bench',
      startMin: null,
      durationMin: 90,
      sortOrder: 20,
      substituteForIds: ['sw_tgt3'],
      conditions: { weather: 'rain' },
    });
    await repo.saveItem(target);
    await repo.saveItem(idea);
    await app.render();
    await views.handleAction({ action: 'substitute-open', item: 'sw_idea3', target: 'sw_tgt3' }, null);
    await views.handleAction({ action: 'swap-in', item: 'sw_idea3', target: 'sw_tgt3' }, null);
    await views.handleAction({ action: 'swap-in-confirm', item: 'sw_idea3', target: 'sw_tgt3' }, null);

    const items = await repo.listTripItems(TRIP.id);
    const swappedIdea = items.find((i) => i.id === 'sw_idea3')!;
    const swappedTarget = items.find((i) => i.id === 'sw_tgt3')!;

    // The idea is now an anchor on the target's day with the target's former startMin
    expect(swappedIdea.kind).toBe('anchor');
    expect(swappedIdea.dayId).toBe(DAY.id);
    expect(swappedIdea.startMin).toBe(600);
    // Its own duration applies
    expect(swappedIdea.endMin).toBe(600 + 90);
    // substituteForIds empty
    expect(swappedIdea.substituteForIds ?? []).toEqual([]);
    // Conditions are untouched
    expect(swappedIdea.conditions).toEqual({ weather: 'rain' });

    // The target is dropped
    expect(swappedTarget.status).toBe('dropped');
    // Booking preserved
    expect(swappedTarget.booking).toEqual(bookingDetails);
    // Notes end with the swap note carrying the TARGET'S DAY date
    expect(swappedTarget.notes).toContain('Swapped out for Lake boat on 2027-08-01.');

    // Exactly one new undo entry of kind 'edit'
    const history = await repo.undoHistory().list(TRIP.id);
    const swapEntries = history.filter((e) => e.label.includes('Swapped in'));
    expect(swapEntries).toHaveLength(1);
    expect(swapEntries[0].kind).toBe('edit');
    expect(swapEntries[0].label).toBe('Swapped in Lake boat');

    // Undo restores both items
    const payload = editUndoFromEntry(swapEntries[0]);
    expect(payload).not.toBeNull();
    const store = (repo as unknown as { store: { get: Function; put: Function; remove: Function } }).store;
    const result = await applyEditUndo(store as never, payload!);
    expect(result.restored.length).toBe(2);
    expect(result.skipped.length).toBe(0);

    // After undo, both items are back to their before state
    const afterUndo = await repo.listTripItems(TRIP.id);
    const restoredIdea = afterUndo.find((i) => i.id === 'sw_idea3')!;
    const restoredTarget = afterUndo.find((i) => i.id === 'sw_tgt3')!;
    expect(restoredIdea.kind).toBe('bench');
    expect(restoredIdea.substituteForIds).toEqual(['sw_tgt3']);
    expect(restoredTarget.status).toBe('planned');
    expect(restoredTarget.notes).toBe('Bring sunscreen.');
  });

  it('multi-target: swapping through the first keeps the second id in substituteForIds', async () => {
    const target1 = mkItem({ id: 'mt_tgt1', title: 'Morning walk', startMin: 540, endMin: 600, sortOrder: 10 });
    const target2 = mkItem({ id: 'mt_tgt2', title: 'Evening stroll', startMin: 1080, endMin: 1140, sortOrder: 15 });
    const idea = mkItem({
      id: 'mt_idea',
      title: 'Museum day',
      kind: 'bench',
      startMin: null,
      durationMin: 60,
      sortOrder: 20,
      substituteForIds: ['mt_tgt1', 'mt_tgt2'],
      conditions: { weather: 'rain' },
    });
    await repo.saveItem(target1);
    await repo.saveItem(target2);
    await repo.saveItem(idea);
    await app.render();
    await views.handleAction({ action: 'substitute-open', item: 'mt_idea', target: 'mt_tgt1' }, null);
    await views.handleAction({ action: 'swap-in', item: 'mt_idea', target: 'mt_tgt1' }, null);
    await views.handleAction({ action: 'swap-in-confirm', item: 'mt_idea', target: 'mt_tgt1' }, null);

    const items = await repo.listTripItems(TRIP.id);
    const swappedIdea = items.find((i) => i.id === 'mt_idea')!;
    expect(swappedIdea.kind).toBe('anchor');
    // The second target id is kept
    expect(swappedIdea.substituteForIds).toEqual(['mt_tgt2']);
    // The first target is dropped
    const t1 = items.find((i) => i.id === 'mt_tgt1')!;
    expect(t1.status).toBe('dropped');
    // The second target is untouched
    const t2 = items.find((i) => i.id === 'mt_tgt2')!;
    expect(t2.status).toBe('planned');
  });
});

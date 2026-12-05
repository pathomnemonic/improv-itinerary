import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../src/ui/app';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { isLowPowerEnabled, setLowPowerEnabled } from '../src/ui/now-screen';
import type { Day, Item, Trip } from '../src/core/types';
import type { ParseService } from '../src/services/parse';
import type { LocateService, NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';

// The Itinerary (Plan) view's Simple view button: it shares the
// low-power action with Today's quickbar, whose flag switches
// Today to the Now screen plus the plain day list. On the
// Itinerary view itself the flag changed nothing the traveler
// could see: renderTrip never read it, so the click re rendered
// the same rich day cards and the button read as dead. These
// tests drive the full render against a recording root (the
// render-generation pattern: querySelector finds nothing, every
// mount is skipped, and the observable effect is the innerHTML).

class RecordingRoot {
  innerHTML = '';
  querySelector(): null {
    return null;
  }
  querySelectorAll(): unknown[] {
    return [];
  }
}

const TRIP: Trip = {
  id: 'trip_1',
  title: 'Simple View Trip',
  startDate: '2027-05-14',
  endDate: '2027-05-15',
  destinations: ['Lisbon'],
  createdBy: 'user_1',
  createdAtISO: '2026-11-01T00:00:00Z',
};

const DAY_1: Day = { id: 'day_1', tripId: TRIP.id, date: '2027-05-14', title: 'Arrival', note: '' };
const DAY_2: Day = { id: 'day_2', tripId: TRIP.id, date: '2027-05-15', title: 'Old town', note: '' };

function makeItem(over: Partial<Item> & { id: string }): Item {
  return {
    tripId: TRIP.id,
    dayId: DAY_1.id,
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
    createdAtISO: '2026-11-01T00:00:00Z',
    ...over,
  };
}

type AppActions = {
  handleAction(data: Record<string, string>, el: unknown): Promise<void>;
};

let repo: Repo;
let root: RecordingRoot;
let app: App;
let actions: AppActions;

beforeEach(async () => {
  (globalThis as { location?: unknown }).location = { hash: '#/trip/trip_1' };
  (globalThis as { window?: unknown }).window = {
    scrollTo: () => undefined,
    addEventListener: () => undefined,
  };
  const backing = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => backing.get(k) ?? null,
    setItem: (k: string, v: string) => {
      backing.set(k, v);
    },
    removeItem: (k: string) => {
      backing.delete(k);
    },
  };
  const store = new MemoryStore();
  await store.init();
  repo = new Repo(store);
  await repo.saveTrip(TRIP);
  await repo.saveDay(DAY_1);
  await repo.saveDay(DAY_2);
  await repo.saveItem(makeItem({ id: 'item_1', title: 'Morning anchor', startMin: 540, endMin: 600 }));
  await repo.saveItem(
    makeItem({ id: 'item_2', dayId: DAY_2.id, title: 'Castle visit', startMin: 600, endMin: 660 }),
  );
  root = new RecordingRoot();
  app = new App(
    root as unknown as HTMLElement,
    repo,
    {} as unknown as ParseService,
    {} as unknown as LocateService,
    { notify: async () => undefined } as unknown as NotifyService,
    { list: async () => [] } as unknown as VaultService,
  );
  actions = app as unknown as AppActions;
});

afterEach(() => {
  delete (globalThis as { location?: unknown }).location;
  delete (globalThis as { window?: unknown }).window;
  delete (globalThis as { localStorage?: unknown }).localStorage;
});

describe('Itinerary Simple view toggle', () => {
  it('renders the rich day cards while the mode is off', async () => {
    await app.render();
    expect(root.innerHTML).toContain('plan-row');
    expect(root.innerHTML).toContain('Simple view');
    expect(root.innerHTML).not.toContain('simple-day-day_1');
  });

  it('simplifies the day list while the mode is on', async () => {
    setLowPowerEnabled(true);
    await app.render();
    // Each day is a plain list host (the day list mount fills it,
    // as on Today), not the rich day card.
    expect(root.innerHTML).toContain('id="simple-day-day_1"');
    expect(root.innerHTML).toContain('id="simple-day-day_2"');
    expect(root.innerHTML).not.toContain('plan-row');
    // The button offers the way back while the mode is on.
    expect(root.innerHTML).toContain('Full view');
  });

  it('the button toggles the mode and the rendering follows', async () => {
    await app.render();
    expect(isLowPowerEnabled()).toBe(false);
    await actions.handleAction({ action: 'low-power' }, null);
    expect(isLowPowerEnabled()).toBe(true);
    expect(root.innerHTML).toContain('id="simple-day-day_1"');
    expect(root.innerHTML).not.toContain('plan-row');
    await actions.handleAction({ action: 'low-power' }, null);
    expect(isLowPowerEnabled()).toBe(false);
    expect(root.innerHTML).toContain('plan-row');
  });
});

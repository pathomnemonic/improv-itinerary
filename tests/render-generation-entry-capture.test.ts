import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../src/ui/app';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { todayIso } from '../src/core/time';
import { setLowPowerEnabled } from '../src/ui/now-screen';
import type { Day, Item, Trip } from '../src/core/types';
import type { ParseService } from '../src/services/parse';
import type { LocateService, NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';

// Regression tests for the render generation entry capture fix
// (code pass 2, slice 40, GPT 11): render() increments renderSeq
// synchronously at entry, but renderToday used to capture its
// generation only after getTrip, listDays, listItems, and two
// innerHTML writes, so an invocation overlapped by a newer
// navigation adopted the newer generation at capture and could
// still write its scaffold over the current route. The low power
// path wrote after its awaits with no capture at all, and
// renderHome and renderStartup had no capture either. The fix
// captures the generation at the top of each of the three entries
// and checks it before the first DOM write and before mounting.
//
// The suite has no DOM pattern for a full App render, so these
// tests drive render() itself against a recording root whose
// querySelector finds nothing: every mount is skipped, and the
// only observable effect of a render is its innerHTML writes,
// which is exactly the effect the defect corrupts.

class RecordingRoot {
  private html = '';
  writeCount = 0;
  get innerHTML(): string {
    return this.html;
  }
  set innerHTML(value: string) {
    this.html = value;
    this.writeCount++;
  }
  querySelector(): null {
    return null;
  }
  querySelectorAll(): unknown[] {
    return [];
  }
}

const TODAY = todayIso();

const TRIP: Trip = {
  id: 'trip_1',
  title: 'Generation Trip',
  startDate: TODAY,
  endDate: TODAY,
  destinations: ['Lisbon'],
  createdBy: 'user_1',
  createdAtISO: '2026-12-01T00:00:00Z',
};

const DAY: Day = {
  id: 'day_1',
  tripId: TRIP.id,
  date: TODAY,
  title: '',
  note: '',
};

function makeItem(over: Partial<Item> & { id: string }): Item {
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
    createdAtISO: '2026-12-01T00:00:00Z',
    ...over,
  };
}

let repo: Repo;
let root: RecordingRoot;
let app: App;

beforeEach(async () => {
  (globalThis as { location?: unknown }).location = { hash: '#/trip/trip_1/today' };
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
  await repo.saveDay(DAY);
  await repo.saveItem(makeItem({ id: 'item_1', title: 'Morning anchor', startMin: 540, endMin: 600 }));
  root = new RecordingRoot();
  app = new App(
    root as unknown as HTMLElement,
    repo,
    {} as unknown as ParseService,
    {} as unknown as LocateService,
    { notify: async () => undefined } as unknown as NotifyService,
    { list: async () => [] } as unknown as VaultService,
  );
});

// Gate one repo method: its first call parks on a promise the test
// releases by hand, and the test learns when that call has arrived.
// Later calls pass straight through to the real repo.
function gateFirstCall<K extends 'getTrip' | 'listTripItems' | 'listTrips'>(
  method: K,
): { hit: Promise<void>; release: () => void } {
  let releaseGate!: () => void;
  let markHit!: () => void;
  const gate = new Promise<void>((res) => {
    releaseGate = res;
  });
  const hit = new Promise<void>((res) => {
    markHit = res;
  });
  const original = repo[method].bind(repo) as (...args: unknown[]) => Promise<unknown>;
  let calls = 0;
  (repo as unknown as Record<string, unknown>)[method] = async (...args: unknown[]) => {
    calls++;
    if (calls === 1) {
      markHit();
      await gate;
    }
    return original(...args);
  };
  return { hit, release: releaseGate };
}

describe('render generation entry capture', () => {
  it('a renderToday overlapped at getTrip never writes over the newer render', async () => {
    const gate = gateFirstCall('getTrip');
    const stale = app.render();
    await gate.hit;
    await app.render();
    const writes = root.writeCount;
    const html = root.innerHTML;
    expect(writes).toBeGreaterThan(0);
    gate.release();
    await stale;
    expect(root.writeCount).toBe(writes);
    expect(root.innerHTML).toBe(html);
  });

  it('the low power path checks its entry generation after its awaits', async () => {
    setLowPowerEnabled(true);
    const gate = gateFirstCall('listTripItems');
    const stale = app.render();
    await gate.hit;
    await app.render();
    const writes = root.writeCount;
    const html = root.innerHTML;
    expect(writes).toBeGreaterThan(0);
    gate.release();
    await stale;
    expect(root.writeCount).toBe(writes);
    expect(root.innerHTML).toBe(html);
  });

  it('a renderHome overlapped at listTrips never writes over the newer render', async () => {
    (globalThis as { location: { hash: string } }).location.hash = '#/';
    const gate = gateFirstCall('listTrips');
    const stale = app.render();
    await gate.hit;
    await app.render();
    const writes = root.writeCount;
    const html = root.innerHTML;
    expect(writes).toBeGreaterThan(0);
    gate.release();
    await stale;
    expect(root.writeCount).toBe(writes);
    expect(root.innerHTML).toBe(html);
  });

  it('an unoverlapped renderToday still writes its scaffold', async () => {
    await app.render();
    expect(root.writeCount).toBeGreaterThan(0);
    expect(root.innerHTML).toContain('Back to Lisbon trip');
  });
});

// Watch bridge (fleet slice 1): the phone side hands the core's
// plan to an injected writer, clears it on sign out, and never
// lets a failure reach the app. Fictional data throughout.

import { afterEach, describe, expect, it } from 'vitest';
import { buildWatchPlan } from '../src/core/watch';
import type { Day, Item, Trip } from '../src/core/types';
import {
  clearWatchPlan,
  publishWatchPlan,
  readPublishedWatchPlan,
  type WatchPlanWriter,
} from '../src/services/watch-bridge';

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(k: string): string | null {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.map.set(k, v);
  }
  removeItem(k: string): void {
    this.map.delete(k);
  }
}

afterEach(() => {
  delete (globalThis as { localStorage?: unknown }).localStorage;
});

const trips: Trip[] = [
  {
    id: 't1', title: 'Lisbon and Porto', startDate: '2027-05-13', endDate: '2027-05-21',
    destinations: [], createdBy: 'test', createdAtISO: '2026-01-01T00:00:00.000Z',
  },
];
const days: Day[] = [{ id: 'd1', tripId: 't1', date: '2027-05-15', title: '', note: '' }];
const items: Item[] = [
  {
    id: 'a', tripId: 't1', dayId: 'd1', kind: 'anchor', title: 'Monastery', notes: 'PRIVATE NOTE',
    startMin: 540, endMin: 600, durationMin: null, leaveByBufferMin: null, conditions: null,
    booking: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: 0,
    costAmount: null, costCurrency: null, createdBy: 'test', visibility: 'private',
    createdAtISO: '2026-01-01T00:00:00.000Z',
  },
];
const plan = buildWatchPlan(trips, days, items, '2027-05-15', '2027-05-15T07:00:00Z', {
  zone: 'Europe/Lisbon',
})!;

function recorder() {
  const writes: string[] = [];
  let clears = 0;
  const writer: WatchPlanWriter = {
    write: async (json) => {
      writes.push(json);
    },
    clear: async () => {
      clears++;
    },
  };
  return { writer, writes, clears: () => clears };
}

describe('publishWatchPlan', () => {
  it('writes exactly the buildWatchPlan output as JSON', async () => {
    const r = recorder();
    const res = await publishWatchPlan(plan, r.writer);
    expect(r.writes).toEqual([JSON.stringify(plan)]);
    expect(res).toEqual({ written: true, json: JSON.stringify(plan) });
    expect(JSON.parse(r.writes[0])).toEqual(plan);
  });

  it('does not write when the plan is null', async () => {
    const r = recorder();
    const res = await publishWatchPlan(null, r.writer);
    expect(r.writes).toEqual([]);
    expect(res).toEqual({ written: false, json: null });
  });

  it('swallows a write failure and reports it', async () => {
    const writer: WatchPlanWriter = {
      write: async () => {
        throw new Error('no watch paired');
      },
      clear: async () => {},
    };
    const res = await publishWatchPlan(plan, writer);
    expect(res.written).toBe(false);
    expect(res.error).toBe('no watch paired');
    expect(res.json).toBe(JSON.stringify(plan));
  });

  it('reports non-Error rejections too', async () => {
    const writer: WatchPlanWriter = {
      write: () => Promise.reject('boom'),
      clear: async () => {},
    };
    expect((await publishWatchPlan(plan, writer)).error).toBe('boom');
  });
});

describe('clearWatchPlan (the sign out clear)', () => {
  it('calls the writer clear once', async () => {
    const r = recorder();
    expect(await clearWatchPlan(r.writer)).toEqual({ cleared: true });
    expect(r.clears()).toBe(1);
  });

  it('swallows a clear failure and reports it', async () => {
    const writer: WatchPlanWriter = {
      write: async () => {},
      clear: async () => {
        throw new Error('bridge down');
      },
    };
    expect(await clearWatchPlan(writer)).toEqual({ cleared: false, error: 'bridge down' });
  });
});

describe('the app writer and the reader', () => {
  it('publishes to localStorage, reads back, and clear removes it', async () => {
    (globalThis as { localStorage?: unknown }).localStorage = new MemoryStorage();
    const res = await publishWatchPlan(plan);
    // The web plugin stub accepts the call; the local copy landed.
    expect(res.written).toBe(true);
    expect(readPublishedWatchPlan()).toEqual(plan);
    await clearWatchPlan();
    expect(readPublishedWatchPlan()).toBeNull();
  });

  it('reads null when nothing was published or storage is unavailable', () => {
    expect(readPublishedWatchPlan()).toBeNull();
    (globalThis as { localStorage?: unknown }).localStorage = new MemoryStorage();
    expect(readPublishedWatchPlan()).toBeNull();
  });

  it('ignores an unreadable or wrong-version stored plan', () => {
    const store = new MemoryStorage();
    (globalThis as { localStorage?: unknown }).localStorage = store;
    store.setItem('improv-itinerary.watch-plan', '{not json');
    expect(readPublishedWatchPlan()).toBeNull();
    store.setItem('improv-itinerary.watch-plan', JSON.stringify({ ...plan, version: 99 }));
    expect(readPublishedWatchPlan()).toBeNull();
  });
});

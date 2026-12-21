// G15: sign out clears every surface.

import { describe, expect, it } from 'vitest';
import {
  clearGlance,
  readPublishedGlance,
  publishGlance,
} from '../src/services/widget-bridge';
import {
  clearWatchPlan,
  readPublishedWatchPlan,
  publishWatchPlan,
  clearFollow,
  readPublishedFollow,
  publishFollow,
} from '../src/services/watch-bridge';
import {
  endLiveActivity,
  isLiveActivityRunning,
  _resetForTests,
} from '../src/services/live-activity-bridge';
import { buildGlance, type Glance } from '../src/core/glance';
import { buildWatchPlan } from '../src/core/watch';
import type { Day, Item, Trip } from '../src/core/types';

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(k: string): string | null { return this.map.get(k) ?? null; }
  setItem(k: string, v: string): void { this.map.set(k, v); }
  removeItem(k: string): void { this.map.delete(k); }
}

const trips: Trip[] = [{
  id: 't1', title: 'Test', startDate: '2027-05-13', endDate: '2027-05-21',
  destinations: [], createdBy: 'test', createdAtISO: '2026-01-01T00:00:00.000Z',
}];
const days: Day[] = [{ id: 'd1', tripId: 't1', date: '2027-05-15', title: '', note: '' }];
const items: Item[] = [{
  id: 'a', tripId: 't1', dayId: 'd1', kind: 'anchor', title: 'Stop', notes: '',
  startMin: 540, endMin: 600, durationMin: null, leaveByBufferMin: null, conditions: null,
  booking: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: 0,
  costAmount: null, costCurrency: null, createdBy: 'test', visibility: 'private',
  createdAtISO: '2026-01-01T00:00:00.000Z',
}];

describe('G15: sign out clears every surface', () => {
  it('after sign out, glance, watch plan, follow, and Live Activity are all gone', async () => {
    (globalThis as { localStorage?: unknown }).localStorage = new MemoryStorage();
    _resetForTests();

    // Publish some data
    await publishGlance(buildGlance(trips, days, items, '2027-05-15', 600));
    const plan = buildWatchPlan(trips, days, items, '2027-05-15', '2027-05-15T07:00:00Z', { zone: 'Europe/Lisbon' });
    if (plan) await publishWatchPlan(plan);
    await publishFollow({ stepIndex: 0, toStepM: 100, remainingM: 500, offRouteM: 5, arrived: false });

    expect(readPublishedGlance()).not.toBeNull();
    expect(readPublishedWatchPlan()).not.toBeNull();
    expect(readPublishedFollow()).not.toBeNull();

    // Sign out clears
    await clearGlance();
    await clearWatchPlan();
    await clearFollow();
    await endLiveActivity();

    expect(readPublishedGlance()).toBeNull();
    expect(readPublishedWatchPlan()).toBeNull();
    expect(readPublishedFollow()).toBeNull();
    expect(isLiveActivityRunning()).toBe(false);

    delete (globalThis as { localStorage?: unknown }).localStorage;
  });
});

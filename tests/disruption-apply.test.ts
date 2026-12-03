import { beforeEach, describe, expect, it } from 'vitest';
import type { Day, Item } from '../src/core/types';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import { planDisruption } from '../src/core/disruption';
import { applyDisruptionPlan, undoDisruptionPlan } from '../src/services/apply-disruption';

// Wiring tests for the disruption actions on booking expansions: the
// plan the core computes is applied through the repo (items written,
// events logged), and the exact undo restores the day through the repo.

const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2025-05-10', title: 'Lisbon', note: '' };
let counter = 0;
const opts = {
  atISO: '2025-05-10T08:00:00.000Z',
  makeId: (p: string) => p + '_' + ++counter,
};

function item(over: Partial<Item> & Pick<Item, 'id' | 'kind' | 'title'>): Item {
  return {
    tripId: 'trip_1',
    dayId: 'day_1',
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
    createdAtISO: '2025-05-01T00:00:00.000Z',
    ...over,
  };
}

function fixture(): Item[] {
  return [
    item({
      id: 'train',
      kind: 'booking',
      title: 'Train to Porto',
      startMin: 870,
      endMin: 960,
      sortOrder: 1,
      booking: { subtype: 'transport', provider: 'CP', reference: 'TEST9', address: '', cutoffs: [] },
    }),
    item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 1020, endMin: 1080, sortOrder: 2 }),
    item({ id: 'dinner', kind: 'anchor', title: 'Dinner', startMin: 1140, endMin: 1200, sortOrder: 3 }),
    item({ id: 'cafe', kind: 'bench', title: 'Cafe', durationMin: 45, sortOrder: 4 }),
  ];
}

let repo: Repo;

beforeEach(async () => {
  const store = new MemoryStore();
  await store.init();
  repo = new Repo(store);
  await repo.saveDay(day);
  for (const it of fixture()) await repo.saveItem(it);
});

const byId = (items: Item[], id: string) => items.find((i) => i.id === id) as Item;

describe('applyDisruptionPlan through the repo', () => {
  it('a delay writes the shifted items and logs the reflow events', async () => {
    const before = await repo.listItems(day.id);
    const plan = planDisruption(day, before, { kind: 'delay', itemId: 'train', delayMin: 30 }, { ...opts, nowMinutes: 800 });
    const undo = await applyDisruptionPlan(repo, before, plan);
    expect(undo).toBe(plan.result.undo);

    const after = await repo.listItems(day.id);
    // The booking itself never moves; later anchors shift by the delay.
    expect(byId(after, 'train').startMin).toBe(870);
    expect(byId(after, 'museum').startMin).toBe(1050);
    expect(byId(after, 'dinner').startMin).toBe(1170);
    const events = await repo.listEvents('trip_1');
    expect(events.length).toBeGreaterThan(0);
    expect(events.every((e) => e.tripId === 'trip_1')).toBe(true);
  });

  it('undo after a delay restores the exact prior times', async () => {
    const before = await repo.listItems(day.id);
    const plan = planDisruption(day, before, { kind: 'delay', itemId: 'train', delayMin: 30 }, { ...opts, nowMinutes: 800 });
    const undo = await applyDisruptionPlan(repo, before, plan);
    await undoDisruptionPlan(repo, day.id, undo);
    const restored = await repo.listItems(day.id);
    for (const original of fixture()) {
      const now = byId(restored, original.id);
      expect(now.startMin).toBe(original.startMin);
      expect(now.endMin).toBe(original.endMin);
      expect(now.status).toBe(original.status);
    }
    const events = await repo.listEvents('trip_1');
    expect(events.some((e) => e.type === 'restored')).toBe(true);
  });

  it('a cancellation drops the booking in the store, and undo brings it back', async () => {
    const before = await repo.listItems(day.id);
    const plan = planDisruption(day, before, { kind: 'cancel', itemId: 'train' }, opts);
    expect(plan.plainEnglish[0]).toContain('cancelled');
    const undo = await applyDisruptionPlan(repo, before, plan);

    let after = await repo.listItems(day.id);
    expect(byId(after, 'train').status).toBe('dropped');
    // Nothing else moved: a cancellation only removes the item.
    expect(byId(after, 'museum').startMin).toBe(1020);
    let events = await repo.listEvents('trip_1');
    expect(events.some((e) => e.type === 'dropped' && e.itemId === 'train')).toBe(true);

    await undoDisruptionPlan(repo, day.id, undo);
    after = await repo.listItems(day.id);
    expect(byId(after, 'train').status).toBe('planned');
    events = await repo.listEvents('trip_1');
    expect(events.some((e) => e.type === 'restored' && e.itemId === 'train')).toBe(true);
  });

  it('a miss keeps the booking in place and logs a missed event', async () => {
    const before = await repo.listItems(day.id);
    const plan = planDisruption(day, before, { kind: 'missed', itemId: 'train' }, opts);
    await applyDisruptionPlan(repo, before, plan);
    const after = await repo.listItems(day.id);
    const train = byId(after, 'train');
    expect(train.status).toBe('planned');
    expect(train.startMin).toBe(870);
    const events = await repo.listEvents('trip_1');
    expect(events.some((e) => e.type === 'missed' && e.itemId === 'train')).toBe(true);
  });
});

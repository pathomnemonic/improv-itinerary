// fix/stay-apply-revision-check: when an item changed in the repo
// between the render that built the preview and the apply that would
// write it, the apply must abandon rather than silently overwriting the
// newer state. These tests pin the revision check on both the stay
// longer (applyStayPreview shape) and the disruption (applyDisruptionPlan
// with { revisionCheck: true }) paths.

import { beforeEach, describe, expect, it } from 'vitest';
import type { Day, Item } from '../src/core/types';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import { planDisruption } from '../src/core/disruption';
import {
  applyDisruptionPlan,
  undoDisruptionPlan,
  type ApplyDisruptionResult,
  type ApplyDisruptionStale,
} from '../src/services/apply-disruption';

const day: Day = {
  id: 'day_rc',
  tripId: 'trip_rc',
  date: '2027-05-10',
  title: 'Lisbon',
  note: '',
};

const opts = {
  atISO: '2027-05-10T08:00:00.000Z',
  makeId: (p: string) => p + '_rc',
};

function item(
  over: Partial<Item> & Pick<Item, 'id' | 'kind' | 'title'>,
): Item {
  return {
    tripId: 'trip_rc',
    dayId: 'day_rc',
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
    createdAtISO: '2027-05-01T00:00:00.000Z',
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
      booking: {
        subtype: 'transport',
        provider: 'CP',
        reference: 'RC9',
        address: '',
        cutoffs: [],
      },
    }),
    item({
      id: 'museum',
      kind: 'anchor',
      title: 'Museum',
      startMin: 1020,
      endMin: 1080,
      sortOrder: 2,
    }),
    item({
      id: 'dinner',
      kind: 'anchor',
      title: 'Dinner',
      startMin: 1140,
      endMin: 1200,
      sortOrder: 3,
    }),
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

const byId = (items: Item[], id: string) =>
  items.find((i) => i.id === id) as Item;

describe('applyDisruptionPlan with revisionCheck', () => {
  it('applies normally when the repo matches the snapshot', async () => {
    const before = await repo.listItems(day.id);
    const plan = planDisruption(
      day,
      before,
      { kind: 'delay', itemId: 'train', delayMin: 30 },
      { ...opts, nowMinutes: 800 },
    );
    const result = (await applyDisruptionPlan(repo, before, plan, {
      revisionCheck: true,
    })) as ApplyDisruptionResult | ApplyDisruptionStale;

    expect(result.applied).toBe(true);
    if (result.applied) {
      expect(result.undo).toBe(plan.result.undo);
    }

    const after = await repo.listItems(day.id);
    expect(byId(after, 'museum').startMin).toBe(1050);
    expect(byId(after, 'dinner').startMin).toBe(1170);
  });

  it('abandons when an item was edited after the snapshot', async () => {
    const before = await repo.listItems(day.id);
    const plan = planDisruption(
      day,
      before,
      { kind: 'delay', itemId: 'train', delayMin: 30 },
      { ...opts, nowMinutes: 800 },
    );

    // Simulate an edit after the render: the museum moved.
    const museum = byId(before, 'museum');
    await repo.saveItem({ ...museum, startMin: 1030 });

    const result = (await applyDisruptionPlan(repo, before, plan, {
      revisionCheck: true,
    })) as ApplyDisruptionResult | ApplyDisruptionStale;

    expect(result.applied).toBe(false);
    if (!result.applied) {
      expect(result.staleIds).toContain('museum');
    }

    // The repo should be unchanged from the edit, not from the plan.
    const after = await repo.listItems(day.id);
    expect(byId(after, 'museum').startMin).toBe(1030);
    // Dinner was not edited, but the apply was abandoned entirely,
    // so it keeps its original time.
    expect(byId(after, 'dinner').startMin).toBe(1140);
  });

  it('abandons when an item was dropped after the snapshot', async () => {
    const before = await repo.listItems(day.id);
    const plan = planDisruption(
      day,
      before,
      { kind: 'delay', itemId: 'train', delayMin: 30 },
      { ...opts, nowMinutes: 800 },
    );

    // Simulate the dinner being dropped after the render.
    const dinner = byId(before, 'dinner');
    await repo.saveItem({ ...dinner, status: 'dropped' });

    const result = (await applyDisruptionPlan(repo, before, plan, {
      revisionCheck: true,
    })) as ApplyDisruptionResult | ApplyDisruptionStale;

    expect(result.applied).toBe(false);
    if (!result.applied) {
      expect(result.staleIds).toContain('dinner');
    }
  });

  it('the legacy path (no revisionCheck) still writes unconditionally', async () => {
    const before = await repo.listItems(day.id);
    const plan = planDisruption(
      day,
      before,
      { kind: 'delay', itemId: 'train', delayMin: 30 },
      { ...opts, nowMinutes: 800 },
    );

    // Edit after snapshot.
    const museum = byId(before, 'museum');
    await repo.saveItem({ ...museum, startMin: 1030 });

    // Legacy call returns a ReflowUndo directly (not a result object).
    const undo = await applyDisruptionPlan(repo, before, plan);
    expect(undo).toBe(plan.result.undo);

    // The plan's items were written over the edited museum.
    const after = await repo.listItems(day.id);
    expect(byId(after, 'museum').startMin).toBe(1050);
  });

  it('a cancellation with revision check still applies when repo is fresh', async () => {
    const before = await repo.listItems(day.id);
    const plan = planDisruption(
      day,
      before,
      { kind: 'cancel', itemId: 'train' },
      opts,
    );

    const result = (await applyDisruptionPlan(repo, before, plan, {
      revisionCheck: true,
    })) as ApplyDisruptionResult | ApplyDisruptionStale;

    expect(result.applied).toBe(true);
    const after = await repo.listItems(day.id);
    expect(byId(after, 'train').status).toBe('dropped');
  });

  it('undo after a revision-checked apply restores the exact prior times', async () => {
    const before = await repo.listItems(day.id);
    const plan = planDisruption(
      day,
      before,
      { kind: 'delay', itemId: 'train', delayMin: 30 },
      { ...opts, nowMinutes: 800 },
    );

    const result = (await applyDisruptionPlan(repo, before, plan, {
      revisionCheck: true,
    })) as ApplyDisruptionResult;

    expect(result.applied).toBe(true);

    await undoDisruptionPlan(repo, day.id, result.undo);
    const restored = await repo.listItems(day.id);
    for (const original of fixture()) {
      const now = byId(restored, original.id);
      expect(now.startMin).toBe(original.startMin);
      expect(now.endMin).toBe(original.endMin);
      expect(now.status).toBe(original.status);
    }
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import type { Day, Item } from '../src/core/types';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import { planMultiDayDisruption } from '../src/core/multiday-disruption';
import {
  applyMultiDayDisruptionPlan,
  undoMultiDayDisruptionPlan,
} from '../src/services/apply-disruption';

let counter = 0;
const opts = { atISO: '2025-05-10T08:00:00.000Z', makeId: (p: string) => p + '_' + ++counter };

const day1: Day = { id: 'day_1', tripId: 'trip_1', date: '2025-05-10', title: 'Lisbon', note: '' };
const day2: Day = { id: 'day_2', tripId: 'trip_1', date: '2025-05-11', title: 'Porto', note: '' };

function item(over: Partial<Item> & Pick<Item, 'id' | 'kind' | 'title' | 'dayId'>): Item {
  return {
    tripId: 'trip_1',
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
    item({ id: 'flight', dayId: 'day_1', kind: 'booking', title: 'Flight to Porto', startMin: 1320, endMin: 1380, sortOrder: 1, booking: { subtype: 'flight', provider: 'Test Air', reference: 'TEST1', address: '', cutoffs: [] } }),
    item({ id: 'night', dayId: 'day_1', kind: 'anchor', title: 'Night market', startMin: 1380, endMin: 1440, sortOrder: 2 }),
    item({ id: 'breakfast', dayId: 'day_2', kind: 'anchor', title: 'Breakfast', startMin: 540, endMin: 600, sortOrder: 1 }),
    item({ id: 'museum', dayId: 'day_2', kind: 'anchor', title: 'Museum', startMin: 660, endMin: 720, sortOrder: 2 }),
    // 90 minutes: longer than the one free stretch (60) the follow
    // on day's shifted anchors leave, so its drop below is a genuine
    // need based one under the fit gate, not the old blanket rule.
    item({ id: 'cafe2', dayId: 'day_2', kind: 'bench', title: 'Cafe idea', durationMin: 90, sortOrder: 3 }),
  ];
}

let repo: Repo;
beforeEach(async () => {
  const store = new MemoryStore();
  await store.init();
  repo = new Repo(store);
  await repo.saveDay(day1);
  await repo.saveDay(day2);
  for (const it of fixture()) await repo.saveItem(it);
});

const byId = (items: Item[], id: string) => items.find((i) => i.id === id) as Item;

describe('applyMultiDayDisruptionPlan through the repo', () => {
  it('applies both days and the multi undo restores both exactly', async () => {
    const all = [...(await repo.listItems(day1.id)), ...(await repo.listItems(day2.id))];
    const multi = planMultiDayDisruption({
      days: [day1, day2],
      items: all,
      disruption: { kind: 'missed', itemId: 'flight', delayMin: 60 },
      options: opts,
    });
    expect(multi.dayPlans).toHaveLength(2);
    const { undos, staleDays } = await applyMultiDayDisruptionPlan(repo, all, multi);
    expect(staleDays).toEqual([]);
    expect(undos.map((u) => u.dayId)).toEqual(['day_1', 'day_2']);

    const after1 = await repo.listItems(day1.id);
    const after2 = await repo.listItems(day2.id);
    expect(byId(after1, 'night')).toMatchObject({ startMin: 1440, endMin: 1500 });
    expect(byId(after1, 'flight')).toMatchObject({ startMin: 1320, endMin: 1380 });
    expect(byId(after2, 'breakfast')).toMatchObject({ startMin: 600, endMin: 660 });
    expect(byId(after2, 'museum')).toMatchObject({ startMin: 720, endMin: 780 });
    // The follow on day's bench item dropped in its reflow: the
    // shifted day has no stretch long enough for it.
    expect(byId(after2, 'cafe2').status).toBe('dropped');

    await undoMultiDayDisruptionPlan(repo, undos);
    const restored1 = await repo.listItems(day1.id);
    const restored2 = await repo.listItems(day2.id);
    for (const original of fixture()) {
      const now = byId(original.dayId === 'day_1' ? restored1 : restored2, original.id);
      expect(now.startMin).toBe(original.startMin);
      expect(now.endMin).toBe(original.endMin);
      expect(now.status).toBe(original.status);
    }
  });
});

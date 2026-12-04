// Slice 17a undo skip surfacing (record: Claude 4.4 and the
// verification addition to Claude 2.3): undoDisruptionPlan used to
// discard undoReflow's skipped list, and the weather swap's shell
// caller discarded undoWeatherSwap's { restored, skipped } result,
// so a fully skipped undo presented as a successful one. The
// service now returns the outcome, and undoSkipNoticeLine turns it
// into the plain line the shell shows on the day. All data
// fictional.

import { beforeEach, describe, expect, it } from 'vitest';
import type { Day, Item } from '../src/core/types';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import { planDisruption } from '../src/core/disruption';
import { planMultiDayDisruption } from '../src/core/multiday-disruption';
import {
  applyDisruptionPlan,
  applyMultiDayDisruptionPlan,
  undoDisruptionPlan,
  undoMultiDayDisruptionPlan,
} from '../src/services/apply-disruption';
import { undoSkipNoticeLine } from '../src/ui/app';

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

describe('undoDisruptionPlan reports its skips', () => {
  it('a clean undo restores everything and skips nothing', async () => {
    const before = await repo.listItems(day.id);
    const plan = planDisruption(day, before, { kind: 'delay', itemId: 'train', delayMin: 30 }, { ...opts, nowMinutes: 800 });
    const undo = await applyDisruptionPlan(repo, before, plan);
    const outcome = await undoDisruptionPlan(repo, day.id, undo);
    expect(outcome.skipped).toEqual([]);
    expect(outcome.restored).toEqual(expect.arrayContaining(['museum', 'dinner']));
    const restored = await repo.listItems(day.id);
    expect(byId(restored, 'museum').startMin).toBe(1020);
    expect(byId(restored, 'dinner').startMin).toBe(1140);
  });

  it('an item edited after the disruption is named in skipped and left alone', async () => {
    const before = await repo.listItems(day.id);
    const plan = planDisruption(day, before, { kind: 'delay', itemId: 'train', delayMin: 30 }, { ...opts, nowMinutes: 800 });
    const undo = await applyDisruptionPlan(repo, before, plan);
    // The traveler retimes dinner by hand after the delay landed.
    const dinner = byId(await repo.listItems(day.id), 'dinner');
    await repo.saveItem({ ...dinner, startMin: 1180, endMin: 1240 });

    const outcome = await undoDisruptionPlan(repo, day.id, undo);
    expect(outcome.skipped).toEqual(['dinner']);
    expect(outcome.restored).toEqual(['museum']);
    const after = await repo.listItems(day.id);
    // Museum restored, dinner exactly as the traveler left it.
    expect(byId(after, 'museum').startMin).toBe(1020);
    expect(byId(after, 'dinner').startMin).toBe(1180);
    expect(byId(after, 'dinner').endMin).toBe(1240);
  });

  it('when every shifted item was edited, the undo restores nothing and says so', async () => {
    const before = await repo.listItems(day.id);
    const plan = planDisruption(day, before, { kind: 'delay', itemId: 'train', delayMin: 30 }, { ...opts, nowMinutes: 800 });
    const undo = await applyDisruptionPlan(repo, before, plan);
    for (const id of ['museum', 'dinner']) {
      const current = byId(await repo.listItems(day.id), id);
      await repo.saveItem({ ...current, startMin: (current.startMin ?? 0) + 5 });
    }
    const outcome = await undoDisruptionPlan(repo, day.id, undo);
    expect(outcome.restored).toEqual([]);
    expect(outcome.skipped).toEqual(expect.arrayContaining(['museum', 'dinner']));
    expect(outcome.skipped).toHaveLength(2);
  });
});

describe('undoMultiDayDisruptionPlan aggregates its skips', () => {
  const day2: Day = { id: 'day_2', tripId: 'trip_1', date: '2025-05-11', title: 'Porto', note: '' };

  it('a skip on the follow on day is reported beside the other day restores', async () => {
    await repo.saveDay(day2);
    const extra: Item[] = [
      item({ id: 'flight', dayId: 'day_1', kind: 'booking', title: 'Flight to Porto', startMin: 1320, endMin: 1380, sortOrder: 4, booking: { subtype: 'flight', provider: 'Test Air', reference: 'TEST1', address: '', cutoffs: [] } }),
      item({ id: 'night', dayId: 'day_1', kind: 'anchor', title: 'Night market', startMin: 1380, endMin: 1440, sortOrder: 5 }),
      item({ id: 'breakfast', dayId: 'day_2', kind: 'anchor', title: 'Breakfast', startMin: 540, endMin: 600, sortOrder: 1 }),
      item({ id: 'gallery', dayId: 'day_2', kind: 'anchor', title: 'Gallery', startMin: 660, endMin: 720, sortOrder: 2 }),
    ];
    for (const it of extra) await repo.saveItem(it);
    const all = [...(await repo.listItems(day.id)), ...(await repo.listItems(day2.id))];
    const multi = planMultiDayDisruption({
      days: [day, day2],
      items: all,
      disruption: { kind: 'missed', itemId: 'flight', delayMin: 60 },
      options: opts,
    });
    expect(multi.dayPlans).toHaveLength(2);
    const { undos } = await applyMultiDayDisruptionPlan(repo, all, multi);
    // The traveler retimes the gallery by hand after the miss landed.
    const gallery = byId(await repo.listItems(day2.id), 'gallery');
    await repo.saveItem({ ...gallery, startMin: (gallery.startMin ?? 0) + 10 });

    const outcome = await undoMultiDayDisruptionPlan(repo, undos);
    expect(outcome.skipped).toEqual(['gallery']);
    expect(outcome.restored).toEqual(expect.arrayContaining(['night', 'breakfast']));
    const after2 = await repo.listItems(day2.id);
    // The gallery kept the traveler's own retime, not the undo's.
    expect(byId(after2, 'gallery').startMin).toBe((gallery.startMin ?? 0) + 10);
    expect(byId(after2, 'breakfast').startMin).toBe(540);
  });
});

describe('undoSkipNoticeLine', () => {
  it('is null when nothing was skipped', () => {
    expect(undoSkipNoticeLine('The weather swap', [], 2)).toBeNull();
    expect(undoSkipNoticeLine('The weather swap', [], 0)).toBeNull();
  });

  it('names the one skipped item, singular, when nothing was restored', () => {
    expect(undoSkipNoticeLine('The weather swap', ['Harbor walk'], 0)).toBe(
      'The weather swap was not undone. Harbor walk changed since then and was left as it is.',
    );
  });

  it('reads as partly undone when some items were restored', () => {
    expect(undoSkipNoticeLine('The disruption change', ['Dinner'], 1)).toBe(
      'The disruption change was partly undone. Dinner changed since then and was left as it is.',
    );
  });

  it('joins several skipped titles and uses the plural', () => {
    expect(undoSkipNoticeLine('The weather swap', ['Harbor walk', 'Aquarium'], 0)).toBe(
      'The weather swap was not undone. Harbor walk and Aquarium changed since then and were left as they are.',
    );
    expect(
      undoSkipNoticeLine('The change', ['Museum', 'Dinner', 'Cafe'], 1),
    ).toBe(
      'The change was partly undone. Museum, Dinner, and Cafe changed since then and were left as they are.',
    );
  });
});

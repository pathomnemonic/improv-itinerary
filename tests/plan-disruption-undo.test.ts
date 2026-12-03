import { beforeEach, describe, expect, it } from 'vitest';
import type { Day, Item, Trip } from '../src/core/types';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import { planDisruption } from '../src/core/disruption';
import { undoReflow, type ReflowUndo } from '../src/core/reflow';
import { applyDisruptionPlan, undoDisruptionPlan } from '../src/services/apply-disruption';
import { App } from '../src/ui/app';
import type { ParseService } from '../src/services/parse';
import type { LocateService, NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';

// Disruption undo from the Plan day card: the Plan view offers the same
// exact undo record Today offers, through the same service path, and
// the undo's event text names what is actually being undone.

const trip: Trip = {
  id: 'trip_1',
  title: 'Iberia in spring',
  startDate: '2027-05-10',
  endDate: '2027-05-10',
  destinations: ['Lisbon'],
  createdBy: 'user_1',
  createdAtISO: '2027-03-01T00:00:00Z',
};
const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2027-05-10', title: 'Lisbon', note: '' };
let counter = 0;
const opts = {
  atISO: '2027-05-10T08:00:00.000Z',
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
      booking: { subtype: 'transport', provider: 'Sample Rail', reference: 'FAKE9', address: '', cutoffs: [] },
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
  await repo.saveTrip(trip);
  await repo.saveDay(day);
  for (const it of fixture()) await repo.saveItem(it);
});

const byId = (items: Item[], id: string) => items.find((i) => i.id === id) as Item;

type AppInternals = {
  disruptionUndo: { tripId: string; dayId: string; undo: ReflowUndo } | null;
  dayCard(trip: Trip, day: Day): Promise<string>;
  handleAction(data: Record<string, string>, el: unknown): Promise<void>;
};

function makeApp(): AppInternals {
  const root = {
    innerHTML: '',
    querySelector: () => null,
    querySelectorAll: () => [],
  };
  (globalThis as { location?: unknown }).location = { hash: '#/trip/trip_1' };
  (globalThis as { window?: unknown }).window = { scrollTo: () => undefined, addEventListener: () => undefined };
  return new App(
    root as unknown as HTMLElement,
    repo,
    {} as unknown as ParseService,
    {} as unknown as LocateService,
    {} as unknown as NotifyService,
    {} as unknown as VaultService,
  ) as unknown as AppInternals;
}

describe('undo event text names what is being undone', () => {
  it('a cancellation undo does not say running late', () => {
    const items = fixture();
    const plan = planDisruption(day, items, { kind: 'cancel', itemId: 'train' }, opts);
    const u = undoReflow(plan.result.items, plan.result.undo, opts);
    expect(u.events).toHaveLength(1);
    expect(u.events[0].detail).toBe('Undo cancellation');
    expect(u.events[0].detail).not.toContain('running late');
    expect(byId(u.items, 'train').status).toBe('planned');
  });

  it('a legacy cancellation record without a kind still reads as a cancellation', () => {
    const items = fixture();
    const plan = planDisruption(day, items, { kind: 'cancel', itemId: 'train' }, opts);
    const legacy: ReflowUndo = { dayId: day.id, delayMinutes: 0, entries: plan.result.undo.entries };
    const u = undoReflow(plan.result.items, legacy, opts);
    expect(u.events[0].detail).toBe('Undo cancellation');
  });

  it('a delay undo keeps the running late wording with its minutes', () => {
    const items = fixture();
    const plan = planDisruption(day, items, { kind: 'delay', itemId: 'train', delayMin: 30 }, { ...opts, nowMinutes: 800 });
    const u = undoReflow(plan.result.items, plan.result.undo, opts);
    expect(u.events.length).toBeGreaterThan(0);
    expect(u.events.every((e) => e.detail === 'Undo running late by 30 minutes')).toBe(true);
  });

  it('a generic reflow undo says reflow, not running late', () => {
    const items = fixture();
    const generic: ReflowUndo = {
      dayId: day.id,
      delayMinutes: 0,
      entries: [{ itemId: 'museum', startMin: 1000, endMin: 1060, status: 'planned' }],
    };
    const u = undoReflow(items, generic, opts);
    expect(u.events[0].detail).toBe('Undo reflow');
  });
});

describe('Plan day card disruption undo', () => {
  it('offers the undo on the Plan card and restores the exact prior day through it', async () => {
    const before = await repo.listItems(day.id);
    const plan = planDisruption(day, before, { kind: 'cancel', itemId: 'train' }, opts);
    const undo = await applyDisruptionPlan(repo, before, plan);
    expect(byId(await repo.listItems(day.id), 'train').status).toBe('dropped');

    const app = makeApp();
    app.disruptionUndo = { tripId: trip.id, dayId: day.id, undo };

    const html = await app.dayCard(trip, day);
    expect(html).toContain('data-action="disruption-undo"');
    expect(html).toContain('data-day="day_1"');
    expect(html).toContain('Undo the disruption change');

    await app.handleAction({ action: 'disruption-undo', day: 'day_1' }, null);

    const restored = await repo.listItems(day.id);
    for (const original of fixture()) {
      const now = byId(restored, original.id);
      expect(now.startMin).toBe(original.startMin);
      expect(now.endMin).toBe(original.endMin);
      expect(now.status).toBe(original.status);
    }
    expect(app.disruptionUndo).toBeNull();
    const events = await repo.listEvents('trip_1');
    const restoredEvents = events.filter((e) => e.type === 'restored');
    expect(restoredEvents).toHaveLength(1);
    expect(restoredEvents[0].detail).toBe('Undo cancellation');
    expect(restoredEvents[0].detail).not.toContain('running late');

    // The offer is gone once the undo is spent.
    const afterHtml = await app.dayCard(trip, day);
    expect(afterHtml).not.toContain('data-action="disruption-undo"');
  });

  it('offers no undo on a Plan card for a different day', async () => {
    const app = makeApp();
    app.disruptionUndo = {
      tripId: trip.id,
      dayId: 'day_other',
      undo: { dayId: 'day_other', delayMinutes: 0, entries: [] },
    };
    const html = await app.dayCard(trip, day);
    expect(html).not.toContain('data-action="disruption-undo"');
  });

  it('undoDisruptionPlan (the shared path) restores a delayed day exactly', async () => {
    const before = await repo.listItems(day.id);
    const plan = planDisruption(day, before, { kind: 'delay', itemId: 'train', delayMin: 45 }, { ...opts, nowMinutes: 800 });
    const undo = await applyDisruptionPlan(repo, before, plan);
    expect(byId(await repo.listItems(day.id), 'museum').startMin).toBe(1065);
    await undoDisruptionPlan(repo, day.id, undo);
    const restored = await repo.listItems(day.id);
    for (const original of fixture()) {
      const now = byId(restored, original.id);
      expect(now.startMin).toBe(original.startMin);
      expect(now.endMin).toBe(original.endMin);
      expect(now.status).toBe(original.status);
    }
  });
});

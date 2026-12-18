import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/ui/app';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { todayIso } from '../src/core/time';
import type { Day, Item, Trip } from '../src/core/types';
import type { ParseService } from '../src/services/parse';
import type { LocateService, NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';

// Regression test for code pass round 2, slice 41, GPT 4's confirmed
// sub defect (files/code-pass-02-slice-41-record-2026-12-01.md): the
// running-late handler applied a full reflow with no operation claim,
// so a second activation during its awaits reflowed from the same
// pre state and double logged the running late events and double
// recorded the undo entry. The handler now claims the day in
// runningLateInFlight synchronously, before any await, and releases
// the claim in a finally. The day scenario is the one proven in
// tests/app-shell-defects.test.ts: at 15:00 the morning anchor was
// due to end at 13:30 and is not done, so the traveler is 90 minutes
// behind and the 600 minute bench idea no longer fits. All data
// fictional.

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
  id: 'trip_1',
  title: 'Running late guard trip',
  startDate: '2027-01-01',
  endDate: '2027-01-01',
  destinations: [],
  createdBy: 'user_1',
  createdAtISO: '2026-12-01T00:00:00Z',
};

function item(over: Partial<Item> & { id: string; dayId: string }): Item {
  return {
    tripId: TRIP.id,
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
    createdAtISO: '2026-11-30T00:00:00Z',
    ...over,
  };
}

let repo: Repo;
let views: AppActions;
let notifyCount: number;

beforeEach(async () => {
  // Only the clock is faked: the running late handler reads the real
  // instant, and the scenario is stated in wall clock minutes.
  vi.useFakeTimers({ toFake: ['Date'] });
  const d = new Date();
  d.setHours(15, 0, 0, 0); // 15:00 local, minute 900 of the day
  vi.setSystemTime(d);
  (globalThis as { location?: unknown }).location = { hash: '#/' };
  (globalThis as { window?: unknown }).window = {
    scrollTo: () => undefined,
    addEventListener: () => undefined,
  };
  const store = new MemoryStore();
  await store.init();
  repo = new Repo(store);
  notifyCount = 0;
  const app = new App(
    new StubRoot() as unknown as HTMLElement,
    repo,
    {} as unknown as ParseService,
    {} as unknown as LocateService,
    {
      notify: async () => {
        notifyCount += 1;
      },
    } as unknown as NotifyService,
    {} as unknown as VaultService,
  );
  views = app as unknown as AppActions;
  await repo.saveTrip(TRIP);
});

afterEach(() => {
  vi.useRealTimers();
  delete (globalThis as { location?: unknown }).location;
  delete (globalThis as { window?: unknown }).window;
});

async function seedDay(dayId: string): Promise<void> {
  const day: Day = { id: dayId, tripId: TRIP.id, date: todayIso(), title: '', note: '' };
  await repo.saveDay(day);
  const items: Item[] = [
    item({ id: dayId + '_overrun', dayId, title: 'Morning museum', startMin: 660, endMin: 810 }),
    item({ id: dayId + '_later', dayId, title: 'Afternoon anchor', startMin: 930, endMin: 990 }),
    item({
      id: dayId + '_booking',
      dayId,
      kind: 'booking',
      title: 'Fixed train',
      startMin: 1050,
      endMin: 1110,
      booking: { subtype: 'transport', provider: '', reference: '', address: '', cutoffs: [] },
    }),
    item({ id: dayId + '_too_big', dayId, kind: 'bench', title: 'All day excursion idea', durationMin: 600 }),
    item({ id: dayId + '_fits', dayId, kind: 'bench', title: 'Coffee idea', durationMin: 30 }),
  ];
  for (const i of items) await repo.saveItem(i);
}

function fireRunningLate(dayId: string): Promise<void> {
  return views.handleAction({ action: 'running-late', day: dayId, trip: TRIP.id }, null);
}

// Slows every item save by a macrotask delay, so two handler runs
// fired together both read the day's pre state before either save
// lands: the concurrent window the claim closes, made deterministic
// instead of left to microtask scheduling (the delaySaves pattern
// from tests/ics-add-inflight-guard.test.ts).
function delaySaves(ms: number): void {
  const realSaveItem = repo.saveItem.bind(repo);
  (repo as unknown as { saveItem: (item: Item) => Promise<void> }).saveItem =
    async (item: Item) => {
      await new Promise((resolve) => setTimeout(resolve, ms));
      return realSaveItem(item);
    };
}

async function droppedEvents(dayId: string): Promise<number> {
  const events = await repo.listEvents(TRIP.id);
  return events.filter((e) => e.itemId === dayId + '_too_big' && e.type === 'dropped').length;
}

async function runningLateUndoEntries(dayId: string): Promise<number> {
  const entries = await repo.undoHistory().list(TRIP.id);
  return entries.filter((e) => e.dayId === dayId && e.label === 'Running late').length;
}

describe('running-late in flight claim', () => {
  it('two concurrent activations reflow once: events and undo are not doubled', async () => {
    await seedDay('day_1');
    delaySaves(10);
    await Promise.all([fireRunningLate('day_1'), fireRunningLate('day_1')]);
    expect(await droppedEvents('day_1')).toBe(1);
    expect(await runningLateUndoEntries('day_1')).toBe(1);
    expect(notifyCount).toBe(1);
  });

  it('a sequential second activation still runs: the claim is released on settle', async () => {
    await seedDay('day_1');
    await fireRunningLate('day_1');
    await fireRunningLate('day_1');
    // The second run completed its own pass, but its reflow changed
    // nothing (the idea was already dropped), so under the action
    // feedback audit fix it sends no second notification; the
    // already dropped idea is not dropped or logged a second time.
    expect(notifyCount).toBe(1);
    expect(await droppedEvents('day_1')).toBe(1);
  });

  it('concurrent activations on different days both run: the claim is per day', async () => {
    await seedDay('day_1');
    await seedDay('day_2');
    delaySaves(10);
    await Promise.all([fireRunningLate('day_1'), fireRunningLate('day_2')]);
    expect(await droppedEvents('day_1')).toBe(1);
    expect(await droppedEvents('day_2')).toBe(1);
    expect(notifyCount).toBe(2);
  });

  it('a failed run releases the claim, so a retry runs the reflow', async () => {
    await seedDay('day_1');
    const realGetTrip = repo.getTrip.bind(repo);
    let getTripCalls = 0;
    (repo as unknown as { getTrip: (id: string) => Promise<Trip | null> }).getTrip =
      async (id: string) => {
        getTripCalls += 1;
        if (getTripCalls === 1) throw new Error('store unavailable');
        return realGetTrip(id);
      };
    await expect(fireRunningLate('day_1')).rejects.toThrow('store unavailable');
    await fireRunningLate('day_1');
    expect(await droppedEvents('day_1')).toBe(1);
    expect(notifyCount).toBe(1);
  });
});

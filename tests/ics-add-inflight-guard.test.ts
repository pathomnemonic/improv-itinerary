import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../src/ui/app';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import type { Item, Trip } from '../src/core/types';
import type { IcsEvent } from '../src/parse/ics';
import type { ParseService } from '../src/services/parse';
import type { LocateService, NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';

// Regression test for code pass round 2, slice 3, claim 18
// (files/code-pass-02-slice-03-record-2026-12-01.md): the ics-add
// handler tested icsHandled before the apply await and marked the
// uid only after it, so a double fire ran two applies of the same
// calendar event concurrently. applyCalendarEvents snapshots the
// trip's items once at its start, so neither call's duplicate check
// saw the other's save and the event landed twice. The handler now
// claims the uid in icsAddInFlight synchronously, before any await,
// and releases the claim when the add settles. All data fictional.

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
  icsEvents: IcsEvent[];
};

const TRIP: Trip = {
  id: 'trip_1',
  title: 'Inflight guard trip',
  startDate: '2027-06-11',
  endDate: '2027-06-11',
  destinations: [],
  createdBy: 'user_1',
  createdAtISO: '2026-12-01T00:00:00Z',
};

function icsEvent(over: Partial<IcsEvent> & { uid: string }): IcsEvent {
  return {
    summary: 'Harbor ferry to the islands',
    description: '',
    location: '',
    timeKind: 'floating',
    tzid: null,
    dateIso: '2027-06-11',
    endDateIso: '2027-06-11',
    startMin: 600,
    endMin: 660,
    startUtcIso: null,
    timeNote: '',
    ...over,
  };
}

let repo: Repo;
let views: AppActions;

beforeEach(async () => {
  (globalThis as { location?: unknown }).location = { hash: '#/' };
  (globalThis as { window?: unknown }).window = {
    scrollTo: () => undefined,
    addEventListener: () => undefined,
  };
  const store = new MemoryStore();
  await store.init();
  repo = new Repo(store);
  const app = new App(
    new StubRoot() as unknown as HTMLElement,
    repo,
    {} as unknown as ParseService,
    {} as unknown as LocateService,
    { notify: async () => undefined } as unknown as NotifyService,
    {} as unknown as VaultService,
  );
  views = app as unknown as AppActions;
  await repo.saveTrip(TRIP);
});

afterEach(() => {
  delete (globalThis as { location?: unknown }).location;
  delete (globalThis as { window?: unknown }).window;
});

function fireAdd(uid: string): Promise<void> {
  return views.handleAction({ action: 'ics-add', trip: TRIP.id, uid }, null);
}

// Slows every item save by a macrotask delay, so two applies fired
// together both finish reading the trip's items before either save
// lands: the concurrent window the guard closes, made deterministic
// instead of left to microtask scheduling.
function delaySaves(ms: number): void {
  const realSaveItem = repo.saveItem.bind(repo);
  (repo as unknown as { saveItem: (item: Item) => Promise<void> }).saveItem =
    async (item: Item) => {
      await new Promise((resolve) => setTimeout(resolve, ms));
      return realSaveItem(item);
    };
}

describe('ics-add in flight guard', () => {
  it('two concurrent adds of one uid create one item', async () => {
    views.icsEvents = [icsEvent({ uid: 'evt_1@example.invalid' })];
    delaySaves(10);
    await Promise.all([
      fireAdd('evt_1@example.invalid'),
      fireAdd('evt_1@example.invalid'),
    ]);
    const items = await repo.listTripItems(TRIP.id);
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe('Harbor ferry to the islands');
  });

  it('a sequential second add of the same uid still adds nothing', async () => {
    views.icsEvents = [icsEvent({ uid: 'evt_1@example.invalid' })];
    await fireAdd('evt_1@example.invalid');
    await fireAdd('evt_1@example.invalid');
    expect(await repo.listTripItems(TRIP.id)).toHaveLength(1);
  });

  it('concurrent adds of different uids both land', async () => {
    views.icsEvents = [
      icsEvent({ uid: 'evt_1@example.invalid' }),
      icsEvent({
        uid: 'evt_2@example.invalid',
        summary: 'Hilltop chapel visit',
        startMin: 840,
        endMin: 900,
      }),
    ];
    delaySaves(10);
    await Promise.all([
      fireAdd('evt_1@example.invalid'),
      fireAdd('evt_2@example.invalid'),
    ]);
    const titles = (await repo.listTripItems(TRIP.id))
      .map((i) => i.title)
      .sort();
    expect(titles).toEqual(['Harbor ferry to the islands', 'Hilltop chapel visit']);
  });

  it('a failed add releases the claim, so the event can be added on retry', async () => {
    views.icsEvents = [icsEvent({ uid: 'evt_1@example.invalid' })];
    const realSaveItem = repo.saveItem.bind(repo);
    let saveCalls = 0;
    (repo as unknown as { saveItem: (item: Item) => Promise<void> }).saveItem =
      async (item: Item) => {
        saveCalls += 1;
        if (saveCalls === 1) throw new Error('store unavailable');
        return realSaveItem(item);
      };
    await expect(fireAdd('evt_1@example.invalid')).rejects.toThrow(
      'store unavailable',
    );
    await fireAdd('evt_1@example.invalid');
    expect(await repo.listTripItems(TRIP.id)).toHaveLength(1);
  });
});

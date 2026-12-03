// Weather swap apply service: applying a proposal demotes the
// outdoor item and promotes the alternative exactly as the Today
// view's own demote and promote actions do, logs both events, and
// the undo restores both records field for field. All data fictional.
import { beforeEach, describe, expect, it } from 'vitest';
import type { Day, Item } from '../src/core/types';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import { planWeatherSwaps } from '../src/core/weather-swap';
import type { DailyForecast } from '../src/core/forecast';
import { applyWeatherSwap, undoWeatherSwap } from '../src/services/apply-weather-swap';

const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2027-05-10', title: 'Lisbon', note: '' };
const rain: DailyForecast = {
  date: '2027-05-10',
  place: 'Lisbon',
  highC: 18,
  lowC: 12,
  weatherCode: 61,
  label: 'Rain',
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
      id: 'harbor',
      kind: 'anchor',
      title: 'Harbor Walk',
      startMin: 600,
      endMin: 720,
      sortOrder: 1,
      conditions: { weather: 'dry' },
    }),
    item({
      id: 'workshop',
      kind: 'bench',
      title: 'Tile Workshop',
      durationMin: 45,
      sortOrder: 2,
      conditions: { weather: 'rain' },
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

const byId = (items: Item[], id: string) => items.find((i) => i.id === id) as Item;

describe('applyWeatherSwap through the repo', () => {
  it('demotes the outdoor item and promotes the alternative into its slot', async () => {
    const before = await repo.listItems(day.id);
    const proposals = planWeatherSwaps({ day, items: before, forecast: rain });
    expect(proposals).toHaveLength(1);
    await applyWeatherSwap(repo, proposals[0]);

    const after = await repo.listItems(day.id);
    const outdoor = byId(after, 'harbor');
    expect(outdoor.kind).toBe('bench');
    expect(outdoor.startMin).toBeNull();
    expect(outdoor.endMin).toBeNull();
    // The demoted item keeps its slot as its duration, and its
    // conditions survive the demote.
    expect(outdoor.durationMin).toBe(120);
    expect(outdoor.conditions).toEqual({ weather: 'dry' });

    const alternative = byId(after, 'workshop');
    expect(alternative.kind).toBe('anchor');
    expect(alternative.startMin).toBe(600);
    // Promoted for its own duration, not the whole slot.
    expect(alternative.endMin).toBe(645);

    const events = await repo.listEvents('trip_1');
    expect(events).toHaveLength(2);
    const demoted = events.find((e) => e.itemId === 'harbor');
    expect(demoted?.type).toBe('demoted');
    expect(demoted?.detail).toBe('Weather swap: Rain forecast');
    const promoted = events.find((e) => e.itemId === 'workshop');
    expect(promoted?.type).toBe('promoted');
    expect(promoted?.detail).toBe('Weather swap: into the time Harbor Walk held');
  });

  it('defaults a conditionless demoted item to empty conditions and an unstated duration to 60', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo2 = new Repo(store);
    await repo2.saveDay(day);
    const items = [
      item({ id: 'tower', kind: 'anchor', title: 'Belém Tower', startMin: 540, endMin: 660, sortOrder: 1 }),
      item({ id: 'cafe', kind: 'bench', title: 'Rainy Day Cafe', sortOrder: 2, conditions: { weather: 'rain' } }),
    ];
    for (const it of items) await repo2.saveItem(it);
    const proposals = planWeatherSwaps({ day, items, forecast: rain });
    expect(proposals).toHaveLength(1);
    await applyWeatherSwap(repo2, proposals[0]);
    const after = await repo2.listItems(day.id);
    expect(byId(after, 'tower').conditions).toEqual({});
    expect(byId(after, 'tower').durationMin).toBe(120);
    expect(byId(after, 'cafe').startMin).toBe(540);
    expect(byId(after, 'cafe').endMin).toBe(600);
  });

  it('ignores a dropped item in the promotion window instead of refusing the swap', async () => {
    // A dropped item retains its clock times in storage but holds no
    // time on the plan. Before the fix, applyWeatherSwap's occupancy
    // loop did not skip dropped items, so the swap would throw
    // "is in that time now" over time the rest of the app treats as
    // free. After the fix, dropped items are skipped, matching
    // placeRefillOffer and the rest of the app.
    await repo.saveItem(
      item({
        id: 'cancelled',
        kind: 'anchor',
        title: 'Cancelled Tour',
        startMin: 610,
        endMin: 650,
        sortOrder: 3,
        status: 'dropped',
      }),
    );
    const before = await repo.listItems(day.id);
    const proposals = planWeatherSwaps({ day, items: before, forecast: rain });
    expect(proposals).toHaveLength(1);
    // Must not throw despite the dropped item sitting in the window.
    await applyWeatherSwap(repo, proposals[0]);
    const after = await repo.listItems(day.id);
    expect(byId(after, 'harbor').kind).toBe('bench');
    expect(byId(after, 'workshop').kind).toBe('anchor');
    expect(byId(after, 'workshop').startMin).toBe(600);
    expect(byId(after, 'workshop').endMin).toBe(645);
  });

  it('undo restores both records field for field and logs restored events', async () => {
    const before = await repo.listItems(day.id);
    const proposals = planWeatherSwaps({ day, items: before, forecast: rain });
    const undo = await applyWeatherSwap(repo, proposals[0]);
    await undoWeatherSwap(repo, undo);

    const restored = await repo.listItems(day.id);
    for (const original of fixture()) {
      expect(byId(restored, original.id)).toEqual(original);
    }
    const events = await repo.listEvents('trip_1');
    const restoredEvents = events.filter((e) => e.type === 'restored');
    expect(restoredEvents.map((e) => e.itemId).sort()).toEqual(['harbor', 'workshop']);
    expect(restoredEvents.every((e) => e.detail === 'Undo weather swap')).toBe(true);
  });
});

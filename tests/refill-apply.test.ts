// Freed time refill placement service: placing an offer promotes
// the bench item into the freed span exactly as a promote does, logs
// 'promoted', refuses stale offers (including a span another item
// has since taken), seats the item for its own current duration,
// and the undo restores the record field for field and logs
// 'restored' only while the item still matches what placement left
// behind. All data fictional.
import { beforeEach, describe, expect, it } from 'vitest';
import type { Day, Item } from '../src/core/types';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import { planDisruption } from '../src/core/disruption';
import { applyDisruptionPlan } from '../src/services/apply-disruption';
import { placeRefillOffer, undoRefillPlacement } from '../src/services/apply-refill';

const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2027-05-10', title: 'Lisbon', note: '' };
let counter = 0;
const opts = { atISO: '2027-05-10T08:00:00.000Z', makeId: (p: string) => p + '_' + ++counter };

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
      startMin: 840,
      endMin: 960,
      sortOrder: 1,
      booking: { subtype: 'transport', provider: 'Sample Rail', reference: 'SAMPLE-1', address: '', cutoffs: [] },
    }),
    item({ id: 'cafe', kind: 'bench', title: 'Cafe Alba', durationMin: 45, sortOrder: 2 }),
    item({ id: 'garden', kind: 'bench', title: 'Hill Garden', durationMin: 90, sortOrder: 3 }),
  ];
}

let repo: Repo;
let store: MemoryStore;

beforeEach(async () => {
  store = new MemoryStore();
  await store.init();
  repo = new Repo(store);
  await repo.saveDay(day);
  for (const it of fixture()) await repo.saveItem(it);
});

const byId = (items: Item[], id: string) => items.find((i) => i.id === id) as Item;

async function firstOffer() {
  const before = await repo.listItems(day.id);
  const plan = planDisruption(day, before, { kind: 'cancel', itemId: 'train' }, opts);
  expect(plan.refillOffers).toBeDefined();
  // The shell captures the offers as it applies the disruption, so
  // by the time a placement is attempted the cancelled item is
  // dropped (and still carries its old times). Mirror that here.
  await applyDisruptionPlan(repo, before, plan);
  return plan.refillOffers![0];
}

describe('placeRefillOffer through the repo', () => {
  it('places the bench item as an anchor at the offer times and logs promoted', async () => {
    const offer = await firstOffer();
    expect(offer.itemId).toBe('cafe');
    const placed = await placeRefillOffer(repo, 'trip_1', offer);
    expect(placed).not.toBeNull();
    expect(placed!.item).toMatchObject({ id: 'cafe', kind: 'anchor', startMin: 840, endMin: 885 });

    const after = await repo.listItems(day.id);
    const cafe = byId(after, 'cafe');
    expect(cafe.kind).toBe('anchor');
    expect(cafe.startMin).toBe(840);
    expect(cafe.endMin).toBe(885);
    // The item's own durationMin is left as it is.
    expect(cafe.durationMin).toBe(45);
    expect(cafe.status).toBe('planned');

    const events = await repo.listEvents('trip_1');
    const promoted = events.find((e) => e.itemId === 'cafe');
    expect(promoted?.type).toBe('promoted');
    expect(promoted?.detail).toBe('Placed into the time freed by a cancellation');
  });

  it('refuses when the item was already placed', async () => {
    const offer = await firstOffer();
    expect(await placeRefillOffer(repo, 'trip_1', offer)).not.toBeNull();
    // The same offer is now stale: the item is an anchor, not bench.
    expect(await placeRefillOffer(repo, 'trip_1', offer)).toBeNull();
  });

  it('refuses when the item was dropped after the offer was computed', async () => {
    const offer = await firstOffer();
    const items = await repo.listItems(day.id);
    await repo.saveItem({ ...byId(items, 'cafe'), status: 'dropped' });
    expect(await placeRefillOffer(repo, 'trip_1', offer)).toBeNull();
    const after = await repo.listItems(day.id);
    expect(byId(after, 'cafe').kind).toBe('bench');
    expect(byId(after, 'cafe').startMin).toBeNull();
  });

  it('refuses when the item no longer fits the span', async () => {
    const offer = await firstOffer();
    const items = await repo.listItems(day.id);
    await repo.saveItem({ ...byId(items, 'cafe'), durationMin: 300 });
    expect(await placeRefillOffer(repo, 'trip_1', offer)).toBeNull();
  });

  it('refuses an unknown item', async () => {
    const offer = await firstOffer();
    expect(await placeRefillOffer(repo, 'trip_1', { ...offer, itemId: 'nope' })).toBeNull();
  });

  it('undo restores the record field for field and logs restored', async () => {
    const offer = await firstOffer();
    const placed = await placeRefillOffer(repo, 'trip_1', offer);
    expect(placed).not.toBeNull();
    const result = await undoRefillPlacement(repo, placed!.undo);
    expect(result).toEqual({ restored: ['cafe'], skipped: [] });

    const restored = await repo.listItems(day.id);
    const original = fixture().find((i) => i.id === 'cafe')!;
    expect(byId(restored, 'cafe')).toEqual(original);

    const events = await repo.listEvents('trip_1');
    const restoredEvents = events.filter((e) => e.type === 'restored');
    expect(restoredEvents).toHaveLength(1);
    expect(restoredEvents[0].itemId).toBe('cafe');
    expect(restoredEvents[0].detail).toBe('Undo bench placement');
  });

  it('refuses when another item has taken the freed span since the offer', async () => {
    const offer = await firstOffer();
    await repo.saveItem(
      item({ id: 'museum', kind: 'anchor', title: 'City Museum', startMin: 850, endMin: 900, sortOrder: 4 }),
    );
    expect(await placeRefillOffer(repo, 'trip_1', offer)).toBeNull();
    const after = await repo.listItems(day.id);
    expect(byId(after, 'cafe').kind).toBe('bench');
    expect(byId(after, 'cafe').startMin).toBeNull();
  });

  it('places when the neighbouring item ends exactly at the span start', async () => {
    const offer = await firstOffer();
    await repo.saveItem(
      item({ id: 'breakfast', kind: 'anchor', title: 'Breakfast', startMin: 780, endMin: 840, sortOrder: 0 }),
    );
    const placed = await placeRefillOffer(repo, 'trip_1', offer);
    expect(placed).not.toBeNull();
    expect(placed!.item).toMatchObject({ id: 'cafe', startMin: 840, endMin: 885 });
  });

  it('seats the item for its current duration when it was shortened after the offer', async () => {
    const offer = await firstOffer();
    expect(offer.endMin).toBe(885);
    const items = await repo.listItems(day.id);
    await repo.saveItem({ ...byId(items, 'cafe'), durationMin: 30 });
    const placed = await placeRefillOffer(repo, 'trip_1', offer);
    expect(placed).not.toBeNull();
    // The offer's stale end (885) is not used: the seat is the span
    // start plus the live duration, so span and durationMin agree.
    expect(placed!.item.startMin).toBe(840);
    expect(placed!.item.endMin).toBe(870);
    expect(placed!.item.endMin! - placed!.item.startMin!).toBe(placed!.item.durationMin);
  });

  it('seats the item for its current duration when it was lengthened after the offer', async () => {
    const offer = await firstOffer();
    const items = await repo.listItems(day.id);
    await repo.saveItem({ ...byId(items, 'cafe'), durationMin: 100 });
    const placed = await placeRefillOffer(repo, 'trip_1', offer);
    expect(placed).not.toBeNull();
    expect(placed!.item.endMin).toBe(940);
    expect(placed!.item.endMin! - placed!.item.startMin!).toBe(placed!.item.durationMin);
  });

  it('undo skips an item edited since placement and leaves the edit intact', async () => {
    const offer = await firstOffer();
    const placed = await placeRefillOffer(repo, 'trip_1', offer);
    expect(placed).not.toBeNull();
    const items = await repo.listItems(day.id);
    await repo.saveItem({ ...byId(items, 'cafe'), title: 'Cafe Alba, renamed' });
    const result = await undoRefillPlacement(repo, placed!.undo);
    expect(result).toEqual({ restored: [], skipped: ['cafe'] });
    const after = await repo.listItems(day.id);
    expect(byId(after, 'cafe').title).toBe('Cafe Alba, renamed');
    expect(byId(after, 'cafe').kind).toBe('anchor');
    const events = await repo.listEvents('trip_1');
    expect(events.filter((e) => e.type === 'restored')).toHaveLength(0);
  });

  it('undo skips a deleted item and never resurrects it', async () => {
    const offer = await firstOffer();
    const placed = await placeRefillOffer(repo, 'trip_1', offer);
    expect(placed).not.toBeNull();
    await store.remove('items', 'cafe');
    const result = await undoRefillPlacement(repo, placed!.undo);
    expect(result).toEqual({ restored: [], skipped: ['cafe'] });
    const after = await repo.listItems(day.id);
    expect(after.find((i) => i.id === 'cafe')).toBeUndefined();
  });

  it('a legacy undo record without an after snapshot still restores, but not over a deletion', async () => {
    const offer = await firstOffer();
    const placed = await placeRefillOffer(repo, 'trip_1', offer);
    expect(placed).not.toBeNull();
    const legacy = { dayId: placed!.undo.dayId, tripId: placed!.undo.tripId, before: placed!.undo.before };
    const items = await repo.listItems(day.id);
    await repo.saveItem({ ...byId(items, 'cafe'), title: 'Edited after placement' });
    const result = await undoRefillPlacement(repo, legacy);
    expect(result).toEqual({ restored: ['cafe'], skipped: [] });
    const after = await repo.listItems(day.id);
    expect(byId(after, 'cafe').kind).toBe('bench');
  });
});

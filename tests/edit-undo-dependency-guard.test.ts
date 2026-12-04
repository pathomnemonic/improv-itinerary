import { describe, expect, it } from 'vitest';
import { editChange, type EditUndoPayload } from '../src/core/edit-undo';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import { UndoHistory, undoLastUnifiedFromHistory } from '../src/services/undo-history';
import { applyEditUndo } from '../src/services/apply-edit-undo';
import type { Day, Item, Trip } from '../src/core/types';

// Tests for fix/edit-undo-dependency-guard: when an edit created a
// day and then items on it, and a later edit changed one of those
// items, undoing the original edit must not remove the day while
// the child item was skipped. All data fictional.

const TRIP_ID = 'trip_depguard';
const DAY_ID = 'day_depguard';
const AT = '2027-06-01T00:00:00.000Z';

const trip: Trip = {
  id: TRIP_ID,
  title: 'Dependency guard trip',
  startDate: '2027-06-10',
  endDate: '2027-06-12',
  destinations: ['Reykjavik'],
  createdBy: 'tester',
  createdAtISO: AT,
};

const day: Day = {
  id: DAY_ID,
  tripId: TRIP_ID,
  date: '2027-06-10',
  title: 'Arrival',
  note: '',
};

function makeItem(extra: Partial<Item> = {}): Item {
  return {
    id: 'item_depguard',
    tripId: TRIP_ID,
    dayId: DAY_ID,
    kind: 'anchor',
    title: 'Walk',
    notes: '',
    startMin: 600,
    endMin: 660,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 10,
    costAmount: null,
    costCurrency: null,
    createdBy: 'tester',
    visibility: 'private',
    createdAtISO: AT,
    ...extra,
  };
}

const rec = (item: Item | Day) =>
  item as unknown as Record<string, unknown> & { id: string };

async function freshRepo(): Promise<{
  store: MemoryStore;
  repo: Repo;
  history: UndoHistory;
}> {
  const store = new MemoryStore();
  await store.init();
  const repo = new Repo(store);
  await repo.saveTrip(trip);
  return { store, repo, history: repo.undoHistory() };
}

describe('edit-undo dependency guard', () => {
  it('skips removing a created day when a child item on it was skipped', async () => {
    const { store, repo } = await freshRepo();

    // The edit created a day and an item on it.
    const createdDay = day;
    const createdItem = makeItem();

    // Both records currently exist in the store (the edit put them there).
    await repo.saveDay(createdDay);
    await repo.saveItem(createdItem);

    // A later hand edit changed the item (title moved on).
    const editedItem = makeItem({ title: 'Renamed walk' });
    await repo.saveItem(editedItem);

    // Now undo the original edit that created both.
    // The payload records: before=null, after=snapshot for both
    // (creations). The day was created first, item second.
    const payload: EditUndoPayload = {
      changes: [
        editChange('days', null, rec(createdDay)),
        editChange('items', null, rec(createdItem)),
      ],
    };

    const result = await applyEditUndo(store, payload);

    // The item was edited since, so it must be skipped.
    expect(result.skipped).toContain(createdItem.id);
    // The day must ALSO be skipped because the skipped item
    // references it via dayId.
    expect(result.skipped).toContain(createdDay.id);
    // Neither should be in restored.
    expect(result.restored).not.toContain(createdDay.id);
    expect(result.restored).not.toContain(createdItem.id);

    // Both records still exist in the store.
    expect(await repo.getItem(createdItem.id)).not.toBeNull();
    expect(await store.get('days', createdDay.id)).not.toBeNull();
  });

  it('removes a created day normally when no child was skipped', async () => {
    const { store, repo } = await freshRepo();

    const createdDay = day;
    const createdItem = makeItem();

    await repo.saveDay(createdDay);
    await repo.saveItem(createdItem);

    // No later edit to the item: both still match their after snapshots.
    const payload: EditUndoPayload = {
      changes: [
        editChange('days', null, rec(createdDay)),
        editChange('items', null, rec(createdItem)),
      ],
    };

    const result = await applyEditUndo(store, payload);

    // Both should be restored (removed by the undo).
    expect(result.restored).toContain(createdDay.id);
    expect(result.restored).toContain(createdItem.id);
    expect(result.skipped).toEqual([]);

    // Both records are gone.
    expect(await repo.getItem(createdItem.id)).toBeNull();
    expect(await store.get('days', createdDay.id)).toBeNull();
  });

  it('skips a created day when one of multiple child items was skipped', async () => {
    const { store, repo } = await freshRepo();

    const createdDay = day;
    const item1 = makeItem({ id: 'item_a', title: 'First' });
    const item2 = makeItem({ id: 'item_b', title: 'Second' });

    await repo.saveDay(createdDay);
    await repo.saveItem(item1);
    await repo.saveItem(item2);

    // A later edit touched only item2.
    await repo.saveItem(makeItem({ id: 'item_b', title: 'Second renamed' }));

    const payload: EditUndoPayload = {
      changes: [
        editChange('days', null, rec(createdDay)),
        editChange('items', null, rec(item1)),
        editChange('items', null, rec(item2)),
      ],
    };

    const result = await applyEditUndo(store, payload);

    // item1 is restored (removed), item2 is skipped (edited since).
    expect(result.restored).toContain(item1.id);
    expect(result.skipped).toContain(item2.id);
    // The day must be skipped because item2 (skipped) references it.
    expect(result.skipped).toContain(createdDay.id);
    expect(result.restored).not.toContain(createdDay.id);

    // The day and item2 still exist; item1 was removed.
    expect(await store.get('days', createdDay.id)).not.toBeNull();
    expect(await repo.getItem(item2.id)).not.toBeNull();
    expect(await repo.getItem(item1.id)).toBeNull();
  });

  it('the guard works through the unified dispatcher end to end', async () => {
    const { store, repo, history } = await freshRepo();

    // Simulate: an edit surface creates a day and an item in one save.
    const createdDay = day;
    const createdItem = makeItem();

    await repo.saveDay(createdDay);
    await repo.saveItem(createdItem);

    // Record the undo entry for that edit.
    const { recordEditUndo } = await import('../src/services/apply-edit-undo');
    const entry = await recordEditUndo(history, {
      tripId: TRIP_ID,
      dayId: '',
      label: 'Created day and item',
      changes: [
        editChange('days', null, rec(createdDay)),
        editChange('items', null, rec(createdItem)),
      ],
    });
    expect(entry).not.toBeNull();

    // A later hand edit changes the item.
    await repo.saveItem(makeItem({ title: 'Edited later' }));

    // Undo through the unified dispatcher.
    const applied = await undoLastUnifiedFromHistory(history, repo, TRIP_ID);
    expect(applied).not.toBeNull();

    // The item was edited since, so it stays. The day must also stay
    // because the skipped item depends on it.
    expect(await repo.getItem(createdItem.id)).not.toBeNull();
    expect((await repo.getItem(createdItem.id))?.title).toBe('Edited later');
    expect(await store.get('days', createdDay.id)).not.toBeNull();
  });

  it('does not trigger the guard for modifications (non-creation changes)', async () => {
    const { store, repo } = await freshRepo();

    // A day already existed (before is not null).
    const dayBefore: Day = { ...day, title: 'Old title' };
    const dayAfter: Day = { ...day, title: 'New title' };
    await repo.saveDay(dayAfter);

    const item = makeItem();
    await repo.saveItem(item);
    // Item was edited since.
    await repo.saveItem(makeItem({ title: 'Moved on' }));

    const payload: EditUndoPayload = {
      changes: [
        editChange('days', rec(dayBefore), rec(dayAfter)),
        editChange('items', null, rec(item)),
      ],
    };

    const result = await applyEditUndo(store, payload);

    // The day modification restores normally (before was not null,
    // so the guard for created records does not apply).
    expect(result.restored).toContain(day.id);
    // The item is skipped because it was edited.
    expect(result.skipped).toContain(item.id);
    // The day was restored to its before state.
    expect((await store.get<Day>('days', day.id))?.title).toBe('Old title');
  });

  it('the guard checks tripId references too (day referencing a created trip)', async () => {
    const { store } = await freshRepo();

    // An edit created a trip and a day on it.
    const createdTrip = trip;
    const createdDay = day;

    await store.put('trips', createdTrip);
    await store.put('days', createdDay);

    // A later edit changed the day.
    await store.put('days', { ...createdDay, title: 'Renamed day' });

    const payload: EditUndoPayload = {
      changes: [
        editChange('trips', null, rec(createdTrip as unknown as Item)),
        editChange('days', null, rec(createdDay as unknown as Item)),
      ],
    };

    const result = await applyEditUndo(store, payload);

    // The day was edited, so it's skipped. The trip must also be
    // skipped because the day references it via tripId.
    expect(result.skipped).toContain(createdDay.id);
    expect(result.skipped).toContain(createdTrip.id);
  });
});

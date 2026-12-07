import { describe, expect, it } from 'vitest';
import {
  editUndoFromEntry,
  makeUnifiedUndoEntry,
  parseUnifiedUndoEntry,
  unifiedEntryForEditUndo,
  unifiedEntryForReflowUndo,
} from '../src/core/undo';
import {
  differingChanges,
  editChange,
  parseEditUndoPayload,
  type EditUndoPayload,
} from '../src/core/edit-undo';
import type { ReflowUndo } from '../src/core/reflow';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import {
  UndoHistory,
  undoLastUnifiedFromHistory,
} from '../src/services/undo-history';
import { applyEditUndo, recordEditUndo } from '../src/services/apply-edit-undo';
import type { Check, Day, Item, Trip } from '../src/core/types';

// Unified undo landing: the 'edit' kind carries hand edits (trips,
// days, items, checks, field confirmations) in the same persistent
// stack as reflow and disruption entries, under the same after
// guard. All data fictional.

const TRIP_ID = 'trip_landing';
const DAY_ID = 'day_landing';
const AT = '2027-01-01T00:00:00.000Z';

const trip: Trip = {
  id: TRIP_ID,
  title: 'Fictional fjords',
  startDate: '2027-05-01',
  endDate: '2027-05-03',
  destinations: ['Bergen'],
  createdBy: 'tester',
  createdAtISO: AT,
};

const day: Day = { id: DAY_ID, tripId: TRIP_ID, date: '2027-05-01', title: '', note: '' };

function makeItem(extra: Partial<Item> = {}): Item {
  return {
    id: 'item_landing',
    tripId: TRIP_ID,
    dayId: DAY_ID,
    kind: 'anchor',
    title: 'Fjord walk',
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

async function freshRepo(): Promise<{ store: MemoryStore; repo: Repo; history: UndoHistory }> {
  const store = new MemoryStore();
  await store.init();
  const repo = new Repo(store);
  await repo.saveTrip(trip);
  await repo.saveDay(day);
  return { store, repo, history: repo.undoHistory() };
}

const rec = (item: Item) => item as unknown as Record<string, unknown> & { id: string };

describe('parseEditUndoPayload', () => {
  const payload: EditUndoPayload = {
    changes: [editChange('items', rec(makeItem()), rec(makeItem({ title: 'Renamed walk' })))],
  };

  it('round trips through the unified envelope and JSON unchanged', () => {
    const entry = unifiedEntryForEditUndo(TRIP_ID, DAY_ID, 'Item edited', payload, AT);
    const parsed = parseUnifiedUndoEntry(JSON.parse(JSON.stringify(entry)));
    expect(parsed).not.toBeNull();
    expect(editUndoFromEntry(parsed!)).toEqual(payload);
  });

  it('admits the empty dayId for a trip level edit, and only there', () => {
    const entry = unifiedEntryForEditUndo(TRIP_ID, '', 'Trip renamed', payload, AT);
    expect(parseUnifiedUndoEntry(entry)).not.toBeNull();
    const reflow = unifiedEntryForReflowUndo(
      TRIP_ID,
      'reflow',
      'Running late',
      { dayId: '', delayMinutes: 0, entries: [] },
      AT,
    );
    expect(parseUnifiedUndoEntry(reflow)).toBeNull();
  });

  it('rejects malformed payloads', () => {
    const item = rec(makeItem());
    const cases: unknown[] = [
      null,
      {},
      { changes: [] },
      { changes: [{ collection: 'events', id: item.id, before: null, after: item }] },
      { changes: [{ collection: 'photos', id: item.id, before: null, after: item }] },
      { changes: [{ collection: 'items', id: item.id, before: null, after: null }] },
      {
        changes: [
          { collection: 'items', id: item.id, before: null, after: item },
          { collection: 'items', id: item.id, before: item, after: null },
        ],
      },
      { changes: [{ collection: 'items', id: item.id, before: null, after: { id: 'other' } }] },
      {
        changes: [
          {
            collection: 'items',
            id: item.id,
            before: null,
            after: { ...item, fn: () => 1 },
          },
        ],
      },
    ];
    for (const bad of cases) expect(parseEditUndoPayload(bad)).toBeNull();
  });

  it('differingChanges drops state identical saves', () => {
    const item = rec(makeItem());
    expect(differingChanges([editChange('items', item, { ...item })])).toEqual([]);
    expect(differingChanges([editChange('items', null, item)])).toHaveLength(1);
    expect(differingChanges([editChange('items', item, null)])).toHaveLength(1);
  });
});

describe('applyEditUndo', () => {
  it('restores a modification, removes a creation, restores a deletion', async () => {
    const { store, repo } = await freshRepo();
    const before = makeItem();
    await repo.saveItem(before);
    const after = makeItem({ title: 'Renamed walk', startMin: 700 });
    await repo.saveItem(after);
    const created = makeItem({ id: 'item_created', title: 'Added later' });
    await repo.saveItem(created);
    const deleted = makeItem({ id: 'item_deleted', title: 'Dropped idea' });
    await repo.saveItem(deleted);
    await store.remove('items', deleted.id);

    const result = await applyEditUndo(store, {
      changes: [
        editChange('items', rec(before), rec(after)),
        editChange('items', null, rec(created)),
        editChange('items', rec(deleted), null),
      ],
    });
    expect(result.skipped).toEqual([]);
    expect(result.restored).toHaveLength(3);
    expect(await repo.getItem(before.id)).toEqual(before);
    expect(await repo.getItem(created.id)).toBeNull();
    expect(await repo.getItem(deleted.id)).toEqual(deleted);
  });

  it('skips a record edited again after the recorded edit, and never resurrects over a retaken id', async () => {
    const { store, repo } = await freshRepo();
    const before = makeItem();
    await repo.saveItem(before);
    const after = makeItem({ title: 'Renamed walk' });
    await repo.saveItem(after);
    // A later hand edit moves the record on again.
    await repo.saveItem(makeItem({ title: 'Third title' }));
    const deleted = makeItem({ id: 'item_deleted', title: 'Dropped idea' });
    await store.put('items', deleted);
    await store.remove('items', deleted.id);
    // A new record takes the deleted record's id.
    await repo.saveItem(makeItem({ id: deleted.id, title: 'Unrelated new item' }));

    const result = await applyEditUndo(store, {
      changes: [
        editChange('items', rec(before), rec(after)),
        editChange('items', rec(deleted), null),
      ],
    });
    expect(result.restored).toEqual([]);
    expect(result.skipped.sort()).toEqual([before.id, deleted.id].sort());
    expect((await repo.getItem(before.id))?.title).toBe('Third title');
    expect((await repo.getItem(deleted.id))?.title).toBe('Unrelated new item');
  });

  it('counts a deletion whose record already stands at its before state as restored', async () => {
    const { store, repo } = await freshRepo();
    const deleted = makeItem({ id: 'item_deleted', title: 'Dropped idea' });
    await repo.saveItem(deleted);
    // The recorded edit deleted the record, but it already stands
    // exactly at its before snapshot (restored by hand, or by a twin
    // entry): the undo's goal state holds, so it counts as restored,
    // not skipped, matching the modification branches.
    const result = await applyEditUndo(store, {
      changes: [editChange('items', rec(deleted), null)],
    });
    expect(result.restored).toEqual([deleted.id]);
    expect(result.skipped).toEqual([]);
    expect(await repo.getItem(deleted.id)).toEqual(deleted);
  });

  it('counts a record already back at its before state as restored', async () => {
    const { store, repo } = await freshRepo();
    const before = makeItem();
    await repo.saveItem(before);
    const result = await applyEditUndo(store, {
      changes: [editChange('items', rec(before), rec(makeItem({ title: 'Never saved' })))],
    });
    // The after state was never the stored state, yet the record
    // already stands at the before state the undo wants.
    expect(result.restored).toEqual([before.id]);
    expect(result.skipped).toEqual([]);
  });
});

describe('repo undoable writes and the unified dispatcher', () => {
  it('an item edit records one entry; the dispatcher restores and consumes it', async () => {
    const { repo, history } = await freshRepo();
    await repo.saveItem(makeItem());
    const entry = await repo.saveItemUndoable(makeItem({ status: 'done' }), 'Item done');
    expect(entry?.kind).toBe('edit');
    expect((await repo.getItem('item_landing'))?.status).toBe('done');
    const applied = await undoLastUnifiedFromHistory(history, repo, TRIP_ID);
    expect(applied?.entry.id).toBe(entry!.id);
    expect(applied?.outcome.restored).toEqual(['item_landing']);
    expect(applied?.outcome.skipped).toEqual([]);
    expect((await repo.getItem('item_landing'))?.status).toBe('planned');
    expect(await history.list(TRIP_ID)).toEqual([]);
  });

  it('a state identical save records nothing', async () => {
    const { repo, history } = await freshRepo();
    const item = makeItem();
    await repo.saveItem(item);
    expect(await repo.saveItemUndoable({ ...item }, 'Item edited')).toBeNull();
    expect(await history.list(TRIP_ID)).toEqual([]);
  });

  it('an added item is removed by undo; a removed day is restored', async () => {
    const { repo, history } = await freshRepo();
    const added = makeItem({ id: 'item_added', title: 'One tap add' });
    await repo.saveItemUndoable(added, 'Item added');
    expect(await repo.getItem(added.id)).not.toBeNull();
    await undoLastUnifiedFromHistory(history, repo, TRIP_ID);
    expect(await repo.getItem(added.id)).toBeNull();

    await repo.removeDayUndoable(day, 'Day removed');
    expect(await repo.listDays(TRIP_ID)).toEqual([]);
    await undoLastUnifiedFromHistory(history, repo, TRIP_ID);
    expect(await repo.listDays(TRIP_ID)).toEqual([day]);
  });

  it('one stack, in order: a hand edit on top of a reflow entry undoes first', async () => {
    const { repo, history } = await freshRepo();
    // The reflow already applied: the item stands at its after state.
    await repo.saveItem(makeItem({ startMin: 630, endMin: 690 }));
    const reflowUndo: ReflowUndo = {
      dayId: DAY_ID,
      delayMinutes: 30,
      kind: 'delay',
      entries: [
        {
          itemId: 'item_landing',
          startMin: 600,
          endMin: 660,
          status: 'planned',
          after: { startMin: 630, endMin: 690, status: 'planned' },
        },
      ],
    };
    await history.record(
      unifiedEntryForReflowUndo(TRIP_ID, 'reflow', 'Running late', reflowUndo, '2026-01-01T00:00:00.000Z'),
    );
    // A hand edit lands on top of the reflow entry.
    await repo.saveItemUndoable(makeItem({ startMin: 630, endMin: 690, status: 'done' }), 'Item done');

    const first = await undoLastUnifiedFromHistory(history, repo, TRIP_ID);
    expect(first?.entry.kind).toBe('edit');
    expect((await repo.getItem('item_landing'))?.status).toBe('planned');
    expect((await repo.getItem('item_landing'))?.startMin).toBe(630);

    const second = await undoLastUnifiedFromHistory(history, repo, TRIP_ID);
    expect(second?.entry.kind).toBe('reflow');
    expect((await repo.getItem('item_landing'))?.startMin).toBe(600);
    expect(await history.list(TRIP_ID)).toEqual([]);
  });

  it('a branch entry on top is skipped and left in place, never consumed by the dispatcher', async () => {
    const { repo, history } = await freshRepo();
    await repo.saveItem(makeItem());
    await repo.saveItemUndoable(makeItem({ status: 'dropped' }), 'Item dropped');
    const branchEntry = makeUnifiedUndoEntry({
      tripId: TRIP_ID,
      dayId: DAY_ID,
      kind: 'generic',
      label: 'Not applicable here',
      payload: { note: 'stands in for an inapplicable kind' },
      createdAtISO: '2027-01-02T00:00:00.000Z',
    });
    await history.record(branchEntry);
    const applied = await undoLastUnifiedFromHistory(history, repo, TRIP_ID);
    expect(applied?.entry.kind).toBe('edit');
    expect((await repo.getItem('item_landing'))?.status).toBe('planned');
    const remaining = await history.list(TRIP_ID);
    expect(remaining.map((e) => e.id)).toEqual([branchEntry.id]);
  });

  it('a trip level edit carries the empty dayId and undoes through the same stack', async () => {
    const { repo, history } = await freshRepo();
    const entry = await repo.saveTripUndoable({ ...trip, title: 'Renamed fjords' }, 'Trip renamed');
    expect(entry?.dayId).toBe('');
    expect((await repo.getTrip(TRIP_ID))?.title).toBe('Renamed fjords');
    const applied = await undoLastUnifiedFromHistory(history, repo, TRIP_ID);
    expect(applied?.entry.id).toBe(entry!.id);
    expect((await repo.getTrip(TRIP_ID))?.title).toBe('Fictional fjords');
  });

  it('recordEditUndo returns null when nothing differed', async () => {
    const { history } = await freshRepo();
    const item = rec(makeItem());
    const entry = await recordEditUndo(history, {
      tripId: TRIP_ID,
      dayId: DAY_ID,
      label: 'No change',
      changes: [editChange('items', item, { ...item })],
    });
    expect(entry).toBeNull();
    expect(await history.list(TRIP_ID)).toEqual([]);
  });
});

describe('field confirmations ride the same stack', () => {
  const flight = makeItem({
    id: 'item_flight',
    kind: 'booking',
    title: 'Fictional flight',
    booking: {
      subtype: 'flight',
      provider: 'ZZ Airways',
      reference: 'FLAG01',
      address: '',
      cutoffs: [],
    },
  });

  it('confirming records an edit entry; undo returns to no confirmation', async () => {
    const { repo, history } = await freshRepo();
    await repo.saveItem(flight);
    await repo.recordFieldConfirmation({
      tripId: TRIP_ID,
      itemId: flight.id,
      field: 'time',
      confirmedBy: 'tester',
      confirmedAtISO: AT,
    });
    expect(await repo.listFieldConfirmations(TRIP_ID, flight.id)).toHaveLength(1);
    const entries = await history.list(TRIP_ID);
    expect(entries).toHaveLength(1);
    expect(entries[0].kind).toBe('edit');
    expect(entries[0].label).toBe('Field confirmation');
    expect(entries[0].dayId).toBe(DAY_ID);

    const applied = await undoLastUnifiedFromHistory(history, repo, TRIP_ID);
    expect(applied?.entry.id).toBe(entries[0].id);
    expect(await repo.listFieldConfirmations(TRIP_ID, flight.id)).toEqual([]);
  });

  it('undoing a re confirmation restores the earlier confirmation record', async () => {
    const { repo, history } = await freshRepo();
    await repo.saveItem(flight);
    const first = await repo.recordFieldConfirmation({
      tripId: TRIP_ID,
      itemId: flight.id,
      field: 'time',
      confirmedBy: 'tester',
      confirmedAtISO: AT,
    });
    const second = await repo.recordFieldConfirmation({
      tripId: TRIP_ID,
      itemId: flight.id,
      field: 'time',
      confirmedBy: 'tester',
      confirmedAtISO: '2027-01-03T00:00:00.000Z',
    });
    expect(second.id).not.toBe(first.id);
    expect(await repo.listFieldConfirmations(TRIP_ID, flight.id)).toEqual([second]);

    await undoLastUnifiedFromHistory(history, repo, TRIP_ID);
    expect(await repo.listFieldConfirmations(TRIP_ID, flight.id)).toEqual([first]);
  });
});

describe('removing a day does not strand its checks', () => {
  const check: Check = {
    id: 'chk_day',
    tripId: TRIP_ID,
    dayId: DAY_ID,
    itemId: null,
    title: 'Print the ferry ticket',
    deadline: '2027-04-28',
    done: false,
    createdBy: 'tester',
    createdAtISO: AT,
  };
  it('unlinks the check from the removed day and keeps it', async () => {
    const { repo } = await freshRepo();
    await repo.saveCheck(check);
    await repo.removeDay(DAY_ID);
    const left = await repo.listChecks(TRIP_ID);
    expect(left).toHaveLength(1);
    expect(left[0].dayId).toBeNull();
    expect(left[0].title).toBe('Print the ferry ticket');
  });
  it('undoing the removal puts the day and the check link back', async () => {
    const { repo, history } = await freshRepo();
    await repo.saveCheck(check);
    await repo.removeDayUndoable(day, 'Day removed');
    expect((await repo.listChecks(TRIP_ID))[0].dayId).toBeNull();
    await undoLastUnifiedFromHistory(history, repo, TRIP_ID);
    expect(await repo.listDays(TRIP_ID)).toEqual([day]);
    expect((await repo.listChecks(TRIP_ID))[0].dayId).toBe(DAY_ID);
  });
});

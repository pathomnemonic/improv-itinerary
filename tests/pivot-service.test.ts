// The pivot service: applying a resolution through the ordinary
// branch machinery (demote the losing side, flag its bookings,
// hold the exact undo record) and undoing it (restore the
// baseline, reopen the fork), against a real Repo over a memory
// store. An item edited since the resolution is skipped by the
// undo rather than overwritten, and a record the resolution
// machinery did not issue is refused.

import { applyPivotResolution, undoPivotResolution } from '../src/services/pivot';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import type { Branch, Day, Item } from '../src/core/types';
import { it as test } from 'vitest';
import assert from 'node:assert/strict';

const DAY: Day = {
  id: 'day1',
  tripId: 'trip1',
  date: '2027-05-15',
  title: 'Reykjavik',
  note: '',
};

function item(partial: Partial<Item> & Pick<Item, 'id' | 'title'>): Item {
  return {
    tripId: 'trip1',
    dayId: 'day1',
    kind: 'anchor',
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
    createdBy: 'u1',
    visibility: 'private',
    createdAtISO: '2027-05-01T00:00:00.000Z',
    ...partial,
  };
}

const WALK = item({
  id: 'walk',
  title: 'Old town walk',
  startMin: 840,
  endMin: 960,
  branchId: 'fork',
  branchOptionId: 'opt-walk',
  conditions: { weather: 'dry' },
  sortOrder: 1,
});
const MUSEUM = item({
  id: 'museum',
  title: 'Maritime museum',
  kind: 'bench',
  startMin: 840,
  endMin: 960,
  branchId: 'fork',
  branchOptionId: 'opt-museum',
  conditions: { weather: 'rain' },
  sortOrder: 2,
});

const BRANCH: Branch = {
  id: 'fork',
  tripId: 'trip1',
  dayId: 'day1',
  label: 'Good weather or rain',
  options: [
    { id: 'opt-walk', label: 'Walk the old town' },
    { id: 'opt-museum', label: 'Maritime museum' },
  ],
  scope: 'day',
  selectedOptionId: null,
  createdBy: 'u1',
};

const TICKET = item({
  id: 'ticket',
  title: 'Museum ticket',
  kind: 'booking',
  startMin: 840,
  endMin: 900,
  branchId: 'fork',
  branchOptionId: 'opt-museum',
  sortOrder: 3,
});

async function seeded() {
  const store = new MemoryStore();
  await store.init();
  const repo = new Repo(store);
  await repo.saveDay(DAY);
  await repo.saveBranch(BRANCH);
  await repo.saveItem(WALK);
  await repo.saveItem(MUSEUM);
  await repo.saveItem(TICKET);
  return repo;
}

test('apply: choosing the walk demotes the museum and flags its booking', async () => {
  const repo = await seeded();
  const items = await repo.listItems('day1');
  const resolution = await applyPivotResolution(repo, {
    branch: BRANCH,
    optionId: 'opt-walk',
    items,
    events: [],
  });
  const branch = (await repo.listBranches('day1'))[0]!;
  assert.equal(branch.selectedOptionId, 'opt-walk');
  const after = await repo.listItems('day1');
  const museum = after.find((i) => i.id === 'museum')!;
  // The losing side leaves the plan for the bench, unlinked.
  assert.equal(museum.kind, 'bench');
  assert.equal(museum.branchId, null);
  // A booking on the losing side is never demoted: it is kept and
  // flagged, with the reason the traveler needs to act on.
  const ticket = after.find((i) => i.id === 'ticket')!;
  assert.equal(ticket.branchId, 'fork');
  assert.deepEqual(
    resolution.flaggedBookings.map((f) => f.itemId),
    ['ticket'],
  );
  assert.match(resolution.flaggedBookings[0]!.reason, /kept, not demoted/);
  assert.equal(resolution.undo.chosenOptionId, 'opt-walk');
});

test('undo: restores the baseline and reopens the fork', async () => {
  const repo = await seeded();
  const items = await repo.listItems('day1');
  const resolution = await applyPivotResolution(repo, {
    branch: BRANCH,
    optionId: 'opt-walk',
    items,
    events: [],
  });
  const afterApply = await repo.listItems('day1');
  const result = await undoPivotResolution(repo, {
    day: DAY,
    branch: (await repo.listBranches('day1'))[0]!,
    items: afterApply,
    undo: resolution.undo,
  });
  assert.equal(result.ok, true);
  if (result.ok) assert.deepEqual(result.restoredItemIds, ['museum']);
  const branch = (await repo.listBranches('day1'))[0]!;
  assert.equal(branch.selectedOptionId, null);
  const museum = (await repo.listItems('day1')).find((i) => i.id === 'museum')!;
  assert.equal(museum.kind, 'bench');
  assert.equal(museum.branchId, 'fork');
});

test('undo: an item edited since the resolution is skipped, not overwritten', async () => {
  const repo = await seeded();
  const items = await repo.listItems('day1');
  const resolution = await applyPivotResolution(repo, {
    branch: BRANCH,
    optionId: 'opt-walk',
    items,
    events: [],
  });
  const afterApply = await repo.listItems('day1');
  const museum = afterApply.find((i) => i.id === 'museum')!;
  await repo.saveItem({ ...museum, title: 'Maritime museum, renamed by hand' });
  const current = await repo.listItems('day1');
  const result = await undoPivotResolution(repo, {
    day: DAY,
    branch: (await repo.listBranches('day1'))[0]!,
    items: current,
    undo: resolution.undo,
  });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.deepEqual(result.restoredItemIds, []);
    assert.equal(result.skipped.length, 1);
    assert.equal(result.skipped[0]!.itemId, 'museum');
  }
  const kept = (await repo.listItems('day1')).find((i) => i.id === 'museum')!;
  assert.equal(kept.title, 'Maritime museum, renamed by hand');
});

test('undo: a record the machinery did not issue is refused', async () => {
  const repo = await seeded();
  const items = await repo.listItems('day1');
  const forged = {
    branchId: 'fork',
    dayId: 'day1',
    chosenOptionId: 'opt-walk',
    sortStart: 1,
    baseline: [],
  };
  const result = await undoPivotResolution(repo, {
    day: DAY,
    branch: { ...BRANCH, selectedOptionId: 'opt-walk' },
    items,
    undo: forged,
  });
  assert.equal(result.ok, false);
});

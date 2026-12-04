import { describe, expect, it } from 'vitest';
import {
  branchUndoFromEntry,
  makeUnifiedUndoEntry,
  parseReflowUndo,
  parseUnifiedUndoEntry,
  reflowUndoFromEntry,
  unifiedEntryForReflowUndo,
  type UnifiedUndoEntry,
} from '../src/core/undo';
import type { ReflowUndo } from '../src/core/reflow';
import {
  registerBranchUndoRecord,
  resolveBranch,
  swapBranchResolution,
  validateBranchUndo,
} from '../src/core/branches';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import { UNDO_HISTORY_CAP, UndoHistory, undoLastFromHistory } from '../src/services/undo-history';
import type { Branch, Day, Item } from '../src/core/types';

// Unified undo (owner ruling, Nov 29, 2026): one serializable
// envelope for every undo kind, a persistent per trip stack, and
// branch records that regain provenance after a reload. All data
// fictional.

const TRIP_ID = 'trip_undo';
const DAY_ID = 'day_undo';
const AT = '2027-01-01T00:00:00.000Z';

const reflowUndo: ReflowUndo = {
  dayId: DAY_ID,
  delayMinutes: 30,
  kind: 'delay',
  entries: [
    {
      itemId: 'item_1',
      startMin: 600,
      endMin: 660,
      status: 'planned',
      after: { startMin: 630, endMin: 690, status: 'planned' },
    },
  ],
};

function reflowEntry(id?: string): UnifiedUndoEntry {
  const entry = unifiedEntryForReflowUndo(TRIP_ID, 'disruption', 'Disruption change', reflowUndo, AT);
  return id ? { ...entry, id } : entry;
}

describe('parseUnifiedUndoEntry', () => {
  it('round trips through JSON unchanged', () => {
    const entry = reflowEntry();
    const parsed = parseUnifiedUndoEntry(JSON.parse(JSON.stringify(entry)));
    expect(parsed).toEqual(entry);
    expect(reflowUndoFromEntry(parsed!)).toEqual(reflowUndo);
  });

  it('rejects malformed envelopes and payloads', () => {
    const entry = reflowEntry();
    expect(parseUnifiedUndoEntry(null)).toBeNull();
    expect(parseUnifiedUndoEntry({ ...entry, kind: 'fork' })).toBeNull();
    expect(parseUnifiedUndoEntry({ ...entry, tripId: '' })).toBeNull();
    expect(parseUnifiedUndoEntry({ ...entry, createdAtISO: 'not a date' })).toBeNull();
    expect(parseUnifiedUndoEntry({ ...entry, payload: [] })).toBeNull();
    // A reflow payload for another day is not this entry's record.
    expect(
      parseUnifiedUndoEntry({ ...entry, payload: { ...reflowUndo, dayId: 'day_other' } }),
    ).toBeNull();
    // A reflow payload with a malformed entry is refused.
    expect(
      parseUnifiedUndoEntry({
        ...entry,
        payload: { ...reflowUndo, entries: [{ itemId: 'x', startMin: 'soon', endMin: null, status: 'planned' }] },
      }),
    ).toBeNull();
    // A branch payload parseBranchUndo refuses is refused here too.
    expect(
      parseUnifiedUndoEntry({
        ...entry,
        kind: 'branch',
        payload: { branchId: 'b', dayId: DAY_ID, chosenOptionId: 'o', sortStart: 0, baseline: [] },
      }),
    ).toBeNull();
    expect(parseReflowUndo({ dayId: DAY_ID, delayMinutes: Number.NaN, entries: [] })).toBeNull();
  });

  it('parseReflowUndo rejects duplicate itemIds and bad delays', () => {
    const dup = {
      ...reflowUndo,
      entries: [reflowUndo.entries[0], { ...reflowUndo.entries[0] }],
    };
    expect(parseReflowUndo(dup)).toBeNull();
    // A unified entry carrying the duplicate payload is refused too.
    expect(
      parseUnifiedUndoEntry({ ...reflowEntry(), payload: dup }),
    ).toBeNull();
    expect(parseReflowUndo({ ...reflowUndo, delayMinutes: -30 })).toBeNull();
    expect(parseReflowUndo({ ...reflowUndo, delayMinutes: 1.5 })).toBeNull();
    expect(parseReflowUndo({ ...reflowUndo, delayMinutes: 0 })).not.toBeNull();
  });

  it('parseReflowUndo returns a normalized copy: no aliasing, unknown keys dropped', () => {
    const raw = JSON.parse(
      JSON.stringify({
        ...reflowUndo,
        bogusTopLevel: 'drop me',
        entries: [{ ...reflowUndo.entries[0], bogusEntryKey: 1, after: { ...reflowUndo.entries[0].after, bogusAfterKey: 2 } }],
      }),
    ) as ReflowUndo & { bogusTopLevel: string };
    const parsed = parseReflowUndo(raw);
    expect(parsed).toEqual(reflowUndo);
    expect(parsed).not.toBe(raw);
    expect(parsed!.entries[0]).not.toBe(raw.entries[0]);
    expect(parsed!.entries[0].after).not.toBe(raw.entries[0].after);
    // Mutating the raw value afterwards cannot reach the parsed copy.
    raw.entries[0].startMin = 999;
    raw.dayId = 'day_mutated';
    expect(parsed!.entries[0].startMin).toBe(600);
    expect(parsed!.dayId).toBe(DAY_ID);
  });

  it('a generic entry needs only a plain record payload', () => {
    const entry = makeUnifiedUndoEntry({
      tripId: TRIP_ID,
      dayId: DAY_ID,
      kind: 'generic',
      label: 'Fork',
      payload: { branchId: 'branch_1', patches: 2 },
      createdAtISO: AT,
    });
    expect(parseUnifiedUndoEntry(JSON.parse(JSON.stringify(entry)))).toEqual(entry);
    expect(reflowUndoFromEntry(entry)).toBeNull();
    expect(branchUndoFromEntry(entry)).toBeNull();
  });
});

describe('UndoHistory over the store', () => {
  it('persists across a fresh service instance over the same store', async () => {
    const store = new MemoryStore();
    await store.init();
    const first = new UndoHistory(store);
    const entry = reflowEntry();
    // record() returns the stored entry: the caller's entry plus the
    // per trip sequence it assigned.
    const recorded = await first.record(entry);
    expect(recorded.seq).toBe(1);
    // A fresh instance (the reload case) over the same store sees it.
    const second = new UndoHistory(store);
    expect(await second.latest(TRIP_ID)).toEqual(recorded);
    expect(await second.latest(TRIP_ID, DAY_ID)).toEqual(recorded);
    expect(await second.latest(TRIP_ID, 'day_other')).toBeNull();
    expect(await second.list('trip_other')).toEqual([]);
    // Pop removes it for every instance.
    expect(await second.pop(TRIP_ID)).toEqual(recorded);
    expect(await first.latest(TRIP_ID)).toBeNull();
    expect(await first.pop(TRIP_ID)).toBeNull();
  });

  it('orders newest first and clear drops only its own trip', async () => {
    const store = new MemoryStore();
    await store.init();
    const history = new UndoHistory(store);
    const older = { ...reflowEntry('undo_older'), createdAtISO: '2027-01-01T00:00:00.000Z' };
    const newer = { ...reflowEntry('undo_newer'), createdAtISO: '2027-01-02T00:00:00.000Z' };
    const otherTrip = { ...reflowEntry('undo_other'), tripId: 'trip_other' };
    await history.record(older);
    await history.record(newer);
    await history.record(otherTrip);
    expect((await history.list(TRIP_ID)).map((e) => e.id)).toEqual(['undo_newer', 'undo_older']);
    await history.clear(TRIP_ID);
    expect(await history.list(TRIP_ID)).toEqual([]);
    expect(await history.list('trip_other')).toHaveLength(1);
  });

  it('caps the stack per trip, dropping the oldest', async () => {
    const store = new MemoryStore();
    await store.init();
    const history = new UndoHistory(store);
    const total = UNDO_HISTORY_CAP + 5;
    for (let i = 0; i < total; i++) {
      await history.record({
        ...reflowEntry('undo_' + String(i).padStart(3, '0')),
        createdAtISO: new Date(Date.parse(AT) + i * 1000).toISOString(),
      });
    }
    const listed = await history.list(TRIP_ID);
    expect(listed).toHaveLength(UNDO_HISTORY_CAP);
    expect(listed[0].id).toBe('undo_' + String(total - 1).padStart(3, '0'));
    expect(listed.map((e) => e.id)).not.toContain('undo_000');
  });

  it('same instant entries keep insertion order for latest, pop, and cap eviction', async () => {
    const store = new MemoryStore();
    await store.init();
    const history = new UndoHistory(store);
    // Every entry shares one createdAtISO, so only the assigned seq
    // can order them; ids are random and must not decide.
    const a = await history.record({ ...reflowEntry('undo_seq_a'), createdAtISO: AT });
    const b = await history.record({ ...reflowEntry('undo_seq_b'), createdAtISO: AT });
    expect(a.seq).toBe(1);
    expect(b.seq).toBe(2);
    expect((await history.list(TRIP_ID)).map((e) => e.id)).toEqual(['undo_seq_b', 'undo_seq_a']);
    expect((await history.latest(TRIP_ID))?.id).toBe('undo_seq_b');
    expect((await history.pop(TRIP_ID))?.id).toBe('undo_seq_b');
    expect((await history.pop(TRIP_ID))?.id).toBe('undo_seq_a');

    // Cap eviction drops the earliest inserted, at one timestamp.
    const total = UNDO_HISTORY_CAP + 2;
    for (let i = 0; i < total; i++) {
      await history.record({
        ...reflowEntry('undo_cap_' + String(i).padStart(3, '0')),
        createdAtISO: AT,
      });
    }
    const listed = await history.list(TRIP_ID);
    expect(listed).toHaveLength(UNDO_HISTORY_CAP);
    expect(listed.map((e) => e.id)).not.toContain('undo_cap_000');
    expect(listed.map((e) => e.id)).not.toContain('undo_cap_001');
    expect(listed[listed.length - 1].id).toBe('undo_cap_002');
    expect(listed[0].id).toBe('undo_cap_' + String(total - 1).padStart(3, '0'));
    // Sequences are per trip: another trip starts at 1 again.
    const other = await history.record({ ...reflowEntry('undo_seq_other'), tripId: 'trip_other', createdAtISO: AT });
    expect(other.seq).toBe(1);
  });

  it('refuses to record a malformed entry', async () => {
    const store = new MemoryStore();
    await store.init();
    const history = new UndoHistory(store);
    await expect(
      history.record({ ...reflowEntry(), kind: 'fork' } as unknown as UnifiedUndoEntry),
    ).rejects.toThrow();
  });
});

// ---------------------------------------------------------------------------
// Branch undo records survive persistence.
// ---------------------------------------------------------------------------

const BRANCH_ID = 'branch_undo';
const branchDay: Day = { id: DAY_ID, tripId: TRIP_ID, date: '2027-03-12', title: 'Lisbon', note: '' };

function branchItem(over: Partial<Item> & Pick<Item, 'id' | 'kind'>): Item {
  return {
    tripId: TRIP_ID,
    dayId: DAY_ID,
    title: over.id,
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
    createdBy: 'tester',
    visibility: 'private',
    createdAtISO: AT,
    ...over,
  };
}

describe('branch undo JSON round trip and re registration', () => {
  it('a persisted branch record validates again only after re registration', () => {
    const branch: Branch = {
      id: BRANCH_ID,
      tripId: TRIP_ID,
      dayId: DAY_ID,
      label: 'Evening choice',
      scope: 'evening',
      options: [
        { id: 'opt_a', label: 'A' },
        { id: 'opt_b', label: 'B' },
      ],
      selectedOptionId: null,
      createdBy: 'tester',
    };
    const items: Item[] = [
      branchItem({ id: 'a1', kind: 'anchor', startMin: 900, endMin: 960, sortOrder: 1, branchId: BRANCH_ID, branchOptionId: 'opt_a' }),
      branchItem({ id: 'b1', kind: 'anchor', startMin: 1020, endMin: 1080, sortOrder: 2, branchId: BRANCH_ID, branchOptionId: 'opt_b' }),
      branchItem({ id: 'b2', kind: 'bench', durationMin: 30, sortOrder: 3, branchId: BRANCH_ID, branchOptionId: 'opt_b' }),
    ];
    const resolution = resolveBranch(branch, 'opt_a', items, [], { atISO: AT });
    const resolvedBranch = { ...branch, selectedOptionId: 'opt_a' };
    const patches = new Map(resolution.itemPatches.map((p) => [p.itemId, p.changes]));
    const afterItems = items.map((i) => (patches.has(i.id) ? { ...i, ...patches.get(i.id) } : i));

    // The unified entry carrying the record survives JSON.
    const entry = makeUnifiedUndoEntry({
      tripId: TRIP_ID,
      dayId: DAY_ID,
      kind: 'branch',
      label: 'Branch resolution',
      payload: resolution.undo as unknown as Record<string, unknown>,
      createdAtISO: AT,
    });
    const revived = parseUnifiedUndoEntry(JSON.parse(JSON.stringify(entry)));
    expect(revived).toEqual(entry);

    // The plain parsed payload has no provenance: validation refuses it.
    const plain = JSON.parse(JSON.stringify(resolution.undo));
    expect(validateBranchUndo(resolvedBranch, plain, afterItems)).not.toBeNull();
    // Re registration restores provenance, and validation passes.
    const registered = registerBranchUndoRecord(plain);
    expect(registered).not.toBeNull();
    expect(validateBranchUndo(resolvedBranch, registered!, afterItems)).toBeNull();
    // The entry seam does the same in one call.
    const fromEntry = branchUndoFromEntry(revived!);
    expect(fromEntry).not.toBeNull();
    expect(validateBranchUndo(resolvedBranch, fromEntry!, afterItems)).toBeNull();
    // And a swap through the re registered record works.
    const swap = swapBranchResolution(branchDay, resolvedBranch, 'opt_b', afterItems, [], fromEntry!, {
      nowDateISO: '2027-03-11',
      nowMin: 20 * 60,
      atISO: AT,
    });
    expect(swap.ok).toBe(true);
    // Garbage never re registers.
    expect(registerBranchUndoRecord({ branchId: BRANCH_ID })).toBeNull();
    expect(registerBranchUndoRecord(null)).toBeNull();
  });

  // PERSISTENCE TRADEOFF (accepted, NOT a guarantee): this test pins
  // what re registration actually proves, so nobody later mistakes
  // it for tamper proofing. A baseline snapshot value in a field the
  // recorded resolution's own patches overwrite (a demoted anchor's
  // startMin/endMin) cannot be detected by replay: the forged value
  // replays to the same after state, validates, and a swap restores
  // the forged times. Accepted because the undo history store is
  // local only, single user, and never synced: the device owner is
  // the only possible forger, and they can edit their own items
  // directly anyway. In session records stay forgery proof (the
  // mutation sweep in branch-undo-property.test.ts); only reloaded
  // records carry this weaker guarantee.
  it('PERSISTENCE TRADEOFF: a baseline tampered in an overwritten field validates after re registration and the swap restores the forged values', () => {
    const branch: Branch = {
      id: BRANCH_ID,
      tripId: TRIP_ID,
      dayId: DAY_ID,
      label: 'Evening choice',
      scope: 'evening',
      options: [
        { id: 'opt_a', label: 'A' },
        { id: 'opt_b', label: 'B' },
      ],
      selectedOptionId: null,
      createdBy: 'tester',
    };
    const items: Item[] = [
      branchItem({ id: 'a1', kind: 'anchor', startMin: 900, endMin: 960, sortOrder: 1, branchId: BRANCH_ID, branchOptionId: 'opt_a' }),
      branchItem({ id: 'b1', kind: 'anchor', startMin: 1020, endMin: 1080, sortOrder: 2, branchId: BRANCH_ID, branchOptionId: 'opt_b' }),
    ];
    const resolution = resolveBranch(branch, 'opt_a', items, [], { atISO: AT });
    const resolvedBranch = { ...branch, selectedOptionId: 'opt_a' };
    const patches = new Map(resolution.itemPatches.map((p) => [p.itemId, p.changes]));
    const afterItems = items.map((i) => (patches.has(i.id) ? { ...i, ...patches.get(i.id) } : i));

    // Forge b1's baseline times to values that never existed
    // (111 to 171; the real ones were 1020 to 1080), persist, reload.
    // The shift preserves the 60 minute span on purpose: the
    // resolution's demotion derives durationMin from the baseline
    // span, so a span changing forgery IS caught by replay (the
    // replayed after state disagrees on durationMin and the item is
    // skipped as edited). A span preserving shift leaves every
    // replayed field identical, which is exactly the blind spot.
    const forged = JSON.parse(JSON.stringify(resolution.undo)) as typeof resolution.undo;
    const b1Entry = forged.baseline.find((e) => e.itemId === 'b1')!;
    b1Entry.snapshot.startMin = 111;
    b1Entry.snapshot.endMin = 171;
    const registered = registerBranchUndoRecord(JSON.parse(JSON.stringify(forged)));
    expect(registered).not.toBeNull();
    // The tradeoff, pinned: validation cannot see this forgery.
    expect(validateBranchUndo(resolvedBranch, registered!, afterItems)).toBeNull();
    // And a swap restores the forged times, not the real ones.
    const swap = swapBranchResolution(branchDay, resolvedBranch, 'opt_b', afterItems, [], registered!, {
      nowDateISO: '2027-03-11',
      nowMin: 20 * 60,
      atISO: AT,
    });
    expect(swap.ok).toBe(true);
    if (!swap.ok) return;
    const swapPatches = new Map(swap.resolution.itemPatches.map((p) => [p.itemId, p.changes]));
    const swapped = afterItems.map((i) =>
      swapPatches.has(i.id) ? { ...i, ...swapPatches.get(i.id) } : i,
    );
    const b1 = swapped.find((i) => i.id === 'b1')!;
    expect(b1.startMin).toBe(111);
    expect(b1.endMin).toBe(171);
  });
});

// ---------------------------------------------------------------------------
// undoLastFromHistory
// ---------------------------------------------------------------------------

describe('undoLastFromHistory', () => {
  it('applies a stored reflow undo through the repo and pops the entry', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    const history = new UndoHistory(store);
    // The item as the reflow left it (shifted 30 min later).
    const shifted = branchItem({
      id: 'item_1',
      kind: 'anchor',
      title: 'Fictional museum',
      startMin: 630,
      endMin: 690,
      sortOrder: 1,
    });
    await repo.saveItem(shifted);
    await history.record(reflowEntry());
    const undone = await undoLastFromHistory(history, repo, TRIP_ID);
    expect(undone?.entry.kind).toBe('disruption');
    expect(undone?.outcome.restored).toEqual(['item_1']);
    expect(undone?.outcome.skipped).toEqual([]);
    const items = await repo.listItems(DAY_ID);
    expect(items.find((i) => i.id === 'item_1')?.startMin).toBe(600);
    expect(items.find((i) => i.id === 'item_1')?.endMin).toBe(660);
    expect(await history.list(TRIP_ID)).toEqual([]);
    expect(await undoLastFromHistory(history, repo, TRIP_ID)).toBeNull();
  });

  it('leaves a branch entry in place: its undo needs branch context', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    const history = new UndoHistory(store);
    const entry = makeUnifiedUndoEntry({
      tripId: TRIP_ID,
      dayId: DAY_ID,
      kind: 'branch',
      label: 'Branch resolution',
      payload: { branchId: BRANCH_ID, dayId: DAY_ID, chosenOptionId: 'opt_a', sortStart: 4, baseline: [] },
      createdAtISO: AT,
    });
    await history.record(entry);
    expect(await undoLastFromHistory(history, repo, TRIP_ID)).toBeNull();
    expect(await history.list(TRIP_ID)).toHaveLength(1);
  });
});

import { describe, expect, it } from 'vitest';
import {
  branchRestoredItems,
  planBaselineRestore,
  resolveBranch,
  swapBranchResolution,
  validateBranchUndo,
  type BranchResolution,
  type BranchResolutionUndo,
} from '../src/core/branches';
import type { Branch, Day, Item } from '../src/core/types';

// Property tests for the branch undo redesign (baseline + replay
// validation + provenance). All data fictional, generated from a
// seeded PRNG so the run is deterministic.

const TRIP = 'trip_1';
const DAY = 'day_1';
const BR = 'br_prop';
const AT = '2025-05-09T20:00:00.000Z';
const EVENING_BEFORE = { nowDateISO: '2025-05-09', nowMin: 20 * 60, atISO: AT };

const day: Day = { id: DAY, tripId: TRIP, date: '2025-05-10', title: 'Lisbon', note: '' };

// mulberry32: small seeded PRNG.
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function item(over: Partial<Item> & Pick<Item, 'id' | 'kind'>): Item {
  return {
    tripId: TRIP,
    dayId: DAY,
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
    createdBy: 'u1',
    visibility: 'private',
    createdAtISO: '2025-01-01T00:00:00.000Z',
    ...over,
  };
}

interface GeneratedDay {
  branch: Branch;
  items: Item[];
  originalMax: number;
}

function generateDay(seed: number): GeneratedDay {
  const rand = rng(seed);
  const pick = (n: number): number => Math.floor(rand() * n);
  const nOptions = 2 + pick(3); // 2 to 4 options
  const options = Array.from({ length: nOptions }, (_, i) => ({
    id: 'opt_' + i,
    label: 'Option ' + i,
  }));
  const branch: Branch = {
    id: BR,
    tripId: TRIP,
    dayId: DAY,
    label: 'Generated branch',
    scope: 'evening',
    options,
    selectedOptionId: null,
    createdBy: 'u1',
  };
  const items: Item[] = [];
  let n = 0;
  const nid = (prefix: string): string => prefix + '_' + seed + '_' + n++;
  for (const option of options) {
    const anchors = 1 + pick(3);
    for (let i = 0; i < anchors; i++) {
      const timed = rand() < 0.7;
      const start = 480 + pick(780);
      items.push(
        item({
          id: nid('anchor'),
          kind: 'anchor',
          startMin: timed ? start : null,
          endMin: timed ? start + 30 + pick(90) : null,
          durationMin: rand() < 0.3 ? 45 : null,
          branchId: BR,
          branchOptionId: option.id,
        }),
      );
    }
    const benches = pick(3);
    for (let i = 0; i < benches; i++) {
      items.push(
        item({
          id: nid('bench'),
          kind: 'bench',
          durationMin: rand() < 0.8 ? 15 + pick(75) : null,
          branchId: BR,
          branchOptionId: option.id,
        }),
      );
    }
    if (rand() < 0.5) {
      items.push(
        item({
          id: nid('booking'),
          kind: 'booking',
          title: 'Generated booking',
          startMin: 600 + pick(600),
          endMin: 660 + pick(600),
          branchId: BR,
          branchOptionId: option.id,
          booking: { subtype: 'tour', provider: 'Fictional', reference: 'F-1', address: '', cutoffs: [] },
        }),
      );
    }
    if (rand() < 0.4) {
      items.push(
        item({
          id: nid('settled'),
          kind: 'anchor',
          startMin: 500 + pick(700),
          endMin: 560 + pick(700),
          status: rand() < 0.5 ? 'done' : 'dropped',
          branchId: BR,
          branchOptionId: option.id,
        }),
      );
    }
  }
  // Bystanders: not on the branch. One is timed, one is a bench idea,
  // sometimes one is a booking.
  items.push(item({ id: nid('bystander'), kind: 'anchor', startMin: 400, endMin: 460 }));
  items.push(item({ id: nid('bystander'), kind: 'bench', durationMin: 20 }));
  if (rand() < 0.5) {
    items.push(
      item({
        id: nid('bystander'),
        kind: 'booking',
        title: 'Bystander booking',
        startMin: 700,
        endMin: 760,
        booking: { subtype: 'hotel', provider: 'Fictional', reference: 'F-2', address: '', cutoffs: [] },
      }),
    );
  }
  // Shuffled unique sortOrders across the whole day, so a bystander
  // often holds the day's highest: the recorded sortStart is then
  // load bearing for the replay (see the pinned sortStart test).
  const orders = items.map((_, i) => i + 1);
  for (let i = orders.length - 1; i > 0; i--) {
    const j = pick(i + 1);
    [orders[i], orders[j]] = [orders[j], orders[i]];
  }
  items.forEach((it, i) => {
    it.sortOrder = orders[i];
  });
  return { branch, items, originalMax: items.length };
}

function applyResolution(
  b: Branch,
  items: Item[],
  resolution: BranchResolution,
): { branch: Branch; items: Item[] } {
  const patches = new Map(resolution.itemPatches.map((p) => [p.itemId, p.changes]));
  return {
    branch: { ...b, selectedOptionId: resolution.branchPatch.changes.selectedOptionId },
    items: items.map((i) => (patches.has(i.id) ? { ...i, ...patches.get(i.id) } : i)),
  };
}

function stripSort(it: Item): Omit<Item, 'sortOrder'> {
  const { sortOrder: _sortOrder, ...rest } = it;
  return rest;
}

/**
 * Day equality against a fresh resolution, exactly as the redesign
 * specifies: every field of every item compares exactly, except
 * sortOrder numbering. resolveBranch numbers demotions from one past
 * the day's highest sortOrder, so after a swap that leaves a hand
 * edited item (or a previously demoted item) behind with a high
 * sortOrder, the assigned numbers can differ from the first
 * resolution's. The accounting, and nothing looser: an item whose
 * fresh sortOrder is at or below the original day's highest keeps
 * that exact number (it was never renumbered, or was restored to its
 * baseline number); an item the fresh resolution renumbered (above
 * the original highest) must also be renumbered in the actual day,
 * and the renumbered items (those whose numbers actually differ)
 * must appear in the same relative order in both days.
 */
function expectDayEqualsFresh(actual: Item[], expected: Item[], originalMax: number): void {
  expect(actual.length).toBe(expected.length);
  const aById = new Map(actual.map((i) => [i.id, i] as const));
  for (const e of expected) {
    const a = aById.get(e.id);
    expect(a, 'missing item ' + e.id).toBeDefined();
    expect(stripSort(a!), 'fields of ' + e.id).toEqual(stripSort(e));
    if (e.sortOrder <= originalMax) {
      expect(a!.sortOrder, 'sortOrder of unrenumbered ' + e.id).toBe(e.sortOrder);
    } else {
      expect(a!.sortOrder, 'sortOrder of renumbered ' + e.id).toBeGreaterThan(originalMax);
    }
  }
  // Among the renumbered items, one refinement: an item whose
  // number is identical in both days was not renumbered differently
  // (a hand edited item left behind keeps its exact number), so it
  // is already pinned exactly above and drops out of the order
  // comparison; the rest must appear in the same relative order.
  const renumbered = expected.filter((e) => {
    const a = aById.get(e.id)!;
    return e.sortOrder > originalMax && a.sortOrder !== e.sortOrder;
  });
  const orderIn = (list: Item[], ids: Set<string>): string[] =>
    list
      .filter((i) => ids.has(i.id))
      .slice()
      .sort((x, y) => x.sortOrder - y.sortOrder)
      .map((i) => i.id);
  const ids = new Set(renumbered.map((e) => e.id));
  expect(orderIn(actual, ids)).toEqual(orderIn(expected, ids));
}

describe('property: random swaps equal a fresh resolution of the original day', () => {
  const CASES = 200;
  for (let seed = 1; seed <= CASES; seed++) {
    it('case ' + seed + ': first resolution then five random swaps', () => {
      const rand = rng(seed * 7919 + 13);
      const gen = generateDay(seed);
      const optionIds = gen.branch.options.map((o) => o.id);
      const pickOther = (current: string | null): string => {
        const choices = optionIds.filter((o) => o !== current);
        return choices[Math.floor(rand() * choices.length)];
      };
      let chosen = pickOther(null);
      const first = resolveBranch(gen.branch, chosen, gen.items, [], { atISO: AT });
      let state = applyResolution(gen.branch, gen.items, first);
      let undo: BranchResolutionUndo = first.undo;
      for (let step = 0; step < 5; step++) {
        const next = pickOther(chosen);
        const swap = swapBranchResolution(day, state.branch, next, state.items, [], undo, EVENING_BEFORE);
        expect(swap.ok, 'swap ' + step + ' to ' + next + ' in case ' + seed).toBe(true);
        if (!swap.ok) return;
        state = applyResolution(state.branch, state.items, swap.resolution);
        undo = swap.resolution.undo;
        chosen = next;
        expect(state.branch.selectedOptionId).toBe(chosen);
        // The swap's record is a real issued record and validates
        // against the swapped day.
        expect(validateBranchUndo(state.branch, undo, state.items)).toBeNull();
        // The day equals a fresh resolution of the ORIGINAL day to
        // the chosen option, with only the sortOrder numbering
        // accounting described above.
        const fresh = resolveBranch(gen.branch, chosen, gen.items, [], { atISO: AT });
        const expected = applyResolution(gen.branch, gen.items, fresh);
        expectDayEqualsFresh(state.items, expected.items, gen.originalMax);
      }
    });
  }
});

describe('property: hand edits survive swaps and swap back is the identity', () => {
  const edits: [string, (it: Item) => Partial<Item>][] = [
    ['move', (it) => ({ sortOrder: it.sortOrder + 50 })],
    ['resize', (it) => ({ durationMin: (it.durationMin ?? 30) + 15 })],
    ['rename', () => ({ title: 'Renamed by hand' })],
    ['notes', () => ({ notes: 'Edited by hand' })],
    ['mark done', () => ({ status: 'done' })],
  ];
  for (let seed = 101; seed <= 140; seed++) {
    for (const [editName, edit] of edits) {
      it('case ' + seed + ': demoted item edited (' + editName + ') before a swap', () => {
        const rand = rng(seed * 31 + editName.length);
        const gen = generateDay(seed);
        const optionIds = gen.branch.options.map((o) => o.id);
        const chosen = optionIds[Math.floor(rand() * optionIds.length)];
        const first = resolveBranch(gen.branch, chosen, gen.items, [], { atISO: AT });
        if (first.itemPatches.length === 0) return; // nothing demoted in this case
        const state = applyResolution(gen.branch, gen.items, first);
        const demotedId = first.itemPatches[Math.floor(rand() * first.itemPatches.length)].itemId;
        const editedItems = state.items.map((i) =>
          i.id === demotedId ? { ...i, ...edit(i) } : i,
        );
        const editedItem = editedItems.find((i) => i.id === demotedId)!;
        const other = optionIds.find((o) => o !== chosen)!;
        const swap = swapBranchResolution(day, state.branch, other, editedItems, [], first.undo, EVENING_BEFORE);
        expect(swap.ok).toBe(true);
        if (!swap.ok) return;
        const swapped = applyResolution(state.branch, editedItems, swap.resolution);
        // The edited demoted item comes out byte identical.
        expect(swapped.items.find((i) => i.id === demotedId)).toEqual(editedItem);
        // Swap back: the whole day is the identity (with only the
        // sortOrder numbering accounting), and the edited item is
        // still byte identical.
        const back = swapBranchResolution(
          day, swapped.branch, chosen, swapped.items, [], swap.resolution.undo, EVENING_BEFORE,
        );
        expect(back.ok).toBe(true);
        if (!back.ok) return;
        const restored = applyResolution(swapped.branch, swapped.items, back.resolution);
        expect(restored.items.find((i) => i.id === demotedId)).toEqual(editedItem);
        expectDayEqualsFresh(restored.items, editedItems, gen.originalMax);
      });
    }

    it('case ' + seed + ': kept item renamed before a swap is re based, swap back is the identity', () => {
      const rand = rng(seed * 17 + 5);
      const gen = generateDay(seed);
      const optionIds = gen.branch.options.map((o) => o.id);
      const chosen = optionIds[Math.floor(rand() * optionIds.length)];
      const first = resolveBranch(gen.branch, chosen, gen.items, [], { atISO: AT });
      const state = applyResolution(gen.branch, gen.items, first);
      const keptId = first.keptItemIds[Math.floor(rand() * first.keptItemIds.length)];
      if (keptId === undefined) return;
      const editedItems = state.items.map((i) =>
        i.id === keptId ? { ...i, title: 'Kept and renamed', notes: 'Hand edit' } : i,
      );
      const editedItem = editedItems.find((i) => i.id === keptId)!;
      const other = optionIds.find((o) => o !== chosen)!;
      const swap = swapBranchResolution(day, state.branch, other, editedItems, [], first.undo, EVENING_BEFORE);
      expect(swap.ok).toBe(true);
      if (!swap.ok) return;
      const swapped = applyResolution(state.branch, editedItems, swap.resolution);
      const back = swapBranchResolution(
        day, swapped.branch, chosen, swapped.items, [], swap.resolution.undo, EVENING_BEFORE,
      );
      expect(back.ok).toBe(true);
      if (!back.ok) return;
      const restored = applyResolution(swapped.branch, swapped.items, back.resolution);
      // The edit survives both swaps byte identical: the swap re
      // based the item to its edited state, so swapping back
      // restores the edit, not the pre edit state.
      expect(restored.items.find((i) => i.id === keptId)).toEqual(editedItem);
      expectDayEqualsFresh(restored.items, editedItems, gen.originalMax);
    });
  }
});

describe('replay pins the recorded sortStart', () => {
  it('restores demoted items even when a bystander holds the day highest sortOrder', () => {
    const branch: Branch = {
      id: BR, tripId: TRIP, dayId: DAY, label: 'Pinned', scope: 'evening',
      options: [
        { id: 'opt_a', label: 'A' },
        { id: 'opt_b', label: 'B' },
      ],
      selectedOptionId: null, createdBy: 'u1',
    };
    const items: Item[] = [
      item({ id: 'a1', kind: 'anchor', startMin: 900, endMin: 960, sortOrder: 1, branchId: BR, branchOptionId: 'opt_a' }),
      item({ id: 'b1', kind: 'anchor', startMin: 1020, endMin: 1080, sortOrder: 2, branchId: BR, branchOptionId: 'opt_b' }),
      item({ id: 'b2', kind: 'bench', durationMin: 30, sortOrder: 3, branchId: BR, branchOptionId: 'opt_b' }),
      item({ id: 'bystander', kind: 'anchor', startMin: 400, endMin: 460, sortOrder: 50 }),
    ];
    const res = resolveBranch(branch, 'opt_a', items, [], { atISO: AT });
    expect(res.undo.sortStart).toBe(51);
    const after = applyResolution(branch, items, res);
    // The replay derives its demotion numbering from the baseline
    // alone unless the recorded sortStart is pinned: the baseline's
    // own highest is 3, so an unpinned replay would assign 4 and 5,
    // never match the current 51 and 52, and restore nothing.
    const plan = planBaselineRestore(after.branch, after.items, res.undo);
    expect(plan.restoredItemIds.sort()).toEqual(['b1', 'b2']);
    expect(plan.skipped).toEqual([]);
    const restored = branchRestoredItems(after.branch, after.items, res.undo);
    expect(restored).toEqual(items);
    const swap = swapBranchResolution(day, after.branch, 'opt_b', after.items, [], res.undo, EVENING_BEFORE);
    expect(swap.ok).toBe(true);
    if (!swap.ok) return;
    expect(swap.restoredItemIds.sort()).toEqual(['b1', 'b2']);
  });
});

// ---------------------------------------------------------------------------
// Mutation sweep
// ---------------------------------------------------------------------------

// The blind field set, pinned by name: for UNTIMED items these are
// the baseline snapshot fields where a mutation is hardest to see,
// because an untimed item's startMin and endMin are null and stay
// null through demotion and move off alike, its sortOrder is
// reassigned by every resolution, and its kind (anchor versus bench)
// produces near identical demoted states. The sweep below holds
// these to the same bar as every other field: a mutation is either
// refused by the full validate path, or, if it passes the door, the
// replay leaves the affected item alone or restores exactly what the
// honest record would restore.
const BLIND_FIELDS = ['startMin', 'endMin', 'sortOrder', 'kind'] as const;

interface SweepFixture {
  branch: Branch;
  items: Item[];
  undo: BranchResolutionUndo;
}

function sweepFixture(seed: number): SweepFixture {
  const gen = generateDay(seed);
  const chosen = gen.branch.options[0].id;
  const res = resolveBranch(gen.branch, chosen, gen.items, [], { atISO: AT });
  const after = applyResolution(gen.branch, gen.items, res);
  return { branch: after.branch, items: after.items, undo: res.undo };
}

function cloneRecord(undo: BranchResolutionUndo): BranchResolutionUndo {
  return structuredClone(undo) as BranchResolutionUndo;
}

describe('mutation sweep: mutated records are refused or neutralized by replay', () => {
  const fixtures: SweepFixture[] = [];
  for (let seed = 201; seed <= 210; seed++) fixtures.push(sweepFixture(seed));

  it('runs thousands of mutations and every one is refused by the full validate path', () => {
    let count = 0;
    const numericValues: unknown[] = [null, 0, -1, 1, 500, 999, 1.5, 'x', undefined];
    const stringValues: unknown[] = ['forged', '', 'opt_0', BR, null, 42];
    for (const fx of fixtures) {
      const mutations: BranchResolutionUndo[] = [];
      const pushClone = (mutate: (c: BranchResolutionUndo) => void): void => {
        const c = cloneRecord(fx.undo);
        mutate(c);
        mutations.push(c);
      };
      for (const v of stringValues) {
        pushClone((c) => { (c as { branchId: unknown }).branchId = v; });
        pushClone((c) => { (c as { dayId: unknown }).dayId = v; });
        pushClone((c) => { (c as { chosenOptionId: unknown }).chosenOptionId = v; });
      }
      for (const v of [...numericValues, ...stringValues]) {
        pushClone((c) => { (c as { sortStart: unknown }).sortStart = v; });
      }
      pushClone((c) => { c.baseline = []; });
      pushClone((c) => { c.baseline = c.baseline.slice(1); });
      pushClone((c) => { c.baseline = [...c.baseline, c.baseline[0]]; });
      pushClone((c) => { (c as { baseline: unknown }).baseline = null; });
      fx.undo.baseline.forEach((entry, idx) => {
        for (const v of stringValues) {
          pushClone((c) => { (c.baseline[idx] as { itemId: unknown }).itemId = v; });
        }
        const snapFields = ['kind', 'startMin', 'endMin', 'durationMin', 'branchId', 'branchOptionId', 'sortOrder', 'status'] as const;
        for (const field of snapFields) {
          for (const v of [...numericValues, ...stringValues]) {
            pushClone((c) => { (c.baseline[idx].snapshot as unknown as Record<string, unknown>)[field] = v; });
          }
        }
        const guardFields = [
          'tripId', 'dayId', 'title', 'notes', 'gloss', 'daypart', 'leaveByBufferMin',
          'conditions', 'booking', 'costAmount', 'costCurrency', 'createdBy', 'visibility', 'createdAtISO',
        ] as const;
        for (const field of guardFields) {
          for (const v of [...numericValues, ...stringValues]) {
            pushClone((c) => { (c.baseline[idx].guard as unknown as Record<string, unknown>)[field] = v; });
          }
        }
        pushClone((c) => { (c.baseline[idx] as { guard: unknown }).guard = undefined; });
        pushClone((c) => { (c.baseline[idx] as { snapshot: unknown }).snapshot = null; });
      });
      for (const mutated of mutations) {
        count++;
        expect(validateBranchUndo(fx.branch, mutated, fx.items)).not.toBeNull();
      }
    }
    expect(count).toBeGreaterThan(2000);
  });

  it('blind fields on untimed items: refused, or the replay leaves the item alone or restores it honestly', () => {
    for (const fx of fixtures) {
      const honestSwap = swapBranchResolution(
        day, fx.branch, fx.branch.options[1].id, fx.items, [], fx.undo, EVENING_BEFORE,
      );
      expect(honestSwap.ok).toBe(true);
      if (!honestSwap.ok) continue;
      const honestApplied = applyResolution(fx.branch, fx.items, honestSwap.resolution);
      fx.undo.baseline.forEach((entry, idx) => {
        if (entry.snapshot.startMin !== null) return; // untimed entries only
        for (const field of BLIND_FIELDS) {
          const values: unknown[] =
            field === 'kind' ? ['anchor', 'bench', 'booking'] : [null, 0, 500, 999];
          for (const v of values) {
            const mutated = cloneRecord(fx.undo);
            (mutated.baseline[idx].snapshot as unknown as Record<string, unknown>)[field] = v;
            if (validateBranchUndo(fx.branch, mutated, fx.items) !== null) continue; // refused: safe
            // Passed the door: the swap must leave the affected item
            // exactly as it stands, or restore exactly what the
            // honest record restores.
            const swap = swapBranchResolution(
              day, fx.branch, fx.branch.options[1].id, fx.items, [], mutated, EVENING_BEFORE,
            );
            expect(swap.ok).toBe(true);
            if (!swap.ok) continue;
            const applied = applyResolution(fx.branch, fx.items, swap.resolution);
            const got = applied.items.find((i) => i.id === entry.itemId)!;
            const honest = honestApplied.items.find((i) => i.id === entry.itemId)!;
            const current = fx.items.find((i) => i.id === entry.itemId)!;
            expect(got).toEqual(honest);
            expect([honest, current]).toContainEqual(got);
          }
        }
      });
    }
  });

  it('in place mutation attempts cannot alter an issued record (it is frozen deeply)', () => {
    const fx = fixtures[0];
    const before = structuredClone(fx.undo);
    const attempts: [string, () => void][] = [
      ['sortStart', () => { (fx.undo as { sortStart: number }).sortStart = 999; }],
      ['chosenOptionId', () => { (fx.undo as { chosenOptionId: string }).chosenOptionId = 'opt_1'; }],
      ['baseline entry snapshot startMin', () => { fx.undo.baseline[0].snapshot.startMin = 1; }],
      ['baseline entry guard title', () => { fx.undo.baseline[0].guard.title = 'Forged'; }],
      ['baseline push', () => { (fx.undo.baseline as BranchResolutionUndo['baseline']).push(fx.undo.baseline[0]); }],
    ];
    for (const [, attempt] of attempts) {
      try {
        attempt();
      } catch {
        // Frozen: strict mode throws. Either way the record must not change.
      }
    }
    expect(fx.undo).toEqual(before);
    expect(validateBranchUndo(fx.branch, fx.undo, fx.items)).toBeNull();
  });
});

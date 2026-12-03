import { describe, expect, it } from 'vitest';
import {
  parseBranchUndo,
  resolveBranch,
  swapBranchResolution,
  validateBranchUndo,
  type BranchResolutionUndo,
} from '../src/core/branches';
import { firstBranchPrompt } from '../src/core/branch-decisions';
import type { Branch, Day, Item } from '../src/core/types';

// Tests for fix/branch-baseline-membership: the baseline in
// resolveBranchInternal captures only members tied to a known option
// of the branch, so an issued undo record always passes
// parseBranchUndo and can be validated for a later swap.

const TRIP = 'trip_1';
const DAY = 'day_1';
const BR = 'br_eve';
const AT = '2025-05-09T20:00:00.000Z';
const EVENING_BEFORE = { nowDateISO: '2025-05-09', nowMin: 20 * 60, atISO: AT };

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

const day: Day = { id: DAY, tripId: TRIP, date: '2025-05-10', title: 'Lisbon', note: '' };

function branch(over: Partial<Branch> = {}): Branch {
  return {
    id: BR,
    tripId: TRIP,
    dayId: DAY,
    label: 'Evening plan',
    scope: 'evening',
    options: [
      { id: 'opt_a', label: 'Harbor walk' },
      { id: 'opt_b', label: 'Old town supper' },
    ],
    selectedOptionId: null,
    createdBy: 'u1',
    ...over,
  };
}

describe('fix/branch-baseline-membership', () => {
    it('excludes a member with null branchOptionId from the baseline', () => {
        const items = [
          item({ id: 'a1', kind: 'anchor', startMin: 1080, endMin: 1140, sortOrder: 1, branchId: BR, branchOptionId: 'opt_a' }),
          item({ id: 'b1', kind: 'anchor', startMin: 1200, endMin: 1260, sortOrder: 2, branchId: BR, branchOptionId: 'opt_b' }),
          // A planned non-booking member tied to the branch but to no option:
          // import and fixture paths can produce this even though the fork
          // builder cannot.
          item({ id: 'untied', kind: 'anchor', startMin: 900, endMin: 960, sortOrder: 3, branchId: BR, branchOptionId: null }),
        ];
        const res = resolveBranch(branch(), 'opt_a', items, [], { atISO: AT });
        // The untied member must NOT appear in the baseline.
        expect(res.undo.baseline.map((e) => e.itemId).sort()).toEqual(['a1', 'b1']);
        expect(res.undo.baseline.find((e) => e.itemId === 'untied')).toBeUndefined();
        // The untied member is skipped in the resolution itself.
        expect(res.skipped.find((s) => s.itemId === 'untied')).toBeDefined();
    });

    it('excludes a member with an unknown branchOptionId from the baseline', () => {
        const items = [
          item({ id: 'a1', kind: 'anchor', startMin: 1080, endMin: 1140, sortOrder: 1, branchId: BR, branchOptionId: 'opt_a' }),
          item({ id: 'b1', kind: 'anchor', startMin: 1200, endMin: 1260, sortOrder: 2, branchId: BR, branchOptionId: 'opt_b' }),
          // A member naming an option id that does not exist on the branch.
          item({ id: 'unknown_opt', kind: 'anchor', startMin: 900, endMin: 960, sortOrder: 3, branchId: BR, branchOptionId: 'opt_gone' }),
        ];
        const res = resolveBranch(branch(), 'opt_a', items, [], { atISO: AT });
        expect(res.undo.baseline.map((e) => e.itemId).sort()).toEqual(['a1', 'b1']);
        expect(res.undo.baseline.find((e) => e.itemId === 'unknown_opt')).toBeUndefined();
        expect(res.skipped.find((s) => s.itemId === 'unknown_opt')).toBeDefined();
    });

    it('the issued record always passes parseBranchUndo when untied members are present', () => {
        const items = [
          item({ id: 'a1', kind: 'anchor', startMin: 1080, endMin: 1140, sortOrder: 1, branchId: BR, branchOptionId: 'opt_a' }),
          item({ id: 'b1', kind: 'anchor', startMin: 1200, endMin: 1260, sortOrder: 2, branchId: BR, branchOptionId: 'opt_b' }),
          item({ id: 'untied', kind: 'anchor', startMin: 900, endMin: 960, sortOrder: 3, branchId: BR, branchOptionId: null }),
        ];
        const res = resolveBranch(branch(), 'opt_a', items, [], { atISO: AT });
        // The record must parse successfully: the defect was that
        // parseBranchUndo refused records containing entries with null
        // branchOptionId, which the old baseline captured.
        const parsed = parseBranchUndo(res.undo);
        expect(parsed).not.toBeNull();
    });

    it('the issued record validates and allows a swap when untied members are present', () => {
        const items = [
          item({ id: 'a1', kind: 'anchor', startMin: 1080, endMin: 1140, sortOrder: 1, branchId: BR, branchOptionId: 'opt_a' }),
          item({ id: 'b1', kind: 'anchor', startMin: 1200, endMin: 1260, sortOrder: 2, branchId: BR, branchOptionId: 'opt_b' }),
          item({ id: 'untied', kind: 'bench', durationMin: 30, sortOrder: 3, branchId: BR, branchOptionId: null }),
        ];
        const res = resolveBranch(branch(), 'opt_a', items, [], { atISO: AT });
        const patches = new Map(res.itemPatches.map((p) => [p.itemId, p.changes]));
        const afterBranch = { ...branch(), selectedOptionId: 'opt_a' };
        const afterItems = items.map((i) => (patches.has(i.id) ? { ...i, ...patches.get(i.id) } : i));

        expect(validateBranchUndo(afterBranch, res.undo, afterItems)).toBeNull();

        const swap = swapBranchResolution(day, afterBranch, 'opt_b', afterItems, [], res.undo, EVENING_BEFORE);
        expect(swap.ok).toBe(true);
    });

    it('firstBranchPrompt does not treat the record as no record when untied members are present', () => {
        const items = [
          item({ id: 'a1', kind: 'anchor', startMin: 1200, endMin: 1260, sortOrder: 1, branchId: BR, branchOptionId: 'opt_a' }),
          item({ id: 'b1', kind: 'anchor', startMin: 1080, endMin: 1140, sortOrder: 2, branchId: BR, branchOptionId: 'opt_b' }),
          item({ id: 'untied', kind: 'bench', durationMin: 30, sortOrder: 3, branchId: BR, branchOptionId: null }),
        ];
        const res = resolveBranch(branch(), 'opt_a', items, [], { atISO: AT });
        const patches = new Map(res.itemPatches.map((p) => [p.itemId, p.changes]));
        const afterBranch = { ...branch(), selectedOptionId: 'opt_a' };
        const afterItems = items.map((i) => (patches.has(i.id) ? { ...i, ...patches.get(i.id) } : i));

        const prompt = firstBranchPrompt(day, [afterBranch], afterItems, {
            dateISO: '2025-05-10',
            min: 1100,
          }, res.undo)!;
        // With the fix, the record validates, so the prompt reads the
        // branch start over the restored member set: b1, demoted off
        // the branch by the resolution, is restored at 1080, which is
        // before now (1100), so the branch counts as already started
        // and not reversible. Were the record treated as no record,
        // the start would read over the items as they stand (a1 at
        // 1200, b1 off the branch) and the prompt would wrongly call
        // the resolution reversible.
        expect(prompt.branchStartMin).toBe(1080);
        expect(prompt.reversible).toBe(false);
    });
});

import { describe, expect, it } from 'vitest';
import { resolveBranch, type BranchResolution } from '../src/core/branches';
import { firstBranchPrompt } from '../src/core/branch-decisions';
import type { Branch, Day, Item } from '../src/core/types';

// All data fictional. Pass 3 slice 03 finding 10: firstBranchPrompt
// called effectiveItems (and with it the full undo replay
// validation) inside its sort comparator, replaying the validation
// O(N log N) times. The fix computes each branch's start once
// before sorting. The replay reads each baseline member's guard
// fields (title among them) exactly once per effectiveItems call,
// so counting title reads on the resolved branch's members pins
// the number of replays: one pass over three baseline members is
// six reads (a guard read and a restore spread per member),
// however many branches are being sorted.

const TRIP = 'trip_1';
const DAY_ID = 'day_1';
const BR = 'br_eve';
const AT = '2025-05-09T20:00:00.000Z';

function item(over: Partial<Item> & Pick<Item, 'id' | 'kind'>): Item {
  return {
    tripId: TRIP,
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
    createdBy: 'u1',
    visibility: 'private',
    createdAtISO: '2025-01-01T00:00:00.000Z',
    ...over,
  };
}

const day: Day = { id: DAY_ID, tripId: TRIP, date: '2025-05-10', title: 'Lisbon', note: '' };

function branch(over: Partial<Branch> = {}): Branch {
  return {
    id: BR,
    tripId: TRIP,
    dayId: DAY_ID,
    label: 'Evening plan',
    scope: 'evening',
    options: [
      { id: 'opt_fado', label: 'Fado night' },
      { id: 'opt_early', label: 'Early night' },
    ],
    selectedOptionId: null,
    createdBy: 'u1',
    ...over,
  };
}

const baseItems: Item[] = [
  item({ id: 'fado_dinner', kind: 'anchor', startMin: 1200, endMin: 1320, sortOrder: 2, branchId: BR, branchOptionId: 'opt_fado' }),
  item({ id: 'sunset', kind: 'anchor', startMin: 1080, endMin: 1140, sortOrder: 4, branchId: BR, branchOptionId: 'opt_early' }),
  item({ id: 'pastry', kind: 'bench', durationMin: 30, sortOrder: 6, branchId: BR, branchOptionId: 'opt_early' }),
];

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

describe('pass 3 slice 03 finding 10: branch starts are computed once, not per comparison', () => {
  it('replays the resolved branch undo validation a single time while sorting many branches', () => {
    const resolved = resolveBranch(branch(), 'opt_fado', baseItems, [], { atISO: AT });
    const after = applyResolution(branch(), baseItems, resolved);

    // Seven more branches, each with a later timed member, so the
    // resolved branch (restored start 1080) sorts first and, in an
    // insertion-ordered input, is compared against every other
    // branch on its way to the front.
    const extraBranches: Branch[] = [];
    const extraItems: Item[] = [];
    for (let n = 2; n <= 8; n++) {
      const id = 'br_' + n;
      extraBranches.push(
        branch({
          id,
          label: 'Later plan ' + n,
          options: [
            { id: 'opt_' + n + 'a', label: 'Option A' + n },
            { id: 'opt_' + n + 'b', label: 'Option B' + n },
          ],
        }),
      );
      extraItems.push(
        item({
          id: 'later_' + n,
          kind: 'anchor',
          startMin: 1200 + n * 30,
          endMin: 1260 + n * 30,
          sortOrder: 10 + n,
          branchId: id,
          branchOptionId: 'opt_' + n + 'a',
        }),
      );
    }

    let titleReads = 0;
    const countedItems = [...after.items, ...extraItems].map((i) => {
      if (!after.items.some((a) => a.id === i.id)) return i;
      const title = i.title;
      const copy = { ...i };
      Object.defineProperty(copy, 'title', {
        enumerable: true,
        get() {
          titleReads++;
          return title;
        },
      });
      return copy;
    });

    const prompt = firstBranchPrompt(
      day,
      [...extraBranches, after.branch],
      countedItems,
      { dateISO: '2025-05-10', min: 1000 },
      resolved.undo,
    )!;
    expect(prompt.branchId).toBe(BR);
    expect(prompt.branchStartMin).toBe(1080);
    expect(prompt.reversible).toBe(true);
    // Three baseline members, two title reads each, one replay pass.
    expect(titleReads).toBeLessThanOrEqual(6);
  });
});

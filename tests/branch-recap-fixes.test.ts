import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  branchItemGuard,
  branchItemSnapshot,
  resolveBranch,
  swapBranchResolution,
  validateBranchUndo,
  type BranchBaselineEntry,
  type BranchResolution,
  type BranchResolutionUndo,
} from '../src/core/branches';
import { firstBranchPrompt } from '../src/core/branch-decisions';
import { buildRecapMoney } from '../src/core/recap';
import type { Branch, Day, Item } from '../src/core/types';

// All data fictional. Cross review fix leg for tests/branch-recap.test.ts.

const TRIP = 'trip_1';
const DAY = 'day_1';
const BR = 'br_eve';
const AT = '2025-05-09T20:00:00.000Z';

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

const EVENING_BEFORE = { nowDateISO: '2025-05-09', nowMin: 20 * 60, atISO: AT };
const resolved = resolveBranch(branch(), 'opt_fado', baseItems, [], { atISO: AT });
const after = applyResolution(branch(), baseItems, resolved);

describe('finding 1: prompt gate reads the restored member set', () => {
  it('refuses at a moment after the restored start but before the post resolution start', () => {
    // Post resolution, the earliest timed member still on the branch
    // starts at 1200 (fado_dinner); the restored sunset starts at 1080.
    const withUndo = firstBranchPrompt(day, [after.branch], after.items, {
      dateISO: '2025-05-10',
      min: 1150,
    }, resolved.undo)!;
    expect(withUndo.branchStartMin).toBe(1080);
    expect(withUndo.reversible).toBe(false);
    expect(withUndo.refusalReason).toContain('already started');
    expect(withUndo.refusalReason).toContain('6:00 PM');
    // The swap itself refuses at the same moment: the gates agree.
    const swap = swapBranchResolution(day, after.branch, 'opt_early', after.items, [], resolved.undo, {
      nowDateISO: '2025-05-10', nowMin: 1150, atISO: AT,
    });
    expect(swap.ok).toBe(false);
  });

  it('stays reversible before the restored start', () => {
    const prompt = firstBranchPrompt(day, [after.branch], after.items, {
      dateISO: '2025-05-10',
      min: 1000,
    }, resolved.undo)!;
    expect(prompt.branchStartMin).toBe(1080);
    expect(prompt.reversible).toBe(true);
  });
});

describe('finding 3: tampered undo records are refused, not partially restored', () => {
  it('refuses a truncated baseline', () => {
    const truncated = { ...resolved.undo, baseline: resolved.undo.baseline.slice(0, 1) };
    const swap = swapBranchResolution(day, after.branch, 'opt_early', after.items, [], truncated, EVENING_BEFORE);
    expect(swap.ok).toBe(false);
    if (!swap.ok) expect(swap.reason).toMatch(/record|incomplete|altered|check/i);
  });

  it('refuses an altered baseline snapshot', () => {
    const altered = {
      ...resolved.undo,
      baseline: resolved.undo.baseline.map((e) =>
        e.itemId === 'sunset' ? { ...e, snapshot: { ...e.snapshot, startMin: 999 } } : e,
      ),
    };
    const swap = swapBranchResolution(day, after.branch, 'opt_early', after.items, [], altered, EVENING_BEFORE);
    expect(swap.ok).toBe(false);
  });

  it('refuses duplicate baseline entries', () => {
    const dup = { ...resolved.undo, baseline: [...resolved.undo.baseline, resolved.undo.baseline[0]] };
    expect(swapBranchResolution(day, after.branch, 'opt_early', after.items, [], dup, EVENING_BEFORE).ok).toBe(false);
  });
});

describe('finding 4: edits beyond the resolution fields skip the item', () => {
  const edits: [string, Partial<Item>][] = [
    ['title', { title: 'Renamed sunset' }],
    ['notes', { notes: 'Edited notes' }],
    ['cost', { costAmount: 42, costCurrency: 'EUR' }],
    ['leaveByBufferMin', { leaveByBufferMin: 15 }],
    ['conditions', { conditions: { weather: 'rain' } }],
    ['daypart', { daypart: 'evening' }],
    ['booking details', { booking: { subtype: 'tour', provider: 'Fictional', reference: 'F-1', address: '', cutoffs: [] } }],
  ];
  for (const [name, patch] of edits) {
    it('skips sunset after a ' + name + ' edit, never clobbering it', () => {
      const edited = after.items.map((i) => (i.id === 'sunset' ? { ...i, ...patch } : i));
      const swap = swapBranchResolution(day, after.branch, 'opt_early', edited, [], resolved.undo, EVENING_BEFORE);
      expect(swap.ok).toBe(true);
      if (!swap.ok) return;
      expect(swap.restoredItemIds).toEqual(['pastry']);
      expect(swap.resolution.skipped.map((s) => s.itemId)).toContain('sunset');
      const applied = applyResolution(after.branch, edited, swap.resolution);
      const sunset = applied.items.find((i) => i.id === 'sunset')!;
      expect(sunset.kind).toBe('bench');
      expect(sunset.branchId).toBeNull();
    });
  }
});

describe('finding 5: untimed branches expire when their day has passed', () => {
  const untimedItems: Item[] = [
    item({ id: 'a1', kind: 'anchor', sortOrder: 1, branchId: BR, branchOptionId: 'opt_fado' }),
    item({ id: 'b1', kind: 'anchor', sortOrder: 2, branchId: BR, branchOptionId: 'opt_early' }),
  ];
  const uRes = resolveBranch(branch(), 'opt_fado', untimedItems, [], { atISO: AT });
  const uAfter = applyResolution(branch(), untimedItems, uRes);

  it('swap refuses the day after, even with no timed member', () => {
    const swap = swapBranchResolution(day, uAfter.branch, 'opt_early', uAfter.items, [], uRes.undo, {
      nowDateISO: '2025-05-11', nowMin: 0, atISO: AT,
    });
    expect(swap.ok).toBe(false);
    if (!swap.ok) expect(swap.reason).toContain('day has passed');
  });

  it('swap still works on the branch day itself', () => {
    const swap = swapBranchResolution(day, uAfter.branch, 'opt_early', uAfter.items, [], uRes.undo, {
      nowDateISO: '2025-05-10', nowMin: 600, atISO: AT,
    });
    expect(swap.ok).toBe(true);
  });

  it('prompt marks an untimed resolved branch not reversible after its day', () => {
    const prompt = firstBranchPrompt(day, [uAfter.branch], uAfter.items, {
      dateISO: '2025-05-11', min: 0,
    }, uRes.undo)!;
    expect(prompt.branchStartMin).toBeNull();
    expect(prompt.reversible).toBe(false);
    expect(prompt.refusalReason).toContain('day has passed');
  });
});

describe('finding 2: recap money due pool can be the trip items', () => {
  it('counts a stay recorded on an earlier day with check in tomorrow, once', () => {
    const tomorrow: Day = { id: 'day_2', tripId: TRIP, date: '2025-05-11', title: 'Porto', note: '' };
    const stay = item({
      id: 'stay', kind: 'booking', dayId: DAY,
      booking: {
        subtype: 'hotel', provider: 'Hotel fictional', reference: 'HF-1', address: '', cutoffs: [],
        checkInDate: '2025-05-11', balanceDueAmount: 200, balanceDueCurrency: 'EUR',
      },
    });
    // The trip pool contains the stay once; a day filtered pool for
    // tomorrow would not contain it at all.
    const money = buildRecapMoney({ day, items: [], tomorrowDay: tomorrow, tomorrowItems: [stay, stay] });
    expect(money.dueTomorrow).toEqual([{ currency: 'EUR', amount: 200, itemCount: 1 }]);
  });

  it('app wiring passes the trip items as the due side pool', () => {
    const appSource = readFileSync(new URL('../src/ui/app.ts', import.meta.url), 'utf8');
    expect(appSource).toContain('tomorrowItems: tripItems');
    expect(appSource).not.toContain('tomorrowItems: nextItems');
  });
});

describe('finding 6 and swap refusal surfacing in app wiring', () => {
  const appSource = readFileSync(new URL('../src/ui/app.ts', import.meta.url), 'utf8');

  it('no longer claims a missing record means an earlier session', () => {
    expect(appSource).not.toContain('made in an earlier session');
    expect(appSource).toContain('No exact undo record');
  });

  it('checks the stored record chosenOptionId against the current selection', () => {
    expect(appSource).toMatch(/chosenOptionId\s*===\s*rawPrompt\.selectedOptionId|storedUndo\.chosenOptionId/);
  });

  it('surfaces a refused swap reason instead of silently re rendering', () => {
    expect(appSource).toContain('branchSwapNotice');
    expect(appSource).toMatch(/branchSwapNotice\s*=\s*\{[^}]*line:\s*result\.reason/);
  });
});

// ---------------------------------------------------------------------------
// Branch undo redesign: provenance. resolveBranch is the only maker
// of undo records; it freezes each record and registers it in a
// module private WeakSet, and validateBranchUndo refuses anything
// not issued this session. A record assembled anywhere else (a clone,
// a hand built baseline, an entry for an item the branch never
// touched) is refused at the door, whatever its contents claim: the
// old FNV checksum could be recomputed by a forger, so it proved
// nothing, and the old shape 1/2/3 entry recognition is gone with it.
// ---------------------------------------------------------------------------

describe('redesign: provenance refuses records not issued this session', () => {
  it('sanity: the legitimate record validates', () => {
    expect(validateBranchUndo(after.branch, resolved.undo, after.items)).toBeNull();
  });

  it('refuses a genuine record when a baseline member has since become a booking', () => {
    // The record is genuine (issued by the real resolveBranch above);
    // completeness refuses it because sunset, a baseline member the
    // resolution demoted, has since been converted to a booking, and
    // a resolution never patches a booking.
    const converted = after.items.map((i) =>
      i.id === 'sunset'
        ? {
            ...i,
            kind: 'booking' as const,
            booking: { subtype: 'tour' as const, provider: 'Fictional', reference: 'F-1', address: '', cutoffs: [] },
          }
        : i,
    );
    expect(validateBranchUndo(after.branch, resolved.undo, converted)).not.toBeNull();
    const swap = swapBranchResolution(day, after.branch, 'opt_early', converted, [], resolved.undo, EVENING_BEFORE);
    expect(swap.ok).toBe(false);
    // The refused swap leaves the day untouched.
    expect(converted.find((i) => i.id === 'sunset')!.kind).toBe('booking');
    expect(converted).toEqual(
      after.items.map((i) =>
        i.id === 'sunset'
          ? {
              ...i,
              kind: 'booking' as const,
              booking: { subtype: 'tour' as const, provider: 'Fictional', reference: 'F-1', address: '', cutoffs: [] },
            }
          : i,
      ),
    );
  });

  it('refuses a faithful clone of a legitimate record (same contents, different object)', () => {
    const clone = structuredClone(resolved.undo) as BranchResolutionUndo;
    expect(clone).toEqual(resolved.undo);
    expect(validateBranchUndo(after.branch, clone, after.items)).not.toBeNull();
    const swap = swapBranchResolution(day, after.branch, 'opt_early', after.items, [], clone, EVENING_BEFORE);
    expect(swap.ok).toBe(false);
  });

  it('refuses a forged entry targeting a bystander item not on the branch', () => {
    // The external review's case: a record whose entry rewrites an
    // item the branch never touched. Under the old design this got
    // through when its checksum was recomputed; provenance refuses
    // the whole record because resolveBranch never issued it.
    const bystander = item({ id: 'bystander', kind: 'anchor', startMin: 600, endMin: 660, sortOrder: 9 });
    const items = [...after.items, bystander];
    const forgedEntry: BranchBaselineEntry = {
      itemId: 'bystander',
      snapshot: branchItemSnapshot(bystander),
      guard: branchItemGuard(bystander),
    };
    const forged: BranchResolutionUndo = {
      ...resolved.undo,
      baseline: [...resolved.undo.baseline, forgedEntry],
    };
    expect(validateBranchUndo(after.branch, forged, items)).not.toBeNull();
    const swap = swapBranchResolution(day, after.branch, 'opt_early', items, [], forged, EVENING_BEFORE);
    expect(swap.ok).toBe(false);
    // The bystander is never rewritten.
    expect(bystander.startMin).toBe(600);
    expect(bystander.sortOrder).toBe(9);
  });

  it('refuses a baseline entry whose snapshot names the branch id but no option', () => {
    const entry: BranchBaselineEntry = {
      ...resolved.undo.baseline[0],
      snapshot: { ...resolved.undo.baseline[0].snapshot, branchOptionId: null },
    };
    const forged: BranchResolutionUndo = {
      ...resolved.undo,
      baseline: [entry, ...resolved.undo.baseline.slice(1)],
    };
    const swap = swapBranchResolution(day, after.branch, 'opt_early', after.items, [], forged, EVENING_BEFORE);
    expect(swap.ok).toBe(false);
  });

  it('refuses a baseline entry naming an item absent from the item set', () => {
    const ghostEntry: BranchBaselineEntry = {
      itemId: 'ghost_item',
      snapshot: {
        kind: 'anchor', startMin: 1080, endMin: 1140, durationMin: null,
        branchId: BR, branchOptionId: 'opt_early', sortOrder: 4, status: 'planned',
      },
      guard: branchItemGuard(item({ id: 'ghost_item', kind: 'anchor', branchId: BR, branchOptionId: 'opt_early' })),
    };
    const forged: BranchResolutionUndo = {
      ...resolved.undo,
      baseline: [...resolved.undo.baseline, ghostEntry],
    };
    expect(validateBranchUndo(after.branch, forged, after.items)).not.toBeNull();
    const swap = swapBranchResolution(day, after.branch, 'opt_early', after.items, [], forged, EVENING_BEFORE);
    expect(swap.ok).toBe(false);
  });

  it('refuses a forged baseline entry for a kept item with an arbitrary snapshot', () => {
    const forgedEntry: BranchBaselineEntry = {
      itemId: 'fado_dinner',
      snapshot: {
        kind: 'anchor', startMin: 100, endMin: 160, durationMin: null,
        branchId: BR, branchOptionId: 'opt_fado', sortOrder: 42, status: 'planned',
      },
      guard: branchItemGuard(after.items.find((i) => i.id === 'fado_dinner')!),
    };
    const forged: BranchResolutionUndo = {
      ...resolved.undo,
      baseline: [...resolved.undo.baseline, forgedEntry],
    };
    expect(validateBranchUndo(after.branch, forged, after.items)).not.toBeNull();
    const swap = swapBranchResolution(day, after.branch, 'opt_early', after.items, [], forged, EVENING_BEFORE);
    expect(swap.ok).toBe(false);
    // The kept item is never rewritten to the forged state.
    const fado = after.items.find((i) => i.id === 'fado_dinner')!;
    expect(fado.startMin).toBe(1200);
    expect(fado.sortOrder).toBe(2);
  });
});

describe('redesign: a swap to a third option produces a swappable record', () => {
  const branch3 = (): Branch => ({
    ...branch(),
    options: [
      { id: 'opt_a', label: 'Option A' },
      { id: 'opt_b', label: 'Option B' },
      { id: 'opt_c', label: 'Option C' },
    ],
  });
  const items3: Item[] = [
    item({ id: 'a1', kind: 'anchor', startMin: 900, endMin: 960, sortOrder: 1, branchId: BR, branchOptionId: 'opt_a' }),
    item({ id: 'b1', kind: 'anchor', startMin: 1020, endMin: 1080, sortOrder: 2, branchId: BR, branchOptionId: 'opt_b' }),
    item({ id: 'b2', kind: 'bench', durationMin: 30, sortOrder: 3, branchId: BR, branchOptionId: 'opt_b' }),
    item({ id: 'c1', kind: 'anchor', startMin: 1200, endMin: 1260, sortOrder: 4, branchId: BR, branchOptionId: 'opt_c' }),
    item({ id: 'c2', kind: 'bench', durationMin: 45, sortOrder: 5, branchId: BR, branchOptionId: 'opt_c' }),
  ];

  it('resolve A, swap to C, swap back to A succeeds end to end', () => {
    const resA = resolveBranch(branch3(), 'opt_a', items3, [], { atISO: AT });
    const afterA = applyResolution(branch3(), items3, resA);

    const swapC = swapBranchResolution(day, afterA.branch, 'opt_c', afterA.items, [], resA.undo, EVENING_BEFORE);
    expect(swapC.ok).toBe(true);
    if (!swapC.ok) return;
    const afterC = applyResolution(afterA.branch, afterA.items, swapC.resolution);
    expect(afterC.branch.selectedOptionId).toBe('opt_c');

    // The swap's record is the inner resolution's own record: its
    // baseline is the restored day, so it validates and swaps back.
    expect(swapC.resolution.undo.chosenOptionId).toBe('opt_c');
    expect(validateBranchUndo(afterC.branch, swapC.resolution.undo, afterC.items)).toBeNull();
    const swapBack = swapBranchResolution(
      day, afterC.branch, 'opt_a', afterC.items, [], swapC.resolution.undo, EVENING_BEFORE,
    );
    expect(swapBack.ok).toBe(true);
    if (!swapBack.ok) return;
    const final = applyResolution(afterC.branch, afterC.items, swapBack.resolution);
    expect(final.branch.selectedOptionId).toBe('opt_a');
    expect(final.items).toEqual(afterA.items);
  });
});

describe('redesign: the prompt treats a record failing validation as no record', () => {
  it('ignores a record with an altered baseline snapshot: start reads as the items stand', () => {
    const tampered: BranchResolutionUndo = {
      ...resolved.undo,
      baseline: resolved.undo.baseline.map((e) =>
        e.itemId === 'sunset' ? { ...e, snapshot: { ...e.snapshot, startMin: 999 } } : e,
      ),
    };
    const prompt = firstBranchPrompt(day, [after.branch], after.items, {
      dateISO: '2025-05-10',
      min: 1000,
    }, tampered)!;
    // No record: only fado_dinner is still a timed member as items stand.
    expect(prompt.branchStartMin).toBe(1200);
    expect(prompt.reversible).toBe(true);
  });

  it('ignores a record that was not issued this session (a faithful clone)', () => {
    const clone = structuredClone(resolved.undo) as BranchResolutionUndo;
    const prompt = firstBranchPrompt(day, [after.branch], after.items, {
      dateISO: '2025-05-10',
      min: 1000,
    }, clone)!;
    expect(prompt.branchStartMin).toBe(1200);
  });

  it('still uses a valid record: start reads over the restored set', () => {
    const prompt = firstBranchPrompt(day, [after.branch], after.items, {
      dateISO: '2025-05-10',
      min: 1000,
    }, resolved.undo)!;
    expect(prompt.branchStartMin).toBe(1080);
    expect(prompt.reversible).toBe(true);
  });
});

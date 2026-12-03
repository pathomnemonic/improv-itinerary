import { beforeAll, describe, expect, it } from 'vitest';
import {
  resolveBranch,
  swapBranchResolution,
  type BranchResolution,
} from '../src/core/branches';
import { firstBranchPrompt } from '../src/core/branch-decisions';
import { buildDayRecap, buildRecapMoney } from '../src/core/recap';
import type { Branch, Day, Item } from '../src/core/types';
import { mount } from '../src/ui/evening-recap';
import { FakeElement, installFakeDocument } from './fake-dom';

// All data fictional.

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
  item({ id: 'museum', kind: 'anchor', startMin: 600, endMin: 720, sortOrder: 1 }),
  item({ id: 'fado_dinner', kind: 'anchor', startMin: 1200, endMin: 1320, sortOrder: 2, branchId: BR, branchOptionId: 'opt_fado' }),
  item({ id: 'tile_shop', kind: 'bench', durationMin: 45, sortOrder: 3, branchId: BR, branchOptionId: 'opt_fado' }),
  item({ id: 'sunset', kind: 'anchor', startMin: 1080, endMin: 1140, sortOrder: 4, branchId: BR, branchOptionId: 'opt_early' }),
  item({
    id: 'tram',
    kind: 'booking',
    title: 'Tram tour booking',
    startMin: 1150,
    endMin: 1200,
    sortOrder: 5,
    branchId: BR,
    branchOptionId: 'opt_early',
    booking: { subtype: 'tour', provider: 'Carris', reference: 'T28-42', address: '', cutoffs: [] },
  }),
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

describe('resolveBranch undo record', () => {
  it('captures the baseline: every planned non booking member as it stood, and no booking', () => {
    const res = resolveBranch(branch(), 'opt_fado', baseItems, [], { atISO: AT });
    expect(res.undo.branchId).toBe(BR);
    expect(res.undo.chosenOptionId).toBe('opt_fado');
    // One past the day's highest sortOrder (pastry, 6).
    expect(res.undo.sortStart).toBe(7);
    // Chosen side and losing side alike; the tram booking is never in
    // a record, and neither is the museum bystander (not a member).
    expect(res.undo.baseline.map((e) => e.itemId).sort()).toEqual([
      'fado_dinner',
      'pastry',
      'sunset',
      'tile_shop',
    ]);
    const sunset = res.undo.baseline.find((e) => e.itemId === 'sunset')!;
    expect(sunset.snapshot).toEqual({
      kind: 'anchor',
      startMin: 1080,
      endMin: 1140,
      durationMin: null,
      branchId: BR,
      branchOptionId: 'opt_early',
      sortOrder: 4,
      status: 'planned',
    });
    // Every entry carries its guard (required, never optional).
    for (const entry of res.undo.baseline) {
      expect(entry.guard).toBeDefined();
      expect(entry.guard.tripId).toBe(TRIP);
      expect(entry.guard.dayId).toBe(DAY);
      expect(entry.guard.title).toBe(entry.itemId);
    }
    expect(res.undo.baseline.find((e) => e.itemId === 'tram')).toBeUndefined();
    // The record is frozen deeply at issue: entries cannot be mutated.
    expect(Object.isFrozen(res.undo)).toBe(true);
    expect(Object.isFrozen(res.undo.baseline)).toBe(true);
    expect(Object.isFrozen(sunset)).toBe(true);
    expect(Object.isFrozen(sunset.snapshot)).toBe(true);
    expect(Object.isFrozen(sunset.guard)).toBe(true);
  });
});

describe('swapBranchResolution', () => {
  const resolved = resolveBranch(branch(), 'opt_fado', baseItems, [], { atISO: AT });
  const after = applyResolution(branch(), baseItems, resolved);

  it('restores exactly what the resolution demoted and demotes the other side', () => {
    const swap = swapBranchResolution(day, after.branch, 'opt_early', after.items, [], resolved.undo, EVENING_BEFORE);
    expect(swap.ok).toBe(true);
    if (!swap.ok) return;
    expect(swap.restoredItemIds.sort()).toEqual(['pastry', 'sunset']);
    const applied = applyResolution(after.branch, after.items, swap.resolution);
    const byId = new Map(applied.items.map((i) => [i.id, i]));
    // The demoted anchor returns with its exact times and duration state.
    expect(byId.get('sunset')).toMatchObject({
      kind: 'anchor',
      startMin: 1080,
      endMin: 1140,
      durationMin: null,
      branchId: BR,
      branchOptionId: 'opt_early',
      sortOrder: 4,
    });
    // The moved bench item returns to its branch option and order.
    expect(byId.get('pastry')).toMatchObject({
      kind: 'bench',
      durationMin: 30,
      branchId: BR,
      branchOptionId: 'opt_early',
      sortOrder: 6,
    });
    // The previously chosen side is demoted like a fresh resolution.
    expect(byId.get('fado_dinner')).toMatchObject({
      kind: 'bench',
      startMin: null,
      endMin: null,
      durationMin: 120,
      branchId: null,
    });
    expect(byId.get('tile_shop')).toMatchObject({ kind: 'bench', branchId: null });
    expect(applied.branch.selectedOptionId).toBe('opt_early');
    const types = swap.resolution.events.map((e) => e.itemId + ':' + e.type);
    expect(types).toContain('sunset:restored');
    expect(types).toContain('fado_dinner:demoted');
  });

  it('never patches a booking: the flagged booking is kept under the new selection', () => {
    expect(resolved.flaggedBookings.map((f) => f.itemId)).toEqual(['tram']);
    const swap = swapBranchResolution(day, after.branch, 'opt_early', after.items, [], resolved.undo, EVENING_BEFORE);
    expect(swap.ok).toBe(true);
    if (!swap.ok) return;
    // The tram booking is on the new chosen side: no patch, no flag.
    expect(swap.resolution.itemPatches.find((p) => p.itemId === 'tram')).toBeUndefined();
    expect(swap.resolution.flaggedBookings).toEqual([]);
    expect(swap.resolution.keptItemIds).toContain('tram');
    expect(swap.resolution.undo.baseline.find((e) => e.itemId === 'tram')).toBeUndefined();
  });

  it('can be swapped back, restoring the first resolution exactly', () => {
    const swap = swapBranchResolution(day, after.branch, 'opt_early', after.items, [], resolved.undo, EVENING_BEFORE);
    expect(swap.ok).toBe(true);
    if (!swap.ok) return;
    const swapped = applyResolution(after.branch, after.items, swap.resolution);
    const back = swapBranchResolution(day, swapped.branch, 'opt_fado', swapped.items, [], swap.resolution.undo, EVENING_BEFORE);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    const restored = applyResolution(swapped.branch, swapped.items, back.resolution);
    const byId = new Map(restored.items.map((i) => [i.id, i]));
    expect(byId.get('fado_dinner')).toMatchObject({
      kind: 'anchor', startMin: 1200, endMin: 1320, branchId: BR, branchOptionId: 'opt_fado', sortOrder: 2,
    });
    expect(byId.get('sunset')).toMatchObject({ kind: 'bench', startMin: null, durationMin: 60, branchId: null });
    // The booking is on the losing side again: kept and flagged again.
    expect(back.resolution.flaggedBookings.map((f) => f.itemId)).toEqual(['tram']);
    expect(back.resolution.itemPatches.find((p) => p.itemId === 'tram')).toBeUndefined();
  });

  it('refuses after the branch has started, with a plain reason', () => {
    const swap = swapBranchResolution(day, after.branch, 'opt_early', after.items, [], resolved.undo, {
      nowDateISO: '2025-05-10',
      nowMin: 1080, // the restored branch's earliest member starts at 6:00 PM
      atISO: AT,
    });
    expect(swap.ok).toBe(false);
    if (swap.ok) return;
    expect(swap.reason).toContain('already started');
    expect(swap.reason).toContain('6:00 PM');
    const nextDay = swapBranchResolution(day, after.branch, 'opt_early', after.items, [], resolved.undo, {
      nowDateISO: '2025-05-11',
      nowMin: 0,
      atISO: AT,
    });
    expect(nextDay.ok).toBe(false);
  });

  it('refuses without an exact undo record, and for a mismatched record', () => {
    const none = swapBranchResolution(day, after.branch, 'opt_early', after.items, [], null, EVENING_BEFORE);
    expect(none.ok).toBe(false);
    if (!none.ok) expect(none.reason).toContain('no exact record');
    const wrong = swapBranchResolution(
      day, after.branch, 'opt_early', after.items, [],
      { ...resolved.undo, chosenOptionId: 'opt_early' },
      EVENING_BEFORE,
    );
    expect(wrong.ok).toBe(false);
  });

  it('refuses an unresolved branch and the already chosen option', () => {
    const unresolved = swapBranchResolution(day, branch(), 'opt_early', baseItems, [], resolved.undo, EVENING_BEFORE);
    expect(unresolved.ok).toBe(false);
    if (!unresolved.ok) expect(unresolved.reason).toContain('not been resolved');
    const same = swapBranchResolution(day, after.branch, 'opt_fado', after.items, [], resolved.undo, EVENING_BEFORE);
    expect(same.ok).toBe(false);
    if (!same.ok) expect(same.reason).toContain('already the chosen option');
  });

  it('refuses when no current time is given, rather than waving the start gate through', () => {
    const swap = swapBranchResolution(day, after.branch, 'opt_early', after.items, [], resolved.undo, { atISO: AT });
    expect(swap.ok).toBe(false);
    if (!swap.ok) expect(swap.reason).toContain('current time was not given');
  });

  it('skips an item edited since the resolution, never clobbering the edit', () => {
    const edited = after.items.map((i) =>
      i.id === 'sunset' ? { ...i, durationMin: 90 } : i,
    );
    const swap = swapBranchResolution(day, after.branch, 'opt_early', edited, [], resolved.undo, EVENING_BEFORE);
    expect(swap.ok).toBe(true);
    if (!swap.ok) return;
    expect(swap.restoredItemIds).toEqual(['pastry']);
    expect(swap.resolution.skipped.map((s) => s.itemId)).toContain('sunset');
    const applied = applyResolution(after.branch, edited, swap.resolution);
    const sunset = applied.items.find((i) => i.id === 'sunset')!;
    expect(sunset).toMatchObject({ kind: 'bench', durationMin: 90, branchId: null });
  });
});

describe('firstBranchPrompt', () => {
  const lateBranch: Branch = {
    id: 'br_late',
    tripId: TRIP,
    dayId: DAY,
    label: 'Late choice',
    scope: 'evening',
    options: [
      { id: 'opt_x', label: 'Night market' },
      { id: 'opt_y', label: 'Early bed' },
    ],
    selectedOptionId: null,
    createdBy: 'u1',
  };
  const promptItems: Item[] = [
    ...baseItems,
    item({ id: 'market', kind: 'anchor', startMin: 1260, endMin: 1350, sortOrder: 7, branchId: 'br_late', branchOptionId: 'opt_x' }),
  ];

  it('names the earliest branch first and carries the unresolved decision', () => {
    const prompt = firstBranchPrompt(day, [lateBranch, branch()], promptItems, {
      dateISO: '2025-05-09',
      min: 1200,
    })!;
    expect(prompt.branchId).toBe(BR);
    expect(prompt.question).toBe("Tomorrow's first decision is Evening plan. Still good?");
    expect(prompt.resolved).toBe(false);
    expect(prompt.decision?.branchId).toBe(BR);
    expect(prompt.options.map((o) => o.optionId)).toEqual(['opt_fado', 'opt_early']);
  });

  it('marks a resolved branch reversible before its start and refused after', () => {
    const resolvedBranch = branch({ selectedOptionId: 'opt_fado' });
    const before = firstBranchPrompt(day, [resolvedBranch], baseItems, {
      dateISO: '2025-05-09',
      min: 1200,
    })!;
    expect(before.resolved).toBe(true);
    expect(before.selectedLabel).toBe('Fado night');
    expect(before.reversible).toBe(true);
    expect(before.refusalReason).toBeNull();
    const afterStart = firstBranchPrompt(day, [resolvedBranch], baseItems, {
      dateISO: '2025-05-10',
      min: 1300,
    })!;
    expect(afterStart.reversible).toBe(false);
    expect(afterStart.refusalReason).toContain('already started');
  });

  it('is null when the day has no branches', () => {
    expect(firstBranchPrompt(day, [], baseItems, { dateISO: '2025-05-09', min: 0 })).toBeNull();
  });
});

describe('buildRecapMoney', () => {
  const tomorrow: Day = { id: 'day_2', tripId: TRIP, date: '2025-05-11', title: 'Porto', note: '' };
  const moneyItems: Item[] = [
    item({ id: 'lunch', kind: 'anchor', costAmount: 120, costCurrency: 'EUR' }),
    item({ id: 'coffee', kind: 'bench', costAmount: 30, costCurrency: 'usd' }),
    item({ id: 'dropped_meal', kind: 'anchor', status: 'dropped', costAmount: 999, costCurrency: 'EUR' }),
    item({ id: 'mystery', kind: 'anchor', costAmount: 12, costCurrency: null }),
  ];
  const booking = (over: Partial<Item>): Item =>
    item({
      id: 'stay',
      kind: 'booking',
      dayId: 'day_2',
      booking: {
        subtype: 'hotel',
        provider: 'Hotel fictional',
        reference: 'HF-1',
        address: '',
        cutoffs: [],
        checkInDate: '2025-05-11',
        balanceDueAmount: 200,
        balanceDueCurrency: 'EUR',
      },
      ...over,
    });

  it('shows spent today from the rollup, per currency, dropped excluded', () => {
    const money = buildRecapMoney({ day, items: moneyItems, tomorrowDay: tomorrow, tomorrowItems: [] });
    expect(money.spentToday.totals).toEqual([
      { currency: 'EUR', amount: 120, itemCount: 1 },
      { currency: 'USD', amount: 30, itemCount: 1 },
    ]);
    expect(money.spentToday.missingCurrencyItemIds).toEqual(['mystery']);
  });

  it('sums the balances due on tomorrow bookings per currency', () => {
    const tomorrowItems = [
      booking({}),
      booking({
        id: 'tour2',
        booking: {
          subtype: 'tour', provider: 'Harbor Tours', reference: 'HT-2', address: '', cutoffs: [],
          balanceDueAmount: 50, balanceDueCurrency: 'eur',
        },
      }),
      booking({
        id: 'noccy',
        booking: {
          subtype: 'hotel', provider: 'Hotel fictional', reference: 'HF-2', address: '', cutoffs: [],
          balanceDueAmount: 75,
        },
      }),
      booking({
        id: 'settled',
        booking: {
          subtype: 'hotel', provider: 'Hotel fictional', reference: 'HF-3', address: '', cutoffs: [],
          balanceDueAmount: 0, balanceDueCurrency: 'EUR',
        },
      }),
      booking({ id: 'other_day', dayId: 'day_9' }),
    ];
    // other_day's check in is still tomorrow's date, so it counts; the
    // zero balance and the currency less balance do not enter totals.
    const money = buildRecapMoney({ day, items: moneyItems, tomorrowDay: tomorrow, tomorrowItems });
    expect(money.dueTomorrow).toEqual([{ currency: 'EUR', amount: 450, itemCount: 3 }]);
    expect(money.dueTomorrowMissingCurrencyItemIds).toEqual(['noccy']);
  });

  it('has an empty due side when there is no tomorrow, and no plan comparison anywhere', () => {
    const money = buildRecapMoney({ day, items: moneyItems });
    expect(money.dueTomorrow).toEqual([]);
    expect(money.tomorrowDate).toBeNull();
    expect(Object.keys(money)).not.toContain('overUnder');
    expect(Object.keys(money)).not.toContain('budget');
    expect(JSON.stringify(money).toLowerCase()).not.toContain('budget');
  });
});

describe('evening recap view: money and tomorrow decision', () => {
  beforeAll(() => {
    installFakeDocument();
  });

  const recapDay: Day = { id: 'day_1', tripId: TRIP, date: '2025-05-10', title: 'Lisbon', note: '' };
  const recap = buildDayRecap({
    day: recapDay,
    items: [item({ id: 'done1', kind: 'anchor', status: 'done' })],
    events: [],
    checks: [],
  });
  const money = buildRecapMoney({
    day,
    items: [item({ id: 'lunch', kind: 'anchor', costAmount: 120, costCurrency: 'EUR' })],
    tomorrowDay: { id: 'day_2', tripId: TRIP, date: '2025-05-11', title: 'Porto', note: '' },
    tomorrowItems: [
      item({
        id: 'stay',
        kind: 'booking',
        dayId: 'day_2',
        booking: {
          subtype: 'hotel', provider: 'Hotel fictional', reference: 'HF-1', address: '', cutoffs: [],
          balanceDueAmount: 200, balanceDueCurrency: 'EUR',
        },
      }),
    ],
  });

  function byClass(root: FakeElement, className: string): FakeElement[] {
    const found: FakeElement[] = [];
    const walk = (el: FakeElement): void => {
      if ((el.className ?? '').split(' ').includes(className)) found.push(el);
      for (const child of el.children) walk(child);
    };
    walk(root);
    return found;
  }

  it('renders spent today and still due tomorrow, with no over or under wording', () => {
    const container = new FakeElement('div');
    mount(container as unknown as HTMLElement, { recap, line: '1 thing done.', money });
    expect(container.textContent).toContain('Spent today');
    expect(container.textContent).toContain('120.00 EUR');
    expect(container.textContent).toContain('Still due tomorrow');
    expect(container.textContent).toContain('200.00 EUR');
    expect(container.textContent.toLowerCase()).not.toContain('over budget');
    expect(container.textContent.toLowerCase()).not.toContain('under budget');
  });

  it('asks about tomorrow first decision and swaps in one tap when reversible', () => {
    const prompt = firstBranchPrompt(
      { id: 'day_2', tripId: TRIP, date: '2025-05-11', title: 'Porto', note: '' },
      [{ ...branch(), dayId: 'day_2', selectedOptionId: 'opt_fado' }],
      baseItems.map((i) => ({ ...i, dayId: 'day_2' })),
      { dateISO: '2025-05-10', min: 1200 },
    )!;
    const swaps: [string, string][] = [];
    const container = new FakeElement('div');
    mount(container as unknown as HTMLElement, {
      recap,
      line: '1 thing done.',
      tomorrowDecision: prompt,
      onSwapTomorrowDecision: (branchId, optionId) => swaps.push([branchId, optionId]),
    });
    expect(container.textContent).toContain("Tomorrow's first decision is Evening plan. Still good?");
    expect(container.textContent).toContain('Going with: Fado night');
    const buttons = byClass(container, 'evening-recap__tomorrow-decision-swap');
    expect(buttons.map((b) => b.textContent)).toEqual(['Switch to Early night']);
    buttons[0].dispatch('click', {});
    expect(swaps).toEqual([[BR, 'opt_early']]);
  });

  it('routes an unresolved decision into the evening resolution in one tap', () => {
    const prompt = firstBranchPrompt(
      { id: 'day_2', tripId: TRIP, date: '2025-05-11', title: 'Porto', note: '' },
      [{ ...branch(), dayId: 'day_2' }],
      baseItems.map((i) => ({ ...i, dayId: 'day_2' })),
      { dateISO: '2025-05-10', min: 1200 },
    )!;
    const resolves: [string, string][] = [];
    const container = new FakeElement('div');
    mount(container as unknown as HTMLElement, {
      recap,
      line: '1 thing done.',
      tomorrowDecision: prompt,
      onResolveTomorrowDecision: (branchId, optionId) => resolves.push([branchId, optionId]),
    });
    const buttons = byClass(container, 'evening-recap__tomorrow-decision-resolve');
    expect(buttons.map((b) => b.textContent)).toEqual([
      'Resolve: go with Fado night',
      'Resolve: go with Early night',
    ]);
    buttons[1].dispatch('click', {});
    expect(resolves).toEqual([[BR, 'opt_early']]);
  });

  it('shows the refusal reason and no swap button once the branch has started', () => {
    const prompt = firstBranchPrompt(
      { id: 'day_2', tripId: TRIP, date: '2025-05-11', title: 'Porto', note: '' },
      [{ ...branch(), dayId: 'day_2', selectedOptionId: 'opt_fado' }],
      baseItems.map((i) => ({ ...i, dayId: 'day_2' })),
      { dateISO: '2025-05-11', min: 1300 },
    )!;
    const container = new FakeElement('div');
    mount(container as unknown as HTMLElement, {
      recap,
      line: '1 thing done.',
      tomorrowDecision: prompt,
      onSwapTomorrowDecision: () => undefined,
    });
    expect(byClass(container, 'evening-recap__tomorrow-decision-swap')).toEqual([]);
    expect(container.textContent).toContain('already started');
  });

  it('renders no money or decision section when neither is supplied', () => {
    const container = new FakeElement('div');
    mount(container as unknown as HTMLElement, { recap, line: '1 thing done.' });
    expect(byClass(container, 'evening-recap__money')).toEqual([]);
    expect(byClass(container, 'evening-recap__tomorrow-decision')).toEqual([]);
    expect(byClass(container, 'evening-recap__count')).toHaveLength(5);
  });
});

describe('buildRecapMoney: spent counts only what has come due in time', () => {
  // Phase 1 capture defect: at 09:20 the evening recap read "SPENT
  // TODAY 60 EUR", which was the 20:30 dinner's price. A future
  // booking is not spent until its time comes or it is marked done.
  const timedItems: Item[] = [
    item({ id: 'lunch', kind: 'anchor', startMin: 720, endMin: 780, costAmount: 25, costCurrency: 'EUR' }),
    item({ id: 'dinner', kind: 'booking', startMin: 1230, endMin: 1350, costAmount: 60, costCurrency: 'EUR' }),
    item({ id: 'prepaid_tour', kind: 'booking', startMin: 1300, endMin: 1400, status: 'done', costAmount: 10, costCurrency: 'EUR' }),
    item({ id: 'untimed_snack', kind: 'anchor', costAmount: 5, costCurrency: 'EUR' }),
  ];

  it('excludes a future dinner at 09:20', () => {
    const money = buildRecapMoney({ day, items: timedItems, nowMin: 560 });
    expect(money.spentToday.totals).toEqual([{ currency: 'EUR', amount: 10, itemCount: 1 }]);
  });

  it('counts an item once its start time has passed, and a done item any time', () => {
    const money = buildRecapMoney({ day, items: timedItems, nowMin: 800 });
    // Lunch (started 12:00) 25 + the done tour 10. The dinner is
    // still future and the untimed snack has no time that has
    // passed and is not done, so neither counts.
    expect(money.spentToday.totals).toEqual([{ currency: 'EUR', amount: 35, itemCount: 2 }]);
  });

  it('without nowMin keeps the whole day rollup, the end of day reading', () => {
    const money = buildRecapMoney({ day, items: timedItems });
    expect(money.spentToday.totals).toEqual([{ currency: 'EUR', amount: 100, itemCount: 4 }]);
  });
});

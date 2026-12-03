import { describe, expect, it } from 'vitest';
import { compareBranch, resolveBranch } from '../src/core/branches';
import type { Branch, Check, Day, Item, ItemEvent, ItemEventType } from '../src/core/types';

const TRIP = 'trip_1';
const DAY = 'day_1';
const BR = 'br_eve';
const AT = '2025-05-10T12:00:00.000Z';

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
    visibility: 'shared',
    createdAtISO: '2025-01-01T00:00:00.000Z',
    ...over,
  };
}

const day: Day = { id: DAY, tripId: TRIP, date: '2025-05-10', title: 'Lisbon', note: '' };

const branch: Branch = {
  id: BR,
  tripId: TRIP,
  dayId: DAY,
  label: 'Evening',
  scope: 'evening',
  options: [
    { id: 'opt_fado', label: 'Fado night' },
    { id: 'opt_early', label: 'Early night' },
  ],
  selectedOptionId: null,
  createdBy: 'u1',
};

const items: Item[] = [
  item({ id: 'museum', kind: 'anchor', startMin: 600, endMin: 720, sortOrder: 1 }),
  // Fado night
  item({ id: 'fado_dinner', kind: 'anchor', startMin: 1200, endMin: 1320, sortOrder: 2, branchId: BR, branchOptionId: 'opt_fado' }),
  item({ id: 'fado_show', kind: 'anchor', startMin: 1350, endMin: 1530, sortOrder: 3, branchId: BR, branchOptionId: 'opt_fado' }),
  item({ id: 'tile_shop', kind: 'bench', durationMin: 45, sortOrder: 4, branchId: BR, branchOptionId: 'opt_fado' }),
  // Early night
  item({ id: 'sunset', kind: 'anchor', startMin: 1080, endMin: 1140, sortOrder: 5, branchId: BR, branchOptionId: 'opt_early' }),
  item({
    id: 'tram',
    kind: 'booking',
    startMin: 1150,
    endMin: 1200,
    sortOrder: 6,
    branchId: BR,
    branchOptionId: 'opt_early',
    booking: {
      subtype: 'tour',
      provider: 'Carris',
      reference: 'T28-42',
      address: 'Martim Moniz',
      cutoffs: [{ label: 'Free cancellation until', atISO: '2025-05-09T18:00:00Z' }],
    },
  }),
  item({ id: 'pastry', kind: 'bench', durationMin: 30, sortOrder: 7, branchId: BR, branchOptionId: 'opt_early' }),
];

const checks: Check[] = [
  { id: 'chk_show', tripId: TRIP, dayId: DAY, itemId: 'fado_show', title: 'Buy show tickets', deadline: '2025-05-09', done: false, createdBy: 'u1', createdAtISO: '2025-01-01T00:00:00.000Z' },
  { id: 'chk_tram', tripId: TRIP, dayId: DAY, itemId: 'tram', title: 'Print voucher', deadline: '2025-05-09', done: true, createdBy: 'u1', createdAtISO: '2025-01-01T00:00:00.000Z' },
  { id: 'chk_day', tripId: TRIP, dayId: DAY, itemId: null, title: 'Charge phone', deadline: '2025-05-10', done: false, createdBy: 'u1', createdAtISO: '2025-01-01T00:00:00.000Z' },
];

const ALLOWED: ItemEventType[] = ['created', 'moved', 'promoted', 'demoted', 'dropped', 'done', 'restored'];

describe('compareBranch', () => {
  it('derives different spans per option', () => {
    const cmp = compareBranch(day, branch, items, checks);
    const fado = cmp.options.find((o) => o.optionId === 'opt_fado')!;
    const early = cmp.options.find((o) => o.optionId === 'opt_early')!;
    expect(fado.span).toEqual({ startMin: 600, endMin: 1530 });
    expect(early.span).toEqual({ startMin: 600, endMin: 1200 });
    expect(fado.spanMinutes).not.toBe(early.spanMinutes);
    expect(fado.timedAnchors.map((i) => i.id)).toEqual(['fado_dinner', 'fado_show']);
    expect(early.timedAnchors.map((i) => i.id)).toEqual(['sunset', 'tram']);
    expect(fado.benchCount).toBe(1);
    expect(early.benchCount).toBe(1);
    expect(fado.unresolvedChecks.map((c) => c.id)).toEqual(['chk_show']);
    expect(early.unresolvedChecks).toEqual([]);
  });

  it('warns only for the option that exceeds the plausible span', () => {
    const cmp = compareBranch(day, branch, items, checks, { plausibleSpanMin: 14 * 60 });
    const fado = cmp.options.find((o) => o.optionId === 'opt_fado')!;
    const early = cmp.options.find((o) => o.optionId === 'opt_early')!;
    expect(fado.overloadWarning).toMatch(/plausible 14 hour day/);
    expect(early.overloadWarning).toBeNull();
  });
});

describe('resolveBranch', () => {
  const res = resolveBranch(branch, 'opt_fado', items, [], { atISO: AT });

  it('demotes only the losing side', () => {
    const patched = res.itemPatches.map((p) => p.itemId).sort();
    expect(patched).toEqual(['pastry', 'sunset']);
    expect(res.keptItemIds.sort()).toEqual(['fado_dinner', 'fado_show', 'tile_shop']);
    expect(patched).not.toContain('museum');
    const sunset = res.itemPatches.find((p) => p.itemId === 'sunset')!;
    expect(sunset.changes).toMatchObject({
      kind: 'bench',
      startMin: null,
      endMin: null,
      durationMin: 60,
      branchId: null,
      branchOptionId: null,
    });
    expect(res.branchPatch).toEqual({ branchId: BR, changes: { selectedOptionId: 'opt_fado' } });
  });

  it('preserves and flags a booking on the losing side', () => {
    expect(res.itemPatches.find((p) => p.itemId === 'tram')).toBeUndefined();
    expect(res.flaggedBookings).toHaveLength(1);
    expect(res.flaggedBookings[0]).toMatchObject({ itemId: 'tram', optionId: 'opt_early', subtype: 'tour' });
    expect(res.flaggedBookings[0].cutoffs).toHaveLength(1);
  });

  it('produces one event for every moved item', () => {
    expect(res.events).toHaveLength(res.itemPatches.length);
    for (const p of res.itemPatches) {
      expect(res.events.filter((e) => e.itemId === p.itemId)).toHaveLength(1);
    }
    expect(res.events.find((e) => e.itemId === 'sunset')!.type).toBe('demoted');
    expect(res.events.find((e) => e.itemId === 'pastry')!.type).toBe('moved');
    expect(res.events.every((e) => ALLOWED.includes(e.type) && e.atISO === AT)).toBe(true);
    expect(res.events.find((e) => e.itemId === 'tram')).toBeUndefined();
  });

  it('keeps event ids unique against the existing log', () => {
    const existing: ItemEvent[] = [
      { id: 'evt_br_eve_sunset_demoted', tripId: TRIP, itemId: 'sunset', type: 'demoted', atISO: AT, detail: '' },
    ];
    const again = resolveBranch(branch, 'opt_fado', items, existing, { atISO: AT });
    const ids = again.events.map((e) => e.id);
    expect(ids).not.toContain('evt_br_eve_sunset_demoted');
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('rejects an option that is not on the branch', () => {
    expect(() => resolveBranch(branch, 'opt_nope', items, [])).toThrow();
  });
});

import { describe, it, expect } from 'vitest';
import type { Day, Item } from '../src/core/types';
import { gapsBetween, gapsForDay, freeSubSpans, type ProtectedSpan } from '../src/core/derive';
import { rankBench, matchBenchItem, type BenchContext } from '../src/core/bench';
import { reflowDay, undoReflow } from '../src/core/reflow';

const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2025-05-10', title: 'Lisbon', note: '' };
let counter = 0;
const opts = { atISO: '2025-05-10T08:00:00.000Z', makeId: (p: string) => p + '_' + ++counter };

function item(over: Partial<Item> & Pick<Item, 'id' | 'kind' | 'title'>): Item {
  return {
    tripId: 'trip_1',
    dayId: 'day_1',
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
    createdBy: 'user_1',
    visibility: 'private',
    createdAtISO: '2025-05-01T00:00:00.000Z',
    ...over,
  };
}

const byId = (items: Item[], id: string) => items.find((i) => i.id === id) as Item;
const ctx = (c: Partial<BenchContext>): BenchContext => ({ energy: 'medium', weather: 'unknown', indoorsOnly: false, ...c });

function twoAnchors(): Item[] {
  return [
    item({ id: 'morning', kind: 'anchor', title: 'Morning', startMin: 540, endMin: 600, sortOrder: 1 }),
    item({ id: 'evening', kind: 'anchor', title: 'Evening', startMin: 900, endMin: 960, sortOrder: 2 }),
  ];
}

describe('derive: protected spans are excluded from gaps', () => {
  it('leaves gaps unchanged when the day has no protected spans', () => {
    expect(gapsBetween(twoAnchors(), 600)).toEqual([{ startMin: 600, endMin: 900, minutes: 300 }]);
    expect(gapsForDay(day, twoAnchors(), 600)).toEqual([{ startMin: 600, endMin: 900, minutes: 300 }]);
  });

  it('splits a gap around a protected span inside it', () => {
    const spans: ProtectedSpan[] = [{ startMin: 660, endMin: 720, label: 'Nap' }];
    expect(gapsBetween(twoAnchors(), 600, spans)).toEqual([
      { startMin: 600, endMin: 660, minutes: 60 },
      { startMin: 720, endMin: 900, minutes: 180 },
    ]);
  });

  it('trims a gap a protected span overlaps at the edge', () => {
    const spans: ProtectedSpan[] = [{ startMin: 570, endMin: 630 }];
    expect(gapsBetween(twoAnchors(), 600, spans)).toEqual([{ startMin: 630, endMin: 900, minutes: 270 }]);
  });

  it('removes a gap a protected span covers completely', () => {
    const spans: ProtectedSpan[] = [{ startMin: 590, endMin: 910 }];
    expect(gapsBetween(twoAnchors(), 600, spans)).toEqual([]);
  });

  it('reads the spans from the day itself in gapsForDay', () => {
    const protectedDay: Day = { ...day, protectedGaps: [{ startMin: 660, endMin: 720, label: 'Nap' }] };
    const gaps = gapsForDay(protectedDay, twoAnchors(), 600);
    expect(gaps).toEqual([
      { startMin: 600, endMin: 660, minutes: 60 },
      { startMin: 720, endMin: 900, minutes: 180 },
    ]);
    // No returned gap ever overlaps the protected span.
    for (const g of gaps) {
      expect(g.startMin < 720 && 660 < g.endMin).toBe(false);
    }
  });

  it('freeSubSpans cuts several spans out of one window', () => {
    expect(
      freeSubSpans(600, 900, [
        { startMin: 630, endMin: 660 },
        { startMin: 800, endMin: 840 },
      ]),
    ).toEqual([
      { startMin: 600, endMin: 630, minutes: 30 },
      { startMin: 660, endMin: 800, minutes: 140 },
      { startMin: 840, endMin: 900, minutes: 60 },
    ]);
  });
});

describe('bench: a bench item never fits into a protected span', () => {
  // Gap window 600 to 780 (180 minutes) with 630 to 750 protected:
  // the free parts are 30 and 30 minutes, on either side of the span.
  const fitOptions = { gapStartMin: 600, protectedSpans: [{ startMin: 630, endMin: 750, label: 'Nap' }] };

  it('fits the whole gap when no protected spans are given', () => {
    const benchItem = item({ id: 'b1', kind: 'bench', title: 'Gallery', durationMin: 45 });
    const ranked = rankBench([benchItem], 180, ctx({}));
    expect(ranked[0].verdict).toBe('fits');
  });

  it('does not fit when only protected time would hold it', () => {
    const benchItem = item({ id: 'b1', kind: 'bench', title: 'Gallery', durationMin: 45 });
    const ranked = rankBench([benchItem], 180, ctx({}), fitOptions);
    expect(ranked[0].verdict).toBe('does-not-fit');
    expect(ranked[0].reason).toBe('bench.gap.too-long');
    const match = matchBenchItem(benchItem, 180, ctx({}), fitOptions);
    expect(match.verdict).toBe('does-not-fit');
  });

  it('still fits whole inside a free part of the gap', () => {
    const benchItem = item({ id: 'b2', kind: 'bench', title: 'Coffee', durationMin: 30 });
    const ranked = rankBench([benchItem], 180, ctx({}), fitOptions);
    expect(ranked[0].verdict).toBe('fits');
  });

  it('does not add free minutes across a protected span together', () => {
    // 30 + 30 free minutes exist, but no single free part holds 45.
    const benchItem = item({ id: 'b3', kind: 'bench', title: 'Gallery', durationMin: 45 });
    expect(matchBenchItem(benchItem, 180, ctx({}), fitOptions).verdict).toBe('does-not-fit');
    // A span that only trims the tail leaves a 150 minute free part.
    const tail = { gapStartMin: 600, protectedSpans: [{ startMin: 750, endMin: 780 }] };
    expect(matchBenchItem(benchItem, 180, ctx({}), tail).verdict).toBe('fits');
  });
});

describe('reflow: an anchor never shifts into a protected span', () => {
  function fixture(): Item[] {
    return [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 540, endMin: 600, sortOrder: 1 }),
      // Ends exactly when the protected Nap begins: the input itself
      // never overlaps the protected span.
      item({ id: 'lunch', kind: 'anchor', title: 'Lunch', startMin: 630, endMin: 690, sortOrder: 2 }),
    ];
  }
  const napDay: Day = { ...day, protectedGaps: [{ startMin: 690, endMin: 750, label: 'Nap' }] };

  it('shifts freely on a day without protected spans (control)', () => {
    const r = reflowDay(day, fixture(), 30, 500, opts);
    expect(byId(r.items, 'lunch')).toMatchObject({ startMin: 660, endMin: 720 });
    expect(r.squeezes).toHaveLength(0);
  });

  it('reports a squeeze naming the protected time instead of filling it', () => {
    const r = reflowDay(napDay, fixture(), 30, 500, opts);
    // Lunch wants 660 to 720, which runs into the protected Nap at 690.
    // It stays put instead of filling protected time.
    expect(byId(r.items, 'lunch')).toMatchObject({ startMin: 630, endMin: 690 });
    expect(r.shifts.some((s) => s.itemId === 'lunch')).toBe(false);
    expect(r.squeezes).toHaveLength(1);
    const squeeze = r.squeezes[0];
    expect(squeeze.itemId).toBe('lunch');
    expect(squeeze.collision.title).toBe('Nap');
    expect(squeeze.message).toContain('protected time');
    expect(squeeze.message).toContain('Nap');
    // Museum does not touch the protected span and still shifts.
    expect(byId(r.items, 'museum')).toMatchObject({ startMin: 570, endMin: 630 });
    // Nothing in the output overlaps the protected span that did not already.
    for (const out of r.items) {
      if (out.startMin === null || out.status === 'dropped') continue;
      const end = out.endMin ?? out.startMin;
      expect(out.startMin < 750 && 690 < Math.max(end, out.startMin + 1)).toBe(false);
    }
  });

  it('undo still restores the exact input on a protected day', () => {
    const original = fixture();
    const r = reflowDay(napDay, original, 30, 500, opts);
    const u = undoReflow(r.items, r.undo, opts);
    expect(u.items).toEqual(original);
  });
});

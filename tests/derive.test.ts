import { describe, expect, it } from 'vitest';
import {
  benchFitsGap,
  busyMinutes,
  canDemote,
  dayTimesLabel,
  deriveDaySpan,
  deriveDayTimes,
  gapsBetween,
  isTimed,
  leaveByMin,
  nextAnchor,
  overloadWarning,
  visibleUnderBranch,
} from '../src/core/derive';
import type { Item } from '../src/core/types';

let seq = 0;
function item(patch: Partial<Item>): Item {
  seq += 1;
  return {
    id: 'i' + seq,
    tripId: 't',
    dayId: 'd',
    kind: 'anchor',
    title: 'Item ' + seq,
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
    sortOrder: seq * 10,
    costAmount: null,
    costCurrency: null,
    createdBy: 'tester',
    visibility: 'private',
    createdAtISO: '2026-11-28T00:00:00.000Z',
    ...patch,
  };
}

describe('deriveDayTimes', () => {
  it('derives start and end from timed anchors and bookings only', () => {
    const items = [
      item({ startMin: 600, endMin: 660 }),
      item({ startMin: 540, endMin: 570 }),
      item({ kind: 'bench', durationMin: 30 }),
      item({ kind: 'booking', startMin: 900, endMin: 1020 }),
    ];
    expect(deriveDayTimes(items)).toEqual({ startMin: 540, endMin: 1020 });
  });

  it('ignores dropped items and untimed items', () => {
    const items = [
      item({ startMin: 100, endMin: 200, status: 'dropped' }),
      item({ title: 'Untimed anchor' }),
      item({ startMin: 700, endMin: 800 }),
    ];
    expect(deriveDayTimes(items)).toEqual({ startMin: 700, endMin: 800 });
  });

  it('returns nulls for a day with no timed items', () => {
    expect(deriveDayTimes([item({ kind: 'bench' })])).toEqual({ startMin: null, endMin: null });
  });

  it('supports items ending past midnight', () => {
    const items = [item({ startMin: 1260, endMin: 1530 })];
    expect(deriveDayTimes(items).endMin).toBe(1530);
  });
});

describe('deriveDaySpan', () => {
  it('starts the day at a timed bench stop placed before the first anchor', () => {
    // The launch capture defect: a bench stop placed at 9:00 AM while
    // the first anchor starts 10:30 AM. The display span starts at
    // 9:00; the planning shape (deriveDayTimes) still starts at 10:30.
    const items = [
      item({ kind: 'bench', startMin: 540, endMin: 600 }),
      item({ startMin: 630, endMin: 700 }),
      item({ kind: 'booking', startMin: 1200, endMin: 1350 }),
    ];
    expect(deriveDaySpan(items)).toEqual({ startMin: 540, endMin: 1350 });
    expect(deriveDayTimes(items)).toEqual({ startMin: 630, endMin: 1350 });
  });

  it('ends the day at a timed bench stop that runs latest', () => {
    const items = [
      item({ startMin: 600, endMin: 700 }),
      item({ kind: 'bench', startMin: 1300, endMin: 1420 }),
    ];
    expect(deriveDaySpan(items).endMin).toBe(1420);
  });

  it('ignores untimed bench items and dropped items of any kind', () => {
    const items = [
      item({ kind: 'bench', durationMin: 30 }),
      item({ kind: 'bench', startMin: 100, endMin: 200, status: 'dropped' }),
      item({ startMin: 700, endMin: 800 }),
    ];
    expect(deriveDaySpan(items)).toEqual({ startMin: 700, endMin: 800 });
  });

  it('returns nulls when nothing on the day is timed', () => {
    expect(deriveDaySpan([item({ kind: 'bench', durationMin: 45 })])).toEqual({
      startMin: null,
      endMin: null,
    });
  });

  it('dayTimesLabel (the Plan day card) reads the same span as the journey header', () => {
    // Phase 1 capture defect: Plan said the day ran 10:30 AM to
    // 10:30 PM while the journey header for the same day said
    // 9:00 AM to 10:30 PM, because the label read the planning
    // derivation and excluded the 9:00 AM bench stop. The label is
    // a display surface and now reads deriveDaySpan, like the
    // journey header.
    const items = [
      item({ kind: 'bench', startMin: 540, endMin: 600 }),
      item({ startMin: 630, endMin: 700 }),
      item({ kind: 'booking', startMin: 1200, endMin: 1350 }),
    ];
    expect(dayTimesLabel(items)).toBe('9:00 AM to 10:30 PM');
  });
});

describe('gaps and bench fit', () => {
  const items = [
    item({ startMin: 540, endMin: 600 }),
    item({ startMin: 900, endMin: 960 }),
  ];

  it('finds the gap between anchors', () => {
    expect(gapsBetween(items)).toEqual([{ startMin: 600, endMin: 900, minutes: 300 }]);
  });

  it('finds the gap from a moment in the day', () => {
    expect(gapsBetween(items, 700)).toEqual([{ startMin: 700, endMin: 900, minutes: 200 }]);
  });

  it('fits a bench item by duration', () => {
    const gap = { startMin: 600, endMin: 900, minutes: 300 };
    expect(benchFitsGap(item({ kind: 'bench', durationMin: 120 }), gap)).toBe(true);
    expect(benchFitsGap(item({ kind: 'bench', durationMin: 400 }), gap)).toBe(false);
    expect(benchFitsGap(item({ kind: 'bench', durationMin: null }), gap)).toBe(true);
    expect(benchFitsGap(item({ kind: 'bench', durationMin: 0 }), gap)).toBe(false);
    expect(benchFitsGap(item({ kind: 'bench', durationMin: -30 }), gap)).toBe(false);
    expect(benchFitsGap(item({ kind: 'bench', durationMin: Number.NaN }), gap)).toBe(false);
    expect(benchFitsGap(item({ kind: 'bench', durationMin: Number.POSITIVE_INFINITY }), gap)).toBe(false);
    expect(benchFitsGap(item({ kind: 'anchor', durationMin: 60 }), gap)).toBe(false);
  });
});

describe('today helpers', () => {
  const items = [
    item({ startMin: 540, endMin: 600 }),
    item({ startMin: 900, endMin: 960 }),
  ];

  it('finds the next anchor and its leave by time', () => {
    const next = nextAnchor(items, 700);
    expect(next?.startMin).toBe(900);
    expect(leaveByMin(next as Item, 30)).toBe(870);
  });

  it('uses an item level leave by buffer when set', () => {
    const flight = item({ startMin: 580, leaveByBufferMin: 120 });
    expect(leaveByMin(flight, 30)).toBe(460);
  });
});

describe('overload warning', () => {
  it('warns when anchors crowd a day', () => {
    const items = Array.from({ length: 7 }, (_, i) =>
      item({ startMin: 480 + i * 60, endMin: 510 + i * 60 }),
    );
    expect(overloadWarning(items)).toContain('moving one to Ideas');
  });

  it('stays quiet on a normal day', () => {
    const items = [item({ startMin: 540, endMin: 600 }), item({ startMin: 900, endMin: 960 })];
    expect(overloadWarning(items)).toBeNull();
  });

  it('counts overlapping time once, not twice (panel 21)', () => {
    // Two fully overlapping seven hour bookings: 420 busy minutes, not
    // 840. The old sum double counted the overlap and warned.
    const items = [
      item({ kind: 'booking', startMin: 480, endMin: 900 }),
      item({ kind: 'booking', startMin: 480, endMin: 900 }),
    ];
    expect(busyMinutes(items)).toBe(420);
    expect(overloadWarning(items)).toBeNull();
  });

  it('never advises demoting on a bookings only day (panel 21)', () => {
    const items = [
      item({ kind: 'booking', startMin: 480, endMin: 800 }),
      item({ kind: 'booking', startMin: 810, endMin: 1140 }),
    ];
    const warning = overloadWarning(items);
    expect(warning).toContain('Bookings are fixed');
    expect(warning).not.toContain('demoting');
  });
});

describe('panel 21 day math guards', () => {
  it('treats a NaN start as untimed everywhere', () => {
    const bad = item({ startMin: Number.NaN, endMin: 700 });
    expect(isTimed(bad)).toBe(false);
    expect(deriveDayTimes([bad])).toEqual({ startMin: null, endMin: null });
  });

  it('returns a point anchor at exactly its start minute', () => {
    const point = item({ startMin: 600, endMin: null });
    expect(nextAnchor([point], 600)).toBe(point);
    expect(nextAnchor([point], 601)).toBeNull();
  });

  it('allows demoting anchors only, never bookings or bench items', () => {
    expect(canDemote(item({ kind: 'anchor' }))).toBe(true);
    expect(canDemote(item({ kind: 'booking' }))).toBe(false);
    expect(canDemote(item({ kind: 'bench' }))).toBe(false);
  });
});

describe('branch visibility', () => {
  const items = [
    item({ title: 'Always' }),
    item({ title: 'Option A', branchId: 'b1', branchOptionId: 'a' }),
    item({ title: 'Option B', branchId: 'b1', branchOptionId: 'b' }),
  ];

  it('shows everything while no option is selected', () => {
    expect(visibleUnderBranch(items, new Map([['b1', null]])).length).toBe(3);
  });

  it('shows only the selected option once picked', () => {
    const visible = visibleUnderBranch(items, new Map([['b1', 'a']]));
    expect(visible.map((i) => i.title)).toEqual(['Always', 'Option A']);
  });
});

describe('busyMinutes convention', () => {
  it('a point item adds zero busy minutes', () => {
    const point = { id: 'p', tripId: 't', dayId: 'd', kind: 'anchor', title: 'Ferry leaves', notes: '', startMin: 600, endMin: null, durationMin: null, status: 'planned' } as unknown as Parameters<typeof busyMinutes>[0][number];
    expect(busyMinutes([point])).toBe(0);
  });
});

import { describe, it, expect } from 'vitest';
import type { Day, Item } from '../src/core/types';
import type { BenchContext } from '../src/core/bench';
import {
  benchRankingGap,
  homeBaseItemFor,
  rankBench,
  stayForDay,
} from '../src/core/bench';

// Fictional items only.
let seq = 0;
function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'bench',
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
    sortOrder: seq,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'private',
    createdAtISO: '2025-01-01T00:00:00Z',
    ...overrides,
  };
}

function makeStay(overrides: Partial<Item> = {}): Item {
  return makeItem({
    kind: 'booking',
    title: 'Fiction Hostel',
    booking: {
      subtype: 'hotel',
      provider: 'Fiction Stays',
      reference: 'FIC-1',
      address: '1 River Road, Fiction City',
      cutoffs: [],
    },
    ...overrides,
  });
}

const ctx: BenchContext = { energy: 'medium', weather: 'unknown', indoorsOnly: false };

describe('home base candidate', () => {
  it('appears as a candidate of its own, scored with its travel deducted', () => {
    const stay = makeStay();
    const idea = makeItem({ title: 'Long fictional tour', durationMin: 180, sortOrder: 0 });
    const ranked = rankBench([idea, stay], 120, ctx, {
      homeBase: { stay, travelMin: 15 },
    });
    const home = ranked.find((m) => m.isHomeBase);
    expect(home).toBeDefined();
    expect(home!.item.id).toBe(stay.id + '#home-base');
    expect(home!.item.kind).toBe('bench');
    expect(home!.item.title).toBe('Fiction Hostel');
    // An hour at the lodging, 15 min there and 15 back in a 2 hour gap.
    expect(home!.effectiveDurationMin).toBe(60);
    expect(home!.travelDeductionMin).toBe(30);
    expect(home!.leftoverMin).toBe(30);
    expect(home!.verdict).toBe('fits');
    // The tour does not fit the gap at all, so home base wins on the merits.
    expect(ranked[0].isHomeBase).toBe(true);
  });

  it('keeps an unknown travel time unknown: still offered, never scored as known', () => {
    const stay = makeStay();
    const ranked = rankBench([], 120, ctx, { homeBase: { stay, travelMin: null } });
    expect(ranked).toHaveLength(1);
    expect(ranked[0].isHomeBase).toBe(true);
    expect(ranked[0].verdict).toBe('unknown');
    expect(ranked[0].reason).toBe('bench.travel.unstated');
    expect(ranked[0].travelDeductionMin).toBeNull();
    expect(ranked[0].leftoverMin).toBeNull();
  });

  it('does not fit when travel there and back plus an hour exceeds the gap', () => {
    const stay = makeStay();
    const ranked = rankBench([], 60, ctx, { homeBase: { stay, travelMin: 20 } });
    expect(ranked[0].verdict).toBe('does-not-fit');
    expect(ranked[0].reason).toBe('bench.travel.too-long');
    expect(ranked[0].leftoverMin).toBe(-40);
  });

  it('never displaces bookings: bookings are not candidates and inputs are untouched', () => {
    const stay = makeStay();
    const flight = makeItem({
      kind: 'booking',
      title: 'Fiction Air flight',
      booking: {
        subtype: 'flight',
        provider: 'Fiction Air',
        reference: 'FIC-2',
        address: '',
        cutoffs: [],
      },
    });
    const idea = makeItem({ title: 'Fiction market', durationMin: 45 });
    const items = [stay, flight, idea];
    const before = JSON.stringify(items);
    const ranked = rankBench(items, 120, ctx, { homeBase: { stay, travelMin: 10 } });
    // The only booking derived entry is the synthetic bench candidate;
    // no ranked entry is a booking, and the stay itself is not ranked.
    expect(ranked.every((m) => m.item.kind === 'bench')).toBe(true);
    expect(ranked.map((m) => m.item.id)).not.toContain(stay.id);
    expect(ranked.map((m) => m.item.id)).not.toContain(flight.id);
    expect(JSON.stringify(items)).toBe(before);
    expect(stay.kind).toBe('booking');
    expect(stay.status).toBe('planned');
  });

  it('ranks last among unknowns when travel is unknown, even if the stay sortOrder is lowest', () => {
    // The shipped app has travel unknown: every candidate is an
    // 'unknown' tie, so the final sortOrder tiebreak decides. The
    // stay carries sortOrder 0, which the synthetic candidate must
    // not inherit, or it would rank first and a caller slicing the
    // top 3 would hide a real idea.
    const stay = makeStay({ sortOrder: 0 });
    const ideas = [1, 2, 3].map((n) =>
      makeItem({ title: 'Fictional idea ' + n, durationMin: 60, sortOrder: n }),
    );
    const ranked = rankBench(ideas, 300, ctx, {
      homeBase: { stay, travelMin: null },
      location: { travelToMin: () => null },
    });
    expect(ranked).toHaveLength(4);
    expect(ranked.every((m) => m.verdict === 'unknown')).toBe(true);
    expect(ranked.slice(0, 3).map((m) => m.item.id)).toEqual(ideas.map((i) => i.id));
    expect(ranked[3].isHomeBase).toBe(true);
    expect(homeBaseItemFor(stay)?.sortOrder).toBe(Number.MAX_SAFE_INTEGER);
  });

  it('is not offered for a dropped stay or a non lodging booking', () => {
    const dropped = makeStay({ status: 'dropped' });
    expect(rankBench([], 120, ctx, { homeBase: { stay: dropped, travelMin: 5 } })).toHaveLength(0);
    const flight = makeItem({
      kind: 'booking',
      booking: {
        subtype: 'flight',
        provider: 'Fiction Air',
        reference: 'FIC-3',
        address: '',
        cutoffs: [],
      },
    });
    expect(homeBaseItemFor(flight)).toBeNull();
    expect(rankBench([], 120, ctx, { homeBase: { stay: flight, travelMin: 5 } })).toHaveLength(0);
  });
});

describe('stayForDay', () => {
  const day: Day = {
    id: 'day_2',
    tripId: 'trip_1',
    date: '2025-06-02',
    title: 'Fiction City',
    note: '',
  };

  it('finds a stay sitting on the day and one whose dates cover the day', () => {
    const onDay = makeStay({ dayId: 'day_2' });
    expect(stayForDay(day, [onDay])?.id).toBe(onDay.id);
    const spanning = makeStay({
      dayId: 'day_1',
      booking: {
        subtype: 'hotel',
        provider: 'Fiction Stays',
        reference: 'FIC-4',
        address: '1 River Road, Fiction City',
        cutoffs: [],
        checkInDate: '2025-06-01',
        checkOutDate: '2025-06-04',
      },
    });
    expect(stayForDay(day, [spanning])?.id).toBe(spanning.id);
    // Check out day itself is not a night of the stay.
    expect(stayForDay({ ...day, date: '2025-06-04' }, [spanning])).toBeNull();
  });

  it('returns null when there is no planned lodging', () => {
    expect(stayForDay(day, [])).toBeNull();
    expect(stayForDay(day, [makeStay({ status: 'dropped', dayId: 'day_2' })])).toBeNull();
  });
});

describe('location aware ranking', () => {
  const travel = (byId: Record<string, number | null>) => ({
    travelToMin: (item: Item) => byId[item.id] ?? null,
  });

  it('ranks by time left minus travel there and back when location is known', () => {
    const far = makeItem({ title: 'Far fictional sight', durationMin: 60, sortOrder: 0 });
    const near = makeItem({ title: 'Near fictional sight', durationMin: 60, sortOrder: 1 });
    const ranked = rankBench([far, near], 120, ctx, {
      location: travel({ [far.id]: 30, [near.id]: 5 }),
    });
    // Bench order alone would put far first; travel reverses it.
    expect(ranked.map((m) => m.item.id)).toEqual([near.id, far.id]);
    expect(ranked[0].travelDeductionMin).toBe(10);
    expect(ranked[0].leftoverMin).toBe(50);
    expect(ranked[1].travelDeductionMin).toBe(60);
    expect(ranked[1].leftoverMin).toBe(0);
    expect(ranked.every((m) => m.verdict === 'fits')).toBe(true);
  });

  it('uses a distinct return leg when the seam supplies one', () => {
    const item = makeItem({ title: 'One way fictional sight', durationMin: 60 });
    const ranked = rankBench([item], 100, ctx, {
      location: {
        travelToMin: () => 10,
        travelBackMin: () => 50,
      },
    });
    expect(ranked[0].travelDeductionMin).toBe(60);
    expect(ranked[0].leftoverMin).toBe(-20);
    expect(ranked[0].verdict).toBe('does-not-fit');
    expect(ranked[0].reason).toBe('bench.travel.too-long');
  });

  it('a candidate whose travel eats the gap does not fit, however good its bench order', () => {
    const item = makeItem({ title: 'Distant fictional sight', durationMin: 60, sortOrder: 0 });
    const ranked = rankBench([item], 90, ctx, { location: travel({ [item.id]: 20 }) });
    expect(ranked[0].verdict).toBe('does-not-fit');
    expect(ranked[0].reason).toBe('bench.travel.too-long');
  });

  it('unknown travel stays unknown and visible, below a known fit', () => {
    const unknown = makeItem({ title: 'Unmeasured fictional sight', durationMin: 60, sortOrder: 0 });
    const known = makeItem({ title: 'Measured fictional sight', durationMin: 60, sortOrder: 1 });
    const ranked = rankBench([unknown, known], 120, ctx, {
      location: travel({ [unknown.id]: null, [known.id]: 10 }),
    });
    expect(ranked.map((m) => m.item.id)).toEqual([known.id, unknown.id]);
    expect(ranked[1].verdict).toBe('unknown');
    expect(ranked[1].reason).toBe('bench.travel.unstated');
    expect(ranked[1].travelDeductionMin).toBeNull();
    expect(ranked[1].leftoverMin).toBeNull();
  });

  it('home base can draw its travel from the location context when no override is given', () => {
    const stay = makeStay();
    const ranked = rankBench([], 120, ctx, {
      homeBase: { stay },
      location: { travelToMin: () => 15 },
    });
    expect(ranked[0].isHomeBase).toBe(true);
    expect(ranked[0].travelDeductionMin).toBe(30);
    expect(ranked[0].verdict).toBe('fits');
  });

  it('without a location, behavior is unchanged: no travel fields, bench order holds', () => {
    const a = makeItem({ title: 'First fictional sight', durationMin: 60, sortOrder: 0 });
    const b = makeItem({ title: 'Second fictional sight', durationMin: 60, sortOrder: 1 });
    const ranked = rankBench([b, a], 120, ctx);
    expect(ranked.map((m) => m.item.id)).toEqual([a.id, b.id]);
    expect(ranked.every((m) => m.travelDeductionMin === null && m.leftoverMin === null)).toBe(true);
    expect(ranked.every((m) => m.isHomeBase === false)).toBe(true);
    expect(ranked.every((m) => m.verdict === 'fits' && m.reason === 'bench.fits')).toBe(true);
  });
});

describe('benchRankingGap (Today ranking gap selection)', () => {
  const gap = (startMin: number, minutes: number) => ({
    startMin,
    endMin: startMin + minutes,
    minutes,
  });

  it('returns undefined when the day has no gap, so callers skip ranking entirely', () => {
    expect(benchRankingGap([])).toBeUndefined();
  });

  it('picks the largest gap of the day, not the first', () => {
    const gaps = [gap(540, 30), gap(720, 180), gap(1020, 60)];
    expect(benchRankingGap(gaps)).toEqual(gaps[1]);
    // A candidate that only fits the largest gap fits under it,
    // where ranking against the first gap scored it does-not-fit.
    const idea = makeItem({ title: 'Two hour fictional tour', durationMin: 120 });
    const best = benchRankingGap(gaps)!;
    expect(rankBench([idea], best.minutes, ctx)[0].verdict).toBe('fits');
    expect(rankBench([idea], gaps[0].minutes, ctx)[0].verdict).toBe('does-not-fit');
  });

  it('breaks minute ties by earliest gap', () => {
    const gaps = [gap(720, 90), gap(540, 90)];
    expect(benchRankingGap(gaps)).toEqual(gaps[1]);
  });
});

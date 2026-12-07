import { describe, expect, it } from 'vitest';
import {
  buildDayStops,
  corridorCandidates,
  distanceToLineM,
  haversineCostMatrix,
  haversineM,
  isFixedTimeBlock,
  optimizeDayOrder,
  orderCost,
  type DayStop,
  type LatLng,
} from '../src/core/day-map';
import { buildRouteOptimizationChangeReview } from '../src/core/change-review';
import type { Item } from '../src/core/types';

let seq = 0;
function item(patch: Partial<Item>): Item {
  seq += 1;
  return {
    id: 'i' + seq,
    tripId: 't',
    dayId: 'd',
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
    createdBy: 'tester',
    visibility: 'private',
    createdAtISO: '2026-01-01T00:00:00Z',
    ...patch,
  };
}

// A resolver handing out the coords written on each item's title
// key, so tests place items exactly where they mean to.
function resolverFrom(map: Map<string, LatLng>) {
  return (i: Item) => map.get(i.id) ?? null;
}

// Lisbon-ish coordinates, far enough apart that order matters.
const A: LatLng = { lat: 38.6916, lng: -9.2159 }; // Belém Tower (west)
const B: LatLng = { lat: 38.7139, lng: -9.1335 }; // São Jorge Castle (east)
const C: LatLng = { lat: 38.7071, lng: -9.1459 }; // Time Out Market (centre)
const D: LatLng = { lat: 38.7635, lng: -9.0937 }; // Oceanário (far east)

describe('buildDayStops', () => {
  it('orders placed blocks by start time, numbers them, and flags Fixed kinds', () => {
    const castle = item({ kind: 'anchor', title: 'Castle', startMin: 600, endMin: 720 });
    const tower = item({ kind: 'bench', title: 'Tower', startMin: 540, endMin: 600 });
    const flight = item({
      kind: 'booking',
      title: 'Flight',
      startMin: 900,
      endMin: 1020,
    });
    const coords = new Map([
      [castle.id, B],
      [tower.id, A],
      [flight.id, D],
    ]);
    const stops = buildDayStops([castle, flight, tower], resolverFrom(coords));
    expect(stops.map((s) => s.item.title)).toEqual(['Tower', 'Castle', 'Flight']);
    expect(stops.map((s) => s.number)).toEqual([1, 2, 3]);
    expect(stops.map((s) => s.fixed)).toEqual([false, true, true]);
    expect(stops[0].durationMin).toBe(60);
  });

  it('excludes dropped blocks, unplaced ideas, and blocks with no known place', () => {
    const placed = item({ title: 'Placed', startMin: 540, endMin: 600 });
    const dropped = item({ title: 'Dropped', startMin: 660, status: 'dropped' });
    const unplaced = item({ title: 'Idea', startMin: null, durationMin: 45 });
    const unknown = item({ title: 'Unknown place', startMin: 700, endMin: 760 });
    const coords = new Map([[placed.id, A]]);
    const stops = buildDayStops([placed, dropped, unplaced, unknown], resolverFrom(coords));
    expect(stops.map((s) => s.item.title)).toEqual(['Placed']);
  });

  it('isFixedTimeBlock follows the app words: anchors and bookings are Fixed, bench is not', () => {
    expect(isFixedTimeBlock(item({ kind: 'anchor' }))).toBe(true);
    expect(isFixedTimeBlock(item({ kind: 'booking' }))).toBe(true);
    expect(isFixedTimeBlock(item({ kind: 'bench' }))).toBe(false);
  });
});

describe('optimizeDayOrder', () => {
  // The day as planned zigzags: Tower (west) at 9:00, Castle (east)
  // at 10:30, Market (centre) at 12:00, Oceanário (far east) at
  // 13:30, all movable. The low travel order walks west to east.
  function zigzagDay(): { stops: DayStop[]; items: Item[] } {
    const tower = item({ title: 'Tower', startMin: 540, endMin: 600 });
    const castle = item({ title: 'Castle', startMin: 630, endMin: 690 });
    const market = item({ title: 'Market', startMin: 720, endMin: 780 });
    const ocean = item({ title: 'Ocean', startMin: 810, endMin: 870 });
    const coords = new Map([
      [tower.id, A],
      [castle.id, B],
      [market.id, C],
      [ocean.id, D],
    ]);
    const items = [tower, castle, market, ocean];
    return { stops: buildDayStops(items, resolverFrom(coords)), items };
  }

  it('proposes the lower travel order and restates slot times on the moved items', () => {
    const { stops } = zigzagDay();
    const result = optimizeDayOrder(stops, haversineCostMatrix(stops), false);
    expect(result).not.toBeNull();
    const cost = haversineCostMatrix(stops);
    expect(result!.afterCost).toBeLessThan(result!.beforeCost);
    expect(orderCost(result!.order, cost)).toBeCloseTo(result!.afterCost, 6);
    // Every change moves an item into another slot's start, keeping
    // its own duration.
    for (const change of result!.changes) {
      expect(change.toStartMin).not.toBe(change.fromStartMin);
      if (change.item.endMin !== null && change.toEndMin !== null) {
        expect(change.toEndMin - change.toStartMin).toBe(
          (change.item.endMin as number) - (change.item.startMin as number),
        );
      }
    }
    // The proposed order visits the stops west to east: Tower,
    // Market, Castle, Ocean.
    expect(result!.order.map((i) => stops[i].item.title)).toEqual([
      'Tower',
      'Market',
      'Castle',
      'Ocean',
    ]);
  });

  it('NEGATIVE CONTROL: never moves a Fixed time block, even when moving it would travel less', () => {
    // A Fixed booking sits in slot 2 (Castle, east). The movable
    // stops zigzag around it. A free TSP would reseat the booking;
    // the optimizer must leave its slot, start, and sequence index
    // exactly as planned.
    const tower = item({ title: 'Tower', startMin: 540, endMin: 600 });
    const castleBooking = item({
      kind: 'booking',
      title: 'Castle tour booking',
      startMin: 630,
      endMin: 690,
    });
    const ocean = item({ title: 'Ocean', startMin: 720, endMin: 780 });
    const market = item({ title: 'Market', startMin: 810, endMin: 870 });
    const coords = new Map([
      [tower.id, A],
      [castleBooking.id, B],
      [ocean.id, D],
      [market.id, C],
    ]);
    const stops = buildDayStops([tower, castleBooking, ocean, market], resolverFrom(coords));
    const fixedIndex = stops.findIndex((s) => s.item.id === castleBooking.id);
    expect(fixedIndex).toBe(1);
    const result = optimizeDayOrder(stops, haversineCostMatrix(stops), false);
    expect(result).not.toBeNull();
    // The Fixed stop keeps its sequence index in the proposed order.
    expect(result!.order[fixedIndex]).toBe(fixedIndex);
    // No change touches the Fixed item.
    expect(result!.changes.map((c) => c.item.id)).not.toContain(castleBooking.id);
    // And the proposal still improves travel with the movable stops.
    expect(result!.afterCost).toBeLessThan(result!.beforeCost);
  });

  it('returns null when the day already travels the least, and with fewer than two movable stops', () => {
    const tower = item({ title: 'Tower', startMin: 540, endMin: 600 });
    const market = item({ title: 'Market', startMin: 630, endMin: 690 });
    const castle = item({ title: 'Castle', startMin: 720, endMin: 780 });
    const coords = new Map([
      [tower.id, A],
      [market.id, C],
      [castle.id, B],
    ]);
    const ordered = buildDayStops([tower, market, castle], resolverFrom(coords));
    expect(optimizeDayOrder(ordered, haversineCostMatrix(ordered), false)).toBeNull();

    const booking = item({ kind: 'booking', title: 'Tour', startMin: 540, endMin: 600 });
    const one = buildDayStops(
      [booking, market],
      resolverFrom(new Map([[booking.id, A], [market.id, C]])),
    );
    expect(optimizeDayOrder(one, haversineCostMatrix(one), false)).toBeNull();
  });
});

describe('corridorCandidates', () => {
  const line: LatLng[] = [A, C, B];
  const candidates = [
    { id: 'near', name: 'Near the line', lat: 38.709, lng: -9.15 },
    { id: 'far', name: 'Far away', lat: 38.9, lng: -9.3 },
    { id: 'noCoords', name: 'No coords', lat: null, lng: null },
    { id: 'onDay', name: 'Already planned', lat: 38.707, lng: -9.146 },
  ];

  it('surfaces catalog places near the line, nearest first, skipping on day and coordless places', () => {
    const found = corridorCandidates(line, candidates, new Set(['Already planned']));
    expect(found.map((c) => c.candidateId)).toEqual(['near']);
    expect(found[0].distanceM).toBeLessThan(750);
  });

  it('respects a narrower corridor width', () => {
    const found = corridorCandidates(line, candidates, new Set(['Already planned']), 100);
    expect(found).toEqual([]);
  });

  it('distanceToLineM measures to the nearest segment, and haversineM is sane', () => {
    // A point on the line itself is at distance ~0.
    expect(distanceToLineM(C, line)).toBeLessThan(1);
    // Belém to the castle is roughly 7.5 km.
    expect(haversineM(A, B)).toBeGreaterThan(6500);
    expect(haversineM(A, B)).toBeLessThan(8500);
    expect(distanceToLineM(A, [])).toBe(Number.POSITIVE_INFINITY);
  });
});

describe('buildRouteOptimizationChangeReview', () => {
  function proposal(costsAreDurations: boolean) {
    const tower = item({ title: 'Tower', startMin: 540, endMin: 600 });
    const castleBooking = item({
      kind: 'booking',
      title: 'Castle tour booking',
      startMin: 630,
      endMin: 690,
    });
    const ocean = item({ title: 'Ocean', startMin: 720, endMin: 780 });
    const market = item({ title: 'Market', startMin: 810, endMin: 870 });
    const coords = new Map([
      [tower.id, A],
      [castleBooking.id, B],
      [ocean.id, D],
      [market.id, C],
    ]);
    const stops = buildDayStops([tower, castleBooking, ocean, market], resolverFrom(coords));
    const optimization = optimizeDayOrder(stops, haversineCostMatrix(stops), costsAreDurations);
    expect(optimization).not.toBeNull();
    return { stops, optimization: optimization! };
  }

  it('groups moves and Fixed stays put, and states routed travel times when the costs are durations', () => {
    const { stops, optimization } = proposal(true);
    const review = buildRouteOptimizationChangeReview({
      dayLabel: 'Saturday, May 15',
      stops,
      optimization,
    });
    expect(review.kind).toBe('route-optimization');
    expect(review.removals).toEqual([]);
    expect(review.staysPut.map((e) => e.title)).toEqual(['Castle tour booking']);
    expect(review.staysPut[0].line).toContain('Fixed');
    expect(review.moves.length).toBeGreaterThan(0);
    for (const move of review.moves) {
      expect(move.line).toContain('moves from');
    }
    expect(review.summaryLine).toContain('Travel between stops drops from');
    expect(review.beforeAfter?.[0].isDuration).toBe(true);
    expect(review.proposedStateLine).toContain('nothing has changed yet');
  });

  it('states no travel numbers when the order came from straight line distance', () => {
    const { stops, optimization } = proposal(false);
    const review = buildRouteOptimizationChangeReview({
      dayLabel: 'Saturday, May 15',
      stops,
      optimization,
    });
    expect(review.summaryLine).not.toMatch(/\d+\s*(hour|minute)/);
    expect(review.summaryLine).toContain("shortens the day's travel");
    expect(review.beforeAfter).toBeUndefined();
  });
});

describe('day map hardening', () => {
  it('never proposes a trade that runs a longer block over the next stop', () => {
    // Tower and Ocean are movable; Ocean is a 3 hour block and the
    // Tower slot only has 60 minutes before the Castle booking.
    const tower = item({ title: 'Tower', startMin: 540, endMin: 600 });
    const castle = item({ kind: 'booking', title: 'Castle', startMin: 600, endMin: 660 });
    const market = item({ title: 'Market', startMin: 700, endMin: 760 });
    const ocean = item({ title: 'Ocean', startMin: 800, endMin: 980 });
    const coords = new Map([
      [tower.id, D],
      [castle.id, B],
      [market.id, A],
      [ocean.id, C],
    ]);
    const stops = buildDayStops([tower, castle, market, ocean], resolverFrom(coords));
    const result = optimizeDayOrder(stops, haversineCostMatrix(stops), false);
    for (const change of result?.changes ?? []) {
      const slotIndex = stops.findIndex((s) => s.item.startMin === change.toStartMin);
      const next = stops[slotIndex + 1];
      if (next && change.toEndMin !== null) expect(change.toEndMin).toBeLessThanOrEqual(next.item.startMin as number);
    }
  });

  it('skips blocks with off-globe or non-finite coordinates', () => {
    const a = item({ title: 'A', startMin: 540 });
    const b = item({ title: 'B', startMin: 600 });
    const c = item({ title: 'C', startMin: 660 });
    const coords = new Map<string, LatLng>([
      [a.id, { lat: Number.NaN, lng: 1 }],
      [b.id, { lat: 120, lng: 1 }],
      [c.id, A],
    ]);
    expect(buildDayStops([a, b, c], resolverFrom(coords)).map((s) => s.item.id)).toEqual([c.id]);
  });
});

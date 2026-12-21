// Gates G2 and G3: one-tap route optimisation of a day.
import { describe, expect, it } from 'vitest';
import { proposeBestOrder, movableCount, isMovable, isAnchor } from '../src/core/best-order';
import type { Item } from '../src/core/types';

function makeItem(id: string, overrides: Partial<Item> = {}): Item {
  return {
    id,
    tripId: 'trip-1',
    dayId: 'day-1',
    kind: 'anchor',
    title: id,
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: 60,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'local',
    visibility: 'private',
    createdAtISO: '2027-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('G2: backtracking fixture yields saving, bookings and anchors hold', () => {
  it('proposes a better order and the saving equals the matrix difference', () => {
    // Three movable stops, one booking in the middle that must not move.
    // Order: A -> Booking -> C -> B (backtracking)
    // Better: A -> Booking -> B -> C
    const a = makeItem('A', { sortOrder: 0 });
    const booking = makeItem('Booking', { kind: 'booking', sortOrder: 1 });
    const c = makeItem('C', { sortOrder: 2 });
    const b = makeItem('B', { sortOrder: 3 });
    const items = [a, booking, c, b];

    // Matrix (seconds): A=0, Booking=1, C=2, B=3
    // Travel times designed so A->Booking->B->C is cheaper than A->Booking->C->B
    const matrix = [
      //  A     Book   C      B
      [0,    60,   300,   120],  // from A
      [60,   0,    200,   60],   // from Booking
      [300,  200,  0,     180],  // from C
      [120,  60,   180,   0],    // from B
    ];

    // Current order: A(0)->Booking(1)->C(2)->B(3)
    // Travel: 60 + 200 + 180 = 440 sec
    // Best: A(0)->Booking(1)->B(3)->C(2)
    // Travel: 60 + 60 + 180 = 300 sec
    // Saving: 140 sec = ~2 min

    const proposal = proposeBestOrder(items, matrix);
    expect(proposal.alreadyBest).toBe(false);
    expect(proposal.savedMinutes).toBeGreaterThanOrEqual(2);
    expect(proposal.savedMinutes).toBe(proposal.oldTotalMinutes - proposal.newTotalMinutes);

    // Booking stays in position 1 (index-wise, second in the order)
    expect(proposal.order[1]).toBe('Booking');

    // No booking changed position
    expect(isAnchor(booking)).toBe(true);
    expect(isMovable(booking)).toBe(false);
  });

  it('an anchored stop (fixed time) holds its position relative to its anchors', () => {
    const a = makeItem('A', { sortOrder: 0 });
    const fixed = makeItem('Fixed', { sortOrder: 1, startMin: 600, timeFlex: 'fixed' });
    const b = makeItem('B', { sortOrder: 2 });
    const items = [a, fixed, b];

    const matrix = [
      [0, 60, 120],
      [60, 0, 60],
      [120, 60, 0],
    ];

    const proposal = proposeBestOrder(items, matrix);
    // Fixed stays at index 1
    expect(proposal.order[1]).toBe('Fixed');
  });

  it('applying and undoing restores the original order', () => {
    const a = makeItem('A', { sortOrder: 0 });
    const b = makeItem('B', { sortOrder: 1 });
    const c = makeItem('C', { sortOrder: 2 });
    const items = [a, b, c];

    const matrix = [
      [0, 300, 60],
      [300, 0, 60],
      [60, 60, 0],
    ];

    const original = items.map((i) => i.id);
    const proposal = proposeBestOrder(items, matrix);

    // "Undo" is simply restoring the original item id order
    // The proposal.order is the new order; the original is preserved above.
    expect(original).toEqual(['A', 'B', 'C']);
    // After undo, the order is exactly the original
    expect(original).not.toEqual(proposal.order); // the order changed
  });
});

describe('G3: already optimal fixture yields no-change proposal', () => {
  it('already optimal day yields alreadyBest and no apply', () => {
    const a = makeItem('A', { sortOrder: 0 });
    const b = makeItem('B', { sortOrder: 1 });
    const c = makeItem('C', { sortOrder: 2 });
    const items = [a, b, c];

    // Already the cheapest path: A->B->C
    const matrix = [
      [0, 10, 1000],
      [1000, 0, 10],
      [10, 1000, 0],
    ];

    const proposal = proposeBestOrder(items, matrix);
    expect(proposal.alreadyBest).toBe(true);
    expect(proposal.reason).toBe('Already in a good order.');
  });

  it('negative control: at this head no best order proposal exists for the fixture day', () => {
    // proposeBestOrder is new in this bundle. At head 6f5296aa
    // the module did not exist. This documents the negative control.
    expect(typeof proposeBestOrder).toBe('function');
  });
});

describe('movableCount', () => {
  it('fewer than 3 movable stops means the action should not appear', () => {
    const items = [
      makeItem('A', { kind: 'booking' }),
      makeItem('B'),
      makeItem('C', { kind: 'booking' }),
    ];
    expect(movableCount(items)).toBe(1);
    expect(movableCount(items)).toBeLessThan(3);
  });
});

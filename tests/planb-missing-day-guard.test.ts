import { describe, expect, it } from 'vitest';
import type { BookingDetails, Day, Item } from '../src/core/types';
import { buildPlanB, PLAN_B_NO_ALTERNATIVE_LINE } from '../src/core/plan-b';

// Plan B missing day guard (round 3 slice 4,
// fix/planb-missing-day-guard). buildPlanB called alternativeWhen
// with dayById.get(i.dayId) asserted as Day, and alternativeWhen
// dereferences the day: one pool candidate whose dayId does not
// resolve in dayById would throw and kill the whole Plan B block
// instead of losing one candidate. The guard skips such a
// candidate; the block still builds. Fictional Lisbon trip, in the
// fixture style of tests/plan-b.test.ts.

let seq = 0;

function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Untitled',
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
    visibility: 'shared',
    createdAtISO: '2027-03-01T00:00:00Z',
    ...overrides,
  };
}

function makeBooking(overrides: Partial<BookingDetails> = {}): BookingDetails {
  return { subtype: 'other', provider: '', reference: '', address: '', cutoffs: [], ...overrides };
}

const days: Day[] = [
  { id: 'day_1', tripId: 'trip_1', date: '2027-03-13', title: 'Lisbon', note: '' },
  { id: 'day_2', tripId: 'trip_1', date: '2027-03-14', title: 'Lisbon', note: '' },
];

function tourBooking(): Item {
  return makeItem({
    id: 'tour_1',
    kind: 'booking',
    title: 'Tile workshop tour',
    booking: makeBooking({ subtype: 'tour', provider: 'Sample Tours', reference: 'SAMPLE-T1' }),
  });
}

describe('buildPlanB: missing day guard', () => {
  it('omits a candidate whose dayId does not resolve, and the block still builds', () => {
    const booking = tourBooking();
    const saved = makeItem({ id: 'bench_saved', kind: 'bench', title: 'Saved tile museum', dayId: 'day_1' });
    const ghost = makeItem({ id: 'bench_ghost', kind: 'bench', title: 'Ghost viewpoint', dayId: 'day_missing' });
    const plan = buildPlanB({ booking, days, items: [booking, saved, ghost], checks: [] });
    expect(plan).not.toBeNull();
    expect(plan?.alternatives.map((a) => a.itemId)).toEqual(['bench_saved']);
    expect(plan?.lines.join('\n')).toContain('Saved tile museum');
    expect(plan?.lines.join('\n')).not.toContain('Ghost viewpoint');
  });

  it('still builds the honest empty block when the only candidate has an unknown dayId', () => {
    const booking = tourBooking();
    const ghost = makeItem({ id: 'bench_ghost', kind: 'bench', title: 'Ghost viewpoint', dayId: 'day_missing' });
    const plan = buildPlanB({ booking, days, items: [booking, ghost], checks: [] });
    expect(plan).not.toBeNull();
    expect(plan?.alternatives).toEqual([]);
    expect(plan?.noAlternativeLine).toBe(PLAN_B_NO_ALTERNATIVE_LINE);
  });
});

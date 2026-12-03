// Freed time refill (vision gap 7): a cancellation names the open
// span, and bench ideas that fit it are offered in the same flow, in
// the plan's plain English and in the change review's notes.
// All data fictional.
import { describe, it, expect } from 'vitest';
import type { Day, Item } from '../src/core/types';
import { planDisruption } from '../src/core/disruption';
import { buildDisruptionChangeReview } from '../src/core/change-review';

const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2027-05-10', title: 'Lisbon', note: '' };
let counter = 0;
const opts = { atISO: '2027-05-10T08:00:00.000Z', makeId: (p: string) => p + '_' + ++counter };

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
    createdAtISO: '2027-05-01T00:00:00.000Z',
    ...over,
  };
}

// The cancelled booking holds 2:00 PM to 4:00 PM (840 to 960, a 120
// minute span). Two bench ideas fit it, one is too long.
function fixture(): Item[] {
  return [
    item({
      id: 'train',
      kind: 'booking',
      title: 'Train to Porto',
      startMin: 840,
      endMin: 960,
      sortOrder: 1,
      booking: { subtype: 'transport', provider: 'Sample Rail', reference: 'SAMPLE-1', address: '', cutoffs: [] },
    }),
    item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 1020, endMin: 1080, sortOrder: 2 }),
    item({ id: 'cafe', kind: 'bench', title: 'Cafe Alba', durationMin: 45, sortOrder: 3 }),
    item({ id: 'garden', kind: 'bench', title: 'Hill Garden', durationMin: 90, sortOrder: 4 }),
    item({ id: 'tour', kind: 'bench', title: 'Full Day Tour', durationMin: 180, sortOrder: 5 }),
  ];
}

describe('planDisruption cancel: refill offers', () => {
  it('offers the fitting bench items, ordered, placed at the span start for their own durations', () => {
    const plan = planDisruption(day, fixture(), { kind: 'cancel', itemId: 'train' }, opts);
    expect(plan.refillOffers).toBeDefined();
    expect(plan.refillOffers!.map((o) => o.itemId)).toEqual(['cafe', 'garden']);
    expect(plan.refillOffers![0]).toEqual({
      itemId: 'cafe',
      dayId: 'day_1',
      title: 'Cafe Alba',
      startMin: 840,
      endMin: 885,
      durationMin: 45,
      spanEndMin: 960,
    });
    expect(plan.refillOffers![1]).toEqual({
      itemId: 'garden',
      dayId: 'day_1',
      title: 'Hill Garden',
      startMin: 840,
      endMin: 930,
      durationMin: 90,
      spanEndMin: 960,
    });
  });

  it('plainEnglish gains exactly one offer line per offer, after the open span line', () => {
    const plan = planDisruption(day, fixture(), { kind: 'cancel', itemId: 'train' }, opts);
    expect(plan.plainEnglish).toEqual([
      'Your 2:00 PM Train to Porto is cancelled.',
      'That leaves 2:00 PM to 4:00 PM open.',
      'Cafe Alba from the bench fits the open time, 2:00 PM to 2:45 PM.',
      'Hill Garden from the bench fits the open time, 2:00 PM to 3:30 PM.',
    ]);
  });

  it('the change review carries one note per offer and nothing else changes', () => {
    const items = fixture();
    const plan = planDisruption(day, items, { kind: 'cancel', itemId: 'train' }, opts);
    const review = buildDisruptionChangeReview({ plan, target: items[0], items });
    expect(review.notes).toEqual([
      'Open time idea: Cafe Alba fits 2:00 PM to 2:45 PM.',
      'Open time idea: Hill Garden fits 2:00 PM to 3:30 PM.',
    ]);
    expect(review.moves).toEqual([]);
    expect(review.removals).toHaveLength(1);
    expect(review.removals[0].title).toBe('Train to Porto');
    expect(review.summaryLine).toContain('Train to Porto is cancelled.');
  });

  it('cancel with no bench items: refillOffers undefined and plainEnglish is exactly the pre feature output', () => {
    const items = fixture().filter((i) => i.kind !== 'bench');
    const plan = planDisruption(day, items, { kind: 'cancel', itemId: 'train' }, opts);
    expect(plan.refillOffers).toBeUndefined();
    expect('refillOffers' in plan).toBe(false);
    expect(plan.plainEnglish).toEqual([
      'Your 2:00 PM Train to Porto is cancelled.',
      'That leaves 2:00 PM to 4:00 PM open.',
    ]);
    const review = buildDisruptionChangeReview({ plan, target: items[0], items });
    expect(review.notes).toEqual([]);
  });

  it('cancel of an untimed item offers nothing', () => {
    const items = [
      item({ id: 'stay', kind: 'booking', title: 'Harbor Hotel', sortOrder: 1 }),
      item({ id: 'cafe', kind: 'bench', title: 'Cafe Alba', durationMin: 45, sortOrder: 2 }),
    ];
    const plan = planDisruption(day, items, { kind: 'cancel', itemId: 'stay' }, opts);
    expect(plan.refillOffers).toBeUndefined();
    expect(plan.plainEnglish).toEqual(['Your Harbor Hotel is cancelled.']);
  });

  it('a dropped bench item is not offered', () => {
    const items = fixture().map((i) =>
      i.id === 'cafe' ? { ...i, status: 'dropped' as const } : i,
    );
    const plan = planDisruption(day, items, { kind: 'cancel', itemId: 'train' }, opts);
    expect(plan.refillOffers!.map((o) => o.itemId)).toEqual(['garden']);
  });

  it('delay and missed plans never carry refillOffers', () => {
    const delay = planDisruption(
      day,
      fixture(),
      { kind: 'delay', itemId: 'train', delayMin: 30 },
      { ...opts, nowMinutes: 800 },
    );
    expect(delay.refillOffers).toBeUndefined();
    const missed = planDisruption(day, fixture(), { kind: 'missed', itemId: 'train' }, opts);
    expect(missed.refillOffers).toBeUndefined();
  });

  it('caps the offers at three when four bench items fit', () => {
    const items = [
      ...fixture(),
      item({ id: 'bakery', kind: 'bench', title: 'Bakery Stop', durationMin: 30, sortOrder: 6 }),
      item({ id: 'bookshop', kind: 'bench', title: 'Bookshop', durationMin: 60, sortOrder: 7 }),
    ];
    // tour (180) does not fit; cafe, garden, bakery, bookshop do.
    const plan = planDisruption(day, items, { kind: 'cancel', itemId: 'train' }, opts);
    expect(plan.refillOffers).toHaveLength(3);
    expect(plan.plainEnglish.filter((l) => l.includes('from the bench fits'))).toHaveLength(3);
  });

  it('a bench item whose duration exactly equals the span fits', () => {
    const items = [
      fixture()[0],
      item({ id: 'exact', kind: 'bench', title: 'Long Lunch', durationMin: 120, sortOrder: 2 }),
    ];
    const plan = planDisruption(day, items, { kind: 'cancel', itemId: 'train' }, opts);
    expect(plan.refillOffers).toEqual([
      {
        itemId: 'exact',
        dayId: 'day_1',
        title: 'Long Lunch',
        startMin: 840,
        endMin: 960,
        durationMin: 120,
        spanEndMin: 960,
      },
    ]);
  });

  it('a bench item with no duration counts as 60 minutes', () => {
    const items = [
      fixture()[0],
      item({ id: 'stroll', kind: 'bench', title: 'River Stroll', sortOrder: 2 }),
    ];
    const plan = planDisruption(day, items, { kind: 'cancel', itemId: 'train' }, opts);
    expect(plan.refillOffers![0]).toMatchObject({ itemId: 'stroll', durationMin: 60, endMin: 900 });
  });

  it('does not mutate its input when computing offers', () => {
    const items = fixture();
    const before = JSON.parse(JSON.stringify(items));
    planDisruption(day, items, { kind: 'cancel', itemId: 'train' }, opts);
    expect(items).toEqual(before);
  });
});

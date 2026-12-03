import { describe, expect, it } from 'vitest';
import type { Item } from '../src/core/types';
import { nextAnchor } from '../src/core/derive';
import { detailItemForWentWrong } from '../src/ui/app';

// Regression tests for cross review finding 2: This went wrong must
// open Today's detail view on exactly the anchor the Now screen
// displayed. The ordinary detail derivation (derive.nextAnchor over
// the visible day items) disagrees with Now in two proven cases, so
// renderToday resolves the detail item through detailItemForWentWrong
// with the pending went wrong item id winning over that fallback.

function item(over: Partial<Item> & { id: string }): Item {
  return {
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Item ' + over.id,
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
    createdAtISO: '2027-01-01T00:00:00Z',
    ...over,
  };
}

describe('detailItemForWentWrong', () => {
  it('(a) opens on the untimed anchor Now showed, which nextAnchor cannot see', () => {
    // Now falls back to the untimed booking and shows it; nextAnchor
    // considers only timed items and returns null, so without the
    // carried item no detail would open at all.
    const untimed = item({
      id: 'item_untimed_stay',
      kind: 'booking',
      title: 'Untimed stay',
      booking: {
        subtype: 'hotel',
        provider: 'Fictional Stays',
        reference: 'FH-TEST-WW',
        address: '',
        cutoffs: [],
      },
    });
    const items = [untimed];
    const fallback = nextAnchor(items, 540);
    expect(fallback).toBeNull();
    expect(detailItemForWentWrong(untimed.id, items, fallback)?.id).toBe('item_untimed_stay');
  });

  it('(b) opens on the displayed planned anchor, not the done timed item nextAnchor picks', () => {
    // The done item has not yet ended at 10:50, so nextAnchor picks
    // it (it excludes only dropped); Now correctly skipped it
    // (planned only) and displayed the later planned anchor.
    const done = item({ id: 'item_done', title: 'Done tour', startMin: 600, endMin: 700, status: 'done' });
    const displayed = item({ id: 'item_displayed', title: 'Displayed anchor', startMin: 800, endMin: 900 });
    const items = [done, displayed];
    const fallback = nextAnchor(items, 650);
    expect(fallback?.id).toBe('item_done');
    expect(detailItemForWentWrong(displayed.id, items, fallback)?.id).toBe('item_displayed');
  });

  it('falls back to the ordinary next derivation when the item no longer exists', () => {
    const displayed = item({ id: 'item_displayed', title: 'Displayed anchor', startMin: 800, endMin: 900 });
    const fallback = item({ id: 'item_next', title: 'Next anchor', startMin: 900, endMin: 960 });
    expect(detailItemForWentWrong('item_gone', [displayed], fallback)?.id).toBe('item_next');
    expect(detailItemForWentWrong('item_gone', [displayed], null)).toBeNull();
  });

  it('is the ordinary derivation when nothing went wrong', () => {
    const fallback = item({ id: 'item_next', title: 'Next anchor', startMin: 900, endMin: 960 });
    expect(detailItemForWentWrong(null, [fallback], fallback)?.id).toBe('item_next');
    expect(detailItemForWentWrong(null, [], null)).toBeNull();
  });
});

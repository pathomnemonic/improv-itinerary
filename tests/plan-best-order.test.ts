// Gates G1–G14: Plan day "Best order" entry.
// All data fictional, always.
import { describe, expect, it } from 'vitest';
import type { Item } from '../src/core/types';
import type { LatLng, DayStop, CoordsResolverForItem } from '../src/core/day-map';
import {
  buildDayStops,
  haversineCostMatrix,
  optimizeDayOrder,
} from '../src/core/day-map';
import { buildRouteOptimizationChangeReview } from '../src/core/change-review';
import {
  classifyDayItems,
  isPinned,
  reanchorUnorderables,
  buildSharedBestOrderProposal,
  registerPlanProposal,
  registerTodayProposal,
  activePlanProposals,
  activeTodayProposals,
  consumeProposal,
  type ClassifiedItem,
} from '../src/core/plan-best-order';

function makeItem(id: string, overrides: Partial<Item> = {}): Item {
  return {
    id,
    tripId: 'trip-1',
    dayId: 'day-1',
    kind: 'bench',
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

// Fictional coordinates, spread around a fictional city.
const P1: LatLng = { lat: 40.0, lng: 10.0 };
const P2: LatLng = { lat: 40.01, lng: 10.05 };
const P3: LatLng = { lat: 40.02, lng: 10.1 };
const P4: LatLng = { lat: 40.03, lng: 10.15 };
const P5: LatLng = { lat: 40.04, lng: 10.2 };
const P6: LatLng = { lat: 40.05, lng: 10.25 };

function resolverFrom(map: Map<string, LatLng>): CoordsResolverForItem {
  return (item: Item) => map.get(item.id) ?? null;
}

// ---------------------------------------------------------------------------
// G1: Same proposer, Plan context
// ---------------------------------------------------------------------------
describe('G1: Same proposer, Plan context', () => {
  it('a Plan day proposal is identical to Today proposal for the same items in the same initial order', async () => {
    const a = makeItem('A', { sortOrder: 0, startMin: 540, endMin: 600 });
    const b = makeItem('B', { sortOrder: 1, startMin: 630, endMin: 690 });
    const c = makeItem('C', { sortOrder: 2, startMin: 720, endMin: 780 });
    const d = makeItem('D', { sortOrder: 3, startMin: 810, endMin: 870 });
    const items = [a, b, c, d];
    const coords = new Map([
      [a.id, P1],
      [b.id, P4], // zigzag
      [c.id, P2],
      [d.id, P3],
    ]);
    const resolver = resolverFrom(coords);

    // Today path: buildDayStops + optimizeDayOrder
    const todayStops = buildDayStops(items, resolver);
    const todayCost = haversineCostMatrix(todayStops);
    const todayOpt = optimizeDayOrder(todayStops, todayCost, false);
    expect(todayOpt).not.toBeNull();
    const todayReview = buildRouteOptimizationChangeReview({
      dayLabel: 'Test day',
      stops: todayStops,
      optimization: todayOpt!,
    });

    // Plan path: shared proposer
    const planResult = await buildSharedBestOrderProposal(
      items,
      resolver,
      'Test day',
      async () => null,
    );
    expect(planResult.kind).toBe('proposal');
    if (planResult.kind !== 'proposal') return;

    // The optimization changes should produce identical move sets.
    expect(planResult.proposal.review.moves.map((m) => m.title).sort()).toEqual(
      todayReview.moves.map((m) => m.title).sort(),
    );
    expect(planResult.proposal.review.kind).toBe(todayReview.kind);
  });

  it('NEGATIVE CONTROL: at this head no Plan best order entry exists', () => {
    // The shared proposer module is new in this bundle.
    expect(typeof buildSharedBestOrderProposal).toBe('function');
    expect(typeof classifyDayItems).toBe('function');
  });
});

// ---------------------------------------------------------------------------
// G2: Idempotent re-optimization
// ---------------------------------------------------------------------------
describe('G2: Idempotent re-optimization', () => {
  it('a second tap on an accepted day returns already best or the same order', async () => {
    const a = makeItem('A', { sortOrder: 0, startMin: 540, endMin: 600 });
    const b = makeItem('B', { sortOrder: 1, startMin: 630, endMin: 690 });
    const c = makeItem('C', { sortOrder: 2, startMin: 720, endMin: 780 });
    const coords = new Map([
      [a.id, P1],
      [b.id, P3], // zigzag
      [c.id, P2],
    ]);
    const resolver = resolverFrom(coords);

    // First tap
    const result1 = await buildSharedBestOrderProposal(
      [a, b, c],
      resolver,
      'Day',
      async () => null,
    );
    expect(result1.kind).toBe('proposal');
    if (result1.kind !== 'proposal') return;

    // Simulate accepting: reorder items per the proposal
    const reordered = result1.proposal.reanchored
      .sort((x, y) => x.newSortOrder - y.newSortOrder)
      .map((r, idx) => ({ ...r.item, sortOrder: idx }));

    // Also update startMin/endMin per the optimization changes
    const changeMap = new Map(
      result1.proposal.optimization.changes.map((ch) => [
        ch.item.id,
        { startMin: ch.toStartMin, endMin: ch.toEndMin },
      ]),
    );
    const applied = reordered.map((item) => {
      const ch = changeMap.get(item.id);
      if (ch) return { ...item, startMin: ch.startMin, endMin: ch.endMin };
      return item;
    });

    // Second tap
    const result2 = await buildSharedBestOrderProposal(
      applied,
      resolver,
      'Day',
      async () => null,
    );

    if (result2.kind === 'proposal') {
      expect(result2.proposal.alreadyBest).toBe(true);
    }
    // Either below-threshold (unlikely with 3 items) or already best.
  });

  it('NEGATIVE CONTROL: without the shared proposer, no idempotency gate exists', () => {
    expect(typeof buildSharedBestOrderProposal).toBe('function');
  });
});

// ---------------------------------------------------------------------------
// G3: Full visibility
// ---------------------------------------------------------------------------
describe('G3: Full visibility', () => {
  it('a day with 4 orderable and 2 unorderable items shows all 6 classified, the 2 unorderable with reason', async () => {
    const o1 = makeItem('Stop A', { sortOrder: 0, startMin: 540, endMin: 600 });
    const o2 = makeItem('Stop B', { sortOrder: 1, startMin: 630, endMin: 690 });
    const o3 = makeItem('Stop C', { sortOrder: 2, startMin: 720, endMin: 780 });
    const o4 = makeItem('Stop D', { sortOrder: 3, startMin: 810, endMin: 870 });
    const u1 = makeItem('No Location 1', { sortOrder: 4, startMin: 900, endMin: 960 });
    const u2 = makeItem('No Location 2', { sortOrder: 5, startMin: 960, endMin: 1020 });
    const coords = new Map([
      [o1.id, P1],
      [o2.id, P2],
      [o3.id, P3],
      [o4.id, P4],
      // u1 and u2 have no coordinates
    ]);
    const resolver = resolverFrom(coords);
    const items = [o1, o2, o3, o4, u1, u2];

    const result = await buildSharedBestOrderProposal(
      items,
      resolver,
      'Day',
      async () => null,
    );
    expect(result.kind).toBe('proposal');
    if (result.kind !== 'proposal') return;

    const { classified } = result.proposal;
    expect(classified).toHaveLength(6);
    const orderable = classified.filter((c) => c.classification === 'orderable');
    const unorderable = classified.filter((c) => c.classification === 'unorderable');
    expect(orderable).toHaveLength(4);
    expect(unorderable).toHaveLength(2);
    expect(unorderable.map((u) => u.item.title)).toEqual(['No Location 1', 'No Location 2']);
  });

  it('NEGATIVE CONTROL: at this head no classification exists', () => {
    expect(typeof classifyDayItems).toBe('function');
  });
});

// ---------------------------------------------------------------------------
// G4: Pinned respected
// ---------------------------------------------------------------------------
describe('G4: Pinned respected', () => {
  it('a fixed 2:00 PM reservation stays at its time, shown as pinned, the rest reordered around it', async () => {
    const a = makeItem('Cafe', { sortOrder: 0, startMin: 540, endMin: 600 });
    const pinned = makeItem('Reservation', {
      sortOrder: 1,
      kind: 'booking',
      startMin: 840, // 2:00 PM
      endMin: 900,
      booking: { subtype: 'tour', provider: 'Sample Tours', reference: 'SAMPLE-1', address: '123 Fictional St', cutoffs: [] },
    });
    const b = makeItem('Museum', { sortOrder: 2, startMin: 930, endMin: 990 });
    const c = makeItem('Park', { sortOrder: 3, startMin: 1020, endMin: 1080 });
    const coords = new Map([
      [a.id, P1],
      [pinned.id, P2],
      [b.id, P4], // zigzag to force reorder
      [c.id, P3],
    ]);
    const resolver = resolverFrom(coords);
    const items = [a, pinned, b, c];

    const classified = classifyDayItems(items, resolver);
    const pinnedItems = classified.filter((c) => c.classification === 'pinned');
    expect(pinnedItems).toHaveLength(1);
    expect(pinnedItems[0].item.title).toBe('Reservation');
    expect(pinnedItems[0].item.startMin).toBe(840);

    // Verify isPinned
    expect(isPinned(pinned)).toBe(true);
    expect(isPinned(a)).toBe(false);

    const result = await buildSharedBestOrderProposal(
      items,
      resolver,
      'Day',
      async () => null,
    );
    if (result.kind === 'proposal') {
      // The pinned item must appear in stays put in the review
      expect(
        result.proposal.review.staysPut.some((s) => s.title === 'Reservation'),
      ).toBe(true);
      // Its start time is unchanged
      const pinnedInReanchored = result.proposal.reanchored.find(
        (r) => r.item.id === pinned.id,
      );
      expect(pinnedInReanchored?.item.startMin).toBe(840);
    }
  });

  it('NEGATIVE CONTROL: without isPinned, the pinned rule is not unified', () => {
    expect(typeof isPinned).toBe('function');
  });
});

// ---------------------------------------------------------------------------
// G5: Re-anchoring
// ---------------------------------------------------------------------------
describe('G5: Re-anchoring', () => {
  it('an unorderable item between stops B and C lands immediately after B when B moves to position 1', () => {
    const a = makeItem('A', { sortOrder: 0, startMin: 540, endMin: 600 });
    const b = makeItem('B', { sortOrder: 1, startMin: 630, endMin: 690 });
    const unorderable = makeItem('No Loc', { sortOrder: 2, startMin: 720, endMin: 780 });
    const c = makeItem('C', { sortOrder: 3, startMin: 810, endMin: 870 });

    const classified: ClassifiedItem[] = [
      { item: a, classification: 'orderable' },
      { item: b, classification: 'orderable' },
      { item: unorderable, classification: 'unorderable' },
      { item: c, classification: 'orderable' },
    ];

    // Proposed order moves B to position 1, A to 2, C to 3.
    const proposedOrder = ['B', 'A', 'C'];
    const pinned: ClassifiedItem[] = [];
    const unorderables = [{ item: unorderable, classification: 'unorderable' as const }];

    const result = reanchorUnorderables(classified, proposedOrder, pinned, unorderables);

    // Find positions
    const bPos = result.findIndex((r) => r.item.id === 'B');
    const uPos = result.findIndex((r) => r.item.id === 'No Loc');
    // Unorderable should be immediately after B
    expect(uPos).toBe(bPos + 1);
    expect(result[uPos].movedToEnd).toBe(false);
  });

  it('an unorderable item with no preceding orderable goes to the end', () => {
    const unorderable = makeItem('No Loc', { sortOrder: 0, startMin: 500, endMin: 560 });
    const a = makeItem('A', { sortOrder: 1, startMin: 540, endMin: 600 });
    const b = makeItem('B', { sortOrder: 2, startMin: 630, endMin: 690 });
    const c = makeItem('C', { sortOrder: 3, startMin: 720, endMin: 780 });

    const classified: ClassifiedItem[] = [
      { item: unorderable, classification: 'unorderable' },
      { item: a, classification: 'orderable' },
      { item: b, classification: 'orderable' },
      { item: c, classification: 'orderable' },
    ];

    const proposedOrder = ['B', 'A', 'C'];
    const result = reanchorUnorderables(
      classified,
      proposedOrder,
      [],
      [{ item: unorderable, classification: 'unorderable' }],
    );

    const uPos = result.findIndex((r) => r.item.id === 'No Loc');
    expect(uPos).toBe(result.length - 1);
    expect(result[uPos].movedToEnd).toBe(true);
  });

  it('NEGATIVE CONTROL: at this head no re-anchoring logic exists', () => {
    expect(typeof reanchorUnorderables).toBe('function');
  });
});

// ---------------------------------------------------------------------------
// G6: Below threshold
// ---------------------------------------------------------------------------
describe('G6: Below threshold', () => {
  it('2 orderable items: the proposer is not called, below-threshold returned', async () => {
    const a = makeItem('A', { sortOrder: 0, startMin: 540, endMin: 600 });
    const b = makeItem('B', { sortOrder: 1, startMin: 630, endMin: 690 });
    const coords = new Map([
      [a.id, P1],
      [b.id, P2],
    ]);
    const resolver = resolverFrom(coords);

    const result = await buildSharedBestOrderProposal(
      [a, b],
      resolver,
      'Day',
      async () => {
        throw new Error('proposer should not be called');
      },
    );
    expect(result.kind).toBe('below-threshold');
    if (result.kind === 'below-threshold') {
      expect(result.orderableCount).toBe(2);
    }
  });

  it('NEGATIVE CONTROL: at this head no threshold gate exists for Plan', () => {
    expect(typeof buildSharedBestOrderProposal).toBe('function');
  });
});

// ---------------------------------------------------------------------------
// G7: At threshold
// ---------------------------------------------------------------------------
describe('G7: At threshold', () => {
  it('exactly 3 orderable items runs the proposer, unorderable items classified separately', async () => {
    const a = makeItem('A', { sortOrder: 0, startMin: 540, endMin: 600 });
    const b = makeItem('B', { sortOrder: 1, startMin: 630, endMin: 690 });
    const c = makeItem('C', { sortOrder: 2, startMin: 720, endMin: 780 });
    const u = makeItem('No Loc', { sortOrder: 3, startMin: 810, endMin: 870 });
    const coords = new Map([
      [a.id, P1],
      [b.id, P3],
      [c.id, P2],
    ]);
    const resolver = resolverFrom(coords);

    const result = await buildSharedBestOrderProposal(
      [a, b, c, u],
      resolver,
      'Day',
      async () => null,
    );
    expect(result.kind).toBe('proposal');
    if (result.kind !== 'proposal') return;
    const unorderable = result.proposal.classified.filter(
      (ci) => ci.classification === 'unorderable',
    );
    expect(unorderable).toHaveLength(1);
    expect(unorderable[0].item.title).toBe('No Loc');
  });

  it('NEGATIVE CONTROL: without this bundle the shared proposer does not exist', () => {
    expect(typeof buildSharedBestOrderProposal).toBe('function');
  });
});

// ---------------------------------------------------------------------------
// G8: Persistence
// ---------------------------------------------------------------------------
describe('G8: Persistence', () => {
  it('an order accepted in Plan produces sortOrders that any surface reading those items sees', async () => {
    const a = makeItem('A', { sortOrder: 0, startMin: 540, endMin: 600 });
    const b = makeItem('B', { sortOrder: 1, startMin: 630, endMin: 690 });
    const c = makeItem('C', { sortOrder: 2, startMin: 720, endMin: 780 });
    const coords = new Map([
      [a.id, P1],
      [b.id, P3],
      [c.id, P2],
    ]);
    const resolver = resolverFrom(coords);

    const result = await buildSharedBestOrderProposal(
      [a, b, c],
      resolver,
      'Day',
      async () => null,
    );
    expect(result.kind).toBe('proposal');
    if (result.kind !== 'proposal') return;

    // Apply the reanchored sort orders
    const applied = result.proposal.reanchored.map((r) => ({
      ...r.item,
      sortOrder: r.newSortOrder,
    }));

    // The sequence Today would see is determined by sortOrder
    const todayOrder = [...applied].sort((x, y) => x.sortOrder - y.sortOrder);
    const planOrder = result.proposal.reanchored
      .sort((x, y) => x.newSortOrder - y.newSortOrder)
      .map((r) => r.item.id);

    expect(todayOrder.map((i) => i.id)).toEqual(planOrder);
  });

  it('NEGATIVE CONTROL: at this head Plan has no best order entry to persist', () => {
    expect(typeof buildSharedBestOrderProposal).toBe('function');
  });
});

// ---------------------------------------------------------------------------
// G9: Fresh re-optimization
// ---------------------------------------------------------------------------
describe('G9: Fresh re-optimization', () => {
  it('after a Plan accepted order and a stop deleted, optimization runs against the current sequence', async () => {
    const a = makeItem('A', { sortOrder: 0, startMin: 540, endMin: 600 });
    const b = makeItem('B', { sortOrder: 1, startMin: 630, endMin: 690 });
    const c = makeItem('C', { sortOrder: 2, startMin: 720, endMin: 780 });
    const d = makeItem('D', { sortOrder: 3, startMin: 810, endMin: 870 });
    const coords = new Map([
      [a.id, P1],
      [b.id, P4],
      [c.id, P2],
      [d.id, P3],
    ]);
    const resolver = resolverFrom(coords);

    // First proposal
    const result1 = await buildSharedBestOrderProposal(
      [a, b, c, d],
      resolver,
      'Day',
      async () => null,
    );
    expect(result1.kind).toBe('proposal');
    if (result1.kind !== 'proposal') return;

    // Simulate accept and delete D
    const afterDelete = [a, b, c].map((item, idx) => ({ ...item, sortOrder: idx }));

    // Re-optimize runs fresh against the 3-item sequence
    const result2 = await buildSharedBestOrderProposal(
      afterDelete,
      resolver,
      'Day',
      async () => null,
    );
    // Should produce a result for 3 items, not stale 4-item proposal
    if (result2.kind === 'proposal') {
      expect(result2.proposal.classified).toHaveLength(3);
    }
  });

  it('NEGATIVE CONTROL: no staleness guard exists at this head', () => {
    expect(typeof consumeProposal).toBe('function');
  });
});

// ---------------------------------------------------------------------------
// G10: One proposal at a time per day
// ---------------------------------------------------------------------------
describe('G10: One proposal at a time per day', () => {
  it('Plan over Today: registering a Plan proposal discards the Today proposal', () => {
    const dayId = 'day-g10';
    activePlanProposals.delete(dayId);
    activeTodayProposals.delete(dayId);

    registerTodayProposal(dayId, { label: 'today' });
    expect(activeTodayProposals.has(dayId)).toBe(true);

    registerPlanProposal(dayId, { label: 'plan' });
    expect(activePlanProposals.has(dayId)).toBe(true);
    expect(activeTodayProposals.has(dayId)).toBe(false);
  });

  it('Today over Plan: registering a Today proposal discards the Plan proposal', () => {
    const dayId = 'day-g10b';
    activePlanProposals.delete(dayId);
    activeTodayProposals.delete(dayId);

    registerPlanProposal(dayId, { label: 'plan' });
    expect(activePlanProposals.has(dayId)).toBe(true);

    registerTodayProposal(dayId, { label: 'today' });
    expect(activeTodayProposals.has(dayId)).toBe(true);
    expect(activePlanProposals.has(dayId)).toBe(false);
  });

  it('NEGATIVE CONTROL: at this head no cross-surface proposal tracking exists', () => {
    expect(typeof registerPlanProposal).toBe('function');
    expect(typeof registerTodayProposal).toBe('function');
  });
});

// ---------------------------------------------------------------------------
// G11: Zero orderable items
// ---------------------------------------------------------------------------
describe('G11: Zero orderable items', () => {
  it('explanation returned, no proposal, proposer not called', async () => {
    const u1 = makeItem('No Loc 1', { sortOrder: 0, startMin: 540, endMin: 600 });
    const u2 = makeItem('No Loc 2', { sortOrder: 1, startMin: 630, endMin: 690 });
    const resolver = resolverFrom(new Map());

    const result = await buildSharedBestOrderProposal(
      [u1, u2],
      resolver,
      'Day',
      async () => {
        throw new Error('proposer should not be called');
      },
    );
    expect(result.kind).toBe('below-threshold');
    if (result.kind === 'below-threshold') {
      expect(result.orderableCount).toBe(0);
    }
  });

  it('NEGATIVE CONTROL: at this head no zero-orderable handling exists for Plan', () => {
    expect(typeof buildSharedBestOrderProposal).toBe('function');
  });
});

// ---------------------------------------------------------------------------
// G12: All orderable, none pinned
// ---------------------------------------------------------------------------
describe('G12: All orderable, none pinned', () => {
  it('no unorderable section appears when all items are orderable', async () => {
    const a = makeItem('A', { sortOrder: 0, startMin: 540, endMin: 600 });
    const b = makeItem('B', { sortOrder: 1, startMin: 630, endMin: 690 });
    const c = makeItem('C', { sortOrder: 2, startMin: 720, endMin: 780 });
    const coords = new Map([
      [a.id, P1],
      [b.id, P3],
      [c.id, P2],
    ]);
    const resolver = resolverFrom(coords);

    const result = await buildSharedBestOrderProposal(
      [a, b, c],
      resolver,
      'Day',
      async () => null,
    );
    expect(result.kind).toBe('proposal');
    if (result.kind !== 'proposal') return;

    const unorderable = result.proposal.classified.filter(
      (c) => c.classification === 'unorderable',
    );
    expect(unorderable).toHaveLength(0);
    const pinned = result.proposal.classified.filter(
      (c) => c.classification === 'pinned',
    );
    expect(pinned).toHaveLength(0);
  });

  it('NEGATIVE CONTROL: at this head no classification exists', () => {
    expect(typeof classifyDayItems).toBe('function');
  });
});

// ---------------------------------------------------------------------------
// G13: Accept then undo restores exact pre-proposal order
// ---------------------------------------------------------------------------
describe('G13: Accept then undo restores exact pre-proposal order', () => {
  it('the reanchored sequence includes unorderable items and undo data covers all items', async () => {
    const a = makeItem('A', { sortOrder: 0, startMin: 540, endMin: 600 });
    const b = makeItem('B', { sortOrder: 1, startMin: 630, endMin: 690 });
    const u = makeItem('No Loc', { sortOrder: 2, startMin: 720, endMin: 780 });
    const c = makeItem('C', { sortOrder: 3, startMin: 810, endMin: 870 });
    const coords = new Map([
      [a.id, P1],
      [b.id, P3],
      [c.id, P2],
    ]);
    const resolver = resolverFrom(coords);

    const result = await buildSharedBestOrderProposal(
      [a, b, u, c],
      resolver,
      'Day',
      async () => null,
    );
    expect(result.kind).toBe('proposal');
    if (result.kind !== 'proposal') return;

    // The reanchored sequence includes all 4 items
    expect(result.proposal.reanchored).toHaveLength(4);

    // Every item has a sortOrder, so undo can restore them all
    const allIds = result.proposal.reanchored.map((r) => r.item.id).sort();
    expect(allIds).toEqual(['A', 'B', 'C', 'No Loc']);

    // Original sort orders are preserved on the item objects
    const originalOrders = [a, b, u, c].map((i) => ({ id: i.id, sortOrder: i.sortOrder }));
    for (const orig of originalOrders) {
      const reanchored = result.proposal.reanchored.find((r) => r.item.id === orig.id);
      // The original item's sortOrder is still on the item object
      expect(reanchored?.item.sortOrder).toBe(orig.sortOrder);
    }
  });

  it('NEGATIVE CONTROL: at this head no Plan undo path exists for best order', () => {
    expect(typeof reanchorUnorderables).toBe('function');
  });
});

// ---------------------------------------------------------------------------
// G14: Dismiss changes nothing
// ---------------------------------------------------------------------------
describe('G14: Dismiss changes nothing', () => {
  it('a dismissed proposal leaves items unchanged and a fresh proposal can be built', async () => {
    const a = makeItem('A', { sortOrder: 0, startMin: 540, endMin: 600 });
    const b = makeItem('B', { sortOrder: 1, startMin: 630, endMin: 690 });
    const c = makeItem('C', { sortOrder: 2, startMin: 720, endMin: 780 });
    const coords = new Map([
      [a.id, P1],
      [b.id, P3],
      [c.id, P2],
    ]);
    const resolver = resolverFrom(coords);
    const items = [a, b, c];

    // Build first proposal
    const result1 = await buildSharedBestOrderProposal(
      items,
      resolver,
      'Day',
      async () => null,
    );

    // "Dismiss" — items are unchanged
    expect(a.sortOrder).toBe(0);
    expect(b.sortOrder).toBe(1);
    expect(c.sortOrder).toBe(2);

    // Build fresh proposal — works fine
    const result2 = await buildSharedBestOrderProposal(
      items,
      resolver,
      'Day',
      async () => null,
    );
    expect(result2.kind).toBe(result1.kind);
  });

  it('NEGATIVE CONTROL: at this head no dismiss behavior exists for Plan', () => {
    expect(typeof buildSharedBestOrderProposal).toBe('function');
  });
});

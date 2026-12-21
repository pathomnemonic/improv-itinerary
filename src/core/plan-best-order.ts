// Plan best order: the shared code path for one tap route
// optimization on both Today and Plan surfaces. Pure computation
// plus the classification and re-anchoring logic the Plan entry
// needs. Nothing here writes, fetches, or reads the clock.
//
// The ONE rule for "pinned" in the proposer path: a booking, or
// an item whose startMin is set and timeFlex is 'fixed'. This
// is isAnchor from best-order.ts by definition. day-map.ts's
// isFixedTimeBlock (kind 'booking' or 'anchor') remains for the
// Fixed badge on Today's day view; the proposer uses isPinned.

import type { Item } from './types';
import type { CoordsResolverForItem, DayStop, LatLng, CostMatrix } from './day-map';
import {
  buildDayStops,
  haversineCostMatrix,
  optimizeDayOrder,
} from './day-map';
import { isAnchor } from './best-order';
import {
  buildRouteOptimizationChangeReview,
  type ChangeReview,
} from './change-review';
import { editChange, type EditRecordChange } from './edit-undo';

// ---------------------------------------------------------------------------
// Pinned rule (ONE rule, used by both surfaces)
// ---------------------------------------------------------------------------

/**
 * Is this item pinned for route optimization?
 * A booking, or an item with a traveler set fixed time
 * (startMin set and timeFlex 'fixed'). This is exactly
 * isAnchor from best-order.ts.
 */
export function isPinned(item: Item): boolean {
  return isAnchor(item);
}

// ---------------------------------------------------------------------------
// Classification
// ---------------------------------------------------------------------------

export type PlanItemClass = 'orderable' | 'pinned' | 'unorderable';

export interface ClassifiedItem {
  item: Item;
  classification: PlanItemClass;
}

/**
 * Classify a day's planned items for the best order feature.
 * Only status 'planned' items participate.
 */
export function classifyDayItems(
  items: readonly Item[],
  resolveCoords: CoordsResolverForItem,
): ClassifiedItem[] {
  return items
    .filter((i) => i.status === 'planned')
    .map((item) => {
      if (isPinned(item)) {
        return { item, classification: 'pinned' as PlanItemClass };
      }
      const coords = resolveCoords(item);
      if (
        coords &&
        Number.isFinite(coords.lat) &&
        Number.isFinite(coords.lng) &&
        Math.abs(coords.lat) <= 90 &&
        Math.abs(coords.lng) <= 180
      ) {
        return { item, classification: 'orderable' as PlanItemClass };
      }
      return { item, classification: 'unorderable' as PlanItemClass };
    });
}

// ---------------------------------------------------------------------------
// One active proposal per day
// ---------------------------------------------------------------------------

/** Active unconsumed Plan proposals, keyed by dayId. */
export const activePlanProposals = new Map<string, object>();

/** Active unconsumed Today proposals, keyed by dayId. */
export const activeTodayProposals = new Map<string, object>();

/**
 * Register a Plan proposal for a day, discarding any unconsumed
 * Today proposal for the same day.
 */
export function registerPlanProposal(dayId: string, proposal: object): void {
  activeTodayProposals.delete(dayId);
  activePlanProposals.set(dayId, proposal);
}

/**
 * Register a Today proposal for a day, discarding any unconsumed
 * Plan proposal for the same day.
 */
export function registerTodayProposal(dayId: string, proposal: object): void {
  activePlanProposals.delete(dayId);
  activeTodayProposals.set(dayId, proposal);
}

/**
 * Consume (remove) a proposal for a day on either surface.
 */
export function consumeProposal(dayId: string): void {
  activePlanProposals.delete(dayId);
  activeTodayProposals.delete(dayId);
}

// ---------------------------------------------------------------------------
// Re-anchoring for unorderable items
// ---------------------------------------------------------------------------

export interface ReanchoredItem {
  item: Item;
  newSortOrder: number;
  /** True when the item was moved to the end because its anchor was gone. */
  movedToEnd: boolean;
}

/**
 * Compute the full new sequence including unorderable items,
 * re-anchored after orderable items in their old relative positions.
 *
 * @param classifiedItems — the day's classified planned items in
 *   their original sort order.
 * @param proposedOrderableOrder — the orderable item ids in the
 *   proposed new order.
 * @param pinnedItems — pinned items (kept in place).
 * @param unorderableItems — unorderable items to re-anchor.
 * @returns the full new sequence as ReanchoredItem[], numbered
 *   with sortOrder starting at 1.
 */
export function reanchorUnorderables(
  classifiedItems: ClassifiedItem[],
  proposedOrderableOrder: string[],
  pinnedItems: ClassifiedItem[],
  unorderableItems: ClassifiedItem[],
): ReanchoredItem[] {
  // For each unorderable item, find the last orderable item that
  // preceded it in the original sequence.
  const originalOrder = classifiedItems.map((ci) => ci.item);
  const orderableSet = new Set(proposedOrderableOrder);

  // Map from unorderable item id to the id of the orderable item
  // it directly followed (or null if none preceded it).
  const anchorMap = new Map<string, string | null>();
  for (let i = 0; i < originalOrder.length; i++) {
    const item = originalOrder[i];
    if (unorderableItems.some((u) => u.item.id === item.id)) {
      let anchorId: string | null = null;
      for (let j = i - 1; j >= 0; j--) {
        if (orderableSet.has(originalOrder[j].id)) {
          anchorId = originalOrder[j].id;
          break;
        }
      }
      anchorMap.set(item.id, anchorId);
    }
  }

  // Build the new sequence: interleave orderable items in proposed
  // order, pinned items at their time-based positions (they keep
  // their slots from the proposer), then insert unorderable items
  // after their anchors.

  // Start with the proposed orderable + pinned sequence from the
  // optimization result. The optimization already placed pinned
  // items correctly. We use the proposedOrderableOrder for
  // orderable items and merge pinned items by their startMin.
  const sequence: { item: Item; movedToEnd: boolean }[] = [];

  // Build a combined sequence of orderable (in proposed order) and
  // pinned (by their original position among all classified items).
  // The proposer's output already respects pinned positions, so we
  // reconstruct by interleaving.
  const pinnedSet = new Set(pinnedItems.map((p) => p.item.id));
  const orderableQueue = [...proposedOrderableOrder];
  let orderableIdx = 0;

  // The optimization changes give us the slot assignments. For
  // Plan, we build the sequence as: walk through the original
  // classified items, replacing orderable items with the proposed
  // order while keeping pinned items in place.
  const originalClassified = classifiedItems.filter(
    (ci) => ci.classification !== 'unorderable',
  );
  for (const ci of originalClassified) {
    if (pinnedSet.has(ci.item.id)) {
      sequence.push({ item: ci.item, movedToEnd: false });
    } else if (ci.classification === 'orderable' && orderableIdx < orderableQueue.length) {
      const nextId = orderableQueue[orderableIdx];
      const nextItem = classifiedItems.find((c) => c.item.id === nextId)?.item;
      if (nextItem) {
        sequence.push({ item: nextItem, movedToEnd: false });
        orderableIdx++;
      }
    }
  }

  // Now insert unorderable items after their anchors.
  const endItems: { item: Item; movedToEnd: boolean }[] = [];
  const insertions = new Map<string, { item: Item; movedToEnd: boolean }[]>();

  for (const ui of unorderableItems) {
    const anchorId = anchorMap.get(ui.item.id);
    if (anchorId !== null && anchorId !== undefined && orderableSet.has(anchorId)) {
      const list = insertions.get(anchorId) ?? [];
      list.push({ item: ui.item, movedToEnd: false });
      insertions.set(anchorId, list);
    } else {
      endItems.push({ item: ui.item, movedToEnd: true });
    }
  }

  const finalSequence: { item: Item; movedToEnd: boolean }[] = [];
  for (const entry of sequence) {
    finalSequence.push(entry);
    const after = insertions.get(entry.item.id);
    if (after) {
      finalSequence.push(...after);
    }
  }
  finalSequence.push(...endItems);

  return finalSequence.map((entry, idx) => ({
    item: entry.item,
    newSortOrder: idx + 1,
    movedToEnd: entry.movedToEnd,
  }));
}

// ---------------------------------------------------------------------------
// Shared proposal builder
// ---------------------------------------------------------------------------

export interface PlanBestOrderProposal {
  /** The change review to render. */
  review: ChangeReview;
  /** The classified items for the sheet. */
  classified: ClassifiedItem[];
  /** The full re-anchored sequence. */
  reanchored: ReanchoredItem[];
  /** Whether the proposer found the order already best. */
  alreadyBest: boolean;
  /** The orderable items in proposed order (item ids). */
  proposedOrderableIds: string[];
  /** The optimization result, for applying. */
  optimization: import('./day-map').RouteOptimization;
  /** The stops the optimization was computed over. */
  stops: DayStop[];
}

export interface BelowThresholdResult {
  kind: 'below-threshold';
  classified: ClassifiedItem[];
  orderableCount: number;
}

export type PlanBestOrderResult =
  | { kind: 'proposal'; proposal: PlanBestOrderProposal }
  | BelowThresholdResult;

/**
 * Build a best order proposal for a day, shared by Today and Plan.
 *
 * @param dayItems — all items on the day (any status; the function
 *   filters to planned).
 * @param resolveCoords — the catalog coordinate resolver.
 * @param dayLabel — the day's label for the review.
 * @param loadTable — async function returning the OSRM duration
 *   matrix, or null for haversine fallback.
 */
export async function buildSharedBestOrderProposal(
  dayItems: readonly Item[],
  resolveCoords: CoordsResolverForItem,
  dayLabel: string,
  loadTable: (stops: readonly DayStop[]) => Promise<number[][] | null>,
): Promise<PlanBestOrderResult> {
  const classified = classifyDayItems(dayItems, resolveCoords);
  const orderable = classified.filter((c) => c.classification === 'orderable');
  const pinned = classified.filter((c) => c.classification === 'pinned');
  const unorderable = classified.filter((c) => c.classification === 'unorderable');

  if (orderable.length < 3) {
    return {
      kind: 'below-threshold',
      classified,
      orderableCount: orderable.length,
    };
  }

  // Build stops from orderable + pinned items that have start times
  // and coordinates, exactly as Today does via buildDayStops.
  const orderableAndPinned = [...orderable, ...pinned]
    .map((c) => c.item)
    .sort(
      (a, b) =>
        (a.startMin ?? Number.MAX_SAFE_INTEGER) - (b.startMin ?? Number.MAX_SAFE_INTEGER) ||
        a.sortOrder - b.sortOrder,
    );

  const stops = buildDayStops(orderableAndPinned, resolveCoords);

  if (stops.filter((s) => !s.fixed).length < 2) {
    return {
      kind: 'below-threshold',
      classified,
      orderableCount: orderable.length,
    };
  }

  const table = await loadTable(stops);
  const costMatrix: CostMatrix = table
    ? (a, b) => table[a][b]
    : haversineCostMatrix(stops);
  const costsAreDurations = table !== null;

  const optimization = optimizeDayOrder(stops, costMatrix, costsAreDurations);

  if (!optimization) {
    // Already best order.
    const review = buildRouteOptimizationChangeReview({
      dayLabel,
      stops,
      optimization: {
        order: stops.map((_, i) => i),
        changes: [],
        beforeCost: 0,
        afterCost: 0,
        costsAreDurations,
      },
    });
    return {
      kind: 'proposal',
      proposal: {
        review,
        classified,
        reanchored: reanchorUnorderables(
          classified,
          orderable.map((o) => o.item.id),
          pinned,
          unorderable,
        ),
        alreadyBest: true,
        proposedOrderableIds: orderable.map((o) => o.item.id),
        optimization: {
          order: stops.map((_, i) => i),
          changes: [],
          beforeCost: 0,
          afterCost: 0,
          costsAreDurations,
        },
        stops,
      },
    };
  }

  const review = buildRouteOptimizationChangeReview({
    dayLabel,
    stops,
    optimization,
  });

  // The proposed orderable order: read from the optimization's
  // order, filtering to non-fixed stops.
  const proposedOrderableIds = optimization.order
    .filter((idx) => !stops[idx].fixed)
    .map((idx) => stops[idx].item.id);

  const reanchored = reanchorUnorderables(
    classified,
    proposedOrderableIds,
    pinned,
    unorderable,
  );

  return {
    kind: 'proposal',
    proposal: {
      review,
      classified,
      reanchored,
      alreadyBest: false,
      proposedOrderableIds,
      optimization,
      stops,
    },
  };
}

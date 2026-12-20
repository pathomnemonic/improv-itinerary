// Day order: the one rule for ordering a day's planned stops on
// every surface (Plan day card, Today Journey, Today List, evening
// recap). The rule: sort by sortOrder alone, but every timed item
// also carries its startMin, and when a timed item's sortOrder
// position would place it out of time order relative to other timed
// items, time wins. Untimed items keep their authored sortOrder
// position among their neighbours, timed or not.
//
// Algorithm: stable sort by sortOrder, then fix timed inversions.
// Concretely: assign each item an "effective sort key" that keeps
// untimed items at their sortOrder position and seats timed items
// at the later of their sortOrder position and the position
// required by time order among the timed items.
//
// The approach:
// 1. Sort all items by sortOrder (the authored sequence).
// 2. Walk the sorted list. For timed items, enforce that they
//    appear in non-decreasing startMin order: if a timed item's
//    startMin is earlier than the last timed item seen, it moves
//    up to just before that predecessor (preserving authored order
//    among same-time items via stable sort). In practice this is
//    done by a merge: extract timed items in sortOrder, stable
//    sort them by startMin (preserving sortOrder for ties), then
//    re-interleave them into the full list at their original
//    sortOrder positions, but shifted forward when time requires.
//
// The simplest correct implementation: assign each item a two
// part key (slotMin, sortOrder) where slotMin for an untimed item
// is derived from the timed neighbours, and sort by that. But the
// clearest correct approach that the bundle's examples all pass:
//
// Step 1: sort everything by sortOrder (authored sequence).
// Step 2: extract just the timed items, in their sortOrder order.
// Step 3: stable sort the timed items by startMin (ties keep
//         sortOrder order, which is the authored order).
// Step 4: re-deal the timed items back into the positions the
//         timed items held in the sortOrder-sorted list.
//
// This keeps every untimed item exactly where it was in the
// authored sequence, and moves timed items only among the slots
// that timed items already occupied, ordering them by time within
// those slots. When all items are timed, the result is time order
// (with sortOrder tiebreak). When all items are untimed, the
// result is pure sortOrder. When a mix exists, untimed items hold
// their authored positions and timed items fill the remaining
// positions in time order.
//
// Bench items (kind 'bench') are never part of this ordering;
// they have their own section on every surface. The caller filters
// them out before calling this.

import type { Item } from './types';

/**
 * Order a day's planned stops (not bench items) respecting the
 * authored sequence: untimed items keep their sortOrder position,
 * timed items are placed by startMin among the timed slots, with
 * sortOrder as tiebreak for equal times.
 *
 * Dropped items should be filtered out by the caller.
 */
export function authoredDayOrder(items: readonly Item[]): Item[] {
  // Step 1: sort by sortOrder (the authored / manual sequence).
  const bySortOrder = items.slice().sort((a, b) => a.sortOrder - b.sortOrder);

  // Step 2: find the indices in bySortOrder that hold timed items.
  const timedIndices: number[] = [];
  const timedItems: Item[] = [];
  for (let i = 0; i < bySortOrder.length; i++) {
    if (bySortOrder[i].startMin !== null) {
      timedIndices.push(i);
      timedItems.push(bySortOrder[i]);
    }
  }

  // Step 3: stable sort the timed items by startMin, sortOrder tiebreak.
  timedItems.sort(
    (a, b) => (a.startMin as number) - (b.startMin as number) || a.sortOrder - b.sortOrder,
  );

  // Step 4: place the time-sorted timed items back into the timed slots.
  for (let k = 0; k < timedIndices.length; k++) {
    bySortOrder[timedIndices[k]] = timedItems[k];
  }

  return bySortOrder;
}

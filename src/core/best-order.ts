// Best order: one-tap route optimization of a day's stops.
//
// Given the day's items and the routed travel-time matrix the day route
// machinery already computes, find the order of movable stops that
// minimises total routed travel time. Movable means: not a booking,
// not locked, not fixed by an explicit traveler-set start time.
//
// A stop with a traveler-set start time keeps its place in the sequence
// and acts as an anchor; the optimisation works in segments between
// anchors. Bookings never move.
//
// Pure: no DOM, no repo, no network.

import type { Item } from './types';

export interface BestOrderProposal {
  /** The reordered item ids, in the proposed sequence. */
  order: string[];
  /** Minutes saved: old total minus new total from the same matrix. */
  savedMinutes: number;
  /** One-line reason. */
  reason: string;
  /** True when the current order is already best or saving < 2 min. */
  alreadyBest: boolean;
  /** The old total travel minutes (from the matrix). */
  oldTotalMinutes: number;
  /** The new total travel minutes (from the matrix). */
  newTotalMinutes: number;
}

/**
 * Is this item movable for route optimisation?
 * Not a booking, not locked (timeFlex 'fixed'), and no traveler-set start time.
 * A traveler-set start time means: startMin is set AND either timeFlex is 'fixed'
 * or the item is a booking. We treat any item with a non-null startMin and
 * timeFlex 'fixed' as anchored. Bookings are always anchored.
 */
export function isMovable(item: Item): boolean {
  if (item.kind === 'booking') return false;
  if (item.status === 'dropped') return false;
  // A fixed-time anchor: the traveler set this time.
  if (item.startMin !== null && (item.timeFlex === 'fixed')) return false;
  return true;
}

/**
 * Is this item an anchor for optimisation? It keeps its position.
 */
export function isAnchor(item: Item): boolean {
  if (item.kind === 'booking') return true;
  if (item.status === 'dropped') return false;
  if (item.startMin !== null && item.timeFlex === 'fixed') return true;
  return false;
}

/**
 * Compute total travel time for a sequence of stop indices using the matrix.
 * matrix[i][j] is seconds from stop i to stop j.
 */
function totalTravelSec(order: number[], matrix: number[][]): number {
  let total = 0;
  for (let k = 0; k < order.length - 1; k++) {
    total += matrix[order[k]][order[k + 1]];
  }
  return total;
}

/**
 * Brute-force best permutation of a small segment (up to ~8 movable
 * stops between anchors is realistic for a day). For safety, if the
 * segment exceeds 8, use nearest-neighbour greedy instead.
 */
function bestPermutation(
  indices: number[],
  matrix: number[][],
  prefix: number | null,
  suffix: number | null,
): number[] {
  if (indices.length <= 1) return indices;

  const withEnds = (perm: number[]): number[] => {
    const full: number[] = [];
    if (prefix !== null) full.push(prefix);
    full.push(...perm);
    if (suffix !== null) full.push(suffix);
    return full;
  };

  if (indices.length > 8) {
    // Nearest-neighbour greedy
    const remaining = new Set(indices);
    const result: number[] = [];
    let current = prefix;
    while (remaining.size > 0) {
      let best: number | null = null;
      let bestCost = Infinity;
      for (const idx of remaining) {
        const cost = current !== null ? matrix[current][idx] : 0;
        if (cost < bestCost) {
          bestCost = cost;
          best = idx;
        }
      }
      if (best === null) break;
      result.push(best);
      remaining.delete(best);
      current = best;
    }
    return result;
  }

  // Enumerate all permutations
  const perms: number[][] = [];
  const permute = (arr: number[], start: number): void => {
    if (start === arr.length) {
      perms.push(arr.slice());
      return;
    }
    for (let i = start; i < arr.length; i++) {
      [arr[start], arr[i]] = [arr[i], arr[start]];
      permute(arr, start + 1);
      [arr[start], arr[i]] = [arr[i], arr[start]];
    }
  };
  permute(indices.slice(), 0);

  let bestPerm = indices;
  let bestCost = totalTravelSec(withEnds(indices), matrix);
  for (const perm of perms) {
    const cost = totalTravelSec(withEnds(perm), matrix);
    if (cost < bestCost) {
      bestCost = cost;
      bestPerm = perm;
    }
  }
  return bestPerm;
}

/**
 * Propose the best order for a day's planned items.
 *
 * @param dayItems — the day's planned items in their current sort order,
 *   filtered to status 'planned' and the day's own items only.
 * @param matrix — the routed travel-time matrix in seconds, where
 *   matrix[i][j] is the travel time from dayItems[i] to dayItems[j].
 *   Must be dayItems.length x dayItems.length.
 */
export function proposeBestOrder(
  dayItems: readonly Item[],
  matrix: number[][],
): BestOrderProposal {
  const n = dayItems.length;
  if (n < 2) {
    return {
      order: dayItems.map((i) => i.id),
      savedMinutes: 0,
      reason: 'Already in a good order.',
      alreadyBest: true,
      oldTotalMinutes: 0,
      newTotalMinutes: 0,
    };
  }

  // Identify anchored positions (bookings + fixed-time anchors).
  // Movable items can be reordered within segments between anchors.
  const isAnchored: boolean[] = dayItems.map((item) => isAnchor(item));

  // Build segments of movable indices between anchors.
  // The sequence is: [anchor?] [movable*] [anchor?] [movable*] ...
  // We optimise each movable segment independently, with the
  // surrounding anchors as the prefix/suffix for travel cost.

  const currentOrder = dayItems.map((_, idx) => idx);
  const oldTotal = totalTravelSec(currentOrder, matrix);

  // Build the new order
  const newOrder: number[] = [];
  let segmentStart = 0;

  while (segmentStart < n) {
    if (isAnchored[segmentStart]) {
      newOrder.push(segmentStart);
      segmentStart++;
      continue;
    }
    // Collect the movable segment
    let segmentEnd = segmentStart;
    while (segmentEnd < n && !isAnchored[segmentEnd]) {
      segmentEnd++;
    }
    const movableIndices = [];
    for (let i = segmentStart; i < segmentEnd; i++) {
      movableIndices.push(i);
    }
    // The anchor before this segment (or null)
    const prefix = newOrder.length > 0 ? newOrder[newOrder.length - 1] : null;
    // The anchor after this segment (or null)
    const suffix = segmentEnd < n ? segmentEnd : null;

    const best = bestPermutation(movableIndices, matrix, prefix, suffix);
    newOrder.push(...best);
    segmentStart = segmentEnd;
  }

  const newTotal = totalTravelSec(newOrder, matrix);
  const savedSec = oldTotal - newTotal;
  const savedMin = Math.round(savedSec / 60);
  const oldMin = Math.round(oldTotal / 60);
  const newMin = Math.round(newTotal / 60);

  const alreadyBest = savedMin < 2;

  return {
    order: newOrder.map((idx) => dayItems[idx].id),
    savedMinutes: Math.max(0, savedMin),
    reason: alreadyBest
      ? 'Already in a good order.'
      : 'Saves about ' + savedMin + ' minutes of travel by reordering stops.',
    alreadyBest,
    oldTotalMinutes: oldMin,
    newTotalMinutes: newMin,
  };
}

/**
 * Count the movable stops on a day. The "Best order" action does not
 * appear when this is fewer than 3.
 */
export function movableCount(dayItems: readonly Item[]): number {
  return dayItems.filter((i) => i.status === 'planned' && isMovable(i)).length;
}

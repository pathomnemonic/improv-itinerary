// The traveler's cut order: the ranked list that decides what a reflow
// gives up first on a day (UI-SPEC.md, "Plan B and cut order": "The
// drop order when something must go is the traveler's cut order, never
// an arbitrary choice").
//
// The order lives on the Day record as a list of item ids, first entry
// dropped first. Only planned bench items are droppable; that is the
// reflow's existing rule and this module does not widen it. When the
// day carries no explicit order, or the order names only some of the
// day's bench, the rest follow in plain bench order (sortOrder, the
// order the bench list itself shows), so behavior without a cut order
// is exactly the behavior the app had before the cut order existed.
//
// Purity: inputs are never mutated.

import type { Day, Item } from './types';

/** Droppable on a day: a planned bench item belonging to the day. */
export function isDroppable(item: Item, dayId: string): boolean {
  return item.dayId === dayId && item.kind === 'bench' && item.status === 'planned';
}

function benchOrder(items: Item[]): Item[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort(
      (a, b) =>
        a.item.sortOrder - b.item.sortOrder || a.index - b.index,
    )
    .map(({ item }) => item);
}

/**
 * The day's droppable items in the order a reflow drops them: the
 * explicit cut order first (ids that are stale, duplicated, or not
 * droppable are skipped), then every remaining droppable item in bench
 * order. With no explicit order this is exactly bench order.
 */
export function effectiveCutOrder(day: Day, items: Item[]): Item[] {
  const droppable = benchOrder(items.filter((i) => isDroppable(i, day.id)));
  const byId = new Map(droppable.map((i) => [i.id, i] as const));
  const ordered: Item[] = [];
  const seen = new Set<string>();
  for (const id of day.cutOrder ?? []) {
    const item = byId.get(id);
    if (item && !seen.has(id)) {
      ordered.push(item);
      seen.add(id);
    }
  }
  for (const item of droppable) {
    if (!seen.has(item.id)) ordered.push(item);
  }
  return ordered;
}

export interface CutOrderEntry {
  itemId: string;
  title: string;
  /** True when the traveler ranked this item explicitly; false when it
   *  sits in the tail by plain bench order. */
  explicit: boolean;
}

/** The cut order as a viewable numbered list for the day view. */
export function cutOrderEntries(day: Day, items: Item[]): CutOrderEntry[] {
  const explicit = new Set(day.cutOrder ?? []);
  return effectiveCutOrder(day, items).map((item) => ({
    itemId: item.id,
    title: item.title,
    explicit: explicit.has(item.id),
  }));
}

/**
 * A copy of the day with the two neighbouring entries in its effective
 * cut order swapped, the order materialized in full. Materializing on
 * the first edit is deliberate: the stored list then names every
 * droppable item, so later bench additions land in the bench order
 * tail instead of silently jumping the queue. Moving the first entry
 * earlier or the last entry later returns the day unchanged.
 */
export function moveInCutOrder(day: Day, items: Item[], itemId: string, delta: -1 | 1): Day {
  const ids = effectiveCutOrder(day, items).map((i) => i.id);
  const at = ids.indexOf(itemId);
  const to = at + delta;
  if (at < 0 || to < 0 || to >= ids.length) return day;
  const next = ids.slice();
  const [moved] = next.splice(at, 1);
  next.splice(to, 0, moved);
  return { ...day, cutOrder: next };
}

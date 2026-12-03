// Shared event heuristics for the recap and the trip wrapped.
//
// ItemEventType has no swap or branch selection kind. The only kinds are
// created, moved, promoted, demoted, dropped, done, and restored, and
// Branch records keep only the current selectedOptionId, with no history.
// A "swap" is therefore derived from the closest existing kind: a 'moved'
// event on an item that belongs to a decision branch (branchId and
// branchOptionId both set). This is a documented heuristic, not a true
// record of selection changes. If a dedicated event kind is added later,
// replace isSwapEvent only.
//
// Recap and wrapped MUST agree on these counts: the evening recap and the
// end of trip wrapped tell the same story about the same day. Both count
// through this module, with the same two rules:
//   - an event id counts once, however many times it appears in the log;
//   - an event whose item no longer exists counts for nothing, because
//     its branch membership can no longer be verified.

import type { Item, ItemEvent } from './types';

export function isBranchMember(item: Item): boolean {
  return item.branchId !== null && item.branchOptionId !== null;
}

export function isSwapEvent(event: ItemEvent, item: Item | undefined): boolean {
  return event.type === 'moved' && item !== undefined && isBranchMember(item);
}

export function isBenchPromotionEvent(event: ItemEvent, item: Item | undefined): boolean {
  return event.type === 'promoted' && item !== undefined;
}

function countEvents(
  events: readonly ItemEvent[],
  itemById: ReadonlyMap<string, Item>,
  match: (event: ItemEvent, item: Item | undefined) => boolean,
): number {
  const seen = new Set<string>();
  let count = 0;
  for (const event of events) {
    if (seen.has(event.id)) continue;
    seen.add(event.id);
    if (match(event, itemById.get(event.itemId))) count += 1;
  }
  return count;
}

export function countSwaps(
  events: readonly ItemEvent[],
  itemById: ReadonlyMap<string, Item>,
): number {
  return countEvents(events, itemById, isSwapEvent);
}

export function countBenchPromotions(
  events: readonly ItemEvent[],
  itemById: ReadonlyMap<string, Item>,
): number {
  return countEvents(events, itemById, isBenchPromotionEvent);
}

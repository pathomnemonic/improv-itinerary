// Chores that were imported as day entries ("Final pack to the cabin limit")
// belong on the checklist. This finds them among stored items so an existing
// trip can be tidied with one tap. Conservative: untimed, unbooked, not in a
// choice, no price, no place, and a chore verb first. The place check reads
// the "Where: " marker that the import path writes into notes when a plan
// item carries a place, aligning this test with the parser's own looksLikeTask
// which exempts placed items.

import type { Check, Item } from './types';

const TASK_START =
  /^\s*(final(?:ly)?\s+|last[ -]minute\s+)?(pack|buy|file|download|print|weigh|charge|renew|install|back ?up|submit|register|order|documents?\s+sweep|set ?up|sort out|top up|refill)\b/i;

/**
 * True when a stored item looks like a chore (a prep task, not a stop).
 * An item whose notes begin with "Where: " carries a place from the
 * import, so it is a stop the traveler plans to visit, not a chore.
 */
export function itemIsChore(item: Item): boolean {
  return (
    item.kind === 'anchor' &&
    item.status === 'planned' &&
    item.booking === null &&
    item.branchId === null &&
    item.startMin === null &&
    item.endMin === null &&
    (item.daypart ?? null) === null &&
    item.costAmount === null &&
    !item.notes.startsWith('Where: ') &&
    TASK_START.test(item.title)
  );
}

export function choresIn(items: readonly Item[]): Item[] {
  return items.filter(itemIsChore);
}

/**
 * The check a chore item becomes: same title and notes, due on its day, no
 * loss of the item's own text. Used by the manual Move to Checklist tap and
 * by import, so a prep line in an imported itinerary lands in Checks at once.
 */
export function checkFromChore(
  item: Item,
  day: { id: string; date: string },
  ids: { id: string; createdBy: string; atISO: string },
): Check {
  return {
    id: ids.id,
    tripId: item.tripId,
    dayId: day.id,
    itemId: null,
    title: item.title,
    ...(item.notes ? { notes: item.notes } : {}),
    deadline: day.date,
    done: false,
    createdBy: ids.createdBy,
    createdAtISO: ids.atISO,
  };
}

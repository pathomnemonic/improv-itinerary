// Chores that were imported as day entries ("Final pack to the cabin limit")
// belong on the checklist. This finds them among stored items so an existing
// trip can be tidied with one tap. Conservative: untimed, unbooked, not in a
// choice, no price, and a chore verb first.

import type { Item } from './types';

const TASK_START =
  /^\s*(final(?:ly)?\s+|last[ -]minute\s+)?(pack|buy|file|download|print|weigh|charge|renew|install|back ?up|submit|register|order|documents?\s+sweep|set ?up|sort out|top up|refill)\b/i;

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
    TASK_START.test(item.title)
  );
}

export function choresIn(items: readonly Item[]): Item[] {
  return items.filter(itemIsChore);
}

// Which quick actions a stop's long-press peek offers, most likely first,
// never more than three. The peek only ever clicks buttons the stop's row
// already has; this decides which of them and in what order.
import type { Item } from './types';

export type PeekAction = 'item-edit' | 'item-promote' | 'item-demote' | 'item-drop';

export function peekActionsFor(item: Pick<Item, 'kind' | 'status'>, has: ReadonlySet<string>): PeekAction[] {
  if (item.status !== 'planned') return [];
  const order: PeekAction[] =
    item.kind === 'bench'
      ? ['item-promote', 'item-edit', 'item-drop']
      : item.kind === 'booking'
        ? ['item-edit'] // a booking is fixed: only ever opened, never moved or demoted from here
        : ['item-edit', 'item-demote', 'item-drop'];
  return order.filter((a) => has.has(a)).slice(0, 3);
}

// Transition items: plan items and checks are two views of "something to do". A to-do that has a
// day can be a plan entry, and a plan entry that is really a task can live on the checklist. The
// conversion is lossless in both directions: the check keeps the item's own fields, so putting it
// back restores the same item. Bookings and choice members never convert: bookings never move and a
// choice member belongs to its branch.

import type { Check, Day, Item } from './types';

export function itemCanBecomeCheck(item: Item): boolean {
  return item.booking === null && item.branchId === null && item.status !== 'dropped';
}

export function itemToCheck(
  item: Item,
  day: Pick<Day, 'id' | 'date'>,
  ids: { id: string; createdBy: string; atISO: string },
): Check | null {
  if (!itemCanBecomeCheck(item)) return null;
  const { tripId: _t, dayId: _d, ...snapshot } = item;
  void _t;
  void _d;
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
    itemSnapshot: snapshot,
  };
}

/** The plan item a check becomes on a day: its saved original when it has one, otherwise a plain untimed entry. */
export function checkToItem(
  check: Check,
  day: Pick<Day, 'id'>,
  ids: { id: string; createdBy: string; atISO: string },
): Item {
  if (check.itemSnapshot) {
    const { forCheckId: _f, ...rest } = check.itemSnapshot;
    void _f;
    return { ...rest, tripId: check.tripId, dayId: day.id, title: check.title, notes: check.notes ?? rest.notes };
  }
  return {
    id: ids.id,
    tripId: check.tripId,
    dayId: day.id,
    kind: 'anchor',
    title: check.title,
    notes: check.notes ?? '',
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
    createdBy: ids.createdBy,
    visibility: 'private',
    createdAtISO: ids.atISO,
  };
}

/** Reserve time to do a check: a plan item on the day that points back, and the check that points at it. */
export function reserveTimeForCheck(
  check: Check,
  day: Pick<Day, 'id'>,
  slot: { startMin: number; durationMin: number },
  ids: { id: string; createdBy: string; atISO: string },
): { check: Check; item: Item } {
  const item: Item = {
    ...checkToItem({ ...check, itemSnapshot: undefined }, day, ids),
    title: 'Do: ' + check.title,
    startMin: slot.startMin,
    endMin: slot.startMin + slot.durationMin,
    durationMin: slot.durationMin,
    forCheckId: check.id,
  };
  return { check: { ...check, reservedItemId: item.id }, item };
}

/** The first free window of this length between 09:00 and 21:00 among a day's timed stops; 17:00 when the day is full. */
export function firstFreeSlot(items: readonly Pick<Item, 'startMin' | 'endMin' | 'status'>[], durationMin: number): { startMin: number; durationMin: number } {
  const busy = items
    .filter((i) => i.status !== 'dropped' && i.startMin !== null)
    .map((i) => ({ s: i.startMin as number, e: i.endMin ?? (i.startMin as number) + 30 }))
    .sort((a, b) => a.s - b.s);
  let at = 9 * 60;
  for (const b of busy) {
    if (b.s - at >= durationMin) break;
    if (b.e > at) at = b.e;
  }
  return at + durationMin <= 21 * 60 ? { startMin: at, durationMin } : { startMin: 17 * 60, durationMin };
}

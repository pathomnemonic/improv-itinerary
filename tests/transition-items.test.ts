import { describe, expect, it } from 'vitest';
import { checkToItem, itemCanBecomeCheck, itemToCheck, reserveTimeForCheck } from '../src/core/transition-items';
import type { Item } from '../src/core/types';

const item: Item = {
  id: 'i1', tripId: 't', dayId: 'd1', kind: 'anchor', title: 'Buy the tram card', notes: 'At the kiosk', startMin: 600, endMin: 620, durationMin: 20,
  leaveByBufferMin: 5, conditions: null, booking: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: 3,
  costAmount: 12, costCurrency: 'EUR', createdBy: 'u', visibility: 'shared', createdAtISO: '2027-01-01T00:00:00Z',
};
const day = { id: 'd1', date: '2027-06-11' };
const ids = { id: 'new1', createdBy: 'u', atISO: '2027-02-01T00:00:00Z' };

describe('transition items', () => {
  it('turns a plan item into a check and back without losing a field', () => {
    const check = itemToCheck(item, day, { ...ids, id: 'c1' })!;
    expect(check).toMatchObject({ title: 'Buy the tram card', deadline: '2027-06-11', dayId: 'd1' });
    const back = checkToItem(check, { id: 'd1' }, ids);
    expect(back).toEqual(item);
  });
  it('restores onto another day when the check was moved', () => {
    const check = itemToCheck(item, day, { ...ids, id: 'c1' })!;
    expect(checkToItem(check, { id: 'd2' }, ids).dayId).toBe('d2');
  });
  it('keeps an edit made to the check title and notes', () => {
    const check = { ...itemToCheck(item, day, { ...ids, id: 'c1' })!, title: 'Buy two tram cards', notes: 'Two' };
    const back = checkToItem(check, { id: 'd1' }, ids);
    expect(back.title).toBe('Buy two tram cards');
    expect(back.notes).toBe('Two');
    expect(back.costAmount).toBe(12);
  });
  it('makes a plain untimed entry from a check that never was an item', () => {
    const check = { ...itemToCheck(item, day, { ...ids, id: 'c1' })!, itemSnapshot: undefined };
    const out = checkToItem(check, { id: 'd1' }, ids);
    expect(out).toMatchObject({ id: 'new1', kind: 'anchor', startMin: null, booking: null });
  });
  it('never converts a booking or a choice member', () => {
    expect(itemCanBecomeCheck({ ...item, booking: { reference: 'X' } as never })).toBe(false);
    expect(itemCanBecomeCheck({ ...item, branchId: 'b1' })).toBe(false);
    expect(itemToCheck({ ...item, branchId: 'b1' }, day, ids)).toBeNull();
  });
  it('reserving time links both sides', () => {
    const check = { ...itemToCheck(item, day, { ...ids, id: 'c1' })!, itemSnapshot: undefined };
    const r = reserveTimeForCheck(check, { id: 'd1' }, { startMin: 900, durationMin: 30 }, ids);
    expect(r.check.reservedItemId).toBe(r.item.id);
    expect(r.item.forCheckId).toBe('c1');
    expect(r.item).toMatchObject({ startMin: 900, endMin: 930, title: 'Do: Buy the tram card' });
  });
});

import { firstFreeSlot } from '../src/core/transition-items';
describe('firstFreeSlot', () => {
  it('takes the morning of an empty day', () => {
    expect(firstFreeSlot([], 60)).toEqual({ startMin: 540, durationMin: 60 });
  });
  it('skips past a busy block and fits a gap', () => {
    const busy = [{ startMin: 540, endMin: 700, status: 'planned' as const }, { startMin: 800, endMin: 900, status: 'planned' as const }];
    expect(firstFreeSlot(busy, 60).startMin).toBe(700);
    expect(firstFreeSlot(busy, 120).startMin).toBe(900);
  });
  it('ignores dropped stops and falls back to 17:00 on a full day', () => {
    expect(firstFreeSlot([{ startMin: 540, endMin: 600, status: 'dropped' as const }], 60).startMin).toBe(540);
    expect(firstFreeSlot([{ startMin: 540, endMin: 1300, status: 'planned' as const }], 60).startMin).toBe(1020);
  });
});

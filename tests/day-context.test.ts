import { describe, expect, it } from 'vitest';
import { checksDueOn, dueTodayLabel } from '../src/core/day-context';
import { stayCheckOutsForDay, stayNightLabel, stayPresenceForDay } from '../src/core/stay-days';
import type { Check, Day, Item } from '../src/core/types';

const day = (id: string, date: string) => ({ id, tripId: 't', date } as unknown as Day);
const check = (o: Partial<Check>) =>
  ({ id: 'c' + Math.random(), tripId: 't', dayId: null, itemId: null, title: 'x', deadline: '2027-03-12', done: false, createdBy: 'u', createdAtISO: '', ...o } as Check);
const stay = (o: Partial<Item['booking']> = {}) =>
  ({ id: 'h', tripId: 't', dayId: 'd1', kind: 'booking', status: 'planned', title: 'Casa Sample', startMin: 900,
     booking: { subtype: 'hotel', checkInDate: '2027-03-10', checkOutDate: '2027-03-13', ...o } } as unknown as Item);

describe('day context', () => {
  const days = [day('d1', '2027-03-10'), day('d2', '2027-03-11'), day('d3', '2027-03-12'), day('d4', '2027-03-13')];
  it('numbers the nights of a stay', () => {
    const labels = days.map((d) => stayPresenceForDay(d, days, [stay()]).map(stayNightLabel)[0]);
    expect(labels).toEqual(['Night 1 of 3', 'Night 2 of 3', 'Night 3 of 3', undefined]);
  });
  it('finds the check out morning', () => {
    expect(stayCheckOutsForDay(days[3], [stay()]).map((o) => o.propertyName)).toEqual(['Casa Sample']);
    expect(stayCheckOutsForDay(days[2], [stay()])).toEqual([]);
  });
  it('lists open checks due on the day, timed first', () => {
    const due = checksDueOn(days[2], [
      check({ title: 'B untimed' }),
      check({ title: 'A timed', deadlineTimeMin: 600 }),
      check({ title: 'done', done: true }),
      check({ title: 'other day', deadline: '2027-03-11' }),
    ]);
    expect(due.map((d) => d.check.title)).toEqual(['A timed', 'B untimed']);
    expect(dueTodayLabel(due)).toBe('2 things due');
  });
});

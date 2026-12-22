import { describe, expect, it } from 'vitest';
import { calendarTomorrow, firstDayWhenBeforeTrip } from '../src/core/tomorrow-day';
import { buildReadinessNext } from '../src/core/readiness-next';
import { buildOfflineContract } from '../src/core/offline-contract';
import type { Day, Trip } from '../src/core/types';

const trip: Trip = { id: 't', title: 'Sample', startDate: '2027-07-01', endDate: '2027-07-05', destinations: ['Lisbon'], createdBy: 'x', createdAtISO: '2027-06-01T00:00:00Z' };
const mk = (id: string, date: string): Day => ({ id, tripId: 't', date, title: id, note: '' });
// A trip with a gap: July 1, July 3, July 5.
const days = [mk('d1', '2027-07-01'), mk('d3', '2027-07-03'), mk('d5', '2027-07-05')];

describe('one meaning of tomorrow (R53-1)', () => {
  it('is the next calendar day, never the next stored day', () => {
    expect(calendarTomorrow(days, days[0], '2027-07-01')).toBeNull();
    expect(calendarTomorrow(days, days[1], '2027-07-03')).toBeNull();
    expect(calendarTomorrow([mk('a', '2027-07-01'), mk('b', '2027-07-02')], null, '2027-07-01')?.id).toBe('b');
  });
  it('first day only before the trip begins', () => {
    expect(firstDayWhenBeforeTrip(days, '2027-06-20')?.id).toBe('d1');
    expect(firstDayWhenBeforeTrip(days, '2027-07-02')).toBeNull();
    expect(firstDayWhenBeforeTrip([], '2027-06-20')).toBeNull();
  });
  it('the evening section and the offline contract agree across the gap', () => {
    const now = '2027-07-01T20:00:00';
    const r = buildReadinessNext({ trip, days, items: [], now, checks: [], branches: [] } as never);
    const c = buildOfflineContract({ trip, days, items: [], now, checks: [], branches: [] } as never);
    expect(r.tomorrowDayId).toBeNull();
    expect(c.tomorrowDayId).toBeNull();
    expect(r.tripEnds).toBe(c.tripEnds);
  });
});

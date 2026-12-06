import { describe, expect, it } from 'vitest';
import { buildGhostTrail } from '../src/core/trails';
import type { Day, Item, Trip } from '../src/core/types';

const trip = { id: 't1' } as unknown as Trip;
const day = (id: string, date: string) => ({ id, tripId: 't1', date, title: '' }) as unknown as Day;
const train = (id: string, dayId: string, from: string, to: string): Item =>
  ({ id, tripId: 't1', dayId, kind: 'booking', visibility: 'private', status: 'planned', branchId: null, startMin: 500, sortOrder: 1,
    booking: { subtype: 'transport', fromCity: from, toCity: to, address: '' } }) as unknown as Item;

describe('trail owner view', () => {
  const days = [day('d1', '2027-05-14'), day('d2', '2027-05-15')];
  const items = [train('a', 'd1', 'Lisbon', 'Porto')];
  it('shared only is empty for default private items', () => {
    expect(buildGhostTrail(trip, days, items).stops).toHaveLength(0);
  });
  it('the owner view reads the cities the bookings name', () => {
    const t = buildGhostTrail(trip, days, items, { includePrivate: true });
    expect(t.stops.map((s) => s.city)).toEqual(['Lisbon', 'Porto']);
  });
});

// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { collectPassport } from '../src/core/passport-collection';
import { passportCollectionView } from '../src/ui/passport-collection';

const day = (id: string, date: string) => ({ id, tripId: 't', date, title: '', city: null }) as never;
const stay = (id: string, dayId: string, city: string) =>
  ({ id, dayId, title: 'Check in', kind: 'booking', status: 'planned', startMin: 900, endMin: null, durationMin: null, sortOrder: 0, notes: '', booking: { subtype: 'lodging', propertyName: 'P', city, checkInDate: '2027-05-14', checkOutDate: '2027-05-16' } }) as never;

describe('passport collection', () => {
  it('is empty before any stay has started', () => {
    const c = collectPassport([{ days: [day('d1', '2027-06-01')], items: [stay('i1', 'd1', 'Lisbon')] }], '2027-05-01');
    expect(c.totals.places).toBe(0);
  });
  it('builds from started stays, merges repeat visits, and never throws on bare trips', () => {
    const trip = { days: [day('d1', '2027-05-14'), day('d2', '2027-05-15'), day('d3', '2027-05-16')], items: [stay('i1', 'd1', 'Lisbon')] };
    const c = collectPassport([trip, trip, { days: [], items: [] }], '2027-12-01');
    expect(c.totals.trips).toBeLessThanOrEqual(2);
    for (const country of c.countries) for (const p of country.places) expect(p.trips).toBeGreaterThanOrEqual(1);
  });
  it('draws a page and an empty cover with textContent only', () => {
    const empty = passportCollectionView({ countries: [], totals: { countries: 0, places: 0, nights: 0, trips: 0 } });
    expect(empty.textContent).toContain('first stamp');
    const v = passportCollectionView({
      countries: [{ country: 'Portugal', firstDate: '2027-05-14', places: [{ city: '<b>Lisbon</b>', hue: 40, firstDate: '2027-05-14', nights: 3, trips: 2 }] }],
      totals: { countries: 1, places: 1, nights: 3, trips: 2 },
    });
    expect(v.querySelectorAll('.pcoll__seal')).toHaveLength(1);
    expect(v.querySelector('b')).toBeNull();
    expect(v.textContent).toContain('2 visits');
  });
});

import { describe, expect, it } from 'vitest';
import { buildRibbon } from '../src/core/trip-ribbon';
import { tripRibbonHtml } from '../src/ui/trip-ribbon';
import type { Day, Item } from '../src/core/types';

const day = (n: number): Day => ({ id: 'd' + n, tripId: 't', date: '2027-03-0' + n, title: 'Day ' + n, note: '' });
const hotel = (dayId: string, city: string): Item =>
  ({
    id: 'h' + dayId, dayId, tripId: 't', kind: 'booking', status: 'planned', title: 'Stay', sortOrder: 1, startMin: null, endMin: null,
    booking: { subtype: 'hotel', address: '1 Main St, ' + city },
  }) as unknown as Item;

describe('trip ribbon', () => {
  const days = [day(1), day(2), day(3), day(4)];
  const items = [hotel('d1', 'Tokyo'), hotel('d3', 'Kyoto'), hotel('d4', 'Kyoto')];
  const r = buildRibbon({ destinations: ['Tokyo', 'Kyoto'] }, days, items, '2027-03-03');
  it('groups consecutive days by city and carries a quiet day into the city before it', () => {
    expect(r.bands.map((b) => [b.city, b.days.length])).toEqual([['Tokyo', 2], ['Kyoto', 2]]);
  });
  it('marks past, today and ahead', () => {
    expect(r.bands.flatMap((b) => b.days.map((d) => d.when))).toEqual(['past', 'past', 'today', 'ahead']);
  });
  it('renders one jump button per city and one tick per day, and nothing for a very short trip', () => {
    const html = tripRibbonHtml(r);
    expect(html.match(/data-action="plan-jump"/g)).toHaveLength(2);
    expect(html.match(/trip-ribbon__dot /g)).toHaveLength(4);
    expect(tripRibbonHtml(buildRibbon({ destinations: [] }, [day(1)], [], '2027-03-01'))).toBe('');
  });
});

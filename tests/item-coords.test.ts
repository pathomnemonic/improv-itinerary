import { describe, expect, it } from 'vitest';
import { itemCoords } from '../src/core/item-coords';
import { parseItineraryJson } from '../src/parse/itinerary-json';
import { catalogCoordsForItem } from '../src/services/travel-time-osrm';
import type { Item } from '../src/core/types';

const item = (patch: Partial<Item>): Item => ({
  id: 'i', tripId: 't', dayId: 'd', kind: 'anchor', title: 'Somewhere unlisted', notes: '',
  startMin: null, endMin: null, durationMin: null, leaveByBufferMin: null, conditions: null,
  booking: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: 0,
  costAmount: null, costCurrency: null, createdBy: 'x', visibility: 'private', createdAtISO: '', ...patch,
});

describe('item coordinates', () => {
  it('prefers the item own coords, then a position in the notes', () => {
    expect(itemCoords(item({ coords: { lat: 1.5, lng: 2.5 } }))).toEqual({ lat: 1.5, lng: 2.5 });
    expect(itemCoords(item({ notes: 'Map: https://www.google.com/maps/search/?api=1&query=13.7563,100.5018' }))).toEqual({ lat: 13.7563, lng: 100.5018 });
    expect(itemCoords(item({ notes: 'https://maps.google.com/@25.0330,121.5654,15z' }))).toEqual({ lat: 25.033, lng: 121.5654 });
    expect(itemCoords(item({ notes: 'Coords: 10.8, 106.7' }))).toEqual({ lat: 10.8, lng: 106.7 });
  });
  it('never invents a position', () => {
    expect(itemCoords(item({}))).toBeNull();
    expect(itemCoords(item({ coords: { lat: 0, lng: 0 } }))).toBeNull();
    expect(itemCoords(item({ notes: 'query=Museu+Nacional+Lisbon' }))).toBeNull();
  });
  it('the map resolver uses them for places the catalog does not know', () => {
    expect(catalogCoordsForItem(item({ coords: { lat: 13.75, lng: 100.5 } }), 'Bangkok')).toEqual({ lat: 13.75, lng: 100.5 });
  });
  it('the importer reads lat and lng and rejects nonsense', () => {
    const r = parseItineraryJson(JSON.stringify({
      title: 'T', startDate: '2027-03-01', endDate: '2027-03-01',
      days: [{ date: '2027-03-01', entries: [
        { title: 'A', lat: 13.7563, lng: 100.5018 },
        { title: 'B', lat: 913, lng: 1 },
        { title: 'C', coords: { lat: '25.03', lon: '121.56' } },
      ] }],
    }));
    if (!r.ok) throw new Error('parse');
    const es = r.plan.days[0].entries.map((e) => ('item' in e ? e.item.coords : null));
    expect(es).toEqual([{ lat: 13.7563, lng: 100.5018 }, null, { lat: 25.03, lng: 121.56 }]);
  });
});

import { distanceFrom, planPosition } from '../src/core/idea-suggest';
describe('closest to me', () => {
  const at = (id: string, lat: number, extra: Partial<Item> = {}) =>
    item({ id, dayId: 'd1', coords: { lat, lng: 0 }, startMin: 600, endMin: 660, ...extra });
  it('the plan position is the stop under way, else the next', () => {
    const days = [{ id: 'd1', tripId: 't', date: '2027-03-01', title: '', note: '' }];
    const items = [at('a', 1, { startMin: 540, endMin: 600 }), at('b', 2, { startMin: 660, endMin: 720 })];
    const co = (i: Item) => itemCoords(i);
    expect(planPosition(days, items, '2027-03-01', 570, co)).toEqual({ lat: 1, lng: 0 });
    expect(planPosition(days, items, '2027-03-01', 620, co)).toEqual({ lat: 2, lng: 0 });
    expect(planPosition(days, items, '2027-03-09', 620, co)).toBeNull();
  });
  it('distance is null when the idea has no position', () => {
    expect(distanceFrom({ lat: 0, lng: 0 }, item({}), itemCoords)).toBeNull();
    expect(distanceFrom({ lat: 0, lng: 0 }, at('x', 1), itemCoords)).toBeGreaterThan(100000);
  });
});

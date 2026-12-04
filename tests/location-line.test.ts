import { describe, it, expect } from 'vitest';
import type { Item } from '../src/core/types';
import type { PlaceCandidate } from '../src/data/places';
import {
  catalogPlaceForItem,
  distanceKm,
  locationLineFor,
} from '../src/core/location-line';

// Fictional catalog places and items only.
const PLACES: PlaceCandidate[] = [
  {
    id: 'fic-lantern-museum',
    city: 'Fiction City',
    country: 'Fictionland',
    name: 'Lantern Museum',
    gloss: 'A fictional museum of paper lanterns.',
    estimatedDurationMin: 60,
    idealTimeOfDay: 'morning',
    popularity: 4,
    tags: ['history'],
    indoor: true,
    lat: 10,
    lng: 20,
  },
  {
    id: 'fic-river-hostel',
    city: 'Fiction City',
    country: 'Fictionland',
    name: 'River Hostel',
    shortName: 'the hostel',
    gloss: 'A fictional hostel by a fictional river.',
    estimatedDurationMin: 60,
    idealTimeOfDay: 'any',
    popularity: 3,
    tags: ['rest'],
    indoor: true,
    lat: 10.01,
    lng: 20,
  },
  {
    id: 'fic-nowhere-class',
    city: 'Fiction City',
    country: 'Fictionland',
    name: 'Pasta making class',
    gloss: 'A fictional class with no fixed venue.',
    estimatedDurationMin: 90,
    idealTimeOfDay: 'evening',
    popularity: 3,
    tags: ['food'],
    indoor: true,
    lat: null,
    lng: null,
  },
];

let seq = 0;
function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Lantern Museum',
    notes: '',
    startMin: 600,
    endMin: 660,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: seq,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'private',
    createdAtISO: '2025-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('distanceKm', () => {
  it('computes a known straight line distance', () => {
    // One degree of longitude on the equator is about 111.2 km.
    expect(distanceKm({ lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBeCloseTo(111.19, 1);
    expect(distanceKm({ lat: 10, lng: 20 }, { lat: 10, lng: 20 })).toBe(0);
  });

  it('returns null for invalid points instead of a number', () => {
    expect(distanceKm({ lat: Number.NaN, lng: 0 }, { lat: 0, lng: 0 })).toBeNull();
    expect(distanceKm({ lat: 91, lng: 0 }, { lat: 0, lng: 0 })).toBeNull();
  });
});

describe('catalogPlaceForItem', () => {
  it('resolves by title and by a booking address naming the place', () => {
    expect(catalogPlaceForItem(makeItem(), PLACES)?.id).toBe('fic-lantern-museum');
    const byAddress = makeItem({
      title: 'Check in',
      kind: 'booking',
      booking: {
        subtype: 'hotel',
        provider: 'Fiction Stays',
        reference: 'FIC-1',
        address: '1 River Road, near the River Hostel',
        cutoffs: [],
      },
    });
    expect(catalogPlaceForItem(byAddress, PLACES)?.id).toBe('fic-river-hostel');
  });

  it('resolves to nothing for a title no candidate names', () => {
    expect(catalogPlaceForItem(makeItem({ title: 'Rest, no plan at all' }), PLACES)).toBeNull();
  });

  it('prefers the longest matching needle over the first match', () => {
    const shortFirst: PlaceCandidate[] = [
      { ...PLACES[0], id: 'fic-river', name: 'River', lat: 10, lng: 20 },
      { ...PLACES[1], id: 'fic-river-hostel-long', name: 'River Hostel', shortName: undefined },
    ];
    // "River Hostel" contains both "River" and "River Hostel"; the
    // first candidate in catalog order must not win on order alone.
    expect(
      catalogPlaceForItem(makeItem({ title: 'River Hostel' }), shortFirst)?.id,
    ).toBe('fic-river-hostel-long');
  });

  it('prefers exact equality when needle lengths tie', () => {
    // Both needles are 14 characters. The market matches only by
    // containment in the booking address; the museum matches the
    // title exactly, so it wins despite coming second in the list.
    const tied: PlaceCandidate[] = [
      { ...PLACES[0], id: 'fic-market', name: 'Fiction Market' },
      { ...PLACES[0], id: 'fic-lantern-exact', name: 'Lantern Museum' },
    ];
    const item = makeItem({
      title: 'Lantern Museum',
      kind: 'booking',
      booking: {
        subtype: 'other',
        provider: 'Fiction Stays',
        reference: 'FIC-9',
        address: '1 Fiction Market Road',
        cutoffs: [],
      },
    });
    expect('Fiction Market'.length).toBe('Lantern Museum'.length);
    expect(catalogPlaceForItem(item, tied)?.id).toBe('fic-lantern-exact');
  });
});

describe('locationLineFor', () => {
  const atMuseum = { lat: 10, lng: 20 };

  it('uses seam travel minutes when the caller resolved them', () => {
    const line = locationLineFor({
      position: atMuseum,
      item: makeItem(),
      travelMin: 12,
      candidates: PLACES,
    });
    expect(line).toBe('Based on where you are: 12 minutes to Lantern Museum');
  });

  it('falls back to the honest distance when travel time is unknown', () => {
    // Standing at the museum itself: zero metres, stated as a distance.
    expect(
      locationLineFor({ position: atMuseum, item: makeItem(), travelMin: null, candidates: PLACES }),
    ).toBe('Based on where you are: 0 m to Lantern Museum');
    // 0.01 degrees of latitude away is about 1.1 km.
    expect(
      locationLineFor({
        position: { lat: 10.01, lng: 20 },
        item: makeItem(),
        travelMin: null,
        candidates: PLACES,
      }),
    ).toBe('Based on where you are: 1.1 km to Lantern Museum');
  });

  it('never treats an invalid travel value as a travel time', () => {
    const line = locationLineFor({
      position: atMuseum,
      item: makeItem(),
      travelMin: Number.NaN,
      candidates: PLACES,
    });
    expect(line).toBe('Based on where you are: 0 m to Lantern Museum');
  });

  it('uses the short name when the place has one', () => {
    const line = locationLineFor({
      position: atMuseum,
      item: makeItem({ title: 'River Hostel' }),
      travelMin: 15,
      candidates: PLACES,
    });
    expect(line).toBe('Based on where you are: 15 minutes to the hostel');
  });

  it('says nothing when location is unknown', () => {
    expect(
      locationLineFor({ position: null, item: makeItem(), travelMin: 12, candidates: PLACES }),
    ).toBeNull();
  });

  it('says nothing when the item resolves to no catalog place', () => {
    expect(
      locationLineFor({
        position: atMuseum,
        item: makeItem({ title: 'Rest, no plan at all' }),
        travelMin: 12,
        candidates: PLACES,
      }),
    ).toBeNull();
  });

  it('says nothing when the place has no coordinates', () => {
    expect(
      locationLineFor({
        position: atMuseum,
        item: makeItem({ title: 'Pasta making class' }),
        travelMin: 12,
        candidates: PLACES,
      }),
    ).toBeNull();
  });

  it('says nothing with no next item', () => {
    expect(
      locationLineFor({ position: atMuseum, item: null, travelMin: 12, candidates: PLACES }),
    ).toBeNull();
  });
});

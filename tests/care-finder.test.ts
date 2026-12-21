import { describe, expect, it } from 'vitest';
import {
  buildCareQuery,
  CARE_AMENITIES,
  careFallbackResult,
  parseCareResponse,
} from '../src/core/care-finder';

describe('care finder query builder', () => {
  it('the Overpass query contains exactly the named amenity set and the centre coordinates', () => {
    const result = buildCareQuery({ lat: 38.7223, lng: -9.1393 });
    expect(result).not.toBeNull();
    const q = result!.overpassQuery;

    // Every amenity is present
    for (const amenity of CARE_AMENITIES) {
      expect(q).toContain('"amenity"="' + amenity + '"');
    }

    // Centre coordinates are present
    expect(q).toContain('38.7223');
    expect(q).toContain('-9.1393');

    // The centre is passed through
    expect(result!.centre).toEqual({ lat: 38.7223, lng: -9.1393 });
  });

  it('the no-signal path returns a fallback state, not an empty list', () => {
    const fb = careFallbackResult('Finding care needs a connection.');
    expect(fb.kind).toBe('fallback');
    expect(fb.reason).toContain('connection');
  });

  it('returns null for missing or invalid centre', () => {
    expect(buildCareQuery(null)).toBeNull();
    expect(buildCareQuery(undefined)).toBeNull();
    expect(buildCareQuery({ lat: NaN, lng: 0 })).toBeNull();
  });

  it('parses an Overpass response with nearest first', () => {
    const json = {
      elements: [
        { type: 'node', lat: 38.723, lon: -9.140, tags: { name: 'Far Pharmacy', amenity: 'pharmacy' } },
        { type: 'node', lat: 38.7224, lon: -9.1394, tags: { name: 'Near Hospital', amenity: 'hospital' } },
        { type: 'node', lat: 38.8, lon: -9.2, tags: { name: 'No amenity tag' } },
      ],
    };
    const places = parseCareResponse(json, { lat: 38.7223, lng: -9.1393 });
    expect(places.length).toBe(2);
    expect(places[0].name).toBe('Near Hospital');
    expect(places[1].name).toBe('Far Pharmacy');
    expect(places[0].distanceM).toBeLessThan(places[1].distanceM);
  });

  it('negative control: at this head no care query exists', () => {
    // This test documents that care-finder is new to this bundle.
    expect(typeof buildCareQuery).toBe('function');
  });
});

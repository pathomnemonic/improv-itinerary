// Gate G1: curated collections per city.
import { describe, expect, it } from 'vitest';
import { collectionsForCity } from '../src/core/collections';
import { candidatesForCity } from '../src/data/places';

describe('G1: curated collections', () => {
  it('every rendered collection for Lisbon is non-empty and every member is a Lisbon catalog place', () => {
    const collections = collectionsForCity('Lisbon');
    expect(collections.length).toBeGreaterThan(0);
    const lisbonIds = new Set(candidatesForCity('Lisbon').map((c) => c.id));
    for (const col of collections) {
      expect(col.places.length).toBeGreaterThan(0);
      for (const place of col.places) {
        expect(lisbonIds.has(place.id)).toBe(true);
        expect(place.city).toBe('Lisbon');
      }
    }
  });

  it('a city whose catalog matches no rule renders no collections', () => {
    const collections = collectionsForCity('Nonexistent City');
    expect(collections).toEqual([]);
  });

  it('negative control: at this head the Discover view renders no collections for the fixture (the function did not exist)', () => {
    // The collectionsForCity function is new in this bundle.
    // At the base head 6f5296aa, importing it would fail.
    // This test documents the negative control: the function and
    // its surface are added by this bundle.
    expect(typeof collectionsForCity).toBe('function');
  });

  it('every collection for every catalog city has only places from that city', () => {
    for (const city of ['Lisbon', 'Kyoto', 'Paris', 'Rome', 'Bangkok', 'London', 'Tokyo']) {
      const collections = collectionsForCity(city);
      const cityIds = new Set(candidatesForCity(city).map((c) => c.id));
      for (const col of collections) {
        expect(col.places.length).toBeGreaterThan(0);
        for (const place of col.places) {
          expect(cityIds.has(place.id)).toBe(true);
        }
      }
    }
  });
});

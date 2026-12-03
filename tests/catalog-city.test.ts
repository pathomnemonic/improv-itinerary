import { describe, expect, it } from 'vitest';
import { catalogCityFor } from '../src/parse/tier1';

describe('catalogCityFor', () => {
  it('resolves exact catalog city names, case and spacing aside', () => {
    expect(catalogCityFor('London')).toBe('London');
    expect(catalogCityFor('lisbon')).toBe('Lisbon');
    expect(catalogCityFor('  Hong   Kong ')).toBe('Hong Kong');
    expect(catalogCityFor('Mexico City')).toBe('Mexico City');
    expect(catalogCityFor('New York City')).toBe('New York City');
    expect(catalogCityFor('Rio de Janeiro')).toBe('Rio de Janeiro');
    expect(catalogCityFor('San Francisco')).toBe('San Francisco');
  });

  it('resolves the explicit aliases', () => {
    expect(catalogCityFor('London Heathrow')).toBe('London');
    expect(catalogCityFor('New York')).toBe('New York City');
    expect(catalogCityFor('Rio')).toBe('Rio de Janeiro');
  });

  it('resolves fragments and partial names to nothing', () => {
    // The word prefix rule this replaced resolved every one of the
    // first four to a catalog city.
    for (const fragment of ['New', 'San', 'Hong', 'Mexico', 'San Franc', 'Hong Kong Island']) {
      expect(catalogCityFor(fragment)).toBeNull();
    }
  });

  it('resolves unknown and empty names to nothing', () => {
    expect(catalogCityFor('Cusco')).toBeNull();
    expect(catalogCityFor('')).toBeNull();
    expect(catalogCityFor('   ')).toBeNull();
  });
});

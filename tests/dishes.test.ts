import { describe, expect, it } from 'vitest';
import { DISH_RECORDS, dishesForCity, dishesForCountry } from '../src/data/dishes';

const EXPECTED_COUNTRIES = [
  'Italy',
  'Japan',
  'Mexico',
  'Thailand',
  'France',
  'India',
  'Spain',
  'Vietnam',
  'Turkey',
  'Greece',
  'Peru',
  'Morocco',
  'South Korea',
  'Argentina',
  'Portugal',
];

const STRING_FIELDS = [
  'country',
  'city',
  'dish',
  'dishLocalName',
  'venueArchetype',
  'orderThis',
  'localTest',
] as const;

describe('DISH_RECORDS', () => {
  it('every record has all fields non empty', () => {
    expect(DISH_RECORDS.length).toBeGreaterThanOrEqual(90);
    for (const record of DISH_RECORDS) {
      for (const field of STRING_FIELDS) {
        expect(record[field], `${record.country} / ${record.dish} / ${field}`).toBeTruthy();
        expect(record[field].trim().length, `${record.country} / ${record.dish} / ${field}`).toBeGreaterThan(0);
      }
    }
  });

  it('priceBand is in the allowed set and fit is a known rating', () => {
    for (const record of DISH_RECORDS) {
      expect(['low', 'mid', 'high'], `${record.country} / ${record.dish}`).toContain(record.priceBand);
      expect(['home', 'good', 'weak'], `${record.country} / ${record.dish}`).toContain(record.fit);
    }
  });

  it('covers all 15 countries with at least 6 records each', () => {
    for (const country of EXPECTED_COUNTRIES) {
      expect(dishesForCountry(country).length, country).toBeGreaterThanOrEqual(6);
    }
    const present = [...new Set(DISH_RECORDS.map((d) => d.country))];
    expect(present.sort()).toEqual([...EXPECTED_COUNTRIES].sort());
  });

  it('has no duplicate (country, city, dish) triples', () => {
    const seen = new Set<string>();
    for (const record of DISH_RECORDS) {
      const key = `${record.country}|${record.city}|${record.dish}`.toLowerCase();
      expect(seen.has(key), key).toBe(false);
      seen.add(key);
    }
  });
});

describe('dish helpers', () => {
  it('dishesForCountry resolves case insensitively', () => {
    const canonical = dishesForCountry('Japan');
    expect(canonical.length).toBeGreaterThanOrEqual(6);
    expect(dishesForCountry('japan')).toEqual(canonical);
    expect(dishesForCountry('JAPAN')).toEqual(canonical);
    expect(dishesForCountry('  Japan  ')).toEqual(canonical);
    expect(dishesForCountry('Atlantis')).toEqual([]);
  });

  it('dishesForCountry folds the Turkey and Türkiye spellings together', () => {
    const canonical = dishesForCountry('Turkey');
    expect(canonical.length).toBeGreaterThanOrEqual(6);
    expect(canonical.every((d) => d.country === 'Turkey')).toBe(true);
    expect(dishesForCountry('Türkiye')).toEqual(canonical);
    expect(dishesForCountry('türkiye')).toEqual(canonical);
    expect(dishesForCountry('  Turkey  ')).toEqual(canonical);
  });

  it('dishesForCity resolves case insensitively', () => {
    const canonical = dishesForCity('Tokyo');
    expect(canonical.length).toBeGreaterThanOrEqual(6);
    expect(canonical.every((d) => d.country === 'Japan')).toBe(true);
    expect(dishesForCity('tokyo')).toEqual(canonical);
    expect(dishesForCity('TOKYO')).toEqual(canonical);
    expect(dishesForCity('Nowhere City')).toEqual([]);
  });
});

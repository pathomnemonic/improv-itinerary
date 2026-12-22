import { describe, expect, it } from 'vitest';
import { AIRPORTS, airportsFor } from '../src/data/airports';
import { canonicalCountry } from '../src/data/gazetteer';

describe('airport cards', () => {
  it('every card is complete, never promises a fare, and uses a canonical country', () => {
    const codes = new Set<string>();
    for (const a of AIRPORTS) {
      expect(a.iata).toMatch(/^[A-Z]{3}$/);
      expect(codes.has(a.iata), a.iata).toBe(false);
      codes.add(a.iata);
      expect(a.into.length, a.iata).toBeGreaterThan(0);
      expect(a.tip.length, a.iata).toBeGreaterThan(10);
      expect(a.writtenAt, a.iata).toBe('2026-12');
      expect(canonicalCountry(a.country), a.iata + ' ' + a.country).toBe(a.country);
      expect([...a.into, a.tip].join(' '), a.iata).not.toMatch(/[$€£]\s?\d/);
    }
  });
  it('finds an airport by code or by city', () => {
    expect(airportsFor('London Heathrow (LHR)')[0]?.iata).toBe('LHR');
    expect(airportsFor('Lisbon')[0]?.iata).toBe('LIS');
    expect(airportsFor('Tokyo').map((a) => a.iata)).toEqual(['HND', 'NRT']);
    expect(airportsFor('Nowhere')).toEqual([]);
    expect(airportsFor(undefined)).toEqual([]);
  });
});

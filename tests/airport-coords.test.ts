// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { AIRPORT_POSITIONS, airportPosition } from '../src/data/airport-coords';
import { AIRPORTS } from '../src/data/airports';
import { mountWindowSeat } from '../src/ui/window-seat';

const km = (a: { lat: number; lon: number }, b: { lat: number; lon: number }): number => {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};
const at = (c: string): { lat: number; lon: number } => airportPosition(c) as { lat: number; lon: number };

describe('airport positions beyond the cards', () => {
  it('has well over a hundred entries, all valid and unique', () => {
    expect(AIRPORT_POSITIONS.length).toBeGreaterThan(100);
    const seen = new Set<string>();
    for (const a of AIRPORT_POSITIONS) {
      expect(a.iata).toMatch(/^[A-Z]{3}$/);
      expect(seen.has(a.iata), a.iata + ' twice').toBe(false);
      seen.add(a.iata);
      expect(Math.abs(a.lat)).toBeLessThanOrEqual(90);
      expect(Math.abs(a.lon)).toBeLessThanOrEqual(180);
      expect(a.name.length).toBeGreaterThan(2);
    }
  });
  it('no two airports sit on the same spot', () => {
    const seen = new Set<string>();
    for (const a of [...AIRPORTS, ...AIRPORT_POSITIONS]) {
      const k = a.lat.toFixed(2) + ',' + a.lon.toFixed(2);
      expect(seen.has(k), a.iata + ' shares a spot').toBe(false);
      seen.add(k);
    }
  });
  it('a card position wins, lookups ignore case, unknown codes are null', () => {
    expect(at('lhr')).toEqual({ lat: 51.47, lon: -0.4543 });
    expect(at('man').lat).toBeCloseTo(53.354, 2);
    expect(airportPosition('ZZZ')).toBeNull();
  });
  it('known pairs land within a few percent of the real great circle distance', () => {
    const cases: [string, string, number][] = [
      ['LHR', 'JFK', 5540], ['LAX', 'HND', 8820], ['SYD', 'LAX', 12050], ['DEL', 'LHR', 6720], ['JNB', 'DXB', 6400],
      ['MAN', 'EDI', 297], ['GRU', 'EZE', 1700], ['SIN', 'MEL', 6050], ['SFO', 'HNL', 3850], ['DOH', 'LGW', 5230],
    ];
    for (const [a, b, d] of cases) {
      const got = km(at(a), at(b));
      expect(Math.abs(got - d) / d, a + b + ' ' + Math.round(got)).toBeLessThan(0.04);
    }
  });
  it('the window seat draws a flight between two airports only this table knows', () => {
    const host = document.createElement('div');
    mountWindowSeat(host, { fromCode: 'MAN', toCode: 'DEL', departureUtc: '2027-05-15T06:00:00Z', arrivalUtc: '2027-05-15T15:00:00Z' });
    expect(host.querySelector('svg')).not.toBeNull();
    expect(host.textContent).toContain('MAN');
    expect(host.textContent).toContain('DEL');
  });
  it('still draws nothing for an unknown code', () => {
    const host = document.createElement('div');
    mountWindowSeat(host, { fromCode: 'MAN', toCode: 'ZZZ', departureUtc: '2027-05-15T06:00:00Z', arrivalUtc: '2027-05-15T15:00:00Z' });
    expect(host.querySelector('svg')).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { tripProof, type ProofInput } from '../src/core/trip-proof';
import type { CityReadiness } from '../src/core/city-readiness';

const city = (name: string, o: Partial<CityReadiness> = {}): CityReadiness => ({
  city: name, firstDate: '2027-05-14', lastDate: '2027-05-16', nights: 2,
  essentials: true, phrases: true, phrasesNeeded: true, map: true, readyCount: 3, ...o,
});
const NOW = Date.parse('2027-05-14T12:00:00Z');
const base = (o: Partial<ProofInput> = {}): ProofInput => ({
  offlineShell: true, cities: [city('Lisbon')], bookingsWithoutReference: [], bookingsTotal: 2,
  safetyCopyISO: '2027-05-14T11:00:00Z', forecastFetchedAtMs: NOW - 3_600_000 * 5, nowMs: NOW, ...o,
});
const by = (r: ReturnType<typeof tripProof>, id: string) => r.checks.find((c) => c.id === id)!;

describe('trip-proof drill', () => {
  it('is proof only when nothing is a gap', () => {
    const r = tripProof(base());
    expect(r.verdict).toBe('proof');
    expect(r.gapCount).toBe(0);
  });
  it('names the cities that lack a map or guide', () => {
    const r = tripProof(base({ cities: [city('Lisbon'), city('Porto', { map: false }), city('Faro', { essentials: false }), city('Evora', { map: null })] }));
    expect(by(r, 'maps').status).toBe('gap');
    expect(by(r, 'maps').detail).toContain('Porto and Evora');
    expect(by(r, 'guides').detail).toContain('Faro');
    expect(r.verdict).toBe('gaps');
  });
  it('lists bookings with no number and trims long lists', () => {
    const r = tripProof(base({ bookingsWithoutReference: ['A', 'B', 'C', 'D', 'E'] }));
    expect(by(r, 'tickets').detail).toBe('No number saved for A, B and 3 more.');
    expect(by(r, 'tickets').fixRoute).toBe('trip');
  });
  it('never passes what the device cannot answer', () => {
    const r = tripProof(base({ offlineShell: null, safetyCopyISO: undefined, cities: [], bookingsTotal: 0 }));
    expect(by(r, 'shell').status).toBe('unknown');
    expect(by(r, 'copy').status).toBe('unknown');
    expect(by(r, 'maps').status).toBe('unknown');
    expect(r.unknownCount).toBe(5);
    expect(r.verdict).toBe('proof');
  });
  it('flags a missing or stale forecast and a missing safety copy', () => {
    expect(by(tripProof(base({ forecastFetchedAtMs: null })), 'weather').status).toBe('gap');
    const stale = tripProof(base({ forecastFetchedAtMs: NOW - 5 * 86_400_000 }));
    expect(by(stale, 'weather').detail).toContain('5 days ago');
    expect(by(tripProof(base({ safetyCopyISO: null })), 'copy').status).toBe('gap');
  });
  it('does not need a phrase pack for a city at home', () => {
    const r = tripProof(base({ cities: [city('Hometown', { phrasesNeeded: false, phrases: false })] }));
    expect(by(r, 'guides').status).toBe('ok');
  });
});

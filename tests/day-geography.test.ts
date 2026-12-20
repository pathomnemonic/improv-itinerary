import { describe, expect, it } from 'vitest';
import { dayGeographyWarnings } from '../src/parse/day-geography';

const base = { startMin: null, endMin: null, durationMin: null, daypart: null, notes: '', costAmount: null, costMaxAmount: null, costCurrency: null, dropped: false, booking: null, weather: null, energy: null, bestOn: '', suggest: [], coords: null, timeFlex: null, importance: null };
const stop = (title: string, place: string): any => ({ item: { ...base, type: 'anchor', title, place } });
const flight = (from: string, to: string): any => ({ item: { ...base, type: 'booking', title: 'Flight', place: '', booking: { subtype: 'flight', provider: '', reference: '', address: '', url: '', flightNumber: '', fromCode: from, toCode: to, ticketNumber: '', paidWith: '', cutoffs: [] } } });

describe('day geography', () => {
  it('flags a flying day with stops in a country the flights never reach', () => {
    const w = dayGeographyWarnings({ days: [{ date: '2027-01-02', title: '', note: '', rest: [], entries: [flight('LHR', 'LIS'), stop('Old town walk', 'Tokyo, Japan')] }] } as any);
    expect(w).toHaveLength(1);
    expect(w[0]).toContain('2027-01-02');
    expect(w[0]).toContain('Japan');
  });
  it('accepts stops in the arrival country', () => {
    expect(dayGeographyWarnings({ days: [{ date: '2027-01-02', title: '', note: '', rest: [], entries: [flight('LHR', 'LIS'), stop('Alfama walk', 'Lisbon, Portugal')] }] } as any)).toEqual([]);
  });
  it('flags one day split over two countries without a flight', () => {
    const w = dayGeographyWarnings({ days: [{ date: '2027-01-03', title: '', note: '', rest: [], entries: [stop('A', 'Lisbon, Portugal'), stop('B', 'Paris, France')] }] } as any);
    expect(w).toHaveLength(1);
  });
  it('stays quiet when places are unknown', () => {
    expect(dayGeographyWarnings({ days: [{ date: '2027-01-03', title: '', note: '', rest: [], entries: [stop('A', 'Some cafe'), stop('B', '')] }] } as any)).toEqual([]);
  });
});

import { readFileSync } from 'node:fs';
describe('import: a cut off paste is a note, not an error', () => {
  const hub = readFileSync('src/ui/import-hub.ts', 'utf8');
  it('has a status note with both ways forward and a prominent primary file button', () => {
    expect(hub).toContain('id="doc-import-note"');
    expect(hub).toContain('Only part of the reply came across');
    expect(hub).toContain('class="btn-primary import-hub__file-label"');
  });
});

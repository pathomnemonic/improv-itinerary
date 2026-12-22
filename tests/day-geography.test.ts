import { describe, expect, it } from 'vitest';
import { dayGeographyWarnings } from '../src/parse/day-geography';
import type { PlanEntry } from '../src/parse/itinerary-json';

const base = { startMin: null, endMin: null, durationMin: null, daypart: null, notes: '', costAmount: null, costMaxAmount: null, costCurrency: null, dropped: false, booking: null, weather: null, energy: null, bestOn: '', suggest: [], coords: null, timeFlex: null, importance: null };
const stop = (title: string, place: string): PlanEntry => ({ item: { ...base, type: 'anchor', title, place } });
const flight = (from: string, to: string): PlanEntry => ({ item: { ...base, type: 'booking', title: 'Flight', place: '', booking: { subtype: 'flight', provider: '', reference: '', address: '', url: '', flightNumber: '', fromCode: from, toCode: to, ticketNumber: '', paidWith: '', cutoffs: [] } } });

describe('day geography', () => {
  it('flags a flying day with stops in a country the flights never reach', () => {
    const w = dayGeographyWarnings({ days: [{ date: '2027-01-02', title: '', note: '', rest: [], entries: [flight('LHR', 'LIS'), stop('Old town walk', 'Tokyo, Japan')] }] });
    expect(w).toHaveLength(1);
    expect(w[0]).toContain('2027-01-02');
    expect(w[0]).toContain('Japan');
  });
  it('accepts stops in the arrival country', () => {
    expect(dayGeographyWarnings({ days: [{ date: '2027-01-02', title: '', note: '', rest: [], entries: [flight('LHR', 'LIS'), stop('Alfama walk', 'Lisbon, Portugal')] }] })).toEqual([]);
  });
  it('flags one day split over two countries without a flight', () => {
    const w = dayGeographyWarnings({ days: [{ date: '2027-01-03', title: '', note: '', rest: [], entries: [stop('A', 'Lisbon, Portugal'), stop('B', 'Paris, France')] }] });
    expect(w).toHaveLength(1);
  });
  it('stays quiet when places are unknown', () => {
    expect(dayGeographyWarnings({ days: [{ date: '2027-01-03', title: '', note: '', rest: [], entries: [stop('A', 'Some cafe'), stop('B', '')] }] })).toEqual([]);
  });
});

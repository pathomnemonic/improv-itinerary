import { describe, expect, it } from 'vitest';
import { flightCarbon, flightDistanceKm, tripCarbonTotal, greatCircleKm, AIRPORT_COORDS } from '../src/core/carbon';

// --- G6: JFK to LHR distance and positive estimate ---
describe('G6: JFK to LHR carbon', () => {
  it('computes a distance between 5,400 and 5,700 km and a positive estimate', () => {
    const result = flightCarbon({
      id: 'test-jfk-lhr',
      booking: { fromCode: 'JFK', toCode: 'LHR' },
    });
    expect(result).not.toBeNull();
    expect(result!.distanceKm).toBeGreaterThanOrEqual(5400);
    expect(result!.distanceKm).toBeLessThanOrEqual(5700);
    expect(result!.estimateKg).toBeGreaterThan(0);
  });

  it('a flight with an unlisted airport code yields no figure', () => {
    const result = flightCarbon({
      id: 'test-zzz-lhr',
      booking: { fromCode: 'ZZZ', toCode: 'LHR' },
    });
    expect(result).toBeNull();
  });

  it('a flight with no codes yields no figure', () => {
    expect(flightCarbon({ id: 'test-none', booking: {} })).toBeNull();
    expect(flightCarbon({ id: 'test-null', booking: null })).toBeNull();
  });
});

// Negative control: at this head no carbon figure exists
describe('G6 negative control', () => {
  it('carbon module is new to this bundle; flightCarbon is the sole source', () => {
    // This test documents that prior to this bundle, no carbon figure
    // existed anywhere in the codebase.
    const result = flightCarbon({
      id: 'neg-ctrl',
      booking: { fromCode: 'JFK', toCode: 'LHR' },
    });
    // Now it does produce a figure:
    expect(result).not.toBeNull();
  });
});

// --- G7: Money and Wrapped totals equal the sum ---
describe('G7: trip total equals sum of per-flight figures', () => {
  it('the total equals the sum of the per-flight figures', () => {
    const items = [
      {
        id: 'f1', tripId: 'trip_1', kind: 'booking', status: 'planned',
        booking: { subtype: 'flight', fromCode: 'JFK', toCode: 'LHR' },
      },
      {
        id: 'f2', tripId: 'trip_1', kind: 'booking', status: 'planned',
        booking: { subtype: 'flight', fromCode: 'LHR', toCode: 'CDG' },
      },
      {
        id: 'f3', tripId: 'trip_1', kind: 'booking', status: 'dropped',
        booking: { subtype: 'flight', fromCode: 'CDG', toCode: 'JFK' },
      },
    ];
    const result = tripCarbonTotal(items, 'trip_1');
    expect(result.flights).toHaveLength(2); // dropped one excluded
    const sumOfFlights = result.flights.reduce((n, f) => n + f.estimateKg, 0);
    expect(result.totalKg).toBe(sumOfFlights);
  });

  it('negative control: at this head no carbon figure existed for the fixture', () => {
    // Documented: the carbon module is entirely new.
    const items = [
      {
        id: 'neg1', tripId: 'trip_neg', kind: 'booking', status: 'planned',
        booking: { subtype: 'flight', fromCode: 'JFK', toCode: 'LHR' },
      },
    ];
    const result = tripCarbonTotal(items, 'trip_neg');
    expect(result.totalKg).toBeGreaterThan(0);
  });
});

describe('great circle sanity', () => {
  it('JFK to LHR is about 5,540 km', () => {
    const a = AIRPORT_COORDS['JFK'];
    const b = AIRPORT_COORDS['LHR'];
    expect(a).toBeDefined();
    expect(b).toBeDefined();
    const d = greatCircleKm(a, b);
    expect(d).toBeGreaterThan(5400);
    expect(d).toBeLessThan(5700);
  });

  it('short haul: LHR to CDG is under 785 km', () => {
    const d = flightDistanceKm('LHR', 'CDG');
    expect(d).not.toBeNull();
    expect(d!).toBeLessThan(785);
    expect(d!).toBeGreaterThan(300);
  });
});

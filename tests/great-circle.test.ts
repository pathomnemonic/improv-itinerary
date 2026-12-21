import { describe, expect, it } from 'vitest';
import { arcPoints, bearingAt, progress } from '../src/core/great-circle';
import { bearingDeg, metresBetween } from '../src/core/bearing';
import { airportByCode } from '../src/data/airports';

// All test flights and data are fictional pairs using the airport table's own
// positions. No real person's booking or trip is used anywhere.

function dist(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  return metresBetween({ lat: a.lat, lng: a.lon }, { lat: b.lat, lng: b.lon });
}

describe('great-circle arcPoints', () => {
  // W1: known pairs
  it('returns n+1 points starting at a and ending at b for a known pair (LIS to LHR)', () => {
    const lis = airportByCode('LIS')!;
    const lhr = airportByCode('LHR')!;
    const a = { lat: lis.lat, lon: lis.lon };
    const b = { lat: lhr.lat, lon: lhr.lon };
    const pts = arcPoints(a, b, 50);
    expect(pts).toHaveLength(51);
    expect(dist(pts[0], a)).toBeLessThan(100);
    expect(dist(pts[50], b)).toBeLessThan(100);
  });

  it('midpoint of LIS-LHR arc matches direct great circle midpoint within tolerance', () => {
    const lis = airportByCode('LIS')!;
    const lhr = airportByCode('LHR')!;
    const a = { lat: lis.lat, lon: lis.lon };
    const b = { lat: lhr.lat, lon: lhr.lon };
    const pts = arcPoints(a, b, 100);
    const mid = pts[50];
    // The midpoint should be roughly equidistant from both endpoints.
    const dA = dist(mid, a);
    const dB = dist(mid, b);
    expect(Math.abs(dA - dB)).toBeLessThan(5000); // within 5 km
  });

  it('summed segment distance agrees with metresBetween within tolerance (JFK to CDG)', () => {
    const jfk = airportByCode('JFK')!;
    const cdg = airportByCode('CDG')!;
    const a = { lat: jfk.lat, lon: jfk.lon };
    const b = { lat: cdg.lat, lon: cdg.lon };
    const pts = arcPoints(a, b, 200);
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      total += dist(pts[i - 1], pts[i]);
    }
    const direct = dist(a, b);
    // Summed segments with 200 steps should be within 0.5% of direct.
    expect(Math.abs(total - direct) / direct).toBeLessThan(0.005);
  });

  // W2: edge geometry
  it('antipodal points return a straight meridian', () => {
    const a = { lat: 45, lon: 10 };
    const b = { lat: -45, lon: -170 }; // antipodal
    const pts = arcPoints(a, b, 20);
    expect(pts.length).toBeGreaterThanOrEqual(2);
    // All points on the first half share a.lon, second half share b.lon.
    for (let i = 0; i < pts.length; i++) {
      const t = i / (pts.length - 1);
      if (t <= 0.5) {
        expect(pts[i].lon).toBeCloseTo(a.lon, 5);
      } else {
        expect(pts[i].lon).toBeCloseTo(b.lon, 5);
      }
    }
  });

  it('identical points return a single point', () => {
    const a = { lat: 48.3537, lon: 11.775 };
    const pts0 = arcPoints(a, a, 0);
    expect(pts0).toHaveLength(1);
    expect(pts0[0].lat).toBeCloseTo(a.lat, 4);
    expect(pts0[0].lon).toBeCloseTo(a.lon, 4);
    // Even with n > 0, identical returns a single point (per spec).
    const pts10 = arcPoints(a, a, 10);
    expect(pts10).toHaveLength(1);
  });

  it('date line crossing takes the short way (HND to JFK goes east across the Pacific)', () => {
    // HND (lon ~139.78) to JFK (lon ~-73.78): the short way crosses the
    // Pacific and the date line, with midpoint near lon 180/-180, not lon 0.
    const hnd = airportByCode('HND')!;
    const jfk = airportByCode('JFK')!;
    const a = { lat: hnd.lat, lon: hnd.lon };
    const b = { lat: jfk.lat, lon: jfk.lon };
    const pts = arcPoints(a, b, 100);
    const mid = pts[50];
    // The midpoint should be in the high northern Pacific, with longitude
    // magnitude near 180 (not near 0).
    expect(Math.abs(mid.lon)).toBeGreaterThan(140);
  });
});

describe('great-circle bearingAt', () => {
  // W3: bearing
  it('bearingAt t=0 agrees with bearingDeg for a known pair (LIS to CDG)', () => {
    const lis = airportByCode('LIS')!;
    const cdg = airportByCode('CDG')!;
    const a = { lat: lis.lat, lon: lis.lon };
    const b = { lat: cdg.lat, lon: cdg.lon };
    const ba = bearingAt(a, b, 0);
    const bd = bearingDeg({ lat: a.lat, lng: a.lon }, { lat: b.lat, lng: b.lon });
    expect(ba).toBeCloseTo(bd, 0); // within 1 degree
  });

  it('bearingAt returns a value in [0, 360)', () => {
    const a = { lat: 51.47, lon: -0.4543 };
    const b = { lat: 40.6413, lon: -73.7781 };
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const br = bearingAt(a, b, t);
      expect(br).toBeGreaterThanOrEqual(0);
      expect(br).toBeLessThan(360);
    }
  });

  it('identical points return bearing 0', () => {
    const a = { lat: 10, lon: 20 };
    expect(bearingAt(a, a, 0)).toBe(0);
  });
});

describe('great-circle progress', () => {
  // W3: progress
  const dep = '2027-06-15T10:00:00Z';
  const arr = '2027-06-15T14:00:00Z';

  it('is 0 before departure', () => {
    expect(progress(dep, arr, '2027-06-15T09:00:00Z')).toBe(0);
  });

  it('is 1 after arrival', () => {
    expect(progress(dep, arr, '2027-06-15T15:00:00Z')).toBe(1);
  });

  it('is exactly 0.5 at the midpoint', () => {
    expect(progress(dep, arr, '2027-06-15T12:00:00Z')).toBeCloseTo(0.5, 10);
  });

  it('stays clamped for instants far outside the range', () => {
    expect(progress(dep, arr, '2020-01-01T00:00:00Z')).toBe(0);
    expect(progress(dep, arr, '2040-01-01T00:00:00Z')).toBe(1);
  });

  it('with arrive at or before depart: returns 0 before depart, 1 at or after depart', () => {
    // Zero duration.
    expect(progress(dep, dep, '2027-06-15T09:00:00Z')).toBe(0);
    expect(progress(dep, dep, dep)).toBe(1);
    expect(progress(dep, dep, '2027-06-15T11:00:00Z')).toBe(1);
    // Negative duration (arrive before depart).
    const before = '2027-06-15T08:00:00Z';
    expect(progress(dep, before, '2027-06-15T09:00:00Z')).toBe(0);
    expect(progress(dep, before, dep)).toBe(1);
    expect(progress(dep, before, '2027-06-15T11:00:00Z')).toBe(1);
  });

  it('never returns NaN', () => {
    expect(Number.isNaN(progress(dep, dep, dep))).toBe(false);
    expect(Number.isNaN(progress(dep, arr, dep))).toBe(false);
    expect(Number.isNaN(progress('', '', ''))).toBe(false);
  });
});

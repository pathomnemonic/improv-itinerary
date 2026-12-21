import { describe, it, expect } from 'vitest';
import { sunPosition, skyPhase, skyLook } from '../src/core/sun';

describe('sun position', () => {
  it('is near overhead at the equator at solar noon on the equinox', () => {
    // 2027-03-20 12:00 UTC at lng 0
    const p = sunPosition(0, 0, Date.UTC(2027, 2, 20, 12, 0));
    expect(p.altitude).toBeGreaterThan(85);
  });
  it('is down at local midnight and up at local noon in Lisbon in May', () => {
    const noon = sunPosition(38.72, -9.14, Date.UTC(2027, 4, 15, 12, 50));
    const midnight = sunPosition(38.72, -9.14, Date.UTC(2027, 4, 15, 0, 50));
    expect(noon.altitude).toBeGreaterThan(60);
    expect(midnight.altitude).toBeLessThan(-20);
  });
  it('rises in the east and sets in the west', () => {
    const am = sunPosition(38.72, -9.14, Date.UTC(2027, 4, 15, 7, 0));
    const pm = sunPosition(38.72, -9.14, Date.UTC(2027, 4, 15, 19, 30));
    expect(am.azimuth).toBeGreaterThan(45);
    expect(am.azimuth).toBeLessThan(135);
    expect(pm.azimuth).toBeGreaterThan(225);
    expect(pm.azimuth).toBeLessThan(315);
  });
});

describe('sky look', () => {
  it('names the phases', () => {
    expect(skyPhase(-10)).toBe('night');
    expect(skyPhase(-3)).toBe('twilight');
    expect(skyPhase(5)).toBe('golden');
    expect(skyPhase(40)).toBe('day');
  });
  it('shows no sun below the horizon and one above', () => {
    expect(skyLook({ altitude: -20, azimuth: 0 }).sunX).toBeNull();
    const l = skyLook({ altitude: 30, azimuth: 180 });
    expect(l.sunX).toBeCloseTo(0.5, 1);
    expect(l.sunY).toBeGreaterThan(0);
  });
});

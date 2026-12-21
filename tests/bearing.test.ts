import { describe, expect, it } from 'vitest';
import { bearingDeg, compassWord, metresBetween, pointHomeLine, relativeArrow } from '../src/core/bearing';

const o = { lat: 0, lng: 0 };
describe('bearing', () => {
  it('cardinal directions', () => {
    expect(bearingDeg(o, { lat: 1, lng: 0 })).toBeCloseTo(0, 1);
    expect(bearingDeg(o, { lat: 0, lng: 1 })).toBeCloseTo(90, 1);
    expect(bearingDeg(o, { lat: -1, lng: 0 })).toBeCloseTo(180, 1);
    expect(bearingDeg(o, { lat: 0, lng: -1 })).toBeCloseTo(270, 1);
  });
  it('across the date line goes the short way', () => {
    expect(bearingDeg({ lat: 0, lng: 179 }, { lat: 0, lng: -179 })).toBeCloseTo(90, 1);
  });
  it('same point is 0 and heading wraps', () => {
    expect(bearingDeg(o, o)).toBe(0);
    expect(relativeArrow(10, 350)).toBe(20);
    expect(relativeArrow(350, 10)).toBe(340);
  });
  it('words', () => {
    expect(compassWord(45)).toBe('north east');
    expect(compassWord(359)).toBe('north');
    expect(pointHomeLine(o, o, 'the hotel')).toContain('You are at');
    expect(pointHomeLine(o, { lat: 0, lng: 0.01 }, 'the hotel')).toContain('east');
    expect(metresBetween(o, { lat: 0, lng: 1 })).toBeGreaterThan(111000);
  });
});

import { pointingAt, unwrapAngle } from '../src/core/bearing';
describe('compass needle', () => {
  it('turns the short way across north', () => {
    expect(unwrapAngle(350, 10)).toBe(370);
    expect(unwrapAngle(10, 350)).toBe(-10);
    expect(unwrapAngle(90, 100)).toBe(100);
  });
  it('has a quiet band so it does not buzz on the edge', () => {
    expect(pointingAt(false, 8)).toBe(true);
    expect(pointingAt(false, 352)).toBe(true);
    expect(pointingAt(false, 14)).toBe(false);
    expect(pointingAt(true, 14)).toBe(true);
    expect(pointingAt(true, 30)).toBe(false);
  });
});

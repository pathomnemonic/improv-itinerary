import { describe, it, expect } from 'vitest';
import { appendTrackPoint, emptyTrack } from '../../src/core/day-track';

describe('day track recording stays small', () => {
  it('drops a point where the traveler has not moved', () => {
    let t = emptyTrack('t', 'd');
    t = appendTrackPoint(t, { lat: 38.7, lng: -9.1, t: 1000 });
    const again = appendTrackPoint(t, { lat: 38.70001, lng: -9.1, t: 11000 });
    expect(again).toBe(t);
    expect(again.points.length).toBe(1);
  });
  it('keeps a point once they have moved, or waited long enough', () => {
    let t = emptyTrack('t', 'd');
    t = appendTrackPoint(t, { lat: 38.7, lng: -9.1, t: 1000 });
    t = appendTrackPoint(t, { lat: 38.701, lng: -9.1, t: 11000 });
    t = appendTrackPoint(t, { lat: 38.701, lng: -9.1, t: 200000 });
    expect(t.points.length).toBe(3);
  });
  it('is bounded over a very long day', () => {
    let t = emptyTrack('t', 'd');
    for (let i = 0; i < 20000; i++) t = appendTrackPoint(t, { lat: 38 + i * 0.001, lng: -9, t: i * 10000 });
    expect(t.points.length).toBeLessThanOrEqual(6000);
  });
});

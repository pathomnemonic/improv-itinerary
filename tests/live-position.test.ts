import { describe, expect, it } from 'vitest';
import { legStates, nearestStop, splitRouteAtStops, stopProgress } from '../src/core/live-position';
import type { DayStop } from '../src/core/day-map';
import type { Item } from '../src/core/types';

const stop = (n: number, start: number, end: number, lat: number, status: Item['status'] = 'planned'): DayStop => ({
  item: { id: 's' + n, startMin: start, endMin: end, status } as Item,
  coords: { lat, lng: 0 }, number: n, fixed: true, durationMin: end - start,
});
const stops = [stop(1, 540, 600, 0), stop(2, 660, 720, 1), stop(3, 780, 840, 2)];

describe('live position', () => {
  it('past and future days are all done or all ahead', () => {
    expect(stopProgress(stops, 'past', null).states).toEqual(['done', 'done', 'done']);
    expect(stopProgress(stops, 'future', null).states).toEqual(['upcoming', 'upcoming', 'upcoming']);
  });
  it('today: done behind, current in progress, upcoming ahead', () => {
    const p = stopProgress(stops, 'today', 670);
    expect(p.states).toEqual(['done', 'current', 'upcoming']);
    expect(p.currentIndex).toBe(1);
    expect(p.currentIsNext).toBe(false);
    expect(legStates(p, 2)).toEqual(['done', 'now']);
  });
  it('between stops the next one is where you are supposed to be', () => {
    const p = stopProgress(stops, 'today', 630);
    expect(p.currentIndex).toBe(1);
    expect(p.currentIsNext).toBe(true);
    expect(legStates(p, 2)).toEqual(['now', 'next']);
  });
  it('a done mark wins over the clock', () => {
    const s = [stop(1, 540, 600, 0, 'done'), stop(2, 660, 720, 1)];
    expect(stopProgress(s, 'today', 545).states).toEqual(['done', 'upcoming']);
  });
  it('splits a route at the stops and finds the nearest stop', () => {
    const line = [0, 0.5, 1, 1.5, 2].map((lat) => ({ lat, lng: 0 }));
    const legs = splitRouteAtStops(line, stops);
    expect(legs.length).toBe(2);
    expect(legs[0].map((p) => p.lat)).toEqual([0, 0.5, 1]);
    expect(legs[1].map((p) => p.lat)).toEqual([1, 1.5, 2]);
    expect(nearestStop({ lat: 1.1, lng: 0 }, stops)?.index).toBe(1);
  });
});

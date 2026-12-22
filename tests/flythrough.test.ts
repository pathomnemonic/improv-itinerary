import { describe, it, expect } from 'vitest';
import { canFly, flightPlan, flightTotalMs } from '../src/core/flythrough';

const pts = (n: number) => Array.from({ length: n }, (_, i) => ({ lat: 38 + i / 100, lng: -9 }));
describe('flythrough', () => {
  it('needs two stops', () => {
    expect(canFly(pts(1))).toBe(false);
    expect(flightPlan(pts(1))).toEqual([]);
    expect(canFly(pts(2))).toBe(true);
  });
  it('spends about ten seconds over the stops in order', () => {
    const s = flightPlan(pts(5));
    expect(s.map((x) => x.index)).toEqual([0, 1, 2, 3, 4]);
    expect(flightTotalMs(s)).toBe(10000);
  });
  it('never rushes a step on a long day', () => {
    const s = flightPlan(pts(30));
    expect(s.every((x) => x.durationMs >= 700)).toBe(true);
  });
});

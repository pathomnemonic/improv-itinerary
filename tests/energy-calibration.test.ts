import { afterEach, describe, expect, it } from 'vitest';
import { dayLoad, scaleFor, setEnergyScale, getEnergyScale, ENERGY_SCALE_MAX } from '../src/core/energy';

const stop = (start: number, extra: Record<string, unknown> = {}) =>
  ({ kind: 'anchor', status: 'planned', startMin: start, endMin: start + 60, durationMin: 60, conditions: { energy: 'high' }, ...extra }) as never;

afterEach(() => setEnergyScale(1));

describe('energy calibration', () => {
  it('scales the score and keeps the raw one', () => {
    const items = [stop(540), stop(700)];
    const base = dayLoad(items);
    expect(base.rawScore).toBe(base.score);
    setEnergyScale(2);
    const scaled = dayLoad(items);
    expect(scaled.rawScore).toBe(base.rawScore);
    expect(scaled.score).toBe(Math.round(base.rawScore * 2));
  });
  it('computes the scale from what the traveler felt', () => {
    expect(scaleFor(20, 50)).toBe(2.5);
    expect(scaleFor(0, 50)).toBeNull();
    expect(scaleFor(20, -1)).toBeNull();
    expect(scaleFor(1, 9999)).toBe(ENERGY_SCALE_MAX);
  });
  it('never goes below zero or invalid', () => {
    setEnergyScale(-3);
    expect(getEnergyScale()).toBe(1);
  });
  it('allows scores above the budget', () => {
    setEnergyScale(5);
    expect(dayLoad([stop(300), stop(420), stop(540), stop(660)]).score).toBeGreaterThan(100);
  });
});

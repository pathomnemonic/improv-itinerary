import { describe, it, expect } from 'vitest';
import { chooseMode, nextMode, modeFoldsDay } from '../src/core/today-mode';

const base = { isToday: true, nowMin: 600, nextInMin: null, inStop: false };
describe('today mode', () => {
  it('plans another day', () => {
    expect(chooseMode({ ...base, isToday: false }).mode).toBe('planning');
  });
  it('walks only when told it is moving', () => {
    expect(chooseMode({ ...base, moving: true }).mode).toBe('walking');
    expect(chooseMode(base).mode).toBe('planning');
  });
  it('waits at a stop or before a near stop', () => {
    expect(chooseMode({ ...base, inStop: true }).mode).toBe('waiting');
    expect(chooseMode({ ...base, nextInMin: 30 }).mode).toBe('waiting');
    expect(chooseMode({ ...base, nextInMin: 90 }).mode).toBe('planning');
  });
  it('winds down in the evening', () => {
    expect(chooseMode({ ...base, nowMin: 20 * 60 }).mode).toBe('evening');
    expect(chooseMode({ ...base, nowMin: 20 * 60, inStop: true }).mode).toBe('evening');
  });
  it('always says why', () => {
    for (const n of [0, 600, 1200]) expect(chooseMode({ ...base, nowMin: n }).why.length).toBeGreaterThan(10);
  });
  it('cycles and folds', () => {
    expect(nextMode('planning')).toBe('walking');
    expect(modeFoldsDay('waiting')).toBe(true);
    expect(modeFoldsDay('evening')).toBe(false);
  });
});

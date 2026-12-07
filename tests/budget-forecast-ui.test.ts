import { describe, expect, it } from 'vitest';
import { readTripBudget, saveTripBudget } from '../src/ui/budget-forecast';

function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}

describe('trip budget storage', () => {
  it('round trips per trip and clears', () => {
    const s = memory();
    expect(readTripBudget('t1', s)).toBeNull();
    saveTripBudget('t1', 250000, s);
    saveTripBudget('t2', 100, s);
    expect(readTripBudget('t1', s)).toBe(250000);
    expect(readTripBudget('t2', s)).toBe(100);
    saveTripBudget('t1', null, s);
    expect(readTripBudget('t1', s)).toBeNull();
  });
  it('treats junk as no budget', () => {
    const s = memory();
    s.setItem('improv-itinerary.trip-budget.t', 'abc');
    expect(readTripBudget('t', s)).toBeNull();
  });
});

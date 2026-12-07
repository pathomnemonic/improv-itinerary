import { describe, expect, it } from 'vitest';
import { climateBand, clothingCounts, estimateTempC, packingAdvice } from '../src/core/packing-advice';

describe('climate estimate', () => {
  it('puts the tropics hot all year and gets the hemispheres right', () => {
    expect(climateBand(estimateTempC(1, 0))).toBe('hot');
    expect(climateBand(estimateTempC(1, 6))).toBe('hot');
    // Lisbon: warm summer, cool-to-mild winter.
    expect(['warm', 'hot']).toContain(climateBand(estimateTempC(38.7, 6)));
    expect(['cool', 'mild']).toContain(climateBand(estimateTempC(38.7, 0)));
    // Sydney is warm in January and cooler in July.
    expect(estimateTempC(-33.9, 0)).toBeGreaterThan(estimateTempC(-33.9, 6));
  });
  it('puts high latitudes cold in winter', () => {
    expect(climateBand(estimateTempC(64, 0))).toBe('cold');
  });
});

describe('clothing counts', () => {
  it('packs per day for a short trip', () => {
    expect(clothingCounts(4)).toMatchObject({ days: 4, washes: false, underwear: 5 });
  });
  it('caps a long trip at about a week and says to wash', () => {
    const c = clothingCounts(21);
    expect(c.washes).toBe(true);
    expect(c.days).toBe(6);
    expect(c.tops).toBeLessThanOrEqual(7);
  });
});

describe('packing advice', () => {
  it('always gives clothing advice, and climate advice only when it has a latitude', () => {
    expect(packingAdvice({ nights: 5, lat: null, month: 6 }).length).toBe(2);
    const cold = packingAdvice({ nights: 5, lat: 64, month: 0 });
    expect(cold.some((s) => /coat/i.test(s.label))).toBe(true);
    expect(cold.every((s) => s.why.length > 10)).toBe(true);
  });
  it('adds laundry soap for a long trip', () => {
    expect(packingAdvice({ nights: 14, lat: null, month: 0 }).some((s) => /wash/i.test(s.label))).toBe(true);
  });
});

import { describe, it, expect } from 'vitest';
import { cityCenter } from '../src/core/city-center';
describe('city center', () => {
  it('finds Lisbon near its real position', () => {
    const c = cityCenter('Lisbon')!;
    expect(c.lat).toBeGreaterThan(38.6);
    expect(c.lat).toBeLessThan(38.8);
    expect(c.lng).toBeLessThan(-9);
  });
  it('is null for an unknown or empty city', () => {
    expect(cityCenter('Nowhereville')).toBeNull();
    expect(cityCenter(null)).toBeNull();
  });
});

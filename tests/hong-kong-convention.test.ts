import { describe, expect, it } from 'vitest';
import { PLACE_CANDIDATES } from '../src/data/places';
import { LODGING_AREAS } from '../src/data/lodging-areas';

// R65-1: one Hong Kong convention across the data families: a traveler reads "Hong Kong", not "China".
describe('Hong Kong convention', () => {
  it('places and lodging name Hong Kong as the country of Hong Kong', () => {
    const p = PLACE_CANDIDATES.filter((c) => c.city === 'Hong Kong');
    expect(p.length).toBeGreaterThan(5);
    for (const c of p) expect(c.country).toBe('Hong Kong');
    const l = LODGING_AREAS.filter((c) => c.city === 'Hong Kong');
    expect(l.length).toBeGreaterThan(0);
    for (const c of l) expect(c.country).toBe('Hong Kong');
  });
});

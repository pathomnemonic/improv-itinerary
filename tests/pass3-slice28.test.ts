// Pass 3, slice 28 (data reference files): the verified major
// findings from the Claude Opus 4.6 review of slice 28. The three
// country lookups that did not fold through countryKey now do, so
// 'Turkey' and 'Türkiye' resolve as one country everywhere, the way
// phrases and dish records already resolved them (defect 7's fold,
// extended by commit f51e413 to phrases, dishes, and learn).

import { describe, expect, it } from 'vitest';
import { embassiesForCountry } from '../src/data/embassies';
import { essentialsForCountry } from '../src/data/essentials-content';
import { dishesForCountry } from '../src/data/places';

describe('embassiesForCountry folds the country spelling (finding 2)', () => {
  it('finds the Turkish missions under either spelling', () => {
    const folded = embassiesForCountry('Turkey');
    // On the unmodified code the raw lowercase comparison matched
    // nothing: the records store 'Türkiye'.
    expect(folded.length).toBeGreaterThanOrEqual(1);
    expect(folded).toEqual(embassiesForCountry('Türkiye'));
    expect(folded.map((e) => e.city)).toContain('Istanbul');
  });
});

describe('essentialsForCountry folds the country spelling (finding 13)', () => {
  it('finds the Türkiye content under the Turkey spelling', () => {
    const folded = essentialsForCountry('Turkey');
    // On the unmodified code the exact-key lookup returned null:
    // the content is keyed 'Türkiye'.
    expect(folded).not.toBeNull();
    expect(folded).toBe(essentialsForCountry('Türkiye'));
  });
});

describe('places dishesForCountry folds like dishes.ts (findings 3 and 4)', () => {
  it('resolves a country name case-insensitively, with padding', () => {
    const canonical = dishesForCountry('Portugal');
    expect(canonical).toHaveLength(6);
    // On the unmodified code the raw equality returned nothing for
    // anything but the exact stored spelling.
    expect(dishesForCountry('portugal')).toEqual(canonical);
    expect(dishesForCountry('  Portugal  ')).toEqual(canonical);
    expect(dishesForCountry('Atlantis')).toEqual([]);
  });
});

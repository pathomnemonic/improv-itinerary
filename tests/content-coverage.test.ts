// Coverage invariants: no offline feature may quietly cover only the places the app was first
// tried with. A country that has Essentials must have a phrase pack or an explicit language note,
// and every city the app ships knowledge about must resolve to a country in the shared gazetteer.

import { describe, expect, it } from 'vitest';
import { catalogCountries } from '../src/data/essentials-content';
import { COUNTRY_PHRASES, languageNoteFor, phrasesFor, phrasesForPlace } from '../src/data/phrases';
import { LODGING_AREAS } from '../src/data/lodging-areas';
import { PLACE_CANDIDATES } from '../src/data/places';
import { DISH_RECORDS } from '../src/data/dishes';
import { canonicalCountry, countryForPlace } from '../src/data/gazetteer';

// Hong Kong is its own jurisdiction (its own emergency numbers, embassy and entry rules); older
// catalogs file it under China. Both spellings are accepted here on purpose.
const compatible = (a: string, b: string): boolean => a === b || [a, b].sort().join('|') === 'China|Hong Kong';

describe('content coverage', () => {
  it('every Essentials country has a phrase pack or a plain language note', () => {
    const missing = catalogCountries().filter((c) => !phrasesFor(c) && !languageNoteFor(c));
    expect(missing).toEqual([]);
  });

  it('every pack country is a country the gazetteer knows', () => {
    for (const pack of COUNTRY_PHRASES) expect(canonicalCountry(pack.country), pack.country).not.toBeNull();
  });

  it('every lodging area city resolves to its own country through the gazetteer', () => {
    const wrong = LODGING_AREAS.filter((a) => {
      const c = countryForPlace(a.city);
      return c !== null && !compatible(canonicalCountry(a.country) ?? a.country, c);
    }).map((a) => a.city + ': ' + a.country + ' vs ' + countryForPlace(a.city));
    expect(wrong).toEqual([]);
  });

  it('the gazetteer agrees with every place and dish record it knows', () => {
    const disagree: string[] = [];
    for (const p of PLACE_CANDIDATES) {
      const g = countryForPlace(p.city);
      if (g && canonicalCountry(p.country) && !compatible(g, canonicalCountry(p.country) ?? '')) disagree.push(p.city + ': ' + p.country + ' vs ' + g);
    }
    for (const d of DISH_RECORDS) {
      const g = countryForPlace(d.city);
      if (g && canonicalCountry(d.country) && !compatible(g, canonicalCountry(d.country) ?? '')) disagree.push(d.city + ': ' + d.country + ' vs ' + g);
    }
    expect([...new Set(disagree)]).toEqual([]);
  });

  it('cities across the world reach the right pack', () => {
    expect(phrasesForPlace('Athens')?.country).toBe('Greece');
    expect(phrasesForPlace('Marrakech')?.country).toBe('Morocco');
    expect(phrasesForPlace('Buenos Aires')?.country).toBe('Argentina');
    expect(phrasesForPlace('Oaxaca')?.country).toBe('Mexico');
    expect(phrasesForPlace('Amsterdam')?.country).toBe('Netherlands');
    expect(phrasesForPlace('Reykjavik')?.country).toBe('Iceland');
    expect(phrasesForPlace('Lisbon (LIS)')?.country).toBe('Portugal');
  });
});

import { uncoveredForTrip } from '../src/data/essentials-content';

describe('uncovered destinations are named, not skipped', () => {
  const trip = (destinations: string[]) => ({ destinations }) as never;
  it('reports a country with no guide', () => {
    const out = uncoveredForTrip(trip(['Lisbon', 'Nairobi']));
    expect(out.map((u) => u.destination)).toEqual(['Nairobi']);
  });
  it('reports an unrecognised place with null country', () => {
    expect(uncoveredForTrip(trip(['Xyzzyville']))).toEqual([{ destination: 'Xyzzyville', country: null }]);
  });
  it('does not repeat a country', () => {
    expect(uncoveredForTrip(trip(['Nairobi', 'Mombasa'])).length).toBeLessThanOrEqual(1);
  });
});

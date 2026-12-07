import { afterEach, describe, expect, it } from 'vitest';
import { domesticPackingLabels, homeFromLocale, isDomesticTrip, setHomeCountry } from '../src/core/home';
import { phrasesForPlace } from '../src/data/phrases';
import { countryForPlace } from '../src/data/gazetteer';
import { cityReadiness } from '../src/core/city-readiness';

afterEach(() => setHomeCountry(null));

describe('home country', () => {
  it('knows US states', () => {
    expect(countryForPlace('Arkansas')).toBe('United States');
    expect(countryForPlace('Hot Springs')).toBe('United States');
  });
  it('reads a locale region', () => {
    expect(homeFromLocale('en-US')).toBe('United States');
    expect(homeFromLocale('de')).toBeNull();
  });
  it('is domestic only when every destination is home', () => {
    setHomeCountry('United States');
    expect(isDomesticTrip({ destinations: ['Arkansas'] })).toBe(true);
    expect(isDomesticTrip({ destinations: ['Arkansas', 'Lisbon'] })).toBe(false);
    expect(isDomesticTrip({ destinations: ['Xyzzyville'] })).toBe(false);
    expect(isDomesticTrip({ destinations: [] })).toBe(false);
  });
  it('hides nothing when home is unknown', () => {
    expect(isDomesticTrip({ destinations: ['Arkansas'] })).toBe(false);
  });
  it('gives no phrase pack at home but keeps others', () => {
    setHomeCountry('Spain');
    expect(phrasesForPlace('Madrid')).toBeNull();
    expect(phrasesForPlace('Lisbon')).not.toBeNull();
  });
  it('swaps passport and adapter for photo ID at home', () => {
    const out = domesticPackingLabels(['Passport and travel documents', 'Travel adapter', 'Power bank']);
    expect(out).toEqual(['Photo ID and wallet', 'Power bank']);
  });
  it('marks the phrase chip unneeded at home', () => {
    setHomeCountry('Portugal');
    const rows = cityReadiness([{ id: 'd', tripId: 't', date: '2027-01-01', title: 'Lisbon' } as never], [], null);
    expect(rows[0]!.phrasesNeeded).toBe(false);
    expect(rows[0]!.phrases).toBe(true);
  });
});

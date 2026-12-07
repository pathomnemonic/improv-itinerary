import { describe, expect, it } from 'vitest';
import { canonicalCountry, countryForPlace, countryInText, gazetteerCountries } from '../src/data/gazetteer';

describe('gazetteer', () => {
  it('resolves cities, countries, airports, and the usual forms', () => {
    expect(countryForPlace('Lisbon')).toBe('Portugal');
    expect(countryForPlace('PORTO')).toBe('Portugal');
    expect(countryForPlace('Zürich')).toBe('Switzerland');
    expect(countryForPlace('LIS')).toBe('Portugal');
    expect(countryForPlace('Lisbon (LIS)')).toBe('Portugal');
    expect(countryForPlace('Porto, Portugal')).toBe('Portugal');
    expect(countryForPlace('Turkey')).toBe('Türkiye');
    expect(countryForPlace('USA')).toBe('United States');
    expect(countryForPlace('Marrakesh')).toBe('Morocco');
    expect(countryForPlace('Cusco')).toBe('Peru');
  });
  it('never guesses', () => {
    expect(countryForPlace('')).toBeNull();
    expect(countryForPlace('Springfield')).toBeNull();
    expect(countryForPlace('ZZZ')).toBeNull();
  });
  it('finds a country named inside free text, whole words only', () => {
    expect(countryInText('Day 3: train from Porto to the coast')).toBe('Portugal');
    expect(countryInText('Transfer to Reykjavik airport')).toBe('Iceland');
    expect(countryInText('Bathing in the sea')).toBeNull();
  });
  it('knows a world sized set of countries and canonical spellings', () => {
    expect(gazetteerCountries().length).toBeGreaterThanOrEqual(100);
    expect(canonicalCountry('uk')).toBe('United Kingdom');
  });
  it('never guesses between two countries that share a name', () => {
    expect(countryForPlace('Cordoba')).toBeNull();
    expect(countryForPlace('Victoria')).toBeNull();
    expect(countryForPlace('Cordoba, Argentina')).toBe('Argentina');
  });
  it('resolves every listed country to itself', () => {
    for (const c of gazetteerCountries()) expect(countryForPlace(c)).toBe(c);
  });
});

describe('breadth', () => {
  it('knows at least 190 countries and territories', () => {
    expect(gazetteerCountries().length).toBeGreaterThanOrEqual(190);
  });
  it('resolves places across every region', () => {
    expect(countryForPlace('Kinshasa')).toBe('Democratic Republic of the Congo');
    expect(countryForPlace('Bridgetown')).toBe('Barbados');
    expect(countryForPlace('Port Moresby')).toBe('Papua New Guinea');
    expect(countryForPlace('LOS')).toBe('Nigeria');
    expect(countryForPlace('San Juan, Puerto Rico')).toBe('United States');
    expect(canonicalCountry('Cabo Verde')).toBe('Cape Verde');
    expect(canonicalCountry('Swaziland')).toBe('Eswatini');
  });
});

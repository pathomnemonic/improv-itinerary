import { describe, expect, it } from 'vitest';
import { MONEY_CUSTOMS, moneyCustomsFor, moneyCustomsForDestinations } from '../src/data/money-customs';
import { canonicalCountry } from '../src/data/gazetteer';

describe('money customs', () => {
  it('keys are all canonical gazetteer countries', () => {
    for (const k of Object.keys(MONEY_CUSTOMS)) expect(canonicalCountry(k), k).toBe(k);
  });
  it('every entry says something about tips and about paying', () => {
    for (const [k, v] of Object.entries(MONEY_CUSTOMS)) {
      expect(v.tip.length, k).toBeGreaterThan(20);
      expect(v.pay.length, k).toBeGreaterThan(20);
    }
  });
  it('Argentina answers whether cards work, and keeps the rates caution', () => {
    // S65-4: Argentina's pay was the one entry that answered neither
    // half of the file's stated question ("will my card work"); it
    // now states the card position and keeps its caution on rates.
    const pay = MONEY_CUSTOMS['Argentina'].pay;
    expect(pay).toContain('Cards are widely accepted in cities');
    expect(pay).toContain('check current guidance on rates before you travel');
  });
  it('finds a country from a city, an airport, or the country itself', () => {
    expect(moneyCustomsFor('Kyoto')?.country).toBe('Japan');
    expect(moneyCustomsFor('LIS')?.country).toBe('Portugal');
    expect(moneyCustomsFor('Hot Springs')?.country).toBe('United States');
    expect(moneyCustomsFor('Nowhereville')).toBeNull();
  });
  it('lists each country once in first visit order, with null where none is written', () => {
    const r = moneyCustomsForDestinations(['Lisbon', 'Porto', 'Tokyo', 'Lisbon']);
    expect(r.map((x) => x.country)).toEqual(['Portugal', 'Japan']);
    expect(r.every((x) => x.customs !== null)).toBe(true);
  });
});

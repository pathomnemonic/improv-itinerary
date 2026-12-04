import { describe, expect, it } from 'vitest';
import {
  countryKey,
  phrasesFor,
  phrasesForPlace,
  sameCountry,
} from '../src/data/phrases';
import { candidateForTitle, matchForTitle } from '../src/data/places';
import { dishRecordForItem } from '../src/core/learn';
import type { Item } from '../src/core/types';

// Slice 19b lookup fixes: the datasets key Türkiye's country two
// ways ('Turkey' in phrases and dishes, 'Türkiye' in places,
// embassies, and lodging), and the title matcher's length gate ran
// before its exact check. These tests pin the lookup layer fixes;
// the stored data keeps its spellings.

describe('country spelling equivalence (phrases.ts)', () => {
  it('folds both spellings to one key', () => {
    expect(countryKey('Turkey')).toBe(countryKey('Türkiye'));
    expect(sameCountry('Turkey', 'Türkiye')).toBe(true);
    expect(sameCountry(' türkiye ', 'TURKEY')).toBe(true);
    expect(sameCountry('Turkey', 'Thailand')).toBe(false);
    expect(sameCountry('Japan', ' japan ')).toBe(true);
  });

  it('phrasesFor resolves a Türkiye caller to the Turkish pack', () => {
    const pack = phrasesFor('Türkiye');
    expect(pack).not.toBeNull();
    expect(pack?.language).toBe('Turkish');
    // The stored pack keeps its own spelling; only lookup folds.
    expect(pack?.country).toBe('Turkey');
    expect(phrasesFor('Turkey')).toBe(pack);
    expect(phrasesFor('türkiye')).toBe(pack);
  });

  it('phrasesForPlace still resolves Istanbul, and resolves Türkiye directly', () => {
    expect(phrasesForPlace('Istanbul')?.language).toBe('Turkish');
    expect(phrasesForPlace('Ankara')?.language).toBe('Turkish');
    expect(phrasesForPlace('Türkiye')?.language).toBe('Turkish');
  });

  it('unrelated countries are untouched', () => {
    expect(phrasesFor('Thailand')?.language).toBe('Thai');
    expect(phrasesFor('Atlantis')).toBeNull();
  });
});

describe('inherited property names return null, never throw (prototype lookup fix)', () => {
  it('countryKey returns the input itself for inherited names, not an inherited value', () => {
    // 'constructor' lowercased is 'constructor'; countryKey must return
    // that string unchanged, not the inherited Object constructor.
    expect(countryKey('constructor')).toBe('constructor');
    expect(typeof countryKey('constructor')).toBe('string');
    expect(countryKey('__proto__')).toBe('__proto__');
    expect(typeof countryKey('__proto__')).toBe('string');
    expect(countryKey('toString')).toBe('tostring');
    expect(typeof countryKey('toString')).toBe('string');
    expect(countryKey('hasOwnProperty')).toBe('hasownproperty');
    expect(typeof countryKey('hasOwnProperty')).toBe('string');
  });

  it('phrasesForPlace returns null for inherited property names', () => {
    expect(phrasesForPlace('constructor')).toBeNull();
    expect(phrasesForPlace('__proto__')).toBeNull();
    expect(phrasesForPlace('toString')).toBeNull();
    expect(phrasesForPlace('hasOwnProperty')).toBeNull();
    expect(phrasesForPlace('valueOf')).toBeNull();
  });

  it('phrasesFor returns null for inherited property names', () => {
    expect(phrasesFor('constructor')).toBeNull();
    expect(phrasesFor('__proto__')).toBeNull();
    expect(phrasesFor('toString')).toBeNull();
  });
});

describe('dish scoping in learn.ts', () => {
  const item = {
    id: 'item-1',
    tripId: 'trip-1',
    dayId: 'day-1',
    kind: 'activity',
    title: 'Adana kebab at the ocakbaşı',
    notes: '',
    status: 'planned',
  } as unknown as Item;

  it('a Türkiye day scopes in the records keyed Turkey', () => {
    expect(dishRecordForItem(item, 'Türkiye')?.dish).toBe('Adana kebab');
    expect(dishRecordForItem(item, 'Turkey')?.dish).toBe('Adana kebab');
  });

  it('other countries still scope Turkish dishes out', () => {
    expect(dishRecordForItem(item, 'Mexico')).toBeNull();
    expect(dishRecordForItem(item, 'Japan')).toBeNull();
  });
});

describe('matchForTitle exact match before the length gate (places.ts)', () => {
  it("Hong Kong's M+ resolves by its exact title", () => {
    const found = candidateForTitle('M+', 'Hong Kong');
    expect(found?.id).toBe('hkg-m');
    const match = matchForTitle('M+', 'Hong Kong');
    expect(match?.candidate.id).toBe('hkg-m');
    expect(match?.exact).toBe(true);
  });

  it('the length gate still blocks short partial matches', () => {
    // A prose title merely mentioning M+ is a containment match on a
    // two character needle: still gated, exactly as before.
    expect(candidateForTitle('Afternoon at the M+ museum', 'Hong Kong')).toBeNull();
    expect(candidateForTitle('M', 'Hong Kong')).toBeNull();
  });

  it('ordinary exact and partial matches are unchanged', () => {
    expect(candidateForTitle('Belém Tower')?.name).toBe('Belém Tower');
    expect(candidateForTitle('Belém')).toBeNull();
  });
});

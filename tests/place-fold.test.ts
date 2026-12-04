import { describe, expect, it } from 'vitest';
import {
  candidateForTitle,
  foldForMatch,
  matchForTitle,
} from '../src/data/places';
import { buildPlaceViewData } from '../src/ui/place-view';

// Slice 13 fixes, claims 3 and 5: the place name fold keeps the
// marks that carry meaning in Vietnamese (tone and vowel marks),
// so distinct names no longer compare equal, while ordinary Latin
// diacritic insensitivity keeps working; and the place view shows
// catalog facts (popularity, hours) on a containment match only
// when the match is strong: a long needle, corroborated by the
// day's city.

describe('foldForMatch: Latin diacritic insensitivity', () => {
  it('folds café and cafe together', () => {
    expect(foldForMatch('Café Tortoni')).toBe('cafe tortoni');
    expect(foldForMatch('Cafe Tortoni')).toBe('cafe tortoni');
    expect(candidateForTitle('Cafe Tortoni', 'Buenos Aires')?.name).toBe('Café Tortoni');
    expect(candidateForTitle('Café Tortoni', 'Buenos Aires')?.name).toBe('Café Tortoni');
  });

  it('keeps the documented Pastéis folding', () => {
    expect(foldForMatch('Pastéis de Belém')).toBe('pasteis de belem');
    expect(candidateForTitle('Pasteis de Belem', 'Lisbon')?.name).toBe('Pastéis de Belém bakery');
  });
});

describe('foldForMatch: Vietnamese marks survive', () => {
  it('does not fold distinct Vietnamese names together', () => {
    // Phở (o with horn and grave) and Phố (o with circumflex and
    // acute) are different words; stripping every combining mark
    // folded both to "pho".
    expect(foldForMatch('Phở')).not.toBe(foldForMatch('Phố'));
    expect(foldForMatch('Phở')).not.toBe(foldForMatch('Pho'));
    expect(foldForMatch('Phở Gà')).not.toBe(foldForMatch('Pho Ga'));
  });

  it('still folds two writings of the same Vietnamese name together', () => {
    const precomposed = 'Phở';
    const decomposed = 'Pho\u031b\u0309';
    expect(foldForMatch(precomposed)).toBe(foldForMatch(decomposed));
    expect(foldForMatch('Phở')).toBe(foldForMatch('Phở'));
  });
});

describe('matchForTitle strength', () => {
  it('reports exactness and the winning needle length', () => {
    const exact = matchForTitle('Belém Tower', 'Lisbon');
    expect(exact?.candidate.name).toBe('Belém Tower');
    expect(exact?.exact).toBe(true);
    const contained = matchForTitle('Morning at Belem Tower viewpoint', 'Lisbon');
    expect(contained?.candidate.name).toBe('Belém Tower');
    expect(contained?.exact).toBe(false);
    expect(contained?.needleLength).toBe('belem tower'.length);
  });
});

describe('buildPlaceViewData: catalog facts need a strong match', () => {
  it('shows popularity and hours on a strong containment match with the city', () => {
    const data = buildPlaceViewData({
      name: 'Morning at Belem Tower viewpoint',
      address: 'Av. Brasília, Lisbon',
      city: 'Lisbon',
      dateIso: '2026-12-02',
      now: new Date(2026, 11, 2, 11, 0),
    });
    expect(data.popularity).toBe(5);
    expect(data.hours).not.toBeNull();
  });

  it('shows no catalog facts on the same containment without a city to corroborate it', () => {
    const data = buildPlaceViewData({
      name: 'Morning at Belem Tower viewpoint',
      address: 'Av. Brasília, Lisbon',
      dateIso: '2026-12-02',
      now: new Date(2026, 11, 2, 11, 0),
    });
    // The catalog gloss still carries: a description costs little.
    expect(data.gloss).toContain('stone fortress');
    expect(data.popularity).toBeNull();
    expect(data.hours).toBeNull();
  });

  it('shows no catalog facts on a short needle containment, even with the city', () => {
    // "MALBA" is a 5 character needle; a title merely containing
    // it at a word boundary used to acquire the museum's
    // popularity (slice 13, claim 5).
    const data = buildPlaceViewData({
      name: 'MALBA tickets in the afternoon',
      address: 'Av. Figueroa Alcorta 3415, Buenos Aires',
      city: 'Buenos Aires',
    });
    expect(data.gloss).toContain('Museum of Latin American art');
    expect(data.popularity).toBeNull();
  });

  it('keeps an item gloss suppressing facts on a containment match', () => {
    const data = buildPlaceViewData({
      name: 'An evening at the Teatro Colón opera house',
      address: 'Cerrito 628, Buenos Aires',
      gloss: 'My own gloss about the opera house.',
      city: 'Buenos Aires',
    });
    expect(data.gloss).toBe('My own gloss about the opera house.');
    expect(data.popularity).toBeNull();
  });

  it('shows popularity on a strong containment match without a gloss', () => {
    const data = buildPlaceViewData({
      name: 'An evening at the Teatro Colón opera house',
      address: 'Cerrito 628, Buenos Aires',
      city: 'Buenos Aires',
    });
    expect(data.popularity).toBe(5);
  });
});

import { describe, expect, it } from 'vitest';
import { landmarkSpots, personalityFor, rooftopsFor } from '../src/core/city-personality';
import { citySkylineHtml } from '../src/ui/city-skyline';

describe('city personality', () => {
  it('knows a curated city and aliases', () => {
    expect(personalityFor('Lisbon')?.landmarks).toContain('tram');
    expect(personalityFor('new york')?.landmarks).toContain('tallblock');
    expect(personalityFor('')).toBeNull();
    expect(personalityFor(null)).toBeNull();
  });
  it('gives an unlisted city the same skyline every time, and a different one per city', () => {
    const a = citySkylineHtml('Ljubljana');
    expect(a).toBe(citySkylineHtml('Ljubljana'));
    expect(a).not.toBe(citySkylineHtml('Tbilisi'));
    expect(a).toContain('aria-hidden="true"');
  });
  it('keeps rooftops clear of landmark spots and inside the band', () => {
    const spots = landmarkSpots(3);
    for (const r of rooftopsFor('Lisbon', 3)) {
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(120.01);
      for (const s of spots) expect(Math.abs(r.x + r.w / 2 - s)).toBeGreaterThanOrEqual(9);
    }
  });
  it('is empty for no city', () => {
    expect(citySkylineHtml(undefined)).toBe('');
  });
});

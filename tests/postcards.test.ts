import { describe, expect, it } from 'vitest';
import { awardsFor, captionFor, postcardsFor } from '../src/core/postcards';
import { buildSampleThreeWeeks } from '../src/data/fixture-long-trip';

describe('postcards and awards', () => {
  const { days, items } = buildSampleThreeWeeks();
  it('makes one postcard per stay with a stable hue', () => {
    const cards = postcardsFor(days, items);
    expect(cards.map((c) => c.city)).toEqual(['Lisbon', 'Seville', 'Rome', 'Athens', 'Istanbul']);
    expect(cards[0]!.nights).toBe(5);
    expect(cards[0]!.country).toBe('Portugal');
    expect(postcardsFor(days, items)[2]!.hue).toBe(cards[2]!.hue);
  });
  it('words the caption by count', () => {
    expect(captionFor('Rome', 1, 1)).toBe('One night, 1 plan. Wish you were here.');
    expect(captionFor('Rome', 3, 0)).toContain('Nothing planned');
  });
  it('awards state their facts', () => {
    const a = awardsFor(days, items);
    expect(a.find((x) => x.id === 'roamer')?.detail).toContain('countries');
    expect(a.find((x) => x.id === 'flyer')?.detail).toBe('4 flights.');
    expect(a.every((x) => x.detail.length > 0)).toBe(true);
  });
  it('gives nothing for an empty trip', () => {
    expect(postcardsFor([], [])).toEqual([]);
    expect(awardsFor([], [])).toEqual([]);
  });
});

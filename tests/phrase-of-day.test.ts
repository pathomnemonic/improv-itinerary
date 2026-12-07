import { describe, expect, it } from 'vitest';
import { phraseLine, phraseOfDay } from '../src/core/phrase-of-day';

describe('phrase of the day', () => {
  it('is stable within a day and covers a known place', () => {
    const a = phraseOfDay('Lisbon', '2027-05-14');
    expect(a).not.toBeNull();
    expect(phraseOfDay('Lisbon', '2027-05-14')).toEqual(a);
  });
  it('varies across days', () => {
    const seen = new Set<string>();
    for (let d = 1; d <= 20; d++) seen.add(phraseOfDay('Lisbon', '2027-05-' + String(d).padStart(2, '0'))?.phrase.en ?? '');
    expect(seen.size).toBeGreaterThan(3);
  });
  it('no place, an unknown place and an English-first place give nothing', () => {
    expect(phraseOfDay(null, '2027-05-14')).toBeNull();
    expect(phraseOfDay('Nowhereville', '2027-05-14')).toBeNull();
    expect(phraseOfDay('London', '2027-05-14')).toBeNull();
  });
  it('line reads plainly', () => {
    const p = phraseOfDay('Kyoto', '2027-05-14');
    expect(p).not.toBeNull();
    expect(phraseLine(p!)).toMatch(/^Phrase of the day in /);
    expect(phraseLine(p!)).not.toMatch(/!|—/);
  });
});

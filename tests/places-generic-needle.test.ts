import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { matchForTitle } from '../src/data/places';

// GENERIC_NEEDLE_WORDS is a Set literal, so a duplicated word in the
// source is silently deduped and invisible at runtime; the defect is
// textual. This test reads the literal itself and pins it unique.
describe('places generic needle words', () => {
  it('lists no word twice in the GENERIC_NEEDLE_WORDS literal', () => {
    const source = readFileSync(new URL('../src/data/places.ts', import.meta.url), 'utf8');
    const m = /GENERIC_NEEDLE_WORDS = new Set\(\[([\s\S]*?)\]\)/.exec(source);
    expect(m).not.toBeNull();
    const words = [...m![1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
    expect(words.length).toBeGreaterThan(0);
    expect(new Set(words).size).toBe(words.length);
  });

  it('keeps generic needle behavior: no match by containment inside a sentence', () => {
    // Behavior is unchanged by the cleanup. A needle made only of
    // generic words ("the rocks") may match a title exactly, never
    // by containment inside a longer sentence.
    expect(matchForTitle('Climbing the rocks at the beach')).toBeNull();
  });
});

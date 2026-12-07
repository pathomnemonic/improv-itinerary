import { describe, expect, it } from 'vitest';
import { headsUpCard } from '../src/ui/heads-up';
import { installFakeDocument, type FakeElement } from './fake-dom';

const f = (text: string, severity: 'warn' | 'note' = 'warn') => ({ kind: 'overlap', severity, itemIds: [], text }) as never;

describe('heads up card', () => {
  it('is nothing when there is nothing to flag', () => {
    installFakeDocument();
    expect(headsUpCard([])).toBeNull();
  });
  it('says plainly what it found, warnings marked', () => {
    installFakeDocument();
    const card = headsUpCard([f('A and B overlap by 30 min.'), f('Note text', 'note')]) as unknown as FakeElement;
    expect(card.textContent).toContain('2 things to look at');
    expect(card.textContent).toContain('A and B overlap by 30 min.');
    expect(card.textContent).toContain('Note text');
  });
  it('caps the list and counts the rest', () => {
    installFakeDocument();
    const card = headsUpCard([1, 2, 3, 4, 5, 6].map((n) => f('Finding ' + n))) as unknown as FakeElement;
    expect(card.textContent).toContain('Finding 4');
    expect(card.textContent).not.toContain('Finding 5');
    expect(card.textContent).toContain('+2 more');
  });
});

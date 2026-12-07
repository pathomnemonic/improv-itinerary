import { beforeEach, describe, expect, it } from 'vitest';
import { hiddenCards, hideCard, showAllCards, showCard } from '../src/core/hidden-cards';

const store: Record<string, string> = {};
beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  (globalThis as unknown as { localStorage: unknown }).localStorage = {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => void (store[k] = v),
    removeItem: (k: string) => void delete store[k],
  };
});

describe('hidden cards', () => {
  it('hides and shows only known optional cards', () => {
    hideCard('today-heads-up');
    hideCard('today-heads-up');
    hideCard('today-journey');
    expect(hiddenCards()).toEqual(['today-heads-up']);
    showCard('today-heads-up');
    expect(hiddenCards()).toEqual([]);
  });
  it('show all and corrupt storage', () => {
    hideCard('today-jit');
    hideCard('today-pack');
    showAllCards();
    expect(hiddenCards()).toEqual([]);
    store['improv-itinerary.hidden-cards'] = 'nope';
    expect(hiddenCards()).toEqual([]);
  });
});

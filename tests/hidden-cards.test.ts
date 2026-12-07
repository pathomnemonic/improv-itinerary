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

import { cardOrder, hasCustomOrder, moveCard, resetCardOrder } from '../src/core/hidden-cards';
describe('card order', () => {
  it('starts in the built in order and swaps neighbours', () => {
    expect(hasCustomOrder()).toBe(false);
    const first = cardOrder();
    moveCard(first[1], -1);
    const next = cardOrder();
    expect(next[0]).toBe(first[1]);
    expect(next[1]).toBe(first[0]);
    expect(hasCustomOrder()).toBe(true);
  });
  it('ignores moves past the ends and unknown cards, and resets', () => {
    const first = cardOrder();
    moveCard(first[0], -1);
    moveCard('today-journey', 1);
    expect(hasCustomOrder()).toBe(false);
    moveCard(first[0], 1);
    resetCardOrder();
    expect(cardOrder()).toEqual(first);
  });
  it('keeps a card the traveler never placed, after the ones they did', () => {
    store['improv-itinerary.card-order'] = JSON.stringify(['today-pack', 'gone-card']);
    const o = cardOrder();
    expect(o[0]).toBe('today-pack');
    expect(o).toHaveLength(Object.keys(o).length);
    expect(o).not.toContain('gone-card');
  });
});

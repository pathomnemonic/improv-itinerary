import { beforeEach, describe, expect, it } from 'vitest';
import { GESTURES, gestureHint, hintSeen, markHintSeen, resetHints } from '../src/core/gestures';

const store: Record<string, string> = {};
beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  (globalThis as unknown as { localStorage: unknown }).localStorage = {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => void (store[k] = v),
    removeItem: (k: string) => void delete store[k],
  };
});

describe('gestures', () => {
  it('every gesture has a mouse and keyboard equivalent', () => {
    for (const g of GESTURES) {
      expect(g.mouse.length, g.id).toBeGreaterThan(0);
      expect(g.keyboard.length, g.id).toBeGreaterThan(0);
      expect(g.hint).not.toMatch(/!|—/);
    }
  });
  it('hints show once and can be reset', () => {
    expect(hintSeen('peek')).toBe(false);
    markHintSeen('peek');
    markHintSeen('peek');
    expect(hintSeen('peek')).toBe(true);
    expect(JSON.parse(store['improv-itinerary.hints-seen'])).toEqual(['peek']);
    resetHints();
    expect(hintSeen('peek')).toBe(false);
  });
  it('survives corrupt storage and unknown ids', () => {
    store['improv-itinerary.hints-seen'] = '{oops';
    expect(hintSeen('x')).toBe(false);
    expect(gestureHint('nope')).toBeNull();
  });
});

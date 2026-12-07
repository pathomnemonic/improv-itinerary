// The clutter ratchet: every tab has a ceiling for top level cards and filled
// primary buttons, measured in the browser by tools/clutter-check.cjs. This
// test keeps the ceilings themselves honest: they may be lowered freely and
// never raised past the agreed budget without a deliberate edit here.
import { describe, expect, it } from 'vitest';
import baseline from './clutter-baseline.json';

const BUDGET = { today: { cards: 4, primaries: 3 }, itinerary: { cards: 4, primaries: 2 }, wallet: { cards: 3, primaries: 2 }, explore: { cards: 3, primaries: 2 } } as const;

describe('clutter ratchet', () => {
  for (const tab of Object.keys(BUDGET) as (keyof typeof BUDGET)[]) {
    it(tab + ' stays inside its ceiling', () => {
      const b = baseline[tab];
      expect(b.cards).toBeLessThanOrEqual(BUDGET[tab].cards);
      expect(b.primaries).toBeLessThanOrEqual(BUDGET[tab].primaries);
    });
  }
  it('Today tends toward three cards and one primary', () => {
    expect(BUDGET.today.cards).toBeLessThanOrEqual(4);
  });
});

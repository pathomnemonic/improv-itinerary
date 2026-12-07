import { describe, expect, it } from 'vitest';
import { interestBoost, interestsOf } from '../src/core/interests';
import { DEFAULT_PREFS, getPrefs, setPrefs, resetPrefs } from '../src/core/prefs';
import { rankBench } from '../src/core/bench';
import type { Item } from '../src/core/types';

let n = 0;
const idea = (title: string): Item => {
  n++;
  return { id: 'b' + n, tripId: 't', dayId: 'd', kind: 'bench', title, notes: '', startMin: null, endMin: null, durationMin: 60, leaveByBufferMin: null, conditions: null, booking: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: n, costAmount: null, costCurrency: null, createdBy: 'x', visibility: 'private', createdAtISO: '2027-01-01T00:00:00Z' } as Item;
};
const ctx = { energy: 'medium' as const, weather: 'clear' as const, indoorsOnly: false };

describe('interests', () => {
  it('places an idea from its own words', () => {
    expect(interestsOf(idea('Maritime museum'))).toEqual(['culture']);
    expect(interestsOf(idea('Something vague'))).toEqual([]);
  });
  it('defaults change nothing', () => {
    expect(interestBoost(idea('Maritime museum'), DEFAULT_PREFS.interestWeights)).toBe(0);
  });
  it('a stronger weight pulls an idea ahead of an equal one, and never hides the other', () => {
    resetPrefs();
    const m = idea('Maritime museum');
    const p = idea('Riverside park');
    const before = rankBench([m, p], 120, ctx).map((x) => x.item.title);
    expect(before).toEqual(['Maritime museum', 'Riverside park']);
    setPrefs({ interestWeights: { outdoors: 2 } as never });
    const after = rankBench([m, p], 120, ctx).map((x) => x.item.title);
    expect(after).toEqual(['Riverside park', 'Maritime museum']);
    expect(getPrefs().interestWeights.culture).toBe(1);
    resetPrefs();
  });
});

import { describe, expect, it } from 'vitest';
import { suggestPrefs } from '../src/core/learned-prefs';
import type { Item } from '../src/core/types';

let n = 0;
const mk = (dayId: string, title: string, startMin: number, endMin: number): Item => {
  n++;
  return { id: 'i' + n, tripId: 't', dayId, kind: 'anchor', title, notes: '', startMin, endMin, durationMin: endMin - startMin, leaveByBufferMin: null, conditions: null, booking: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: n, costAmount: null, costCurrency: null, createdBy: 'x', visibility: 'private', createdAtISO: '2027-01-01T00:00:00Z' } as Item;
};
const prefs = { wakeMin: 480, lunchMin: 750, dinnerMin: 1140, windDownMin: 1320 };

describe('learned preferences', () => {
  it('stays quiet without enough days', () => {
    expect(suggestPrefs([mk('d1', 'A', 600, 660), mk('d1', 'B', 700, 760)], prefs)).toEqual([]);
  });
  it('suggests a later start from a pattern of late starts', () => {
    const items = ['d1', 'd2', 'd3', 'd4'].flatMap((d) => [mk(d, 'Walk', 630, 690), mk(d, 'Museum', 720, 800)]);
    const s = suggestPrefs(items, prefs);
    expect(s.find((x) => x.id === 'wake')?.patch).toEqual({ wakeMin: 630 });
  });
  it('suggests a lunch time from food stops', () => {
    const items = ['d1', 'd2', 'd3', 'd4'].map((d) => mk(d, 'Lunch at the cafe', 840, 900));
    expect(suggestPrefs(items, prefs).find((x) => x.id === 'lunch')?.patch).toEqual({ lunchMin: 840 });
  });
  it('is quiet when the plan already matches the setting', () => {
    const items = ['d1', 'd2', 'd3', 'd4'].flatMap((d) => [mk(d, 'Walk', 480, 540), mk(d, 'Lunch', 750, 810)]);
    expect(suggestPrefs(items, prefs).filter((x) => x.id === 'wake' || x.id === 'lunch')).toEqual([]);
  });
});

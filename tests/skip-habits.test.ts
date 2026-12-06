import { describe, expect, it } from 'vitest';
import { EMPTY_HABITS, habitScore, habitsSummary, parseHabits, recordKept, recordSkips, titleWords } from '../src/core/skip-habits';
import { skipOrder } from '../src/core/adjust-day';
import type { Day, Item } from '../src/core/types';

const DAY: Day = { id: 'd1', tripId: 't1', date: '2027-05-15', title: '', note: '' };
const bench = (id: string, title: string, o: Partial<Item> = {}): Item => ({
  id, tripId: 't1', dayId: 'd1', kind: 'bench', title, notes: '', startMin: null, endMin: null, durationMin: 60,
  leaveByBufferMin: null, conditions: null, booking: null, branchId: null, branchOptionId: null, status: 'planned',
  sortOrder: 1, costAmount: null, costCurrency: null, createdBy: 'u', visibility: 'private', createdAtISO: 'x', ...o,
});

describe('skip habits', () => {
  it('takes words, not noise, and folds accents', () => {
    expect(titleWords('Jerónimos Monastery with the tour')).toEqual(['jeronimos', 'monastery']);
  });
  it('needs real evidence before it says anything', () => {
    let h = recordSkips(EMPTY_HABITS, ['Museum of Art']);
    expect(habitScore(h, 'Science museum')).toBe(0);
    h = recordSkips(recordSkips(h, ['Maritime museum']), ['Tile museum']);
    expect(habitScore(h, 'Any museum')).toBeGreaterThan(0.9);
    expect(habitsSummary(h)).toContain('museum');
    h = recordKept(recordKept(recordKept(h, ['Wine museum']), ['Old museum']), ['Film museum']);
    expect(habitScore(h, 'museum')).toBe(0);
    expect(habitsSummary(h)).toBeNull();
  });
  it('only breaks ties: importance and cut order still win', () => {
    const h = recordSkips(recordSkips(recordSkips(EMPTY_HABITS, ['Castle']), ['Castle tour']), ['Old castle']);
    const a = bench('a', 'Garden');
    const b = bench('b', 'Castle visit');
    expect(skipOrder(DAY, [a, b], h)[0].id).toBe('b');
    expect(skipOrder(DAY, [a, b])[0].id).toBe('a');
    const must = bench('c', 'Castle', { importance: 'must' });
    expect(skipOrder(DAY, [a, must], h).map((i) => i.id)).toEqual(['a']);
  });
  it('parses stored junk safely', () => {
    expect(parseHabits('not json')).toEqual({ skipped: {}, kept: {} });
    expect(parseHabits('{"skipped":{"x":2,"y":"no"}}').skipped).toEqual({ x: 2 });
  });
});

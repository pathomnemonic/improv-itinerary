import { describe, expect, it } from 'vitest';
import { scrubAt, scrubRange } from '../src/core/scrub';
import type { Item } from '../src/core/types';

let n = 0;
const it_ = (title: string, s: number | null, e: number | null, extra: Partial<Item> = {}): Item => ({
  id: 'i' + ++n, tripId: 't', dayId: 'd', kind: 'anchor', title, notes: '', startMin: s, endMin: e, durationMin: s != null && e != null ? e - s : null,
  leaveByBufferMin: null, conditions: null, booking: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: n,
  costAmount: null, costCurrency: null, createdBy: 'x', visibility: 'private', createdAtISO: '2027-01-01T00:00:00Z', ...extra,
});
const day = [it_('Museum', 840, 900), it_('Dinner', 940, 1020)];

describe('scrubAt', () => {
  it('inside a stop', () => {
    const r = scrubAt(day, 860);
    expect(r.current?.title).toBe('Museum');
    expect(r.label).toContain('Museum');
  });
  it('between stops names the free time', () => {
    const r = scrubAt(day, 910);
    expect(r.between?.from.title).toBe('Museum');
    expect(r.label).toMatch(/Between Museum and Dinner, free for/);
  });
  it('before the first and after the last', () => {
    expect(scrubAt(day, 600).label).toContain('Before Museum');
    expect(scrubAt(day, 1100).label).toContain('After Dinner');
  });
  it('boundary: end belongs to the gap, start to the stop', () => {
    expect(scrubAt(day, 840).current?.title).toBe('Museum');
    expect(scrubAt(day, 900).current).toBeNull();
  });
  it('overlap picks the later starter', () => {
    const o = [it_('A', 600, 700), it_('B', 650, 720)];
    expect(scrubAt(o, 660).current?.title).toBe('B');
  });
  it('empty and untimed days, dropped stops ignored', () => {
    expect(scrubAt([], 500).label).toContain('Nothing is timed');
    expect(scrubAt([it_('Loose', null, null)], 500).current).toBeNull();
    expect(scrubRange([it_('Gone', 600, 660, { status: 'dropped' })])).toBeNull();
  });
  it('range covers first start to last end', () => {
    expect(scrubRange(day)).toEqual({ min: 840, max: 1020 });
  });
});

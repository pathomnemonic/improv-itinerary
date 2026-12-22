import { beforeEach, describe, expect, it } from 'vitest';
import { dayLoad, levelFor, warnBeforeAdding } from '../src/core/energy';
import { proposeAdjustment } from '../src/core/adjust-day';
import type { Day, Item } from '../src/core/types';

const day: Day = { id: 'd', tripId: 't', date: '2027-05-15', title: '', notes: '' } as unknown as Day;
let n = 0;
function it_(over: Partial<Item>): Item {
  n++;
  return {
    id: 'i' + n, tripId: 't', dayId: 'd', kind: 'anchor', title: 'Stop ' + n, notes: '', startMin: 600, endMin: 660, durationMin: 60,
    leaveByBufferMin: null, conditions: null, booking: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: n,
    costAmount: null, costCurrency: null, createdBy: 'x', visibility: 'private', createdAtISO: '2027-01-01T00:00:00Z', ...over,
  } as Item;
}
// Roughly 2 km apart along a line, so each hop adds walking.
const at = (k: number) => ({ lat: 38.7 + k * 0.018, lng: -9.2 });

// The factory counter resets before every test, so a fixture's id,
// title and sortOrder never depend on how many items the tests or
// describe blocks above it happened to mint.
beforeEach(() => {
  n = 0;
});

describe('dayLoad', () => {
  it('an empty or one stop day is light', () => {
    expect(dayLoad([]).level).toBe('light');
    expect(dayLoad([it_({})]).score).toBeLessThan(15);
  });
  it('counts walking, early starts and no rest', () => {
    const heavy = [0, 1, 2, 3, 4, 5].map((k) => it_({ startMin: 420 + k * 60, endMin: 420 + k * 60 + 60, coords: at(k) }));
    const l = dayLoad(heavy);
    expect(l.walkKm).toBeGreaterThan(8);
    expect(l.factors.map((f) => f.kind)).toEqual(expect.arrayContaining(['walking', 'early', 'backToBack']));
    expect(l.level).toBe('over');
  });
  it('rest between stops lowers the load', () => {
    const rested = [0, 1, 2].map((k) => it_({ startMin: 600 + k * 180, endMin: 660 + k * 180, coords: at(0) }));
    const rushed = [0, 1, 2].map((k) => it_({ startMin: 600 + k * 60, endMin: 660 + k * 60, coords: at(0) }));
    expect(dayLoad(rested).score).toBeLessThan(dayLoad(rushed).score);
  });
  it('the budget follows pacing', () => {
    const items = [0, 1, 2, 3].map((k) => it_({ startMin: 540 + k * 90, endMin: 600 + k * 90, coords: at(k) }));
    expect(dayLoad(items, { pacing: 'plenty' }).budget).toBeLessThan(dayLoad(items, { pacing: 'tight' }).budget);
  });
  it('level thresholds', () => {
    expect(levelFor(0.5)).toBe('light');
    expect(levelFor(0.7)).toBe('steady');
    expect(levelFor(1)).toBe('full');
    expect(levelFor(1.01)).toBe('over');
  });
  it('flights and bench ideas without a time do not count', () => {
    const l = dayLoad([it_({ kind: 'booking', booking: { subtype: 'flight' } as Item['booking'] }), it_({ kind: 'bench', startMin: null, endMin: null })]);
    expect(l.stops).toBe(0);
  });
});

describe('warn before adding', () => {
  it('stays quiet while within budget and speaks when it tips over', () => {
    const base = [0, 1, 2].map((k) => it_({ startMin: 540 + k * 180, endMin: 600 + k * 180, coords: at(k) }));
    expect(warnBeforeAdding(base, it_({ startMin: 1000, endMin: 1060, coords: at(3) }))).toBeNull();
    const busy = [0, 1, 2, 3, 4].map((k) => it_({ startMin: 420 + k * 60, endMin: 420 + k * 60 + 60, coords: at(k) }));
    const w = warnBeforeAdding(busy, it_({ startMin: 720, endMin: 780, coords: at(7) }));
    expect(w?.message).toMatch(/heavy/);
  });
});

describe('lighten a heavy day', () => {
  const items = [0, 1, 2, 3, 4, 5].map((k) =>
    it_({ title: 'S' + k, startMin: 420 + k * 60, endMin: 420 + k * 60 + 60, coords: at(k), importance: k === 0 ? 'must' : 'nice', timeFlex: k === 0 ? 'fixed' : 'loose' }),
  );
  it('skips the least important stops until the day is comfortable, keeping the must', () => {
    const p = proposeAdjustment({ day, items, nowMin: 0, situation: { type: 'ease', reason: 'heavy' } });
    expect(p.skips.length).toBeGreaterThan(0);
    expect(p.skips.map((s) => s.itemId)).not.toContain(items[0].id);
    expect(p.load.after.score).toBeLessThan(p.load.before.score);
    expect(p.load.after.ratio).toBeLessThanOrEqual(0.9);
    expect(p.headline).toContain('A lighter day');
    expect(p.changed).toBe(true);
  });
  it('changes nothing on a light day', () => {
    const p = proposeAdjustment({ day, items: [items[0]], nowMin: 0, situation: { type: 'ease', reason: 'heavy' } });
    expect(p.changed).toBe(false);
  });
  it('other changes warn when they leave the day heavy', () => {
    const p = proposeAdjustment({ day, items, nowMin: 0, situation: { type: 'late', minutes: 15 } });
    expect(p.notes.join(' ')).toMatch(/Make this day lighter|heavy/);
  });
});

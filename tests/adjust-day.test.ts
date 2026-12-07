import { describe, expect, it } from 'vitest';
import {
  importanceOf,
  proposeAdjustment,
  skipOrder,
  timeFlexOf,
  travelBetweenMin,
} from '../src/core/adjust-day';
import { undoReflow } from '../src/core/reflow';
import type { Day, Item } from '../src/core/types';

const DAY: Day = { id: 'd1', tripId: 't1', date: '2027-05-15', title: '', note: '' };
let n = 0;
function item(o: Partial<Item>): Item {
  n += 1;
  return {
    id: 'i' + n, tripId: 't1', dayId: 'd1', kind: 'anchor', title: 'Item ' + n, notes: '',
    startMin: null, endMin: null, durationMin: null, leaveByBufferMin: null, conditions: null,
    booking: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: n,
    costAmount: null, costCurrency: null, createdBy: 'u', visibility: 'private',
    createdAtISO: '2027-01-01T00:00:00Z', ...o,
  };
}
const run = (items: Item[], situation: Parameters<typeof proposeAdjustment>[0]['situation'], nowMin = 600) =>
  proposeAdjustment({ day: DAY, items, nowMin, situation, atISO: '2027-05-15T10:00:00Z', makeId: (p) => p + '_x' });

describe('defaults by kind', () => {
  it('reads the item own fields first, else the kind', () => {
    expect(timeFlexOf(item({ kind: 'booking' }))).toBe('fixed');
    expect(timeFlexOf(item({ kind: 'anchor' }))).toBe('movable');
    expect(timeFlexOf(item({ kind: 'bench' }))).toBe('loose');
    expect(timeFlexOf(item({ kind: 'anchor', timeFlex: 'fixed' }))).toBe('fixed');
    expect(importanceOf(item({ kind: 'booking' }))).toBe('must');
    expect(importanceOf(item({ kind: 'bench' }))).toBe('nice');
    expect(importanceOf(item({ kind: 'bench', suggest: [{ date: DAY.date, rank: 1 }] }), DAY.date)).toBe('want');
    expect(importanceOf(item({ kind: 'bench', importance: 'must' }))).toBe('must');
  });
});

describe('skip order follows importance and flexibility, not only what is booked', () => {
  it('skips nice before want, loose before movable, and never a must or fixed item', () => {
    const must = item({ kind: 'anchor', title: 'Must', startMin: 600, endMin: 660, importance: 'must' });
    const want = item({ kind: 'anchor', title: 'Want', startMin: 700, endMin: 760 });
    const niceAnchor = item({ kind: 'anchor', title: 'Nice anchor', startMin: 800, endMin: 860, importance: 'nice' });
    const idea = item({ kind: 'bench', title: 'Idea', durationMin: 60 });
    const booked = item({ kind: 'booking', title: 'Booked', startMin: 900, endMin: 960 });
    const order = skipOrder(DAY, [must, want, niceAnchor, idea, booked]).map((i) => i.title);
    expect(order).toEqual(['Idea', 'Nice anchor', 'Want']);
  });
});

describe('running late', () => {
  it('slides movable stops, holds bookings and fixed times, and explains each', () => {
    const walk = item({ title: 'Walk', startMin: 600, endMin: 660 });
    const ticket = item({ title: 'Timed ticket', startMin: 780, endMin: 840, timeFlex: 'fixed' });
    const flight = item({ kind: 'booking', title: 'Train', startMin: 1000, endMin: 1060 });
    const p = run([walk, ticket, flight], { type: 'late', minutes: 30 }, 590);
    expect(p.moves.map((m) => m.title)).toEqual(['Walk']);
    expect(p.moves[0].toStartMin).toBe(630);
    expect(p.stays.map((s) => s.title).sort()).toEqual(['Timed ticket', 'Train']);
    expect(p.changed).toBe(true);
    expect(p.items.find((i) => i.id === ticket.id)?.startMin).toBe(780);
    expect(p.items.find((i) => i.id === ticket.id)?.kind).toBe('anchor');
  });

  it('skips a stop that cannot slide past a booking when it may be skipped, and keeps a must', () => {
    const squeezed = item({ title: 'Museum', startMin: 600, endMin: 700 });
    const mustStop = item({ title: 'Big view', startMin: 650, endMin: 710, importance: 'must' });
    const booked = item({ kind: 'booking', title: 'Dinner', startMin: 720, endMin: 800 });
    const p = run([squeezed, mustStop, booked], { type: 'late', minutes: 60 }, 590);
    expect(p.skips.map((s) => s.title)).toContain('Museum');
    expect(p.skips.map((s) => s.title)).not.toContain('Big view');
    expect(p.notes.join(' ')).toMatch(/Big view/);
  });

  it('can be undone exactly', () => {
    const walk = item({ title: 'Walk', startMin: 600, endMin: 660 });
    const idea = item({ kind: 'bench', title: 'Idea', startMin: 610, endMin: 650, durationMin: 40 });
    const items = [walk, idea];
    const p = run(items, { type: 'late', minutes: 30 }, 590);
    const { items: back } = undoReflow(p.items, p.undo);
    for (const o of items) {
      const b = back.find((i) => i.id === o.id) as Item;
      expect([b.startMin, b.endMin, b.status]).toEqual([o.startMin, o.endMin, o.status]);
    }
  });
});

describe('only have until a time', () => {
  it('skips what starts after, then lowest importance first until the rest fits', () => {
    const a = item({ title: 'A', startMin: 600, endMin: 660, importance: 'must' });
    const b = item({ title: 'B', startMin: 700, endMin: 760 });
    const c = item({ title: 'C', startMin: 800, endMin: 860, importance: 'nice' });
    const late = item({ title: 'Late', startMin: 1100, endMin: 1160 });
    const p = run([a, b, c, late], { type: 'short', untilMin: 840 }, 590);
    const names = p.skips.map((s) => s.title);
    expect(names).toContain('Late');
    expect(names).toContain('C');
    expect(names).not.toContain('A');
    expect(p.items.find((i) => i.id === late.id)?.status).toBe('dropped');
  });
});

describe('skip one thing', () => {
  it('drops it to Backup plans with a reason and warns for a booking', () => {
    const booked = item({ kind: 'booking', title: 'Tour', startMin: 600, endMin: 700 });
    const p = run([booked], { type: 'skip', itemId: booked.id });
    expect(p.skips[0].title).toBe('Tour');
    expect(p.notes.join(' ')).toMatch(/does not cancel/);
  });
});

describe('travel inside the day', () => {
  it('estimates from coordinates and flags a tight hop', () => {
    const a = item({ title: 'A', startMin: 600, endMin: 660, coords: { lat: 38.71, lng: -9.14 } });
    const b = item({ title: 'B', startMin: 665, endMin: 720, coords: { lat: 38.75, lng: -9.2 } });
    expect(travelBetweenMin(a, b)).toBeGreaterThan(5);
    const p = run([a, b], { type: 'skip', itemId: 'none' });
    expect(p.notes.join(' ')).toMatch(/Tight/);
  });
});

describe('ease: rain and tired', () => {
  it('rain skips only what is marked dry and names ideas that suit rain', () => {
    const dry = item({ kind: 'bench', title: 'Viewpoint', conditions: { weather: 'dry' } });
    const keep = item({ kind: 'anchor', title: 'Lunch', startMin: 720, endMin: 780 });
    const wet = item({ kind: 'bench', title: 'Tile museum', conditions: { weather: 'rain' } });
    const p = run([dry, keep, wet], { type: 'ease', reason: 'rain' });
    expect(p.skips.map((s) => s.title)).toEqual(['Viewpoint']);
    expect(p.notes.join(' ')).toContain('Tile museum');
    expect(p.items.find((i) => i.id === keep.id)?.status).toBe('planned');
  });
  it('tired skips high energy, else nice to haves, never bookings or musts', () => {
    const b = item({ kind: 'booking', title: 'Train', startMin: 700, endMin: 760 });
    const must = item({ kind: 'bench', title: 'Must see', importance: 'must' });
    const nice = item({ kind: 'bench', title: 'Bonus' });
    const p = run([b, must, nice], { type: 'ease', reason: 'tired' });
    expect(p.skips.map((s) => s.title)).toEqual(['Bonus']);
    const hi = item({ kind: 'bench', title: 'Hike', conditions: { energy: 'high' } });
    expect(run([b, nice, hi], { type: 'ease', reason: 'tired' }).skips.map((s) => s.title)).toEqual(['Hike']);
  });
  it('says so when nothing fits the reason', () => {
    const p = run([item({ kind: 'booking', startMin: 700, endMin: 760 })], { type: 'ease', reason: 'rain' });
    expect(p.changed).toBe(false);
    expect(p.notes.length).toBeGreaterThan(0);
  });
  it('pacing scales the time allowed between stops', () => {
    const a = item({ coords: { lat: 38.7, lng: -9.1 } });
    const b = item({ coords: { lat: 38.72, lng: -9.1 } });
    expect(travelBetweenMin(a, b, 'plenty')).toBeGreaterThan(travelBetweenMin(a, b, 'balanced'));
    expect(travelBetweenMin(a, b, 'tight')).toBeLessThan(travelBetweenMin(a, b, 'balanced'));
  });
});

describe('opening days', () => {
  it('flags a stop that is probably shut today and skips it first', () => {
    const mon = { ...DAY, date: '2027-05-17' };
    const shut = item({ kind: 'bench', title: 'Museum', conditions: { dayOfWeek: 'Tue to Sun, closed Mondays' } });
    const other = item({ kind: 'bench', title: 'Garden' });
    expect(skipOrder(mon, [other, shut])[0].id).toBe(shut.id);
    const p = proposeAdjustment({ day: mon, items: [shut, other], nowMin: 600, situation: { type: 'skip', itemId: other.id }, atISO: '2027-05-17T10:00:00Z', makeId: (x) => x + '_1' });
    expect(p.notes.join(' ')).toContain('Museum may be closed today');
    expect(p.stays.find((s) => s.title === 'Museum')?.why).toContain('May be closed');
  });
});

describe('routed legs', () => {
  it('prefers routed minutes over the straight line and says so', () => {
    const a = item({ startMin: 600, endMin: 660 });
    const b = item({ startMin: 670, endMin: 720 });
    const plain = run([a, b], { type: 'late', minutes: 0 });
    expect(plain.routed).toBe(false);
    const withRoute = proposeAdjustment({
      day: DAY, items: [a, b], nowMin: 600, situation: { type: 'late', minutes: 0 },
      legMinutes: () => 25, atISO: '2027-05-15T10:00:00Z', makeId: (x) => x + '_x',
    });
    expect(withRoute.routed).toBe(true);
    expect(withRoute.notes.join(' ')).toContain('about 28');
  });
});

describe('adding something found on the way', () => {
  it('fits it in, skips what it clashes with, and undoes to Backup plans', () => {
    const bench = item({ kind: 'bench', title: 'Garden', startMin: 900, endMin: 960 });
    const train = item({ kind: 'booking', title: 'Train', startMin: 1000, endMin: 1060 });
    const p = run([bench, train], { type: 'add', title: 'Cake stop', startMin: 910, durationMin: 60 });
    const added = p.items.find((i) => i.title === 'Cake stop')!;
    expect(added.status).toBe('planned');
    expect(added.startMin).toBe(910);
    expect(p.skips.map((s) => s.title)).toEqual(['Garden']);
    expect(p.headline).toContain('adds it');
    expect(p.changed).toBe(true);
    const undone = undoReflow(p.items, p.undo).items;
    expect(undone.find((i) => i.id === added.id)?.status).toBe('dropped');
    expect(undone.find((i) => i.id === bench.id)?.status).toBe('planned');
  });
  it('warns when it overlaps a booking and leaves the booking alone', () => {
    const train = item({ kind: 'booking', title: 'Train', startMin: 1000, endMin: 1060 });
    const p = run([train], { type: 'add', title: 'Cake stop', startMin: 1030, durationMin: 60 });
    expect(p.notes.join(' ')).toContain('overlaps Train');
    expect(p.items.find((i) => i.id === train.id)?.startMin).toBe(1000);
  });
});

describe('closed stops are skipped first, whatever the situation', () => {
  it('proposes skipping a stop that is shut today even when nothing forces a drop', () => {
    const day = { id: 'd1', tripId: 't1', date: '2027-05-17', cutOrder: [] } as never; // a Monday
    const base = { dayId: 'd1', tripId: 't1', status: 'planned', sortOrder: 1, endMin: null, booking: null, kind: 'anchor', durationMin: 60 } as const;
    const items = [
      { ...base, id: 'museum', title: 'Museum', startMin: 900, notes: 'Closed Mondays', sortOrder: 1 },
      { ...base, id: 'cafe', title: 'Cafe', startMin: 1000, notes: '', sortOrder: 2 },
    ] as never;
    const p = proposeAdjustment({ day, items, nowMin: 480, situation: { type: 'late', minutes: 5 } } as never);
    expect(p.skips.map((s: { itemId: string }) => s.itemId)).toEqual(['museum']);
    expect(p.skips[0].why).toContain('Likely closed');
  });
});

import { describe, expect, it } from 'vitest';
import { dayMood } from '../src/core/day-wrap';

const plan = (id: string, status = 'planned', extra: Record<string, unknown> = {}) =>
  ({ id, kind: 'anchor', status, startMin: 600, endMin: 660, durationMin: 60, booking: null, ...extra }) as never;
const moved = (itemId: string, date = '2027-09-12') => ({ id: 'e' + itemId + Math.random(), tripId: 't', itemId, type: 'moved', atISO: date + 'T10:00:00Z', detail: '' }) as never;

describe('day mood', () => {
  const D = '2027-09-12';
  it('is null for a day with fewer than two plans', () => {
    expect(dayMood([plan('a')], [], D, 0.5)).toBeNull();
  });
  it('great when nothing dropped and nothing over budget', () => {
    const m = dayMood([plan('a'), plan('b'), plan('c')], [], D, 0.7)!;
    expect(m.kind).toBe('great');
    expect(m.pose).toBe('cheer');
  });
  it('never says great when plans were dropped', () => {
    const m = dayMood([plan('a'), plan('b', 'dropped'), plan('c'), plan('d')], [], D, 0.7)!;
    expect(m.kind).toBe('rolled');
    expect(m.pose).toBe('pivot');
    expect(m.detail).toContain('3 of 4 plans stayed');
  });
  it('rough when half or more were dropped', () => {
    const m = dayMood([plan('a', 'dropped'), plan('b', 'dropped'), plan('c')], [], D, 0.2)!;
    expect(m.kind).toBe('rough');
    expect(m.pose).toBe('tired');
    expect(m.title).not.toMatch(/good|great/i);
  });
  it('big when over the energy budget', () => {
    const m = dayMood([plan('a'), plan('b')], [], D, 1.2)!;
    expect(m.kind).toBe('big');
    expect(m.pose).toBe('tired');
  });
  it('steady after several moves, counting only that day', () => {
    const items = [plan('a'), plan('b')];
    expect(dayMood(items, [moved('a'), moved('b'), moved('a')], D, 0.5)!.kind).toBe('steady');
    expect(dayMood(items, [moved('a', '2027-09-11'), moved('b', '2027-09-11')], D, 0.5)!.kind).toBe('great');
  });
  it('ignores bench items and hotels', () => {
    const items = [plan('a'), plan('b'), plan('i', 'planned', { kind: 'bench' }), plan('h', 'planned', { kind: 'booking', booking: { subtype: 'hotel' } })];
    expect(dayMood(items, [], D, 0.5)!.plans).toBe(2);
  });
});

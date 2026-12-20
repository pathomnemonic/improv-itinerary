import { describe, expect, it } from 'vitest';
import { dayEndMinute, isDayFinished } from '../src/core/day-wrap';

const it_ = (p: Record<string, unknown>) => ({ kind: 'anchor', status: 'planned', startMin: null, endMin: null, durationMin: null, ...p }) as never;

describe('day wrap', () => {
  it('needs two timed planned things', () => {
    expect(dayEndMinute([it_({ startMin: 600 })])).toBeNull();
  });
  it('ends at the latest end, using duration when no end', () => {
    const items = [it_({ startMin: 600, endMin: 660 }), it_({ startMin: 1100, durationMin: 90 })];
    expect(dayEndMinute(items)).toBe(1190);
    expect(isDayFinished(items, 1189)).toBe(false);
    expect(isDayFinished(items, 1190)).toBe(true);
  });
  it('ignores bench and untimed, and dropped ones unless nothing is left', () => {
    const items = [it_({ startMin: 600 }), it_({ startMin: 700 }), it_({ kind: 'bench', startMin: 1300 }), it_({ status: 'dropped', startMin: 1400 }), it_({})];
    expect(dayEndMinute(items)).toBe(700);
  });
});

import { dayMood as dayMoodTz } from '../src/core/day-wrap';
describe('day mood counts moves by local date, not UTC date', () => {
  it('a move at 7 am local counts for that local day', () => {
    const at = new Date(2027, 0, 5, 7, 0).toISOString(); // 7 am local on Jan 5, whatever the zone
    const items: any[] = [1, 2, 3, 4].map((n) => ({ id: 'i' + n, status: 'planned', kind: 'anchor', title: 'x' + n, startMin: 600 + n * 60, endMin: 660 + n * 60, durationMin: 60, booking: null }));
    const events: any[] = items.map((i) => ({ id: 'e' + i.id, itemId: i.id, type: 'moved', atISO: at, detail: '' }));
    const a = dayMoodTz(items, events, '2027-01-05', 0.5);
    const b = dayMoodTz(items, [], '2027-01-05', 0.5);
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(b));
  });
});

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

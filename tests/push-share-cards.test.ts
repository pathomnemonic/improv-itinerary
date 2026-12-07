import { describe, expect, it } from 'vitest';
import { fontSizePx, layoutCardLines } from '../src/services/push-share/cards';

const spec = (lines: { text: string; font?: string; align?: 'start' | 'end' | 'left' | 'right' | 'center'; gapBefore?: number }[]) => ({
  width: 400, height: 300, paddingX: 40, firstLineY: 60,
  lines: lines.map((l) => ({ text: l.text, font: l.font ?? '600 24px serif', color: '#000', align: l.align, gapBefore: l.gapBefore })),
});

describe('card layout', () => {
  it('reads font size and falls back when metrics are missing (S-40)', () => {
    expect(fontSizePx('600 44px Georgia')).toBe(44);
    const out = layoutCardLines(spec([{ text: 'a' }, { text: 'b' }]), () => ({}));
    expect(out[1].y - out[0].y).toBeGreaterThanOrEqual(24);
  });
  it('maps start and end to the left and right edges (S-39)', () => {
    const out = layoutCardLines(spec([{ text: 'a', align: 'start' }, { text: 'b', align: 'end' }]), () => ({ width: 10, height: 20 }));
    expect(out[0].x).toBe(40);
    expect(out[1].x).toBe(360);
    expect(out[1].align).toBe('right');
  });
  it('cuts long lines with an ellipsis and stops at the bottom (S-59)', () => {
    const out = layoutCardLines(spec([{ text: 'x'.repeat(200) }]), (l) => ({ width: l.text.length * 10, height: 20 }));
    expect(out[0].text.endsWith('…')).toBe(true);
    expect(out[0].text.length).toBeLessThan(40);
    const many = layoutCardLines(spec(Array.from({ length: 40 }, (_, i) => ({ text: 'l' + i }))), () => ({ width: 10, height: 20 }));
    expect(many.length).toBeLessThan(40);
    expect(many[many.length - 1].y).toBeLessThanOrEqual(300);
  });
  it('first line sits at firstLineY and empty lines add no gap (S-61, S-62)', () => {
    const out = layoutCardLines(spec([{ text: 'a', gapBefore: 50 }, { text: '' }, { text: 'b', gapBefore: 0 }]), () => ({ width: 10, height: 20 }));
    expect(out[0].y).toBe(60);
    expect(out[1].y).toBe(60 + 20 + 18);
  });
});

import { clampTtlDays, tripSummaryCardLines } from '../src/services/push-share';
import { reminderProblem } from '../src/services/push-share/localNotifications';

describe('push share helpers', () => {
  it('clamps share link lifetimes (S-53)', () => {
    expect(clampTtlDays(undefined)).toBe(7);
    expect(clampTtlDays(0)).toBe(1);
    expect(clampTtlDays(-5)).toBe(1);
    expect(clampTtlDays(Number.NaN)).toBe(7);
    expect(clampTtlDays(Infinity)).toBe(7);
    expect(clampTtlDays(9999)).toBe(90);
  });
  it('says how many destinations did not fit (S-57)', () => {
    const lines = tripSummaryCardLines({ destinations: Array.from({ length: 10 }, (_, i) => 'City ' + i), dayCount: 3, dateRangeLabel: 'x' });
    expect(lines[lines.length - 1].text).toBe('+2 more');
  });
  it('refuses reminders in the past or with bad ids (S-63)', () => {
    const now = new Date('2027-01-01T10:00:00Z');
    expect(reminderProblem({ id: 1, title: 'a', body: 'b', at: new Date('2026-01-01') }, now)).not.toBeNull();
    expect(reminderProblem({ id: -1, title: 'a', body: 'b' }, now)).not.toBeNull();
    expect(reminderProblem({ id: 1, title: 'a', body: 'b', at: new Date('2027-01-02') }, now)).toBeNull();
  });
});

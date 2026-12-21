import { describe, it, expect } from 'vitest';
import { sunTimes } from '../src/core/sun-arc';
import { dayStripFor } from '../src/core/day-strip';
import { dayStripHtml } from '../src/ui/glance-card';

describe('sunTimes', () => {
  it('puts Lisbon midsummer sunrise and sunset where almanacs do (UTC)', () => {
    const t = sunTimes(38.72, -9.14, '2027-06-21')!;
    const h = (ms: number): number => new Date(ms).getUTCHours() + new Date(ms).getUTCMinutes() / 60;
    expect(h(t.riseMs)).toBeGreaterThan(5.0);
    expect(h(t.riseMs)).toBeLessThan(5.6);
    expect(h(t.setMs)).toBeGreaterThan(20.0);
    expect(h(t.setMs)).toBeLessThan(20.6);
  });
  it('draws nothing in polar night and for bad input', () => {
    expect(sunTimes(78, 15, '2027-12-21')).toBeNull();
    expect(sunTimes(95, 0, '2027-06-21')).toBeNull();
    expect(sunTimes(10, 0, 'nope')).toBeNull();
  });
});

describe('dayStripFor', () => {
  it('is null with nothing to draw', () => {
    expect(dayStripFor({ stops: [], nowMin: 600, sun: null })).toBeNull();
  });
  it('marks past stops, places now, and words it for a screen reader', () => {
    const s = dayStripFor({ stops: [{ startMin: 540, title: 'a' }, { startMin: 840, title: 'b' }], nowMin: 700, sun: { riseMin: 400, setMin: 1200 } })!;
    expect(s.dots.map((d) => d.past)).toEqual([true, false]);
    expect(s.nowX).not.toBeNull();
    expect(s.sun!.sunUp).toBe(true);
    expect(s.label).toContain('2 timed stops');
    expect(s.label).toContain('sunrise 6:40 AM');
  });
  it('keeps at least an eight hour window and renders a labelled svg', () => {
    const s = dayStripFor({ stops: [{ startMin: 600, title: 'x' }], nowMin: 610, sun: null })!;
    expect(s.toMin - s.fromMin).toBeGreaterThanOrEqual(480);
    const html = dayStripHtml(s);
    expect(html).toContain('role="img"');
    expect(html).not.toContain('dstrip__arc');
  });
});

import { describe, expect, it } from 'vitest';
import { lintDay } from '../src/core/plan-lint';

let n = 0;
const mk = (patch: Record<string, unknown> = {}) =>
  ({ id: 'i' + ++n, kind: 'anchor', title: 'Stop ' + n, status: 'planned', startMin: 600, endMin: 660, durationMin: 60, booking: null, notes: '', conditions: null, ...patch }) as never;
const day = { date: '2027-09-13' };

describe('plan linter', () => {
  it('returns nothing for a clean day', () => {
    expect(lintDay(day, [mk({ startMin: 540, endMin: 600 }), mk({ startMin: 660, endMin: 720 })])).toEqual([]);
  });

  it('flags overlaps, as a warning when a booking is involved', () => {
    const a = mk({ startMin: 540, endMin: 660 });
    const b = mk({ kind: 'booking', startMin: 630, endMin: 700, booking: { subtype: 'tour' } });
    const f = lintDay(day, [a, b]);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ kind: 'overlap', severity: 'warn' });
    expect(f[0].text).toContain('30 min');
  });

  it('does not call a hotel stay an overlap', () => {
    const hotel = mk({ kind: 'booking', startMin: 480, endMin: 1200, booking: { subtype: 'hotel' } });
    expect(lintDay(day, [hotel, mk({ startMin: 600, endMin: 660 })])).toEqual([]);
  });

  it('flags a hop that is too far for the gap, using positions', () => {
    const a = mk({ startMin: 540, endMin: 600, coords: { lat: 38.71, lng: -9.14 } });
    const b = mk({ startMin: 610, endMin: 660, coords: { lat: 38.73, lng: -9.14 } });
    const f = lintDay(day, [a, b]);
    expect(f[0].kind).toBe('tight-transfer');
    expect(f[0].text).toMatch(/you have 10/);
  });

  it('leaves a far hop alone when there is room, or no positions', () => {
    const a = mk({ startMin: 540, endMin: 600, coords: { lat: 38.71, lng: -9.14 } });
    const b = mk({ startMin: 700, endMin: 760, coords: { lat: 38.73, lng: -9.14 } });
    expect(lintDay(day, [a, b])).toEqual([]);
    expect(lintDay(day, [mk({ startMin: 540, endMin: 600 }), mk({ startMin: 605, endMin: 660 })])).toEqual([]);
  });

  it('never flags a dropped item', () => {
    expect(lintDay(day, [mk({ startMin: 540, endMin: 660 }), mk({ startMin: 600, endMin: 700, status: 'dropped' })])).toEqual([]);
  });

  it('flags a stop whose own words say it is closed that day', () => {
    // 2027-09-13 is a Monday.
    const f = lintDay(day, [mk({ notes: 'Closed Mondays' })]);
    expect(f[0]).toMatchObject({ kind: 'closed', severity: 'warn' });
  });

  it('flags a late night followed by an early start', () => {
    const prev = [mk({ startMin: 1200, endMin: 1410 })];
    const f = lintDay(day, [mk({ title: 'Sunrise hike', startMin: 330, endMin: 480 })], { previousDayItems: prev });
    expect(f[0].kind).toBe('late-start');
    expect(f[0].text).toContain('Sunrise hike');
  });

  it('warns when a free cancellation is about to run out, and only with a date to compare', () => {
    const b = mk({ kind: 'booking', title: 'Riverside Hotel', booking: { subtype: 'hotel', cancellationDeadlineISO: '2027-09-14' } });
    expect(lintDay(day, [b])).toEqual([]);
    const f = lintDay(day, [b], { todayISO: '2027-09-13' });
    expect(f[0]).toMatchObject({ kind: 'cancel-soon', severity: 'warn' });
    expect(f[0].text).toContain('1 more day');
    expect(lintDay(day, [b], { todayISO: '2027-09-01' })).toEqual([]);
  });

  it('lists warnings before notes', () => {
    const a = mk({ startMin: 540, endMin: 600 });
    const b = mk({ startMin: 590, endMin: 640 });
    const c = mk({ notes: 'closed Mondays', startMin: 900, endMin: 960 });
    const f = lintDay(day, [a, b, c]);
    expect(f.map((x) => x.severity)).toEqual(['warn', 'note']);
  });
});

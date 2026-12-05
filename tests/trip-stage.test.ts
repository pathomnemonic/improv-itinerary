import { describe, expect, it } from 'vitest';
import { buildPrep, countdownLabel, daysBetweenKeys, tripStage } from '../src/core/trip-stage';
import { afterHtml, prepHtml } from '../src/ui/today-stage';
import type { Check, Day, Item, PackingItem, Trip } from '../src/core/types';

const trip = { id: 't', title: 'Thailand', startDate: '2026-12-27', endDate: '2027-01-05', destinations: ['Bangkok'], createdBy: 'u', createdAtISO: '2026-01-01T00:00:00Z' } as Trip;
const check = (id: string, deadline: string, done = false, title = 'Task ' + id): Check => ({ id, tripId: 't', dayId: null, itemId: null, title, deadline, done, createdBy: 'u', createdAtISO: '' });
const day = (id: string, date: string): Day => ({ id, tripId: 't', date, title: 'Bangkok', note: '' }) as Day;
const item = (id: string, dayId: string, over: Partial<Item> = {}): Item =>
  ({ id, tripId: 't', dayId, kind: 'anchor', title: 'Stop ' + id, notes: '', startMin: null, endMin: null, durationMin: null, leaveByBufferMin: null, conditions: null, booking: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: 1, costAmount: null, costCurrency: null, createdBy: 'u', visibility: 'shared', createdAtISO: '', ...over }) as Item;

describe('trip stage', () => {
  it('is before, during or after by date', () => {
    expect(tripStage(trip, '2026-12-05')).toBe('before');
    expect(tripStage(trip, '2026-12-26')).toBe('before');
    expect(tripStage(trip, '2026-12-27')).toBe('during');
    expect(tripStage(trip, '2027-01-05')).toBe('during');
    expect(tripStage(trip, '2027-01-06')).toBe('after');
  });
  it('falls back to during on a bad date rather than hiding the day view', () => {
    expect(tripStage({ startDate: 'x', endDate: 'y' }, '2026-12-05')).toBe('during');
    expect(daysBetweenKeys('2026-12-05', '2026-12-27')).toBe(22);
    expect(daysBetweenKeys('2026-02-30', '2026-12-27')).not.toBeNull(); // Date.UTC rolls over; a malformed shape is the null case
    expect(daysBetweenKeys('nope', '2026-12-27')).toBeNull();
  });
  it('words the countdown', () => {
    expect(countdownLabel(22)).toBe('22 days to go');
    expect(countdownLabel(1)).toBe('Tomorrow');
    expect(countdownLabel(0)).toBe('Today');
  });
});

describe('the before summary', () => {
  const days = [day('d2', '2026-12-28'), day('d1', '2026-12-27')];
  const items = [item('a', 'd1', { startMin: 600 }), item('b', 'd1', { startMin: 480 }), item('c', 'd1', { kind: 'bench' }), item('f', 'd1', { kind: 'booking' }), item('g', 'd2')];
  const packing = [{ done: true }, { done: false }, { done: false }] as PackingItem[];
  const prep = buildPrep({ trip, days, items, checks: [check('x', '2027-01-02'), check('y', '2026-12-24'), check('z', '2026-12-10', true), check('w', 'bad')], packing, todayKey: '2026-12-05' });
  it('counts down and lists open dated checks soonest first', () => {
    expect(prep.daysToGo).toBe(22);
    expect(prep.dueChecks.map((c) => c.id)).toEqual(['y', 'x']);
    expect(prep.dueChecks[0].daysLeft).toBe(19);
    expect(prep.openChecks).toBe(3);
  });
  it('reports packing, bookings and day one without bench items, in time order', () => {
    expect(prep.packing).toEqual({ done: 1, total: 3 });
    expect(prep.bookings).toBe(1);
    expect(prep.dayOne?.date).toBe('2026-12-27');
    expect(prep.dayOne?.titles).toEqual(['Stop b', 'Stop a', 'Stop f']);
  });
  it('renders the countdown, the due list and the preview action', () => {
    const html = prepHtml(trip, prep);
    expect(html).toContain('22 days to go');
    expect(html).toContain('<h2>To do</h2>');
    expect(html).toContain('Dec 24');
    expect(html).toContain('data-action="today-preview"');
    expect(html).not.toContain('deadline is today');
  });
  it('says so when nothing is due', () => {
    const none = buildPrep({ trip, days, items, checks: [], packing: [], todayKey: '2026-12-05' });
    expect(prepHtml(trip, none)).toContain('You are on track');
  });
});

describe('the after view', () => {
  it('summarises and points to memories', () => {
    const html = afterHtml(trip, { tripDays: 10, bookings: 4 });
    expect(html).toContain('Trip complete');
    expect(html).toContain('10 days');
    expect(html).toContain('/album');
    expect(html).toContain('/wrapped');
  });
});

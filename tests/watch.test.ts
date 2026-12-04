// Watch companion core: the pure plan the phone precomputes for the
// wrist faces and complications. Fictional data throughout.

import { describe, expect, it } from 'vitest';
import {
  WATCH_TITLE_MAX,
  buildWatchPlan,
  watchFaceAt,
  watchHeadline,
  watchTimelineInstants,
} from '../src/core/watch';
import type { Day, Item, Trip } from '../src/core/types';

const ZONE = 'Europe/Lisbon';
const T = (id: string, start: string, end: string): Trip => ({
  id, title: 'Lisbon and Porto', startDate: start, endDate: end, destinations: [],
  createdBy: 'test', createdAtISO: '2026-01-01T00:00:00.000Z',
});
const D = (id: string, tripId: string, date: string): Day => ({ id, tripId, date, title: '', note: '' });
function I(id: string, startMin: number | null, title: string, over: Partial<Item> = {}): Item {
  return {
    id, tripId: 't1', dayId: 'd1', kind: 'anchor', title, notes: 'PRIVATE NOTE',
    startMin, endMin: startMin === null ? null : startMin + 60, durationMin: null,
    leaveByBufferMin: null, conditions: null, booking: null, branchId: null,
    branchOptionId: null, status: 'planned', sortOrder: 0, costAmount: 123456,
    costCurrency: 'EUR', createdBy: 'test', visibility: 'private',
    createdAtISO: '2026-01-01T00:00:00.000Z', ...over,
  };
}

const trips = [T('t1', '2027-05-13', '2027-05-21')];
const days = [D('d1', 't1', '2027-05-15')];
// Lisbon is UTC+1 in May, so local 09:00 is 08:00Z.
const at = (hh: number, mm = 0) => Date.parse(`2027-05-15T${String(hh - 1).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00Z`);
const items = [I('a', 540, 'Monastery'), I('b', 840, 'Tower', { endMin: 900 })];
const build = (extra = {}, its = items) =>
  buildWatchPlan(trips, days, its, '2027-05-15', '2027-05-15T07:00:00Z', { zone: ZONE, ...extra })!;

describe('the plan', () => {
  it('covers exactly one local day, gapless, from absolute instants', () => {
    const p = build();
    expect(p.validFromUtc).toBe('2027-05-14T23:00:00.000Z');
    expect(p.validUntilUtc).toBe('2027-05-15T23:00:00.000Z');
    expect(p.frames[0].fromUtc).toBe(p.validFromUtc);
    expect(p.frames[p.frames.length - 1].untilUtc).toBe(p.validUntilUtc);
    for (let i = 1; i < p.frames.length; i++) expect(p.frames[i].fromUtc).toBe(p.frames[i - 1].untilUtc);
  });

  it('walks before, now, between, now, done', () => {
    const p = build();
    expect(watchFaceAt(p, at(8))!.phase).toBe('before');
    expect(watchFaceAt(p, at(9, 30))!.phase).toBe('now');
    expect(watchFaceAt(p, at(11))!.phase).toBe('between');
    expect(watchFaceAt(p, at(14, 10))!.phase).toBe('now');
    expect(watchFaceAt(p, at(16))!.phase).toBe('done');
  });

  it('counts down to the next start, or the running block end', () => {
    const p = build();
    const before = watchFaceAt(p, at(8))!;
    expect(before.targetKind).toBe('start');
    expect(before.targetUtc).toBe('2027-05-15T08:00:00.000Z');
    expect(before.next!.title).toBe('Monastery');
    const now = watchFaceAt(p, at(9, 30))!;
    expect(now.targetKind).toBe('end');
    expect(now.next!.title).toBe('Tower');
    expect(now.blocksLeft).toBe(2);
    expect(watchFaceAt(p, at(16))!.targetUtc).toBeNull();
  });

  it('adds a leave phase when the caller supplies a leave by time', () => {
    const p = build({ leaveByMin: (i: Item) => (i.id === 'b' ? 800 : null) });
    expect(watchFaceAt(p, at(12))!.targetKind).toBe('leave');
    const leave = watchFaceAt(p, at(13, 25))!;
    expect(leave.phase).toBe('leave');
    expect(leave.targetKind).toBe('start');
    expect(watchHeadline(leave)).toBe('Time to leave');
  });

  it('ignores a leave by that is not before the start', () => {
    const p = build({ leaveByMin: () => 9999 });
    expect(p.frames.every((f) => f.phase !== 'leave')).toBe(true);
  });

  it('does not invent an end: an unended block runs to the next start', () => {
    const open = [I('a', 540, 'Walk', { endMin: null }), I('b', 840, 'Tower')];
    const p = build({}, open);
    const f = watchFaceAt(p, at(10))!;
    expect(f.phase).toBe('now');
    expect(f.targetUtc).toBeNull();
    expect(watchFaceAt(p, at(14, 10))!.current!.title).toBe('Tower');
  });

  it('skips dropped, done, branch scoped and untimed items', () => {
    const its = [
      I('a', 540, 'Kept'),
      I('b', 600, 'Dropped', { status: 'dropped' }),
      I('c', 620, 'Finished', { status: 'done' }),
      I('d', 640, 'Branch', { branchId: 'br1' }),
      I('e', null, 'Untimed'),
    ];
    const titles = build({}, its).frames.flatMap((f) => [f.current?.title, f.next?.title]);
    expect(titles.filter(Boolean).every((t) => t === 'Kept')).toBe(true);
  });

  it('upcoming and missing-day plans carry no frames, and show no face', () => {
    const up = buildWatchPlan([T('t2', '2027-06-01', '2027-06-05')], [], [], '2027-05-15', 'x', { zone: ZONE })!;
    expect(up.state).toBe('upcoming');
    expect(watchFaceAt(up, at(10))).toBeNull();
    const miss = buildWatchPlan(trips, [], items, '2027-05-15', 'x', { zone: ZONE })!;
    expect(miss.state).toBe('missing-day');
    expect(miss.frames).toEqual([]);
  });

  it('no trip, or no zone, means no plan', () => {
    expect(buildWatchPlan([], [], [], '2027-05-15', 'x', { zone: ZONE })).toBeNull();
    expect(buildWatchPlan(trips, days, items, '2027-05-15', 'x', { zone: '' })).toBeNull();
  });
});

describe('freshness', () => {
  it('is the placeholder outside the plan day, and for an unknown version', () => {
    const p = build();
    expect(watchFaceAt(p, Date.parse('2027-05-14T22:59:00Z'))).toBeNull();
    expect(watchFaceAt(p, Date.parse('2027-05-15T23:00:00Z'))).toBeNull();
    expect(watchFaceAt({ ...p, version: 2 as never }, at(10))).toBeNull();
    expect(watchFaceAt(null, at(10))).toBeNull();
  });

  it('lists the boundaries still ahead for complication timelines', () => {
    const p = build();
    const ahead = watchTimelineInstants(p, at(10));
    expect(ahead.length).toBeGreaterThan(0);
    expect(ahead.every((iso) => Date.parse(iso) > at(10))).toBe(true);
  });

  it('keeps the right instants across a spring forward day', () => {
    const t = [T('t1', '2027-03-27', '2027-03-30')];
    const d = [D('d1', 't1', '2027-03-28')];
    const p = buildWatchPlan(t, d, [I('a', 540, 'Walk')], '2027-03-28', 'x', { zone: ZONE })!;
    expect(Date.parse(p.validUntilUtc) - Date.parse(p.validFromUtc)).toBe(23 * 3_600_000);
    expect(p.frames.find((f) => f.next?.title === 'Walk')!.next!.startUtc).toBe('2027-03-28T08:00:00.000Z');
  });
});

describe('privacy: an allowlist, built field by field', () => {
  const secret = [
    I('a', 540, 'Brunch ZXQ12345 at 12 Rua Fictícia', {
      kind: 'booking',
      booking: { subtype: 'hotel', confirmationCode: 'ZXQ12345' } as never,
    }),
  ];
  it('never carries notes, costs, bookings, ids or other fields', () => {
    const json = JSON.stringify(build({}, secret));
    expect(json).not.toContain('PRIVATE NOTE');
    expect(json).not.toContain('123456');
    expect(json).not.toContain('confirmationCode');
    expect(json).not.toContain('"id"');
    expect(json).not.toContain('createdBy');
    expect(json).not.toContain('t1');
  });
  it('hides titles behind kind words on request', () => {
    const json = JSON.stringify(build({ hideTitles: true }, secret));
    expect(json).not.toContain('ZXQ12345');
    expect(json).toContain('Booking');
  });
  it('truncates long titles for the small screen', () => {
    const long = [I('a', 540, 'x'.repeat(200))];
    const f = watchFaceAt(build({}, long), at(8))!;
    expect(f.next!.title.length).toBeLessThanOrEqual(WATCH_TITLE_MAX);
  });
  it('refuses a malformed emergency number rather than repairing it', () => {
    expect(build({ help: { emergencyNumber: '112', placeLabel: 'Portugal' } }).help).toEqual({
      emergencyNumber: '112', placeLabel: 'Portugal',
    });
    expect(build({ help: { emergencyNumber: '<b>112</b>', placeLabel: 'Portugal' } }).help).toBeNull();
    expect(build({ help: { emergencyNumber: null, placeLabel: 'Portugal' } }).help).toBeNull();
  });
});

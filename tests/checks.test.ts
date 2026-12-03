import { describe, expect, it } from 'vitest';
import type { BookingDetails, Check, Day, Item } from '../src/core/types';
import {
  cancellationDecisionReport,
  cancellationDecisions,
  checkTouchesDay,
  dueToday,
  dueWithin,
  forDay,
  overdue,
  readinessForDay,
  sortChecks,
  splitChecks,
} from '../src/core/checks';

let seq = 0;

function check(over: Partial<Check> = {}): Check {
  seq += 1;
  return {
    id: 'chk_' + seq,
    tripId: 'trip_1',
    dayId: null,
    itemId: null,
    title: 'Check ' + seq,
    deadline: '2024-05-01',
    done: false,
    createdBy: 'user_1',
    createdAtISO: new Date(Date.UTC(2024, 3, 1) + seq * 1000).toISOString(),
    ...over,
  };
}
function item(over: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'itm_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Item ' + seq,
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'shared',
    createdAtISO: '2024-04-01T00:00:00.000Z',
    ...over,
  };
}

const ids = (list: Check[]) => list.map((c) => c.id);

describe('overdue', () => {
  it('excludes completed checks', () => {
    const open = check({ deadline: '2024-04-28' });
    const done = check({ deadline: '2024-04-27', done: true });
    const today = check({ deadline: '2024-05-01' });
    expect(ids(overdue([open, done, today], '2024-05-01T12:00:00Z'))).toEqual([open.id]);
  });
});

describe('dueToday', () => {
  it('includes the check from the first to the last instant of the deadline day', () => {
    const c = check({ deadline: '2024-05-01' });
    expect(ids(dueToday([c], '2024-05-01T00:00:00.000Z'))).toEqual([c.id]);
    expect(ids(dueToday([c], '2024-05-01T23:59:59.999Z'))).toEqual([c.id]);
  });
  it('excludes the check on either side of the boundary', () => {
    const c = check({ deadline: '2024-05-01' });
    expect(dueToday([c], '2024-04-30T23:59:59.999Z')).toEqual([]);
    expect(dueToday([c], '2024-05-02T00:00:00.000Z')).toEqual([]);
    expect(ids(overdue([c], '2024-05-02T00:00:00.000Z'))).toEqual([c.id]);
  });
  it('reads now as an instant (current UTC seam)', () => {
    const c = check({ deadline: '2024-05-01' });
    // 20:00 at -07:00 is 03:00 UTC on May 2.
    expect(dueToday([c], '2024-05-01T20:00:00-07:00')).toEqual([]);
  });
  it('rejects a now without Z or an offset', () => {
    const c = check({ deadline: '2024-05-01' });
    expect(() => dueToday([c], '2024-05-01T12:00:00')).toThrow(RangeError);
  });
  it('excludes completed checks', () => {
    const c = check({ deadline: '2024-05-01', done: true });
    expect(dueToday([c], '2024-05-01T12:00:00Z')).toEqual([]);
  });
});

describe('dueWithin', () => {
  it('includes deadline days overlapping the window and skips overdue', () => {
    const late = check({ deadline: '2024-04-30' });
    const today = check({ deadline: '2024-05-01' });
    const tomorrow = check({ deadline: '2024-05-02' });
    const later = check({ deadline: '2024-05-03' });
    const result = dueWithin([late, today, tomorrow, later], '2024-05-01T10:00:00Z', 24);
    expect(ids(result)).toEqual([today.id, tomorrow.id]);
  });
  // Code pass round 2, slice 2, Claude 8: the boundary behavior of
  // dueWithin(checks, now, 0) against dueToday is pinned, not
  // assumed. A deadline day's window is end exclusive, so at the
  // exact instant the day ends both selectors have moved on.
  it('matches dueToday at the exact instants a deadline day begins and ends', () => {
    const may1 = check({ deadline: '2024-05-01' });
    const may2 = check({ deadline: '2024-05-02' });
    const all = [may1, may2];
    const atStart = '2024-05-01T00:00:00.000Z';
    expect(ids(dueWithin(all, atStart, 0))).toEqual(ids(dueToday(all, atStart)));
    expect(ids(dueWithin(all, atStart, 0))).toEqual([may1.id]);
    const atEnd = '2024-05-02T00:00:00.000Z'; // the instant May 1 ends
    expect(ids(dueWithin(all, atEnd, 0))).toEqual(ids(dueToday(all, atEnd)));
    expect(ids(dueWithin(all, atEnd, 0))).toEqual([may2.id]);
    const justBeforeEnd = '2024-05-01T23:59:59.999Z';
    expect(ids(dueWithin(all, justBeforeEnd, 0))).toEqual([may1.id]);
  });
});

describe('deadline reading', () => {
  // Code pass round 2, slice 2, GPT 4: a deadline parses only as
  // exactly a date or a well formed datetime, after trimming.
  const NOW = '2024-05-01T12:00:00Z';
  it('accepts a well formed datetime and reads only its date part', () => {
    const withSeconds = check({ deadline: '2024-05-01T23:59:00' });
    const noSeconds = check({ deadline: '2024-05-01T23:59' });
    const zoned = check({ deadline: '2024-05-01T23:30:00Z' });
    expect(ids(dueToday([withSeconds, noSeconds, zoned], NOW))).toEqual(
      expect.arrayContaining([withSeconds.id, noSeconds.id, zoned.id]),
    );
  });
  it('ignores surrounding whitespace', () => {
    const padded = check({ deadline: ' 2024-05-01 ' });
    expect(ids(dueToday([padded], NOW))).toEqual([padded.id]);
  });
  it('rejects garbage after a valid date prefix', () => {
    const suffixed = check({ deadline: '2024-05-01 garbage' });
    const trailed = check({ deadline: '2024-05-01T12:00junk' });
    expect(dueToday([suffixed, trailed], NOW)).toEqual([]);
    // And it is not silently read as that date later either.
    expect(overdue([suffixed, trailed], '2024-05-03T12:00:00Z')).toEqual([]);
  });
  it('rejects an impossible time of day and an impossible date', () => {
    const badTime = check({ deadline: '2024-05-01T25:00' });
    const badDate = check({ deadline: '2024-02-30' });
    expect(dueToday([badTime], NOW)).toEqual([]);
    expect(dueToday([badDate], '2024-02-29T12:00:00Z')).toEqual([]);
  });
});

describe('forDay', () => {
  const day1: Day = { id: 'day_1', tripId: 'trip_1', date: '2024-05-01', title: 'One', note: '' };
  const day2: Day = { id: 'day_2', tripId: 'trip_1', date: '2024-05-02', title: 'Two', note: '' };
  it('filters to the day, using item linkage only when dayId is null', () => {
    const onDay = item({ dayId: 'day_1' });
    const direct = check({ dayId: 'day_1' });
    const viaItem = check({ dayId: null, itemId: onDay.id });
    const otherDayWins = check({ dayId: 'day_2', itemId: onDay.id });
    const doneOnDay = check({ dayId: 'day_1', done: true });
    const unattached = check({ dayId: null });
    const all = [direct, viaItem, otherDayWins, doneOnDay, unattached];
    expect(ids(forDay(all, day1, [onDay]))).toEqual([direct.id, viaItem.id]);
    expect(ids(forDay(all, day1))).toEqual([direct.id]);
    expect(ids(forDay(all, day2, [onDay]))).toEqual([otherDayWins.id]);
  });
  it('never returns a check from another trip, however its dayId or item reads', () => {
    const onDay = item({ dayId: 'day_1' });
    const foreignDirect = check({ tripId: 'trip_2', dayId: 'day_1' });
    const foreignViaItem = check({ tripId: 'trip_2', dayId: null, itemId: onDay.id });
    expect(forDay([foreignDirect, foreignViaItem], day1, [onDay])).toEqual([]);
  });
  it('agrees with checkTouchesDay on membership, apart from done state', () => {
    const onDay = item({ dayId: 'day_1' });
    const cases = [
      check({ dayId: 'day_1' }),
      check({ dayId: null, itemId: onDay.id }),
      check({ dayId: 'day_2', itemId: onDay.id }),
      check({ dayId: null }),
      check({ tripId: 'trip_2', dayId: 'day_1' }),
      check({ tripId: 'trip_2', dayId: null, itemId: onDay.id }),
    ];
    const byId = new Map([[onDay.id, onDay]]);
    for (const c of cases) {
      expect(forDay([c], day1, [onDay]).length === 1).toBe(checkTouchesDay(c, day1, byId));
    }
    // A done check is a member by checkTouchesDay and excluded by forDay.
    const done = check({ dayId: 'day_1', done: true });
    expect(checkTouchesDay(done, day1, byId)).toBe(true);
    expect(forDay([done], day1, [onDay])).toEqual([]);
  });
});

describe('sortChecks', () => {
  it('sorts by deadline, then creation order', () => {
    const b = check({ deadline: '2024-05-02' });
    const a1 = check({ deadline: '2024-05-01' });
    const a2 = check({ deadline: '2024-05-01' });
    expect(ids(sortChecks([a2, b, a1]))).toEqual([a1.id, a2.id, b.id]);
  });
});

describe('readinessForDay', () => {
  const day: Day = { id: 'day_10', tripId: 'trip_1', date: '2024-05-10', title: 'Lisbon', note: '' };
  const items = [
    item({ dayId: 'day_10', kind: 'anchor', startMin: 9 * 60, endMin: 10 * 60 }),
    item({ dayId: 'day_10', kind: 'booking', startMin: 18 * 60, endMin: 21 * 60 }),
    item({ dayId: 'day_10', kind: 'bench', durationMin: 90 }),
  ];
  const now = '2024-05-01T12:00:00Z';
  it('separates action required from missing information', () => {
    const late = check({ dayId: 'day_10', deadline: '2024-04-28', title: 'Pay deposit' });
    const lateUnknown = check({ dayId: 'day_10', deadline: '2024-04-29', title: 'Ferry time unknown' });
    const onTheDay = check({ dayId: 'day_10', deadline: '2024-05-10', title: 'Collect tickets' });
    const tbd = check({ dayId: 'day_10', deadline: '2024-05-20', title: 'Hotel address TBD' });
    const fine = check({ dayId: 'day_10', deadline: '2024-05-20', title: 'Print boarding passes' });
    const doneTbd = check({ dayId: 'day_10', deadline: '2024-05-20', title: 'Gate TBD', done: true });
    const otherDay = check({ dayId: 'day_11', deadline: '2024-05-20', title: 'Pickup TBD' });
    const r = readinessForDay([late, lateUnknown, onTheDay, tbd, fine, doneTbd, otherDay], now, day, items);
    expect(r.lastAnchor?.startMin).toBe(18 * 60);
    expect(r.referenceDate).toBe('2024-05-10');
    expect(r.actionRequired.map((e) => [e.check.id, e.reason])).toEqual([
      [late.id, 'overdue'],
      [lateUnknown.id, 'overdue'],
      [onTheDay.id, 'due-before-last-anchor'],
    ]);
    expect(r.missingInfo.map((e) => [e.check.id, e.marker])).toEqual([[tbd.id, 'tbd']]);
    expect(ids(r.onTrack)).toEqual([fine.id]);
    expect(r.ready).toBe(false);
    const action = new Set(r.actionRequired.map((e) => e.check.id));
    expect(r.missingInfo.some((e) => action.has(e.check.id))).toBe(false);
  });
  it('does not treat an ordinary question title as missing information', () => {
    const question = check({ dayId: 'day_10', deadline: '2024-05-20', title: 'Did we book the restaurant?' });
    const r = readinessForDay([question], now, day, items);
    expect(r.missingInfo).toEqual([]);
    expect(ids(r.onTrack)).toEqual([question.id]);
    expect(r.ready).toBe(true);
  });
  it('still flags genuinely unknown titles as missing information', () => {
    const doubleQ = check({ dayId: 'day_10', deadline: '2024-05-20', title: 'Pickup point ??' });
    const xxx = check({ dayId: 'day_10', deadline: '2024-05-20', title: 'Gate XXX' });
    const tbdTitle = check({ dayId: 'day_10', deadline: '2024-05-20', title: 'Hotel address TBD' });
    const r = readinessForDay([doubleQ, xxx, tbdTitle], now, day, items);
    expect(r.missingInfo.map((e) => [e.check.id, e.marker])).toEqual([
      [doubleQ.id, 'placeholder'],
      [xxx.id, 'placeholder'],
      [tbdTitle.id, 'tbd'],
    ]);
    expect(r.onTrack).toEqual([]);
    expect(r.ready).toBe(false);
  });
  it('ignores a check from another trip whose dayId names this day', () => {
    const foreign = check({ tripId: 'trip_2', dayId: 'day_10', deadline: '2024-04-28', title: 'Pay deposit' });
    const r = readinessForDay([foreign], now, day, items);
    expect(r.actionRequired).toEqual([]);
    expect(r.missingInfo).toEqual([]);
    expect(r.onTrack).toEqual([]);
    expect(r.ready).toBe(true);
  });
  it('moves the reference date when the last anchor starts past midnight', () => {
    const lateNight = [item({ dayId: 'day_10', kind: 'anchor', startMin: 1500, endMin: 1560 })];
    const nextDay = check({ dayId: 'day_10', deadline: '2024-05-11' });
    const r = readinessForDay([nextDay], now, day, lateNight);
    expect(r.referenceDate).toBe('2024-05-11');
    expect(r.actionRequired.map((e) => e.reason)).toEqual(['due-before-last-anchor']);
    expect(r.dayProblem).toBe(null);
  });
  // Code pass 3, slice 4, finding 4: an anchor startMin far past
  // the next midnight (or negative) is corrupt data; the reference
  // date offset is clamped to 0..1 so it cannot drag the
  // due-before-last-anchor comparison days into the future or past.
  it('clamps the reference date offset for an implausible anchor startMin', () => {
    const corrupt = [item({ dayId: 'day_10', kind: 'anchor', startMin: 4320, endMin: 4380 })];
    const twoDaysOut = check({ dayId: 'day_10', deadline: '2024-05-12' });
    const r = readinessForDay([twoDaysOut], now, day, corrupt);
    expect(r.referenceDate).toBe('2024-05-11');
    expect(r.actionRequired).toEqual([]);
    expect(ids(r.onTrack)).toEqual([twoDaysOut.id]);
    const negative = [item({ dayId: 'day_10', kind: 'anchor', startMin: -60, endMin: 30 })];
    const r2 = readinessForDay([], now, day, negative);
    expect(r2.referenceDate).toBe('2024-05-10');
  });
  // Code pass round 2, slice 2, Claude 3: a day whose own date
  // cannot be read surfaces a readiness problem instead of the
  // anchor rule being skipped in silence.
  it('reports an invalid day date as a day problem and never ready', () => {
    const brokenDay: Day = { ...day, date: '2024-02-30' };
    const late = check({ dayId: 'day_10', deadline: '2024-04-28', title: 'Pay deposit' });
    const onTheDay = check({ dayId: 'day_10', deadline: '2024-05-10', title: 'Collect tickets' });
    const r = readinessForDay([late, onTheDay], now, brokenDay, items);
    expect(r.dayProblem).toBe('invalid-day-date');
    expect(r.referenceDate).toBe(null);
    expect(r.ready).toBe(false);
    // The overdue rule does not rest on the day's date and still runs.
    expect(r.actionRequired.map((e) => [e.check.id, e.reason])).toEqual([
      [late.id, 'overdue'],
    ]);
    // The anchor rule cannot run without a reference date: the check
    // it would have caught is on track, not silently flagged.
    expect(ids(r.onTrack)).toEqual([onTheDay.id]);
    // The same check on the readable day is caught by the anchor rule.
    const ok = readinessForDay([onTheDay], now, day, items);
    expect(ok.dayProblem).toBe(null);
    expect(ok.actionRequired.map((e) => e.reason)).toEqual(['due-before-last-anchor']);
  });
});

describe('zone fallback diagnostic', () => {
  // 01:30 UTC on May 2 is still May 1 in New York (21:30 EDT), so the
  // UTC reading and the New York reading name different todays. A zone
  // the runtime cannot resolve must read exactly like UTC (the values
  // no zone gives) and must say so on the structured results, naming
  // the zone that failed; no zone at all reports nothing.
  const BAD_ZONE = 'Not/AZone';
  const NOW = '2024-05-02T01:30:00.000Z';

  it('dateKeyAt fallback values: an unresolvable zone reads as UTC, a resolved zone reads as itself', () => {
    const due = check({ deadline: '2024-05-02' });
    expect(ids(dueToday([due], NOW, BAD_ZONE))).toEqual([due.id]);
    expect(ids(dueToday([due], NOW))).toEqual([due.id]);
    expect(dueToday([due], NOW, 'America/New_York')).toEqual([]);
    const past = check({ deadline: '2024-05-01' });
    expect(ids(overdue([past], NOW, BAD_ZONE))).toEqual([past.id]);
    expect(overdue([past], NOW, 'America/New_York')).toEqual([]);
  });

  it('dayWindow fallback values: an unresolvable zone stands the UTC window instead of throwing', () => {
    const c = check({ deadline: '2024-05-02' });
    const now = '2024-05-01T23:30:00Z';
    // The UTC window for May 2 opens at 00:00Z, inside the hour; the
    // New York window opens at 04:00Z, outside it.
    expect(ids(dueWithin([c], now, 1, BAD_ZONE))).toEqual([c.id]);
    expect(ids(dueWithin([c], now, 1))).toEqual([c.id]);
    expect(dueWithin([c], now, 1, 'America/New_York')).toEqual([]);
  });

  it('splitChecks carries the diagnostic, naming the zone that failed', () => {
    const c = check({ deadline: '2024-05-02' });
    const bad = splitChecks([c], NOW, '2024-05-10', BAD_ZONE);
    expect(ids(bad.today)).toEqual([c.id]);
    expect(bad.zoneFallback).toEqual({ zone: BAD_ZONE, frame: 'utc' });
    const resolved = splitChecks([c], NOW, '2024-05-10', 'America/New_York');
    expect(resolved.today).toEqual([]);
    expect(ids(resolved.beforeYouGo)).toEqual([c.id]);
    expect(resolved.zoneFallback).toBeNull();
    const none = splitChecks([c], NOW, '2024-05-10');
    expect(ids(none.today)).toEqual([c.id]);
    expect(none.zoneFallback).toBeNull();
  });

  it('readinessForDay carries the diagnostic on the same terms', () => {
    const day: Day = { id: 'day_10', tripId: 'trip_1', date: '2024-05-10', title: 'Lisbon', note: '' };
    const c = check({ dayId: 'day_10', deadline: '2024-05-01', title: 'Pay deposit' });
    const bad = readinessForDay([c], NOW, day, [], BAD_ZONE);
    expect(bad.actionRequired.map((e) => e.reason)).toEqual(['overdue']);
    expect(bad.zoneFallback).toEqual({ zone: BAD_ZONE, frame: 'utc' });
    const resolved = readinessForDay([c], NOW, day, [], 'America/New_York');
    expect(resolved.actionRequired.map((e) => e.reason)).toEqual(['due-before-last-anchor']);
    expect(resolved.zoneFallback).toBeNull();
    const none = readinessForDay([c], NOW, day, []);
    expect(none.actionRequired.map((e) => e.reason)).toEqual(['overdue']);
    expect(none.zoneFallback).toBeNull();
  });
});

// Code pass round 2, slice 2: cancellation decision integrity.
// Rejected records are returned with reasons instead of silent
// continues (Claude 6, GPT 8), a negative recorded amount is never
// a keep cost (Claude 7), and the sourceRef fallback only follows
// values the booking itself corroborates as an item link (Claude 5).
// All data fictional.

function bookingDetails(over: Partial<BookingDetails> = {}): BookingDetails {
  return {
    subtype: 'hotel',
    provider: 'Fictional Stays',
    reference: 'FICT-123',
    address: '1 Invented Street',
    cutoffs: [],
    checkInDate: '2027-04-10',
    checkOutDate: '2027-04-12',
    nights: 2,
    cancellationDeadlineISO: '2027-04-01',
    cancellationPolicy: 'FICTIONAL POLICY SNIPPET never rendered',
    ...over,
  };
}

function bookingItem(over: Partial<Item> = {}, details: Partial<BookingDetails> = {}): Item {
  return item({
    kind: 'booking',
    title: 'Hotel Fictional',
    costAmount: 240,
    costCurrency: 'EUR',
    booking: bookingDetails(details),
    ...over,
  });
}

function cancelCheckFor(it: Item, over: Partial<Check> = {}): Check {
  return check({
    dayId: it.dayId,
    itemId: it.id,
    title: 'Cancellation deadline: ' + it.title,
    deadline: '2027-04-01',
    generated: true,
    sourceRef: it.id,
    ...over,
  });
}

const DECISION_NOW = '2027-04-01T12:00:00Z'; // the deadline day itself

describe('cancellationDecisionReport rejections', () => {
  it('records a deadline mismatch as a rejection, and never auto chooses a deadline', () => {
    const it1 = bookingItem({}, { cancellationDeadlineISO: '2027-04-02' });
    const c = cancelCheckFor(it1); // check deadline stays 2027-04-01
    const report = cancellationDecisionReport([c], [it1], DECISION_NOW);
    expect(report.decisions).toEqual([]);
    expect(report.rejected).toHaveLength(1);
    expect(report.rejected[0].reason).toBe('deadline-mismatch');
    expect(report.rejected[0].check.id).toBe(c.id);
    expect(report.rejected[0].item.id).toBe(it1.id);
    expect(cancellationDecisions([c], [it1], DECISION_NOW)).toEqual([]);
  });

  it('records an unreadable printed deadline as booking-deadline-invalid', () => {
    const it1 = bookingItem({}, { cancellationDeadlineISO: '2027-13-40' });
    const c = cancelCheckFor(it1);
    const report = cancellationDecisionReport([c], [it1], DECISION_NOW);
    expect(report.decisions).toEqual([]);
    expect(report.rejected.map((r) => r.reason)).toEqual(['booking-deadline-invalid']);
    expect(report.rejected[0].item.id).toBe(it1.id);
  });

  it('records a booking whose details failed to parse as booking-details-missing', () => {
    const it1 = bookingItem({ booking: null });
    const c = cancelCheckFor(it1);
    const report = cancellationDecisionReport([c], [it1], DECISION_NOW);
    expect(report.decisions).toEqual([]);
    expect(report.rejected.map((r) => r.reason)).toEqual(['booking-details-missing']);
    expect(report.rejected[0].check.id).toBe(c.id);
  });

  it('records no rejection for a dropped booking or a link to a non booking item', () => {
    const dropped = bookingItem({ status: 'dropped' }, { cancellationDeadlineISO: '2027-04-02' });
    const droppedReport = cancellationDecisionReport(
      [cancelCheckFor(dropped)],
      [dropped],
      DECISION_NOW,
    );
    expect(droppedReport.decisions).toEqual([]);
    expect(droppedReport.rejected).toEqual([]);
    const anchor = item({ kind: 'anchor' });
    const anchorCheck = cancelCheckFor(anchor);
    const anchorReport = cancellationDecisionReport([anchorCheck], [anchor], DECISION_NOW);
    expect(anchorReport.decisions).toEqual([]);
    expect(anchorReport.rejected).toEqual([]);
  });
});

describe('cancellationDecisionReport sourceRef fallback', () => {
  it('follows the fallback when the booking printed deadline corroborates the link', () => {
    const it1 = bookingItem();
    const c = cancelCheckFor(it1, { itemId: null });
    const report = cancellationDecisionReport([c], [it1], DECISION_NOW);
    expect(report.decisions).toHaveLength(1);
    expect(report.decisions[0].item.id).toBe(it1.id);
    expect(report.rejected).toEqual([]);
  });

  it('does not follow the fallback when the booking carries no printed deadline', () => {
    const it1 = bookingItem({}, { cancellationDeadlineISO: undefined });
    const c = cancelCheckFor(it1, { itemId: null });
    const report = cancellationDecisionReport([c], [it1], DECISION_NOW);
    expect(report.decisions).toEqual([]);
    expect(report.rejected).toEqual([]);
  });

  it('does not let a rule id that collides with an item id link by sourceRef alone', () => {
    const it1 = bookingItem({ id: 'entry_rule_visa' }, { cancellationDeadlineISO: undefined });
    const c = cancelCheckFor(it1, { itemId: null, sourceRef: 'entry_rule_visa' });
    const report = cancellationDecisionReport([c], [it1], DECISION_NOW);
    expect(report.decisions).toEqual([]);
    expect(report.rejected).toEqual([]);
  });

  it('an itemId link needs no corroboration: no printed deadline still decides', () => {
    const it1 = bookingItem({}, { cancellationDeadlineISO: undefined });
    const c = cancelCheckFor(it1);
    const report = cancellationDecisionReport([c], [it1], DECISION_NOW);
    expect(report.decisions).toHaveLength(1);
    expect(report.rejected).toEqual([]);
  });
});

describe('cancellation keep cost amounts', () => {
  it('never returns a negative balance due as a keep cost: falls back to the total', () => {
    const it1 = bookingItem({}, { balanceDueAmount: -50, balanceDueCurrency: 'EUR' });
    const out = cancellationDecisions([cancelCheckFor(it1)], [it1], DECISION_NOW);
    expect(out).toHaveLength(1);
    expect(out[0].keepCost).toEqual({ amount: 240, currency: 'EUR', basis: 'total' });
  });

  it('returns no keep cost when every recorded amount is negative', () => {
    const it1 = bookingItem({ costAmount: -240 }, { balanceDueAmount: -50 });
    const out = cancellationDecisions([cancelCheckFor(it1)], [it1], DECISION_NOW);
    expect(out).toHaveLength(1);
    expect(out[0].keepCost).toBeNull();
  });

  it('treats a zero balance due as a real keep cost of zero', () => {
    const it1 = bookingItem({}, { balanceDueAmount: 0, balanceDueCurrency: 'EUR' });
    const out = cancellationDecisions([cancelCheckFor(it1)], [it1], DECISION_NOW);
    expect(out[0].keepCost).toEqual({ amount: 0, currency: 'EUR', basis: 'balance-due' });
  });
});

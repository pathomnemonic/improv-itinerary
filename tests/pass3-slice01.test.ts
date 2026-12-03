// Pass 3, slice 01 (core foundations) verified major findings.
// Each test below fails on unmodified master and passes with the fix.
import { describe, it, expect } from 'vitest';
import { parseDateText } from '../src/core/time';
import { matchBenchItem, rankBench, type BenchContext } from '../src/core/bench';
import { offsetMinutesAt, zoneFor } from '../src/core/tz';
import type { Item } from '../src/core/types';

const ctx: BenchContext = { energy: 'medium', weather: 'unknown', indoorsOnly: false };

function benchItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'item_probe',
    tripId: 'trip_probe',
    dayId: 'day_probe',
    kind: 'bench',
    title: 'Harbor museum visit',
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: 60,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 1,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_probe',
    visibility: 'private',
    createdAtISO: '2027-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('finding 1: caller order plus an invalid first numeric token', () => {
  it('falls through to a named date in the same text instead of returning null', () => {
    // "04/31/2027" is not a real date under MDY (April has 30 days);
    // the named date that follows it is the readable one.
    expect(parseDateText('Depart 04/31/2027, printed again as April 30, 2027', 'MDY')).toBe('2027-04-30');
  });
});

describe('finding 2: every numeric token is tried, not only the first', () => {
  it('reaches a later valid numeric token after an invalid first one, with a caller order', () => {
    expect(parseDateText('Out 04/31/2027, back 05/01/2027', 'MDY')).toBe('2027-05-01');
  });

  it('reaches a later self disambiguating numeric token with no caller order', () => {
    expect(parseDateText('Out 04/31/2027, back 30/04/2027')).toBe('2027-04-30');
  });

  it('still refuses a bare ambiguous numeric date', () => {
    expect(parseDateText('01/02/2027')).toBeNull();
  });
});

describe('finding 11: a negative derived gap does not throw out of bench ranking', () => {
  it('rankBench clamps a negative gap to zero and reports no fit', () => {
    const ranked = rankBench([benchItem()], -30, ctx);
    expect(ranked).toHaveLength(1);
    expect(ranked[0].verdict).toBe('does-not-fit');
  });

  it('matchBenchItem clamps a negative gap the same way', () => {
    const match = matchBenchItem(benchItem(), -30, ctx);
    expect(match.verdict).toBe('does-not-fit');
  });

  it('a non finite gap still throws', () => {
    expect(() => rankBench([benchItem()], Number.NaN, ctx)).toThrow(RangeError);
  });
});

describe('finding 12: both Istanbul airports use the canonical zone', () => {
  it('SAW resolves to Europe/Istanbul, the same zone string as IST', () => {
    expect(zoneFor('SAW')).toBe('Europe/Istanbul');
    expect(zoneFor('SAW')).toBe(zoneFor('IST'));
  });

  it('SAW and IST offsets agree at a summer and a winter instant', () => {
    expect(offsetMinutesAt('SAW', '2027-07-15T12:00:00Z')).toBe(offsetMinutesAt('IST', '2027-07-15T12:00:00Z'));
    expect(offsetMinutesAt('SAW', '2027-01-15T12:00:00Z')).toBe(offsetMinutesAt('IST', '2027-01-15T12:00:00Z'));
  });
});

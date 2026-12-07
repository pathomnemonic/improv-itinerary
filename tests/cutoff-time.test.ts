import { describe, expect, it } from 'vitest';
import { cutoffOnDay, DATE_ONLY_CUTOFF_MINUTE, isRealDate, resolveCutoff } from '../src/core/cutoff-time';

describe('cutoff-time', () => {
  it('checks real month lengths, including leap years', () => {
    expect(isRealDate(2027, 2, 31)).toBe(false);
    expect(isRealDate(2027, 2, 29)).toBe(false);
    expect(isRealDate(2028, 2, 29)).toBe(true);
    expect(isRealDate(2100, 2, 29)).toBe(false);
    expect(isRealDate(2027, 4, 31)).toBe(false);
    expect(resolveCutoff('2027-02-31')).toBeNull();
    expect(resolveCutoff('2027-02-31T10:00')).toBeNull();
    expect(resolveCutoff('2027-02-31T10:00:00Z')).toBeNull();
  });

  it('reads a date only cutoff as an explicit end of day', () => {
    const r = resolveCutoff('2027-03-21')!;
    expect(r.hasTime).toBe(false);
    expect(r.minuteOfDay).toBe(DATE_ONLY_CUTOFF_MINUTE);
  });

  it('accepts fractional seconds on both datetime forms', () => {
    expect(resolveCutoff('2027-03-21T07:40:00.000Z')).not.toBeNull();
    const local = resolveCutoff('2027-03-21T07:40:00.250')!;
    expect(local.minuteOfDay).toBe(7 * 60 + 40);
  });

  it('normalises every space and a bare two digit offset', () => {
    const a = resolveCutoff('2027-03-21 07:40:00+05:30', 'UTC')!;
    expect(a.dateKey).toBe('2027-03-21');
    expect(a.minuteOfDay).toBe(2 * 60 + 10);
    const b = resolveCutoff('2027-03-21T10:00+05', 'UTC')!;
    expect(b.minuteOfDay).toBe(5 * 60);
    expect(resolveCutoff('2027-03-21 07:40 00')).toBeNull();
  });

  it('keeps seconds so cutoffs in one minute order correctly', () => {
    const early = resolveCutoff('2027-03-21T07:40:05')!;
    const late = resolveCutoff('2027-03-21T07:40:50')!;
    expect(early.minuteOfDay).toBe(late.minuteOfDay);
    expect(early.secondOfDay).toBeLessThan(late.secondOfDay);
  });

  it('only counts on its own day and rejects impossible clocks and trailing text', () => {
    expect(cutoffOnDay('2027-03-21T07:40', '2027-03-22')).toBeNull();
    expect(cutoffOnDay('2027-03-21T07:40', '2027-03-21')).not.toBeNull();
    expect(resolveCutoff('2027-03-21T25:99')).toBeNull();
    expect(resolveCutoff('2027-03-21T07:40 tomorrow')).toBeNull();
  });
});

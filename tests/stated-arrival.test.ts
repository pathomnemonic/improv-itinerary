import { describe, expect, it } from 'vitest';
import { arrivalDayStatedIn, datesStatedIn } from '../src/core/stated-arrival';

// Code pass 3, slice 4, finding 6: the date scan and arrival day
// stated predicate formerly duplicated in core/needs-check.ts and
// core/now-mode.ts now live in one shared module. These tests pin
// the shared behavior both derivations rely on; all text is
// fictional sample wording.
describe('stated-arrival shared scan', () => {
  it('reads stated dates in the ordinary confirmation formats', () => {
    expect(datesStatedIn('Departs April 11, 2027, returns 2027-04-14')).toEqual([
      '2027-04-11',
      '2027-04-14',
    ]);
    expect(datesStatedIn('Arrives 3 May 2027')).toEqual(['2027-05-03']);
    expect(datesStatedIn('No dates here')).toEqual([]);
  });

  it('treats a printed arrival date, a +1/+2 marker, or next/following day as stated', () => {
    expect(arrivalDayStatedIn('Arrives April 12, 2027 at noon', '2027-04-12')).toBe(true);
    expect(arrivalDayStatedIn('Overnight service (+1)', '2027-04-12')).toBe(true);
    expect(arrivalDayStatedIn('Arrives +2 days later', '2027-04-13')).toBe(true);
    expect(arrivalDayStatedIn('You arrive the next day', '2027-04-12')).toBe(true);
    expect(arrivalDayStatedIn('You arrive the following day', '2027-04-12')).toBe(true);
  });

  it('does not treat an unrelated date or wording as a stated arrival day', () => {
    expect(arrivalDayStatedIn('Departs April 11, 2027 at noon', '2027-04-12')).toBe(false);
    expect(arrivalDayStatedIn('Arrives later that week', '2027-04-12')).toBe(false);
  });
});

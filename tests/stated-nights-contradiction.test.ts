import { describe, expect, it } from 'vitest';
import { parseTier1, parseAirbnbStay, type ParsedStay } from '../src/parse/tier1';

function stays(text: string): ParsedStay[] {
  return parseTier1(text).bookings.filter((b): b is ParsedStay => b.kind === 'hotel');
}

describe('fix/stated-nights-contradiction (GPT 14)', () => {
  describe('fractional night count is not read as an integer', () => {
    it('rejects "1.5 nights" which would otherwise contribute 5', () => {
      // "1.5 nights" should not contribute the count 5; the fractional
      // token contributes no count at all, and the stay reads normally.
      const text = [
        'Mountain Lodge',
        'Check-in: 10 March 2027',
        'Check-out: 12 March 2027',
        '1.5 nights',
      ].join('\n');
      // Without the fix, "1.5 nights" contributes 5 (not 2), which
      // contradicts the computed 2 nights and the stay is rejected.
      // With the fix, "1.5 nights" contributes nothing (fractional),
      // so the stay reads with 2 computed nights.
      const found = stays(text);
      expect(found).toHaveLength(1);
      expect(found[0].nights).toBe(2);
    });

    it('still reads an integer stated count normally', () => {
      const text = [
        'Mountain Lodge',
        'Check-in: 10 March 2027',
        'Check-out: 12 March 2027',
        '2 nights',
      ].join('\n');
      const found = stays(text);
      expect(found).toHaveLength(1);
      expect(found[0].nights).toBe(2);
    });
  });

  describe('all distinct stated counts must agree', () => {
    it('rejects a stay where one stated count agrees but another disagrees', () => {
      // Before the fix, includes() let this pass because 3 matches.
      // After the fix, every() rejects because 5 !== 3.
      const text = [
        'Beach Resort',
        'Check-in: 10 March 2027',
        'Check-out: 13 March 2027',
        '3 nights',
        'Originally booked for 5 nights',
      ].join('\n');
      const found = stays(text);
      expect(found).toHaveLength(0);
    });

    it('accepts a stay where all stated counts agree', () => {
      const text = [
        'Beach Resort',
        'Check-in: 10 March 2027',
        'Check-out: 13 March 2027',
        '3 nights',
        'Duration: 3 nights',
      ].join('\n');
      const found = stays(text);
      expect(found).toHaveLength(1);
      expect(found[0].nights).toBe(3);
    });

    it('rejects when the only stated count disagrees', () => {
      const text = [
        'Beach Resort',
        'Check-in: 10 March 2027',
        'Check-out: 13 March 2027',
        '5 nights',
      ].join('\n');
      const found = stays(text);
      expect(found).toHaveLength(0);
    });
  });

  describe('labelledStayDates fractional guard', () => {
    it('does not let a fractional night count block an Airbnb stay', () => {
      const text = [
        'Airbnb',
        'Listing: Cozy Cabin',
        'Check-in: Mar 10, 2027',
        'Check-out: Mar 12, 2027',
        '1.5 nights',
      ].join('\n');
      const stay = parseAirbnbStay(text);
      // With the fix, "1.5 nights" contributes nothing; the stay parses.
      expect(stay).not.toBeNull();
      expect(stay?.nights).toBe(2);
    });

    it('rejects an Airbnb stay with disagreeing stated counts', () => {
      const text = [
        'Airbnb',
        'Listing: Cozy Cabin',
        'Check-in: Mar 10, 2027',
        'Check-out: Mar 12, 2027',
        '2 nights',
        'Extended to 4 nights',
      ].join('\n');
      const stay = parseAirbnbStay(text);
      expect(stay).toBeNull();
    });
  });
});

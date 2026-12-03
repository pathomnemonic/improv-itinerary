import { describe, expect, it } from 'vitest';
import { parseTier1 } from '../src/parse/tier1';
import type { ParsedTransport } from '../src/parse/tier1';

// ---------------------------------------------------------------------------
// fix/ferry-coupon-precedence (GPT 4, code-pass-02-slice-38,
// Dec 1, 2026): when coupon headers are present, parseFerryCoupons
// claims the document; parseFerrySingleLeg runs only when no coupon
// headers exist.
//
// The defect: parseFerryLegs tried the single leg shape first. A
// coupon document whose first section carries a labeled "Route:"
// line and a "Departure:" label satisfies the single leg gates, so
// the whole document collapsed to one leg dated the first coupon's
// date and the coupons never ran.
//
// The existing coupon tests never exercised this shape: their route
// lines are bare ("Lisbon → Madrid"), which the single leg route
// gate (a "Route:" or "Rutan:" label) never matches, so they passed
// with and without the fix. This file pins the labeled shape.
// Added at apply time, Dec 1, 2026, after the model's "no test
// changes needed" claim was checked against that coverage.
// ---------------------------------------------------------------------------

function ferryLegs(text: string): ParsedTransport[] {
  return parseTier1(text).bookings.filter(
    (b): b is ParsedTransport => b.kind === 'transport' && b.mode === 'ferry',
  );
}

// Two coupons, and the first section ALSO satisfies the single leg
// gates: a labeled "Route:" line and a "Departure:" label.
const LABELED_COUPONS = [
  'Ferry coupons',
  'Coupon 1',
  'Route: Lisbon → Madrid',
  'Date: 14 March 2027',
  'Departure: 23:30',
  'Arrival: 00:30',
  'Coupon 2',
  'Route: Madrid → Lisbon',
  'Date: 21 March 2027',
  'Departure: 22:00',
  'Arrival: 23:15',
].join('\n');

describe('ferry coupon precedence (fix/ferry-coupon-precedence)', () => {
  it('a coupon document with a labeled first section yields one leg per coupon, not one collapsed leg', () => {
    const legs = ferryLegs(LABELED_COUPONS);
    // Before the fix this was a single leg dated 2027-03-14.
    expect(legs.length).toBe(2);

    expect(legs[0].dateIso).toBe('2027-03-14');
    expect(legs[0].departMin).toBe(23 * 60 + 30);
    expect(legs[0].arriveMin).toBe(30);
    expect(legs[0].arriveDateIso).toBe('2027-03-15');

    expect(legs[1].dateIso).toBe('2027-03-21');
    expect(legs[1].departMin).toBe(22 * 60);
    expect(legs[1].arriveMin).toBe(23 * 60 + 15);
  });
});

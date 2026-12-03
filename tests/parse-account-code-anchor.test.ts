import { describe, expect, it } from 'vitest';
import { parseTier1 } from '../src/parse/tier1';
import type { ParsedFlight } from '../src/parse/tier1';

function flights(text: string): ParsedFlight[] {
  return parseTier1(text).bookings.filter((b): b is ParsedFlight => b.kind === 'flight');
}

// Slice 18 defect 5 (Claude 2.1, GPT 5, run proven): the flight
// anchor accepted any lettered two character code, so a token a
// paste presents as another kind of identifier (an account code
// here) anchored a complete phantom flight out of the route line,
// date, and times that happened to follow it.
const ROUTE_AND_SCHEDULE = [
  'London (LHR) to Paris (CDG)',
  '14 March 2027',
  'Departure: 09:00',
  'Arrival: 11:00',
];

describe('non flight tokens anchor no flight (slice 18 defect 5)', () => {
  it('an account code line anchors no flight', () => {
    const text = ['AB123 is your account code', ...ROUTE_AND_SCHEDULE].join('\n');
    expect(flights(text)).toEqual([]);
  });

  it('an account code line anchors no flight over a bare code route', () => {
    const text = ['AB123 is your account code', 'LHR to CDG', ...ROUTE_AND_SCHEDULE.slice(1)].join('\n');
    expect(flights(text)).toEqual([]);
  });

  it('the spaced and hyphenated forms are excluded on labeled lines too', () => {
    expect(flights(['Account number: AB 123', ...ROUTE_AND_SCHEDULE].join('\n'))).toEqual([]);
    expect(flights(['Membership number AB-123', ...ROUTE_AND_SCHEDULE].join('\n'))).toEqual([]);
  });

  it('other identifier labels anchor no flight', () => {
    const labels = [
      'Your promo code is AB123',
      'Confirmation code: AB123',
      'Booking reference AB123',
      'Reservation number: AB123',
      'Record locator AB123',
      'Customer number: AB123',
      'Loyalty account code AB123',
      'Order number: AB123',
      'Frequent flyer number AB123',
    ];
    for (const label of labels) {
      expect(flights([label, ...ROUTE_AND_SCHEDULE].join('\n')), label).toEqual([]);
    }
  });

  it('a genuine flight after an account code line still parses, and only it', () => {
    const text = [
      'AB123 is your account code',
      'BA456 London (LHR) to Paris (CDG)',
      '14 March 2027',
      'Departure: 09:00',
      'Arrival: 11:00',
    ].join('\n');
    const found = flights(text);
    expect(found.length).toBe(1);
    expect(found[0].flightNumber).toBe('BA456');
    expect(found[0].fromCode).toBe('LHR');
    expect(found[0].toCode).toBe('CDG');
  });

  it('an unknown carrier designator on a flight line still parses', () => {
    const text = ['ZZ123 London (LHR) to Paris (CDG)', ...ROUTE_AND_SCHEDULE.slice(1)].join('\n');
    const found = flights(text);
    expect(found.length).toBe(1);
    expect(found[0].flightNumber).toBe('ZZ123');
    expect(found[0].carrierName).toBe('ZZ');
  });
});

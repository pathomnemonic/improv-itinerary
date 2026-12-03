import { describe, expect, it } from 'vitest';
import { parseTier1 } from '../src/parse/tier1';
import type { ParsedFlight } from '../src/parse/tier1';

function flights(text: string): ParsedFlight[] {
return parseTier1(text).bookings.filter((b): b is ParsedFlight => b.kind === 'flight');
}

// ---------------------------------------------------------------------------
// fix/parse-flights-last-chunk-bound (GPT 10): the final chunk ends at
// the text's end, not at start + 700. A lone flight whose schedule
// prints beyond 700 characters from its number must parse identically
// whether or not another flight follows it.
// ---------------------------------------------------------------------------

describe('last flight chunk bound', () => {
  it('parses a lone flight whose schedule sits beyond 700 characters from its number', () => {
    // Build a confirmation where the route, date, and times are
    // pushed more than 700 characters past the flight number by
    // inserting filler lines between the number and the schedule.
    const filler = Array(40).fill('Passenger information line that pads the confirmation text out.').join('\n');
    const text = [
      'Airline booking confirmation',
      'Booking reference: TESTLC',
      'BA502',
      filler,
      'London Heathrow (LHR) to Lisbon (LIS)',
      'Friday 11 June 2027',
      'Departs: 07:40',
      'Arrives: 10:35',
    ].join('\n');

    // Verify the schedule is indeed more than 700 chars from the
    // flight number so the old cap would have dropped it.
    const flightNumberAt = text.indexOf('BA502');
    const departsAt = text.indexOf('Departs:');
    expect(departsAt - flightNumberAt).toBeGreaterThan(700);

    const found = flights(text);
    expect(found).toHaveLength(1);
    expect(found[0].flightNumber).toBe('BA502');
    expect(found[0].fromCode).toBe('LHR');
    expect(found[0].toCode).toBe('LIS');
    expect(found[0].dateIso).toBe('2027-06-11');
    expect(found[0].departMin).toBe(7 * 60 + 40);
    expect(found[0].arriveMin).toBe(10 * 60 + 35);
  });

  it('parses identically whether the long flight is alone or followed by another', () => {
    const filler = Array(40).fill('Passenger information line that pads the confirmation text out.').join('\n');
    const loneText = [
      'Airline booking confirmation',
      'Booking reference: TESTLC2',
      'BA502',
      filler,
      'London Heathrow (LHR) to Lisbon (LIS)',
      'Friday 11 June 2027',
      'Departs: 07:40',
      'Arrives: 10:35',
    ].join('\n');

    const pairedText = [
      loneText,
      'BA503 Lisbon (LIS) to London Heathrow (LHR)',
      'Saturday 12 June 2027',
      'Departs: 11:00',
      'Arrives: 13:30',
    ].join('\n');

    const lone = flights(loneText);
    const paired = flights(pairedText);

    // The first flight must parse in both cases.
    expect(lone).toHaveLength(1);
    expect(paired.length).toBeGreaterThanOrEqual(2);
    expect(lone[0].flightNumber).toBe('BA502');
    expect(paired[0].flightNumber).toBe('BA502');
    // Same schedule readings in both cases.
    expect(lone[0].departMin).toBe(paired[0].departMin);
    expect(lone[0].arriveMin).toBe(paired[0].arriveMin);
    expect(lone[0].fromCode).toBe(paired[0].fromCode);
    expect(lone[0].toCode).toBe(paired[0].toCode);
    expect(lone[0].dateIso).toBe(paired[0].dateIso);
  });
});
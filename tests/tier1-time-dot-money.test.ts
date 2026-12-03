import { describe, expect, it } from 'vitest';
import { parseTier1, type ParsedFlight } from '../src/parse/tier1';

// fix/time-dot-money-collision (GPT 13): a decimal price inside a
// flight chunk must not supply the pool's arrival time.

function flights(text: string): ParsedFlight[] {
return parseTier1(text).bookings.filter((b): b is ParsedFlight => b.kind === 'flight');
}

describe('time-dot-money-collision (GPT 13)', () => {
  it('does not read a decimal price as a schedule time', () => {
    // A flight chunk that prints a price "12.50" on a line with a
    // currency code: without the fix, 12.50 reads as 12:50 and
    // supplies the arrival time for an unlabeled chunk.
    const text = [
      'BA502 London Heathrow (LHR) to Lisbon (LIS)',
      'Friday 11 June 2027',
      'Departs: 07:40',
      'Arrives: 10:35',
      'Total paid: USD 12.50',
    ].join('\n');
    const found = flights(text);
    expect(found).toHaveLength(1);
    // The arrival must come from the labeled "Arrives: 10:35",
    // not from the price "12.50" being misread as 12:50.
    expect(found[0].departMin).toBe(7 * 60 + 40);
    expect(found[0].arriveMin).toBe(10 * 60 + 35);
  });

  it('does not read an unlabeled price as the arrival in a positional chunk', () => {
    // An unlabeled chunk with two colon times and a price that
    // falls in the valid hour:minute range. Before the fix, the
    // positional pool would see three times (07:40, 9.15, 10:35)
    // and take the first two as departure and arrival.
    const text = [
      'BA502 London Heathrow (LHR) to Lisbon (LIS)',
      'Friday 11 June 2027',
      '07:40 - 10:35',
      'Fare EUR 9.15 per person',
    ].join('\n');
    const found = flights(text);
    expect(found).toHaveLength(1);
    expect(found[0].departMin).toBe(7 * 60 + 40);
    expect(found[0].arriveMin).toBe(10 * 60 + 35);
  });

  it('still reads genuine dot times when no currency is on the line', () => {
    // Faroese and Icelandic confirmations print times as "09.15"
    // with no currency anywhere on the line. These must still read.
    const text = [
      'FO417 Vágar (FAE) to Mykines (MYK)',
      'Friday 11 June 2027',
      'Departs: 09.15',
      'Arrives: 09.40',
    ].join('\n');
    const found = flights(text);
    expect(found).toHaveLength(1);
    expect(found[0].departMin).toBe(9 * 60 + 15);
    expect(found[0].arriveMin).toBe(9 * 60 + 40);
  });

  it('does not read a symbol-adjacent price as a time', () => {
    // A price with a currency symbol: "$9.15" on the same line.
    const text = [
      'BA502 London Heathrow (LHR) to Lisbon (LIS)',
      'Friday 11 June 2027',
      '07:40 - 10:35',
      'Service fee $9.15',
    ].join('\n');
    const found = flights(text);
    expect(found).toHaveLength(1);
    expect(found[0].departMin).toBe(7 * 60 + 40);
    expect(found[0].arriveMin).toBe(10 * 60 + 35);
  });

  it('does not read a price after the amount as a time', () => {
    // "9.15 EUR" — amount before currency code on the same line.
    const text = [
      'BA502 London Heathrow (LHR) to Lisbon (LIS)',
      'Friday 11 June 2027',
      '07:40 - 10:35',
      'Tax 9.15 EUR',
    ].join('\n');
    const found = flights(text);
    expect(found).toHaveLength(1);
    expect(found[0].departMin).toBe(7 * 60 + 40);
    expect(found[0].arriveMin).toBe(10 * 60 + 35);
  });
});
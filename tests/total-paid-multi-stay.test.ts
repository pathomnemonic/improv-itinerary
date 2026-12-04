import { describe, expect, it } from 'vitest';
import { parseTier1, type ParsedFlight, type ParsedStay } from '../src/parse/tier1';

function flights(text: string): ParsedFlight[] {
  return parseTier1(text).bookings.filter((b): b is ParsedFlight => b.kind === 'flight');
}

function stays(text: string): ParsedStay[] {
  return parseTier1(text).bookings.filter((b): b is ParsedStay => b.kind === 'hotel');
}

// fix/total-paid-multi-stay (GPT 3). The multi stay shapes the
// parser actually produces are an HTML table of stays (distinct
// properties) and split stay blocks (one property, several date
// blocks); the tests below use those shapes. Before the fix,
// assignTotalPaid received null whenever more than one stay was
// present, so a combined paste handed the printed total to the
// flight unconditionally and a stays only paste left it unassigned.
const TABLE = [
  '<table>',
  '<tr><th>Component</th><th>Property / destination</th><th>Check-in</th><th>Check-out</th><th>Nights</th></tr>',
  '<tr><td>A</td><td>Hotel Alpha / Lisbon</td><td>12 March 2027</td><td>14 March 2027</td><td>2</td></tr>',
  '<tr><td>B</td><td>Hotel Beta / Lisbon</td><td>14 March 2027</td><td>16 March 2027</td><td>2</td></tr>',
  '</table>',
].join('\n');

describe('fix/total-paid-multi-stay', () => {
  it('assigns the total to the stay whose section printed it when multiple stays are present', () => {
    const text = TABLE + '\nTotal paid: USD 300.00';
    const found = stays(text);
    expect(found).toHaveLength(2);
    // The total is printed after Hotel Beta's row, so Beta gets it.
    const alpha = found.find((s) => s.propertyName === 'Hotel Alpha');
    const beta = found.find((s) => s.propertyName === 'Hotel Beta');
    expect(alpha?.totalPaidAmount).toBeUndefined();
    expect(beta?.totalPaidAmount).toBe(300);
    expect(beta?.totalPaidCurrency).toBe('USD');
  });

  it('leaves the total unassigned when it is printed above all stay sections', () => {
    const text = 'Total paid: USD 500.00\n' + TABLE;
    const found = stays(text);
    expect(found).toHaveLength(2);
    for (const s of found) {
      expect(s.totalPaidAmount).toBeUndefined();
    }
  });

  it('does not default to flights when multiple stays are present', () => {
    // A combined paste: a flight, two table stays, and the total
    // printed in the second stay's section. Before the fix, the
    // total went to the flight because stays.length !== 1 made the
    // stay argument null.
    const text = [
      'BA502 London Heathrow (LHR) to Lisbon (LIS)',
      'Friday 11 June 2027',
      'Departs: 07:40',
      'Arrives: 10:35',
      'Booking reference: XKCD7Q',
      TABLE,
      'Total paid: EUR 400.00',
    ].join('\n');
    const foundFlights = flights(text);
    const foundStays = stays(text);
    expect(foundFlights).toHaveLength(1);
    expect(foundStays).toHaveLength(2);
    // The flight must NOT get the total.
    expect(foundFlights[0].totalPaidAmount).toBeUndefined();
    // The total is in Hotel Beta's section.
    const beta = foundStays.find((s) => s.propertyName === 'Hotel Beta');
    expect(beta?.totalPaidAmount).toBe(400);
    expect(beta?.totalPaidCurrency).toBe('EUR');
  });

  it('does not default to flights for split stay blocks either', () => {
    // One property in two date blocks, a flight above them, and the
    // total printed after the stay sections start. Before the fix
    // the flight took the total unconditionally.
    const text = [
      'BA502 London Heathrow (LHR) to Lisbon (LIS)',
      'Friday 11 June 2027',
      'Departs: 07:40',
      'Arrives: 10:35',
      'Booking reference: XKCD7Q',
      'Hotel Alpha',
      'Check-in: Fri, Jun 11, 2027',
      'Check-out: Sun, Jun 13, 2027',
      '2 nights',
      'Check-in: Sun, Jun 13, 2027',
      'Check-out: Tue, Jun 15, 2027',
      '2 nights',
      'Total paid: EUR 400.00',
    ].join('\n');
    const foundFlights = flights(text);
    const foundStays = stays(text);
    expect(foundFlights).toHaveLength(1);
    expect(foundStays).toHaveLength(2);
    expect(foundFlights[0].totalPaidAmount).toBeUndefined();
    const stamped = foundStays.filter((s) => s.totalPaidAmount === 400);
    expect(stamped).toHaveLength(1);
    expect(stamped[0].totalPaidCurrency).toBe('EUR');
  });

  it('still assigns the total to a single stay as before', () => {
    const text = [
      'Hotel Solo',
      'Check-in: Fri, Mar 12, 2027',
      'Check-out: Sun, Mar 14, 2027',
      '2 nights',
      'Total paid: USD 200.00',
    ].join('\n');
    const found = stays(text);
    expect(found).toHaveLength(1);
    expect(found[0].totalPaidAmount).toBe(200);
    expect(found[0].totalPaidCurrency).toBe('USD');
  });

  it('still assigns the total to the flight in a single-stay combined paste', () => {
    // Flight section prints the total, single stay present.
    const text = [
      'BA502 London Heathrow (LHR) to Lisbon (LIS)',
      'Friday 11 June 2027',
      'Departs: 07:40',
      'Arrives: 10:35',
      'Booking reference: XKCD7Q',
      'Total paid USD 675.80',
      'Hotel Solo',
      'Check-in: Fri, Jun 11, 2027',
      'Check-out: Sun, Jun 13, 2027',
      '2 nights',
    ].join('\n');
    const foundFlights = flights(text);
    const foundStays = stays(text);
    expect(foundFlights).toHaveLength(1);
    expect(foundStays).toHaveLength(1);
    expect(foundFlights[0].totalPaidAmount).toBe(675.8);
    expect(foundStays[0].totalPaidAmount).toBeUndefined();
  });
});

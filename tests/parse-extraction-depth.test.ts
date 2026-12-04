import { describe, expect, it } from 'vitest';
import {
  extractAddress,
  extractCutoffs,
  extractTotalPaid,
  parseTier1,
  parseTier1Extended,
  type ParsedEvent,
  type ParsedFlight,
  type ParsedStay,
} from '../src/parse/tier1';
import { applyParsedBookings } from '../src/parse/apply';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import type { Trip } from '../src/core/types';

// Extraction depth: cutoffs, labeled addresses, and total paid, end to
// end from tier 1 through the apply step. Every sample below is
// fictional: invented carriers, properties, venues, and references.

function flights(text: string): ParsedFlight[] {
  return parseTier1(text).bookings.filter((b): b is ParsedFlight => b.kind === 'flight');
}

function stays(text: string): ParsedStay[] {
  return parseTier1(text).bookings.filter((b): b is ParsedStay => b.kind === 'hotel');
}

const FLIGHT = [
  'ZZ Airways booking confirmation',
  'Booking reference: TESTF9',
  'Passenger: Alex Rivera',
  'ZZ200 Porto (OPO) to Lisbon (LIS)',
  'Sat, May 15, 2027 8:00 AM - 9:40 AM, Terminal 1',
  'Check-in closes at 7:00 AM',
  'Boarding closes at 7:30 AM',
  'Total paid USD 84.00',
].join('\n');

const STAY = [
  'Harbor Lights Hotel',
  'Check-in: Fri, Mar 12, 2027',
  'Check-out: Sun, Mar 14, 2027',
  '2 nights',
  'Double Room, Sea View',
  'Address: 12 Palm Street, Springfield',
  'Check-in by 3:00 PM',
  'Total paid: USD 240.00',
].join('\n');

const TRIP: Trip = {
  id: 'trip_extract',
  title: 'Fictional extraction trip',
  startDate: '2027-03-12',
  endDate: '2027-05-15',
  destinations: [],
  createdBy: 'tester',
  createdAtISO: '2027-01-01T00:00:00.000Z',
};

async function applied(text: string) {
  const store = new MemoryStore();
  await store.init();
  const repo = new Repo(store);
  return applyParsedBookings(repo, TRIP, parseTier1(text).bookings, 'tester');
}

// ---------------------------------------------------------------------------
// Cutoffs
// ---------------------------------------------------------------------------

describe('cutoff extraction', () => {
  it('reads check-in closes and boarding closes for a flight, anchored to its date', () => {
    const found = flights(FLIGHT);
    expect(found).toHaveLength(1);
    expect(found[0].cutoffs).toEqual([
      { label: 'Check-in closes', atISO: '2027-05-15T07:00:00' },
      { label: 'Boarding closes', atISO: '2027-05-15T07:30:00' },
    ]);
  });

  it('reads a stay check-in by time, anchored to the check in date', () => {
    const found = stays(STAY);
    expect(found).toHaveLength(1);
    expect(found[0].cutoffs).toEqual([
      { label: 'Check-in by', atISO: '2027-03-12T15:00:00' },
    ]);
  });

  it('uses a date printed on the cutoff line over the anchor date', () => {
    const cutoffs = extractCutoffs(
      'Boarding closes at 7:30 AM on May 14, 2027',
      '2027-05-15',
    );
    expect(cutoffs).toEqual([{ label: 'Boarding closes', atISO: '2027-05-14T07:30:00' }]);
  });

  it('reads the time on the line after a bare label ending in a colon', () => {
    const cutoffs = extractCutoffs('Gate closes:\n6:45 PM', '2027-05-15');
    expect(cutoffs).toEqual([{ label: 'Gate closes', atISO: '2027-05-15T18:45:00' }]);
  });

  it('extracts nothing from an unlabeled time', () => {
    const text = FLIGHT.replace('Check-in closes at 7:00 AM', 'The lounge opens at 7:00 AM');
    const found = flights(text);
    expect(found[0].cutoffs).toEqual([
      { label: 'Boarding closes', atISO: '2027-05-15T07:30:00' },
    ]);
    expect(extractCutoffs('Dinner is at 7:00 PM', '2027-05-15')).toEqual([]);
  });

  it('extracts nothing when the label carries no clock time', () => {
    expect(extractCutoffs('Boarding closes 45 minutes before departure', '2027-05-15')).toEqual([]);
  });

  it('drops a label whose lines disagree, keeping labels that agree', () => {
    const cutoffs = extractCutoffs(
      ['Boarding closes at 7:30 AM', 'Boarding closes at 7:45 AM', 'Gate closes at 7:50 AM'].join('\n'),
      '2027-05-15',
    );
    expect(cutoffs).toEqual([{ label: 'Gate closes', atISO: '2027-05-15T07:50:00' }]);
  });

  it('extracts nothing when one line carries two times', () => {
    expect(extractCutoffs('Boarding closes at 7:30 AM, doors at 7:45 AM', '2027-05-15')).toEqual([]);
  });

  it('does not leak flight cutoffs or address onto the stay in a combined paste', () => {
    // Flight section first, with its own check-in closes line and a
    // labeled address; the stay section carries only its own
    // check-in by line and its own address.
    const text = [
      'ZZ Airways booking confirmation',
      'Booking reference: TESTC7',
      'ZZ200 Porto (OPO) to Lisbon (LIS)',
      'Sat, May 15, 2027 8:00 AM - 9:40 AM, Terminal 1',
      'Check-in closes at 7:00 AM',
      'Address: 999 Airport Road, Porto',
      '',
      'Harbor Lights Hotel',
      'Check-in: Fri, Mar 12, 2027',
      'Check-out: Sun, Mar 14, 2027',
      '2 nights',
      'Double Room, Sea View',
      'Address: 12 Palm Street, Springfield',
      'Check-in by 3:00 PM',
    ].join('\n');
    const found = stays(text);
    expect(found).toHaveLength(1);
    // Only the stay's own check-in by, anchored to the stay date:
    // no "Check-in closes" reanchored from the flight's date line.
    expect(found[0].cutoffs).toEqual([
      { label: 'Check-in by', atISO: '2027-03-12T15:00:00' },
    ]);
    expect(found[0].address).toBe('12 Palm Street, Springfield');
    const foundFlights = flights(text);
    expect(foundFlights[0].cutoffs).toContainEqual({
      label: 'Check-in closes',
      atISO: '2027-05-15T07:00:00',
    });
  });

  it('gives the stay no cutoff or address when only the flight section prints them', () => {
    const text = [
      'ZZ Airways booking confirmation',
      'Booking reference: TESTC8',
      'ZZ200 Porto (OPO) to Lisbon (LIS)',
      'Sat, May 15, 2027 8:00 AM - 9:40 AM, Terminal 1',
      'Check-in closes at 7:00 AM',
      'Address: 999 Airport Road, Porto',
      '',
      'Harbor Lights Hotel',
      'Check-in: Fri, Mar 12, 2027',
      'Check-out: Sun, Mar 14, 2027',
      '2 nights',
      'Double Room, Sea View',
    ].join('\n');
    const found = stays(text);
    expect(found).toHaveLength(1);
    expect(found[0].cutoffs).toBeUndefined();
    expect(found[0].address).toBeUndefined();
  });

  it('does not leak flight cutoffs or address onto a stay printed before the flight', () => {
    const text = [
      'Harbor Lights Hotel',
      'Check-in: Fri, Mar 12, 2027',
      'Check-out: Sun, Mar 14, 2027',
      '2 nights',
      'Double Room, Sea View',
      'Address: 12 Palm Street, Springfield',
      'Check-in by 3:00 PM',
      '',
      'ZZ Airways booking confirmation',
      'Booking reference: TESTC9',
      'ZZ200 Porto (OPO) to Lisbon (LIS)',
      'Sat, May 15, 2027 8:00 AM - 9:40 AM, Terminal 1',
      'Check-in closes at 7:00 AM',
      'Address: 999 Airport Road, Porto',
    ].join('\n');
    const found = stays(text);
    expect(found).toHaveLength(1);
    expect(found[0].cutoffs).toEqual([
      { label: 'Check-in by', atISO: '2027-03-12T15:00:00' },
    ]);
    expect(found[0].address).toBe('12 Palm Street, Springfield');
  });

  it('lands the flight cutoffs on the applied booking details', async () => {
    const result = await applied(FLIGHT);
    expect(result.items).toHaveLength(1);
    expect(result.items[0].booking?.cutoffs).toEqual([
      { label: 'Check-in closes', atISO: '2027-05-15T07:00:00' },
      { label: 'Boarding closes', atISO: '2027-05-15T07:30:00' },
    ]);
  });
});

// ---------------------------------------------------------------------------
// Addresses
// ---------------------------------------------------------------------------

describe('address extraction', () => {
  it('reads a labeled property address for a stay', () => {
    const found = stays(STAY);
    expect(found[0].address).toBe('12 Palm Street, Springfield');
  });

  it('reads the address under a bare label', () => {
    expect(extractAddress('Address:\n12 Palm Street, Springfield')).toBe(
      '12 Palm Street, Springfield',
    );
  });

  it('reads a labeled venue address for an event', () => {
    const text = [
      'Ticketmaster order confirmation',
      'Event: The Fictional Quartet Live',
      'Venue: Riverside Hall',
      'Venue address: 440 River Road, Lakeside',
      'Date: Sat, Jun 19, 2027',
      'Start time: 7:30 PM',
      'Section: GA',
      'Row: 4',
      'Seat: 12',
    ].join('\n');
    const events = parseTier1Extended(text).bookings.filter(
      (b): b is ParsedEvent => b.kind === 'event',
    );
    expect(events).toHaveLength(1);
    expect(events[0].address).toBe('440 River Road, Lakeside');
  });

  it('extracts nothing from an unlabeled street line', () => {
    const text = STAY.replace('Address: 12 Palm Street, Springfield', '12 Palm Street, Springfield');
    expect(stays(text)[0].address).toBeUndefined();
  });

  it('extracts nothing when two different addresses are labeled', () => {
    const text = [
      'Address: 12 Palm Street, Springfield',
      'Address: 99 Other Avenue, Springfield',
    ].join('\n');
    expect(extractAddress(text)).toBeNull();
  });

  it('extracts nothing when the label names only a city', () => {
    expect(extractAddress('Address: Springfield')).toBeNull();
  });

  it('lands the stay address on the applied booking details', async () => {
    const result = await applied(STAY);
    expect(result.items).toHaveLength(1);
    expect(result.items[0].booking?.address).toBe('12 Palm Street, Springfield');
    expect(result.items[0].booking?.cutoffs).toEqual([
      { label: 'Check-in by', atISO: '2027-03-12T15:00:00' },
    ]);
  });
});

// ---------------------------------------------------------------------------
// Total paid
// ---------------------------------------------------------------------------

describe('total paid extraction', () => {
  it('reads total paid for a flight and for a stay', () => {
    expect(flights(FLIGHT)[0].totalPaidAmount).toBe(84);
    expect(flights(FLIGHT)[0].totalPaidCurrency).toBe('USD');
    expect(stays(STAY)[0].totalPaidAmount).toBe(240);
    expect(stays(STAY)[0].totalPaidCurrency).toBe('USD');
  });

  it('reads amount paid and total charged labels', () => {
    expect(extractTotalPaid('Amount paid: €58.50')).toEqual({ amount: 58.5, currency: 'EUR' });
    expect(extractTotalPaid('Total charged 1,258 THB')).toEqual({ amount: 1258, currency: 'THB' });
  });

  it('extracts nothing from an unlabeled total', () => {
    expect(extractTotalPaid('Total: USD 200.00')).toBeNull();
    const text = STAY.replace('Total paid: USD 240.00', 'Total: USD 240.00');
    expect(stays(text)[0].totalPaidAmount).toBeUndefined();
  });

  it('extracts nothing when paid lines disagree, or for a zero total', () => {
    expect(extractTotalPaid('Total paid USD 100.00\nAmount paid USD 120.00')).toBeNull();
    expect(extractTotalPaid('Total paid USD 0.00')).toBeNull();
  });

  it('stamps a multi segment total on the first segment only', () => {
    const text = [
      'ZZ Airways booking confirmation',
      'Booking reference: TESTM2',
      'ZZ200 Porto (OPO) to Lisbon (LIS)',
      'Sat, May 15, 2027 8:00 AM - 9:40 AM, Terminal 1',
      'ZZ201 Lisbon (LIS) to Porto (OPO)',
      'Sat, May 15, 2027 11:00 AM - 12:40 PM, Terminal 1',
      'Total paid USD 160.00',
    ].join('\n');
    const found = flights(text);
    expect(found).toHaveLength(2);
    expect(found[0].totalPaidAmount).toBe(160);
    expect(found[1].totalPaidAmount).toBeUndefined();
  });

  it('assigns a combined paste total to the flight section it sits in, not the stay', () => {
    const text = [FLIGHT, '', STAY.replace('Total paid: USD 240.00', 'Double Room, Sea View')].join('\n');
    const parsed = parseTier1(text);
    const flight = parsed.bookings.find((b): b is ParsedFlight => b.kind === 'flight');
    const stay = parsed.bookings.find((b): b is ParsedStay => b.kind === 'hotel');
    expect(flight?.totalPaidAmount).toBe(84);
    expect(stay?.totalPaidAmount).toBeUndefined();
  });

  it('assigns a combined paste total to the stay section it sits in, not the flight', () => {
    const stayFirst = [
      'Harbor Lights Hotel',
      'Check-in: Fri, Mar 12, 2027',
      'Check-out: Sun, Mar 14, 2027',
      '2 nights',
      'Double Room, Sea View',
      'Total paid: USD 240.00',
      '',
      'ZZ200 Porto (OPO) to Lisbon (LIS)',
      'Sat, May 15, 2027 8:00 AM - 9:40 AM, Terminal 1',
    ].join('\n');
    const parsed = parseTier1(stayFirst);
    const flight = parsed.bookings.find((b): b is ParsedFlight => b.kind === 'flight');
    const stay = parsed.bookings.find((b): b is ParsedStay => b.kind === 'hotel');
    expect(stay?.totalPaidAmount).toBe(240);
    expect(flight?.totalPaidAmount).toBeUndefined();
  });

  it('assigns a next line total in a combined paste to the stay section it sits in', () => {
    // "Total paid:" on its own line, amount on the next line, inside
    // the stay section of a combined paste.
    const text = [
      FLIGHT.replace('Total paid USD 84.00', 'Boarding closes at 7:30 AM'),
      '',
      STAY.replace('Total paid: USD 240.00', 'Total paid:\nUSD 240.00'),
    ].join('\n');
    const parsed = parseTier1(text);
    const flight = parsed.bookings.find((b): b is ParsedFlight => b.kind === 'flight');
    const stay = parsed.bookings.find((b): b is ParsedStay => b.kind === 'hotel');
    expect(stay?.totalPaidAmount).toBe(240);
    expect(stay?.totalPaidCurrency).toBe('USD');
    expect(flight?.totalPaidAmount).toBeUndefined();
  });

  it('assigns a next line total in a combined paste to the flight, first segment only', () => {
    const text = [
      'ZZ Airways booking confirmation',
      'Booking reference: TESTN3',
      'ZZ200 Porto (OPO) to Lisbon (LIS)',
      'Sat, May 15, 2027 8:00 AM - 9:40 AM, Terminal 1',
      'ZZ201 Lisbon (LIS) to Porto (OPO)',
      'Sat, May 15, 2027 11:00 AM - 12:40 PM, Terminal 1',
      'Total paid:',
      'USD 160.00',
      '',
      STAY.replace('Total paid: USD 240.00', 'Double Room, Sea View'),
    ].join('\n');
    const parsed = parseTier1(text);
    const foundFlights = parsed.bookings.filter((b): b is ParsedFlight => b.kind === 'flight');
    const stay = parsed.bookings.find((b): b is ParsedStay => b.kind === 'hotel');
    expect(foundFlights).toHaveLength(2);
    expect(foundFlights[0].totalPaidAmount).toBe(160);
    expect(foundFlights[1].totalPaidAmount).toBeUndefined();
    expect(stay?.totalPaidAmount).toBeUndefined();
  });

  it('lands the total paid on the applied item cost fields', async () => {
    const flightResult = await applied(FLIGHT);
    expect(flightResult.items[0].costAmount).toBe(84);
    expect(flightResult.items[0].costCurrency).toBe('USD');
    const stayResult = await applied(STAY);
    expect(stayResult.items[0].costAmount).toBe(240);
    expect(stayResult.items[0].costCurrency).toBe('USD');
  });

  it('leaves cost fields null when no total is printed', async () => {
    const result = await applied(FLIGHT.replace('Total paid USD 84.00', ''));
    expect(result.items[0].costAmount).toBeNull();
    expect(result.items[0].costCurrency).toBeNull();
  });
});

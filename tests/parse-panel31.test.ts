import { describe, expect, it } from 'vitest';
import { extractReference, parseTier1 } from '../src/parse/tier1';
import type { ParsedFlight, ParsedStay } from '../src/parse/tier1';
import { applyParsedBookings } from '../src/parse/apply';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import type { Trip } from '../src/core/types';

// Panel 31 verification tests. Every sample below is fictional: invented
// carrier code ZZ, invented properties, TEST style references.

function flights(text: string): ParsedFlight[] {
  return parseTier1(text).bookings.filter((b): b is ParsedFlight => b.kind === 'flight');
}

function stays(text: string): ParsedStay[] {
  return parseTier1(text).bookings.filter((b): b is ParsedStay => b.kind === 'hotel');
}

async function newRepo(): Promise<Repo> {
  const store = new MemoryStore();
  await store.init();
  return new Repo(store);
}

const TRIP: Trip = {
  id: 'trip_panel31',
  title: 'Fictional test trip',
  startDate: '2027-03-14',
  endDate: '2027-03-21',
  destinations: [],
  createdBy: 'tester',
  createdAtISO: '2027-01-01T00:00:00.000Z',
};

describe('claim 1: arrival dates across midnight and the date line', () => {
  it('eastbound transpacific arrival stays on the same local date', () => {
    const found = flights(
      [
        'ZZ 9901 Taipei (TPE) to Los Angeles (LAX)',
        'Mar 14, 2027 11:40 PM - 7:30 PM',
      ].join('\n'),
    );
    expect(found.length).toBe(1);
    // 11:40 PM in Taipei is 3:40 PM UTC; 7:30 PM the same day in Los
    // Angeles is 2:30 AM UTC the next day, a 10h50m flight.
    expect(found[0].arriveDateIso).toBe('2027-03-14');
    expect(found[0].departureUtc).not.toBeNull();
    expect(found[0].arrivalUtc).not.toBeNull();
    expect(Date.parse(found[0].arrivalUtc!) - Date.parse(found[0].departureUtc!)).toBe(650 * 60000);
  });

  it('an early morning departure can arrive on the previous local date', () => {
    const found = flights(
      [
        'ZZ 9904 Taipei (TPE) to Los Angeles (LAX)',
        'Mar 15, 2027 12:30 AM - 7:30 PM',
      ].join('\n'),
    );
    expect(found.length).toBe(1);
    expect(found[0].arriveDateIso).toBe('2027-03-14');
  });

  it('westbound transpacific arrival lands on the next local date', () => {
    const found = flights(
      [
        'ZZ 9902 Los Angeles (LAX) to Taipei (TPE)',
        'Mar 20, 2027 10:00 AM - 3:00 PM',
      ].join('\n'),
    );
    expect(found.length).toBe(1);
    expect(found[0].arriveDateIso).toBe('2027-03-21');
    expect(Date.parse(found[0].arrivalUtc!) - Date.parse(found[0].departureUtc!)).toBe(840 * 60000);
  });

  it('honours a printed +1 day marker on the arrival time', () => {
    const found = flights(
      [
        'ZZ 9903 Los Angeles (LAX) to Taipei (TPE)',
        'Mar 20, 2027 10:00 AM - 3:00 PM +1',
      ].join('\n'),
    );
    expect(found.length).toBe(1);
    expect(found[0].arriveDateIso).toBe('2027-03-21');
  });

  it('skips a segment whose arrival time is not printed instead of copying the departure time', () => {
    const found = flights(
      [
        'ZZ 9905 Taipei (TPE) to Los Angeles (LAX)',
        'Mar 14, 2027 11:40 PM',
      ].join('\n'),
    );
    expect(found).toEqual([]);
  });

  it('apply.ts ends a flight two days later 2880 minutes past its start day', async () => {
    const repo = await newRepo();
    const flight: ParsedFlight = {
      kind: 'flight',
      carrier: 'ZZ',
      carrierName: 'ZZ Air',
      flightNumber: 'ZZ9906',
      fromCode: 'LAX',
      toCode: 'TPE',
      fromCity: 'Los Angeles',
      toCity: 'Taipei',
      dateIso: '2027-03-14',
      departMin: 600,
      arriveMin: 600,
      arriveDateIso: '2027-03-16',
      terminal: '1',
      reference: 'TESTQ6',
      departureUtc: null,
      arrivalUtc: null,
    };
    const result = await applyParsedBookings(repo, TRIP, [flight], 'tester');
    expect(result.items.length).toBe(1);
    expect(result.items[0].endMin).toBe(600 + 2880);
  });
});

describe('claim 2: stay parsing must stay evidence based', () => {
  it('reads the printed year on a year crossing range as the check out year', () => {
    const found = stays(['Casa Fictiva Guesthouse', 'Dec 28 - Jan 2, 2026', '5 nights'].join('\n'));
    expect(found.length).toBe(1);
    expect(found[0].checkInDate).toBe('2025-12-28');
    expect(found[0].checkOutDate).toBe('2026-01-02');
    expect(found[0].nights).toBe(5);
  });

  it('does not take a year from an unrelated number in the text', () => {
    const found = stays(['Casa Fictiva Guesthouse', 'Mar 3 - Mar 6', 'Call us: 555 2049'].join('\n'));
    expect(found).toEqual([]);
  });

  it('does not fall back to the current year for a yearless range', () => {
    const found = stays(['Casa Fictiva Guesthouse', 'Mar 3 - Mar 6'].join('\n'));
    expect(found).toEqual([]);
  });

  it('treats a printed night count that contradicts the dates as a miss', () => {
    const found = stays(
      [
        'Hotel Ocotillo Fictivo',
        'Check-in: Fri, Mar 14, 2027',
        'Check-out: Tue, Mar 18, 2027',
        '3 nights',
      ].join('\n'),
    );
    expect(found).toEqual([]);
  });

  it('does not present an amenity line as the room type', () => {
    const found = stays(
      [
        'Hotel Ocotillo Fictivo',
        'Check-in: Fri, Mar 14, 2027',
        'Check-out: Sat, Mar 15, 2027',
        'Room service available around the clock',
        'Bathroom with rainfall shower',
      ].join('\n'),
    );
    expect(found.length).toBe(1);
    expect(found[0].roomType).toBe('');
  });
});

describe('claim 5: legacy stay on one shared line', () => {
  it('reads check in and check out dates that share a line', () => {
    const found = stays(
      ['Hotel Ocotillo Fictivo', 'Check-in Mar 14, 2027 · Check-out Mar 17, 2027'].join('\n'),
    );
    expect(found.length).toBe(1);
    expect(found[0].checkInDate).toBe('2027-03-14');
    expect(found[0].checkOutDate).toBe('2027-03-17');
    expect(found[0].nights).toBe(3);
  });

  it('never returns a stay with zero nights', () => {
    const found = stays(
      ['Hotel Ocotillo Fictivo', 'Check-in: Mar 14, 2027', 'Check-out: Mar 14, 2027'].join('\n'),
    );
    expect(found).toEqual([]);
  });
});

describe('claim 4: extractReference must not return ordinary words', () => {
  it('skips "confirmed" after a bare Reservation label', () => {
    expect(extractReference('Reservation confirmed!\nBooking reference: TESTQ7')).toBe('TESTQ7');
  });

  it('returns null when the only candidate is an ordinary word', () => {
    expect(extractReference('Reservation confirmed! See you soon.')).toBeNull();
  });
});

describe('claim 3: duplicate imports', () => {
  const FLIGHT_TEXT = [
    'Booking reference: TESTQ7',
    'ZZ 9901 Taipei (TPE) to Los Angeles (LAX)',
    'Mar 14, 2027 11:40 PM - 7:30 PM',
  ].join('\n');

  const STAY_TEXT = [
    'Hotel Ocotillo Fictivo',
    'Booking reference: TESTH8',
    'Check-in: Sun, Mar 14, 2027',
    'Check-out: Wed, Mar 17, 2027',
    '3 nights',
  ].join('\n');

  it('applying the same flight confirmation twice creates one item and one check', async () => {
    const repo = await newRepo();
    const parsed = parseTier1(FLIGHT_TEXT).bookings;
    expect(parsed.length).toBe(1);
    const first = await applyParsedBookings(repo, TRIP, parsed, 'tester');
    expect(first.items.length).toBe(1);
    const second = await applyParsedBookings(repo, TRIP, parsed, 'tester');
    expect(second.items).toEqual([]);
    expect(second.checks).toEqual([]);
    expect(second.skippedDuplicates.length).toBe(1);
    expect((await repo.listTripItems(TRIP.id)).length).toBe(1);
    expect((await repo.listChecks(TRIP.id)).length).toBe(first.checks.length);
  });

  it('applying the same stay confirmation twice creates one item', async () => {
    const repo = await newRepo();
    const parsed = parseTier1(STAY_TEXT).bookings;
    expect(parsed.length).toBe(1);
    const first = await applyParsedBookings(repo, TRIP, parsed, 'tester');
    expect(first.items.length).toBe(1);
    const second = await applyParsedBookings(repo, TRIP, parsed, 'tester');
    expect(second.items).toEqual([]);
    expect((await repo.listTripItems(TRIP.id)).length).toBe(1);
  });

  it('detects duplicates inside a single apply call', async () => {
    const repo = await newRepo();
    const parsed = parseTier1(FLIGHT_TEXT).bookings;
    const result = await applyParsedBookings(repo, TRIP, [...parsed, ...parsed], 'tester');
    expect(result.items.length).toBe(1);
    expect(result.skippedDuplicates.length).toBe(1);
  });

  it('still imports the same flight number on a different date', async () => {
    const repo = await newRepo();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(FLIGHT_TEXT).bookings, 'tester');
    expect(first.items.length).toBe(1);
    const otherDay = FLIGHT_TEXT.replace('Mar 14, 2027', 'Mar 15, 2027');
    const second = await applyParsedBookings(repo, TRIP, parseTier1(otherDay).bookings, 'tester');
    expect(second.items.length).toBe(1);
    expect((await repo.listTripItems(TRIP.id)).length).toBe(2);
  });
});

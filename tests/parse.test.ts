import { describe, expect, it } from 'vitest';
import { parseTier1 } from '../src/parse/tier1';
import type { ParsedFlight, ParsedStay } from '../src/parse/tier1';
import { applyParsedBookings } from '../src/parse/apply';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import type { Trip } from '../src/core/types';

// Acceptance samples in the shapes of the real confirmations behind the
// bookings log for this trip: China Airlines, Emirates, VietJet, two IndiGo
// flights booked through Booking.com, a Hostelworld stay, an Expedia stay,
// and a Hostelworld stay written in date range form.

const CHINA_AIRLINES = [
  'China Airlines booking confirmation',
  'Booking reference: TESTA1',
  'Passenger: RIVERA ALEX',
  'CI731 Phoenix (PHX) to Taipei (TPE)',
  'Sun, Mar 7, 2027 11:10 PM - Tue, Mar 9, 2027 5:30 AM, Terminal 4',
  'CI105 Taipei (TPE) to Bangkok (BKK)',
  'Tue, Mar 9, 2027 1:50 PM - 4:45 PM, Terminal 1',
  'Total paid USD 675.80',
].join('\n');

const EMIRATES = [
  'Emirates booking confirmation',
  'Booking reference: TESTB2',
  'EK384 Bangkok (BKK) to Siem Reap (SAI)',
  'Sat, Mar 13, 2027 7:50 PM - 9:10 PM',
  'Total paid USD 155.49',
].join('\n');

const VIETJET = [
  'VietJet Air - RESERVATION #TESTC3 ITINERARY',
  'VJ802 Ho Chi Minh City (SGN) to Hanoi (HAN)',
  'Sun, Mar 21, 2027 9:40 AM - 11:50 AM, Terminal 1',
  'Passenger: Alex Rivera',
].join('\n');

const INDIGO_LONG = [
  'Booking.com confirmation',
  'Booking reference: TESTD4',
  '6E512 Hanoi (HAN) to Bengaluru (BLR)',
  'Sat, Mar 27, 2027 6:55 AM - 10:30 AM',
  'Total paid USD 181.26',
].join('\n');

const INDIGO_SHORT = [
  'Booking.com confirmation',
  'Booking reference: TESTE5',
  '6E204 Bengaluru (BLR) to Mangalore (IXE)',
  'Sat, Mar 27, 2027 4:30 PM - 5:30 PM',
  'Total paid USD 50.70',
].join('\n');

const NAPPARK = [
  'Hostelworld booking confirmation',
  'Booking reference: 00000-000000002',
  'Llama House Lima',
  'Check-in: Tue, Mar 9, 2027',
  'Check-out: Sat, Mar 13, 2027',
  '4 nights',
  'Standard 22 Bed Mixed Dorm',
].join('\n');

const ANNA = [
  'Expedia itinerary number 70000000000001',
  'Andes Airport Hotel and Travel',
  'Check-in: Fri, Mar 26, 2027',
  'Check-out: Sat, Mar 27, 2027',
  '1 night',
  'Single Room, Garden View',
].join('\n');

const MAD_MONKEY_RANGE = [
  'Wild Rooster Cusco',
  'Mar 13 to Mar 16, 2027',
  '3 nights',
  'Booking reference: 60254-581427663',
  'Standard 8 Bed Mixed Dorm Ensuite',
].join('\n');

function flights(text: string): ParsedFlight[] {
  return parseTier1(text).bookings.filter((b): b is ParsedFlight => b.kind === 'flight');
}

function stays(text: string): ParsedStay[] {
  return parseTier1(text).bookings.filter((b): b is ParsedStay => b.kind === 'hotel');
}

describe('flight parsing', () => {
  it('parses a two segment China Airlines confirmation', () => {
    const found = flights(CHINA_AIRLINES);
    expect(found.length).toBe(2);
    const first = found[0];
    expect(first.flightNumber).toBe('CI731');
    expect(first.carrierName).toBe('China Airlines');
    expect(first.fromCode).toBe('PHX');
    expect(first.toCode).toBe('TPE');
    expect(first.dateIso).toBe('2027-03-07');
    expect(first.departMin).toBe(23 * 60 + 10);
    expect(first.arriveDateIso).toBe('2027-03-09');
    expect(first.reference).toBe('TESTA1');
    // 11:10 PM in Phoenix (UTC minus 7) is 6:10 AM UTC the next day.
    expect(first.departureUtc).toBe('2027-03-08T06:10:00.000Z');
    const second = found[1];
    expect(second.flightNumber).toBe('CI105');
    expect(second.fromCode).toBe('TPE');
    expect(second.toCode).toBe('BKK');
    expect(second.dateIso).toBe('2027-03-09');
    expect(second.departureUtc).toBe('2027-03-09T05:50:00.000Z');
  });

  it('parses the Emirates evening flight', () => {
    const found = flights(EMIRATES);
    expect(found.length).toBe(1);
    expect(found[0].flightNumber).toBe('EK384');
    expect(found[0].dateIso).toBe('2027-03-13');
    expect(found[0].departMin).toBe(19 * 60 + 50);
    expect(found[0].departureUtc).toBe('2027-03-13T12:50:00.000Z');
    expect(found[0].reference).toBe('TESTB2');
  });

  it('parses the VietJet reservation hash reference form', () => {
    const found = flights(VIETJET);
    expect(found.length).toBe(1);
    expect(found[0].flightNumber).toBe('VJ802');
    expect(found[0].reference).toBe('TESTC3');
    expect(found[0].terminal).toBe('1');
    expect(found[0].departureUtc).toBe('2027-03-21T02:40:00.000Z');
  });

  it('parses both IndiGo flights booked through Booking.com', () => {
    const long = flights(INDIGO_LONG);
    expect(long.length).toBe(1);
    expect(long[0].flightNumber).toBe('6E512');
    expect(long[0].carrierName).toBe('IndiGo');
    expect(long[0].departureUtc).toBe('2027-03-26T23:55:00.000Z');
    const short = flights(INDIGO_SHORT);
    expect(short.length).toBe(1);
    expect(short[0].flightNumber).toBe('6E204');
    expect(short[0].fromCode).toBe('BLR');
    expect(short[0].toCode).toBe('IXE');
    expect(short[0].departureUtc).toBe('2027-03-27T11:00:00.000Z');
  });

  it('finds no flights in unrelated text', () => {
    expect(flights('Dinner was lovely. See you at 7:30 PM tomorrow.')).toEqual([]);
  });
});

describe('stay parsing', () => {
  it('parses a Hostelworld stay with check in and check out lines', () => {
    const found = stays(NAPPARK);
    expect(found.length).toBe(1);
    expect(found[0].propertyName).toBe('Llama House Lima');
    expect(found[0].provider).toBe('Hostelworld');
    expect(found[0].checkInDate).toBe('2027-03-09');
    expect(found[0].checkOutDate).toBe('2027-03-13');
    expect(found[0].nights).toBe(4);
    expect(found[0].reference).toBe('00000-000000002');
    expect(found[0].roomType).toContain('Dorm');
  });

  it('parses an Expedia stay with an itinerary number', () => {
    const found = stays(ANNA);
    expect(found.length).toBe(1);
    expect(found[0].propertyName).toBe('Andes Airport Hotel and Travel');
    expect(found[0].provider).toBe('Expedia');
    expect(found[0].nights).toBe(1);
    expect(found[0].reference).toBe('70000000000001');
  });

  it('parses a stay written as a date range', () => {
    const found = stays(MAD_MONKEY_RANGE);
    expect(found.length).toBe(1);
    expect(found[0].propertyName).toBe('Wild Rooster Cusco');
    expect(found[0].checkInDate).toBe('2027-03-13');
    expect(found[0].checkOutDate).toBe('2027-03-16');
    expect(found[0].nights).toBe(3);
  });
});

// ---------------------------------------------------------------------------
// Thin input fixes (Nov 29, 2026). The two pastes below are the data
// requirements audit's exact thin input shapes (fictional data): one
// flight in the one line route format, one Booking.com stay whose
// reference is printed as a "Booking number".
// ---------------------------------------------------------------------------

const BA_THIN = [
  'British Airways',
  'Your flight is confirmed',
  'Booking reference: XKCD7Q',
  'Flight BA502',
  'London Heathrow (LHR) to Lisbon (LIS)',
  'Friday 11 June 2027',
  'Departs: 07:40',
  'Arrives: 10:35',
  'Terminal 5',
].join('\n');

const BOOKING_COM_THIN = [
  'Booking.com',
  'Your booking is confirmed',
  'Casa Alfama Suites',
  'Check-in: Friday 11 June 2027',
  'Check-out: Monday 14 June 2027',
  '3 nights',
  'Room: Double room, terrace',
  'Booking number: 2841552901',
].join('\n');

describe('flight city validation', () => {
  it('keeps the route preposition out of the destination city', () => {
    const found = flights(BA_THIN);
    expect(found).toHaveLength(1);
    expect(found[0].fromCity).toBe('London Heathrow');
    expect(found[0].toCity).toBe('Lisbon');
    // LIS is in the airport zone map, so the arrival instant survives:
    // 10:35 in Lisbon in June (WEST, UTC+1) is 09:35 UTC, and 07:40 in
    // London (BST, UTC+1) is 06:40 UTC.
    expect(found[0].departureUtc).toBe('2027-06-11T06:40:00.000Z');
    expect(found[0].arrivalUtc).toBe('2027-06-11T09:35:00.000Z');
  });

  it('strips the preposition in the reverse direction and with a capital To', () => {
    const reversed = flights(
      'ZZ100 Lisbon (LIS) to London Heathrow (LHR)\nFriday 11 June 2027\nDeparts: 10:35\nArrives: 13:05',
    );
    expect(reversed[0].fromCity).toBe('Lisbon');
    expect(reversed[0].toCity).toBe('London Heathrow');
    const capital = flights(
      'ZZ100 London Heathrow (LHR) To Lisbon (LIS)\nFriday 11 June 2027\nDeparts: 07:40\nArrives: 10:35',
    );
    expect(capital[0].toCity).toBe('Lisbon');
  });

  it('keeps a preposition city its airport code corroborates, and blanks one nothing corroborates', () => {
    // Siem Reap is in no catalog, but SAI is a mapped airport: the
    // route is real, so the city stands.
    const siemReap = flights(EMIRATES);
    expect(siemReap[0].toCity).toBe('Siem Reap');
    const nowhere = flights(
      'ZZ100 London Heathrow (LHR) to Nowhereville (NOW)\nFriday 11 June 2027\nDeparts: 07:40\nArrives: 10:35',
    );
    expect(nowhere[0].toCity).toBe('');
    expect(nowhere[0].fromCity).toBe('London Heathrow');
  });

  it('lets the trip destinations corroborate a city nothing else does', () => {
    // SAZ is an unmapped code and Siem Reap is in no catalog: only the
    // trip's own destinations can corroborate the city.
    const text =
      'ZZ100 Bangkok (BKK) to Siem Reap (SAZ)\nSat, Mar 13, 2027 7:50 PM - 9:10 PM';
    expect(flights(text)[0].toCity).toBe('');
    const withDestinations = parseTier1(text, ['Siem Reap']).bookings.filter(
      (b): b is ParsedFlight => b.kind === 'flight',
    );
    expect(withDestinations[0].toCity).toBe('Siem Reap');
  });
});

describe('flight timezone fallback', () => {
  it('computes the arrival instant for an unmapped code from the catalog city zone', () => {
    const found = flights(
      'ZZ100 Tokyo (HND) to Kyoto (UKB)\nFriday 11 June 2027\nDeparts: 09:00\nArrives: 10:15',
    );
    expect(found[0].toCity).toBe('Kyoto');
    // UKB is not in the airport map; Kyoto resolves to Asia/Tokyo
    // (UTC+9), so 10:15 local is 01:15 UTC.
    expect(found[0].arrivalUtc).toBe('2027-06-11T01:15:00.000Z');
  });

  it('computes the departure instant for an unmapped code from the catalog city zone', () => {
    const found = flights(
      'ZZ100 London (LON) to Lisbon (LIS)\nFriday 11 June 2027\nDeparts: 07:40\nArrives: 10:35',
    );
    // LON is not in the airport map; London resolves to Europe/London
    // (BST, UTC+1 in June), so 07:40 local is 06:40 UTC.
    expect(found[0].departureUtc).toBe('2027-06-11T06:40:00.000Z');
    expect(found[0].arrivalUtc).toBe('2027-06-11T09:35:00.000Z');
  });
});

describe('Booking.com stay shape', () => {
  it('reads the booking number the legacy extractor misses', () => {
    const found = stays(BOOKING_COM_THIN);
    expect(found).toHaveLength(1);
    expect(found[0].provider).toBe('Booking.com');
    expect(found[0].propertyName).toBe('Casa Alfama Suites');
    expect(found[0].reference).toBe('2841552901');
    expect(found[0].checkInDate).toBe('2027-06-11');
    expect(found[0].checkOutDate).toBe('2027-06-14');
    expect(found[0].nights).toBe(3);
    // The dedicated shape reads the room value, not its label.
    expect(found[0].roomType).toBe('Double room, terrace');
  });

  it('carries the reference into the applied vault item', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    const trip: Trip = {
      id: 'trip_thin',
      title: 'Lisbon long weekend',
      startDate: '2027-06-11',
      endDate: '2027-06-14',
      destinations: ['Lisbon'],
      createdBy: 'tester',
      createdAtISO: '2027-03-12T00:00:00.000Z',
    };
    const result = await applyParsedBookings(repo, trip, parseTier1(BOOKING_COM_THIN).bookings, 'tester');
    expect(result.items).toHaveLength(1);
    expect(result.items[0].title).toBe('Casa Alfama Suites');
    expect(result.items[0].booking?.reference).toBe('2841552901');
  });

  it('applies the audit flight with the corrected city and the arrival instant', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    const trip: Trip = {
      id: 'trip_thin',
      title: 'Lisbon long weekend',
      startDate: '2027-06-11',
      endDate: '2027-06-14',
      destinations: ['Lisbon'],
      createdBy: 'tester',
      createdAtISO: '2027-03-12T00:00:00.000Z',
    };
    const result = await applyParsedBookings(repo, trip, parseTier1(BA_THIN).bookings, 'tester');
    expect(result.items).toHaveLength(1);
    expect(result.items[0].title).toBe('BA502 London Heathrow to Lisbon');
    expect(result.items[0].booking?.toCity).toBe('Lisbon');
    expect(result.items[0].booking?.arrivalUtc).toBe('2027-06-11T09:35:00.000Z');
  });
});

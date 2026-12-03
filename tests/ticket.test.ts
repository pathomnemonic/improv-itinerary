import { describe, expect, it } from 'vitest';
import type { BookingDetails, Item } from '../src/core/types';
import { passFields, passKind } from '../src/ui/ticket';

let seq = 0;

function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'booking',
    title: 'Untitled',
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: seq,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'shared',
    createdAtISO: '2026-11-01T00:00:00Z',
    ...overrides,
  };
}

function makeBooking(overrides: Partial<BookingDetails> = {}): BookingDetails {
  return {
    subtype: 'other',
    provider: '',
    reference: '',
    address: '',
    cutoffs: [],
    ...overrides,
  };
}

function fieldMap(item: Item): Map<string, string> {
  return new Map(passFields(item).map((f) => [f.label, f.value]));
}

describe('passKind', () => {
  it('maps flight to flight, hotel to stay, everything else to generic', () => {
    expect(passKind(makeItem({ booking: makeBooking({ subtype: 'flight' }) }))).toBe('flight');
    expect(passKind(makeItem({ booking: makeBooking({ subtype: 'hotel' }) }))).toBe('stay');
    for (const subtype of ['tour', 'transport', 'other'] as const) {
      expect(passKind(makeItem({ booking: makeBooking({ subtype }) })), subtype).toBe('generic');
    }
    expect(passKind(makeItem({ booking: null }))).toBe('generic');
  });
});

describe('passFields: flight', () => {
  const flight = makeItem({
    title: 'Flight to London',
    booking: makeBooking({
      subtype: 'flight',
      provider: 'Test Air',
      reference: 'TESTREF123',
      carrier: 'TA',
      carrierName: 'Test Air',
      flightNumber: '835',
      fromCode: 'JFK',
      toCode: 'LHR',
      fromCity: 'New York City',
      toCity: 'London',
      terminal: '1',
      departureUtc: '2026-12-29T08:30:00Z',
      arrivalUtc: '2026-12-29T11:45:00Z',
      cutoffs: [{ label: 'Seat', atISO: '14A' }],
    }),
  });

  it('includes the carrier line, the route, and the reference', () => {
    const fields = fieldMap(flight);
    expect(fields.get('Carrier')).toBe('Test Air 835');
    expect(fields.get('Route')).toBe('JFK → LHR');
    expect(fields.get('Reference')).toBe('TESTREF123');
  });

  it('formats departure and arrival as local times at each airport, never raw ISO', () => {
    const fields = fieldMap(flight);
    // 08:30Z is 3:30 AM in New York (UTC-5); 11:45Z is 11:45 AM in London (UTC+0).
    expect(fields.get('Departs')).toBe('Tue, Dec 29 · 3:30 AM');
    expect(fields.get('Arrives')).toBe('Tue, Dec 29 · 11:45 AM');
    expect(fields.get('Departs')).not.toContain('T08:30');
    expect(fields.get('Arrives')).not.toContain('Z');
    expect(fields.get('Terminal')).toBe('1');
    expect(fields.get('Seat')).toBe('14A');
  });

  it('converts each end in its own zone on a flight crossing timezones', () => {
    const crossing = makeItem({
      title: 'Flight to New York',
      booking: makeBooking({
        subtype: 'flight',
        reference: 'TESTREF123',
        fromCode: 'LAX',
        toCode: 'JFK',
        fromCity: 'Los Angeles',
        toCity: 'New York',
        // 15:40Z is 8:40 AM in Los Angeles (PDT); the arrival instant is
        // already May 15 in UTC but still 8:05 PM on May 14 in New York.
        departureUtc: '2027-05-14T15:40:00.000Z',
        arrivalUtc: '2027-05-15T00:05:00.000Z',
      }),
    });
    const fields = fieldMap(crossing);
    expect(fields.get('Departs')).toBe('Fri, May 14 · 8:40 AM');
    expect(fields.get('Arrives')).toBe('Fri, May 14 · 8:05 PM');
  });

  it('names the city only when the airport zone cannot be resolved', () => {
    const unknown = makeItem({
      title: 'Flight from an unlisted airport',
      booking: makeBooking({
        subtype: 'flight',
        reference: 'TESTREF123',
        fromCode: 'XXX',
        toCode: 'YYY',
        fromCity: 'Nowhere City',
        departureUtc: '2027-05-14T07:40:00.000Z',
        arrivalUtc: '2027-05-14T09:40:00.000Z',
      }),
    });
    const fields = fieldMap(unknown);
    // No conversion is invented for an airport outside the zone table.
    expect(fields.get('Departs')).toBe('Nowhere City');
    // With no city either, the code itself is the honest fallback.
    expect(fields.get('Arrives')).toBe('YYY');
  });

  it('orders carrier and route ahead of the reference', () => {
    const labels = passFields(flight).map((f) => f.label);
    expect(labels.indexOf('Carrier')).toBeLessThan(labels.indexOf('Route'));
    expect(labels.indexOf('Route')).toBeLessThan(labels.indexOf('Reference'));
  });

  it('reads a seat written into the cutoff label and never parses notes', () => {
    const labelled = makeItem({
      notes: 'Seat 99Z mentioned in notes only',
      booking: makeBooking({
        subtype: 'flight',
        reference: 'TESTREF123',
        cutoffs: [{ label: 'Seat 22C', atISO: '2026-12-28T00:00:00Z' }],
      }),
    });
    expect(fieldMap(labelled).get('Seat')).toBe('22C');
    const notesOnly = makeItem({
      notes: 'Seat 99Z mentioned in notes only',
      booking: makeBooking({ subtype: 'flight', reference: 'TESTREF123' }),
    });
    expect(fieldMap(notesOnly).has('Seat')).toBe(false);
  });

  it('shows no seat when the seat cutoff value is a datetime or a date', () => {
    // A bare "Seat" cutoff's atISO is typed as an ISO datetime or
    // date: when it holds one, it is the moment the seat was
    // recorded, not the seat, and the pass shows no seat row rather
    // than a datetime wearing the Seat label (slice 13, claim 1).
    for (const atISO of ['2026-12-28T00:00:00Z', '2026-12-28']) {
      const item = makeItem({
        booking: makeBooking({
          subtype: 'flight',
          reference: 'TESTREF123',
          cutoffs: [{ label: 'Seat', atISO }],
        }),
      });
      expect(fieldMap(item).has('Seat')).toBe(false);
    }
  });
});

describe('passFields: stay', () => {
  it('includes check in and check out dates, nights, reference, and address', () => {
    const stay = makeItem({
      title: 'Llama House hostel',
      booking: makeBooking({
        subtype: 'hotel',
        provider: 'Hostelworld',
        reference: 'STAYREF456',
        address: '123 Avenida Sol, Lima',
        checkInDate: '2026-12-29',
        checkOutDate: '2027-01-02',
        nights: 4,
      }),
    });
    const fields = fieldMap(stay);
    expect(fields.get('Property')).toBe('Llama House hostel');
    // Stay dates render formatted like the flight pass's dates,
    // never as raw ISO (UI phase 2 controls batch).
    expect(fields.get('Check in')).toBe('Tue, Dec 29');
    expect(fields.get('Check out')).toBe('Sat, Jan 2');
    expect(fields.get('Nights')).toBe('4');
    expect(fields.get('Reference')).toBe('STAYREF456');
    expect(fields.get('Address')).toBe('123 Avenida Sol, Lima');
  });
});

describe('passFields: generic', () => {
  it('lists provider, reference, address, and every cutoff', () => {
    const tour = makeItem({
      title: 'Machu Picchu sunrise tour',
      booking: makeBooking({
        subtype: 'tour',
        provider: 'Local Tours Co',
        reference: 'TOURREF789',
        address: 'Hotel lobby pickup',
        cutoffs: [
          { label: 'Pickup', atISO: '2027-01-03T04:30:00Z' },
          { label: 'Free cancellation until', atISO: '2027-01-01' },
        ],
      }),
    });
    expect(passFields(tour)).toEqual([
      { label: 'Provider', value: 'Local Tours Co' },
      { label: 'Reference', value: 'TOURREF789' },
      { label: 'Address', value: 'Hotel lobby pickup' },
      // Cutoff values that are ISO datetimes with a zone print
      // formatted with an explicit UTC marker (fix/ticket-cutoff-utc-label).
      { label: 'Pickup', value: 'Sun, Jan 3 · 4:30 AM UTC' },
      { label: 'Free cancellation until', value: 'Fri, Jan 1' },
    ]);
  });

  it('prints an offsetless cutoff datetime in its stored wall fields', () => {
    const tour = makeItem({
      title: 'Machu Picchu sunrise tour',
      booking: makeBooking({
        subtype: 'tour',
        reference: 'TOURREF789',
        cutoffs: [{ label: 'Pickup', atISO: '2027-01-03T04:30' }],
      }),
    });
    expect(passFields(tour)).toEqual([
      { label: 'Reference', value: 'TOURREF789' },
      { label: 'Pickup', value: 'Sun, Jan 3 · 4:30 AM' },
    ]);
  });

  it('prints a non ISO cutoff value verbatim, as before', () => {
    const tour = makeItem({
      title: 'Border crossing',
      booking: makeBooking({
        subtype: 'transport',
        reference: 'BUSREF1',
        cutoffs: [{ label: 'Bring', atISO: 'Passport and printed visa' }],
      }),
    });
    expect(passFields(tour)).toEqual([
      { label: 'Reference', value: 'BUSREF1' },
      { label: 'Bring', value: 'Passport and printed visa' },
    ]);
  });

  it('never prints a datetime as a generic seat cutoff value', () => {
    const withDatetime = makeItem({
      title: 'Night train',
      booking: makeBooking({
        subtype: 'transport',
        reference: 'TRAUSDEF1',
        cutoffs: [{ label: 'Seat', atISO: '2027-01-03T04:30:00Z' }],
      }),
    });
    expect(passFields(withDatetime)).toEqual([{ label: 'Reference', value: 'TRAUSDEF1' }]);
    const withSeat = makeItem({
      title: 'Night train',
      booking: makeBooking({
        subtype: 'transport',
        reference: 'TRAUSDEF1',
        cutoffs: [{ label: 'Seat', atISO: '7C' }],
      }),
    });
    expect(passFields(withSeat)).toEqual([
      { label: 'Reference', value: 'TRAUSDEF1' },
      { label: 'Seat', value: '7C' },
    ]);
  });

  it('returns just the reference row when only a reference exists', () => {
    const bare = makeItem({ booking: makeBooking({ subtype: 'other', reference: 'ONLYREF1' }) });
    expect(passFields(bare)).toEqual([{ label: 'Reference', value: 'ONLYREF1' }]);
  });

  it('returns an empty list when the booking is null', () => {
    expect(passFields(makeItem({ booking: null }))).toEqual([]);
  });

  it('returns an empty list when a generic booking carries no details', () => {
    expect(passFields(makeItem({ booking: makeBooking({ subtype: 'transport' }) }))).toEqual([]);
  });
  // --- New test for fix/ticket-cutoff-utc-label ---
  it('marks a zoned cutoff datetime as UTC, matching the leg card convention', () => {
    // A cutoff stored with a positive offset: the converted UTC time
    // must carry an explicit "UTC" suffix so it never reads as local.
    const tour = makeItem({
      title: 'Guided tour',
      booking: makeBooking({
        subtype: 'tour',
        reference: 'GUIDEDREF1',
        cutoffs: [
          // 18:00+02:00 → 16:00 UTC → should display "4:00 PM UTC"
          { label: 'Leave by', atISO: '2026-07-01T18:00:00+02:00' },
          // Z suffix is also zoned (UTC itself)
          { label: 'Boarding closes', atISO: '2026-07-01T14:30:00Z' },
          // Offsetless: no UTC marker, prints stored wall time
          { label: 'Reminder', atISO: '2026-07-01T17:00' },
        ],
      }),
    });
    const fields = passFields(tour);
    const map = new Map(fields.map((f) => [f.label, f.value]));

    // Zoned values carry the UTC marker
    expect(map.get('Leave by')).toBe('Wed, Jul 1 · 4:00 PM UTC');
    expect(map.get('Boarding closes')).toBe('Wed, Jul 1 · 2:30 PM UTC');

    // Offsetless value does NOT carry the UTC marker
    expect(map.get('Reminder')).toBe('Wed, Jul 1 · 5:00 PM');
    expect(map.get('Reminder')).not.toContain('UTC');
  });
});

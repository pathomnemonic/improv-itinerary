import { describe, expect, it } from 'vitest';
import {
  buildSafetyBuddyEdition,
  buildShareItinerary,
  renderShareItineraryText,
  sharePresetSelection,
  shareSelection,
  type BuddyEditionsInput,
} from '../src/core/editions';
import { ShareSafetyError } from '../src/core/share';
import type { BookingDetails, Day, Item, Trip } from '../src/core/types';

// ---------------------------------------------------------------------------
// The user controlled booking reference strip on the configurable share
// (slice 6 follow on, GPT claim 1): buildShareItinerary takes the same
// BuddyEditionsInput as the buddy builder, so the traveler's explicit
// strip must win there too. Before the fix the builder never read
// stripBookingReferences and the selection's bookingReferences toggle
// alone governed disclosure, so the same input produced different
// disclosure on the two paths. All fixture data fictional.
// ---------------------------------------------------------------------------

const TRIP: Trip = {
  id: 'trip_share_strip',
  title: 'Andes and Altiplano',
  startDate: '2026-12-29',
  endDate: '2027-01-02',
  destinations: ['Lima'],
  createdBy: 'user_1',
  createdAtISO: '2026-11-01T00:00:00Z',
};

const DAY: Day = {
  id: 'day_share_strip',
  tripId: TRIP.id,
  date: '2026-12-29',
  title: 'Lima arrival',
  note: '',
};

let seq = 0;

function makeBooking(overrides: Partial<BookingDetails> = {}): BookingDetails {
  return { subtype: 'other', provider: '', reference: '', address: '', cutoffs: [], ...overrides };
}

function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_share_strip_' + seq,
    tripId: TRIP.id,
    dayId: DAY.id,
    kind: 'anchor',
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

const FLIGHT = makeItem({
  kind: 'booking',
  title: 'Flight to Lima',
  startMin: 990,
  endMin: 1125,
  booking: makeBooking({
    subtype: 'flight',
    provider: 'SkyAndes',
    reference: 'TESTREF123',
    carrier: 'SA',
    flightNumber: '835',
    fromCode: 'PTY',
    toCode: 'LIM',
    fromCity: 'Panama City',
    toCity: 'Lima',
    departureUtc: '2026-12-29T08:30:00Z',
    arrivalUtc: '2026-12-29T11:45:00Z',
  }),
});

const STAY = makeItem({
  kind: 'booking',
  title: 'Llama House hostel',
  startMin: 1200,
  booking: makeBooking({
    subtype: 'hotel',
    provider: 'Hostelworld',
    reference: 'STAYREF456',
    address: '123 Avenida Sol, Lima',
    checkInDate: '2026-12-29',
    checkOutDate: '2027-01-02',
    nights: 4,
    cutoffs: [{ label: 'Free cancellation until Dec 20', atISO: '2026-12-20' }],
  }),
});

const INPUT: BuddyEditionsInput = {
  trip: TRIP,
  days: [DAY],
  items: [FLIGHT, STAY],
  checks: [],
  emergencyContacts: ['Emergency contact, +1 520-555-0142'],
};

const STRIPPED_INPUT: BuddyEditionsInput = { ...INPUT, stripBookingReferences: true };

describe('buildShareItinerary: strip on wins over the selection', () => {
  it('the Everything preset carries no reference value anywhere, snapshot flag false', () => {
    const share = buildShareItinerary(STRIPPED_INPUT, sharePresetSelection('everything'));
    const json = JSON.stringify(share);
    expect(json).not.toContain('TESTREF123');
    expect(json).not.toContain('STAYREF456');
    expect(json.toLowerCase()).not.toContain('testref123');
    expect(json.toLowerCase()).not.toContain('stayref456');
    const text = renderShareItineraryText(share);
    expect(text).not.toContain('TESTREF123');
    expect(text).not.toContain('STAYREF456');

    const bookings = share.days[0].bookings;
    expect(bookings).toHaveLength(2);
    for (const b of bookings) expect(b.reference).toBe('');
    // Providers, addresses, flight details, and cutoffs stay, exactly
    // as they do on the stripped buddy edition: only references go.
    const flight = bookings.find((b) => b.title === 'Flight to Lima');
    expect(flight?.provider).toBe('SkyAndes');
    expect(flight?.flightNumber).toBe('835');
    const stay = bookings.find((b) => b.title === 'Llama House hostel');
    expect(stay?.provider).toBe('Hostelworld');
    expect(stay?.address).toBe('123 Avenida Sol, Lima');
    expect(stay?.cutoffs).toHaveLength(1);

    expect(share.snapshot.includesBookingReferences).toBe(false);
    expect(share.snapshot.lines).toContain(
      'Booking references: not included in this snapshot.',
    );
  });

  it('a bookingReferences only selection is stripped too', () => {
    const share = buildShareItinerary(
      STRIPPED_INPUT,
      shareSelection(['placesAndDates', 'bookingReferences']),
    );
    expect(share.days[0].bookings[0].reference).toBe('');
    expect(share.days[0].bookings[0].provider).toBe('SkyAndes');
    expect(JSON.stringify(share)).not.toContain('TESTREF123');
  });

  it('matches the stripped buddy edition on references for the buddy preset', () => {
    const share = buildShareItinerary(STRIPPED_INPUT, sharePresetSelection('buddy'));
    const buddy = buildSafetyBuddyEdition(STRIPPED_INPUT);
    expect(share.days[0].bookings.map((b) => b.reference)).toEqual(
      buddy.days[0].bookings.map((b) => b.reference),
    );
    expect(share.days[0].bookings.map((b) => b.provider)).toEqual(
      buddy.days[0].bookings.map((b) => b.provider),
    );
    expect(share.snapshot.includesBookingReferences).toBe(
      buddy.snapshot.includesBookingReferences,
    );
  });

  it('redacts a reference value riding a cutoff label', () => {
    const stayWithRefCutoff = makeItem({
      kind: 'booking',
      title: 'Llama House hostel',
      startMin: 1200,
      booking: makeBooking({
        subtype: 'hotel',
        provider: 'Hostelworld',
        reference: 'STAYREF456',
        address: '123 Avenida Sol, Lima',
        cutoffs: [{ label: 'Quote STAYREF456 to cancel free', atISO: '2026-12-20' }],
      }),
    });
    const share = buildShareItinerary(
      { ...STRIPPED_INPUT, items: [FLIGHT, stayWithRefCutoff] },
      shareSelection(['placesAndDates', 'bookingReferences']),
    );
    const json = JSON.stringify(share);
    expect(json).not.toContain('STAYREF456');
    const stay = share.days[0].bookings.find((b) => b.title === 'Llama House hostel');
    expect(stay?.cutoffs[0].label).toBe('Quote [reference hidden] to cancel free');
  });

  it('fails closed when a reference survives in a cutoff label only in obfuscated form', () => {
    const stayWithSplitCutoff = makeItem({
      kind: 'booking',
      title: 'Llama House hostel',
      startMin: 1200,
      booking: makeBooking({
        subtype: 'hotel',
        provider: 'Hostelworld',
        reference: 'STAYREF456',
        cutoffs: [{ label: 'Code is STAY REF 456, split up', atISO: '2026-12-20' }],
      }),
    });
    expect(() =>
      buildShareItinerary(
        { ...STRIPPED_INPUT, items: [FLIGHT, stayWithSplitCutoff] },
        shareSelection(['placesAndDates', 'bookingReferences']),
      ),
    ).toThrow(ShareSafetyError);
  });

  it('a reference typed into an item title still fails closed, strip or no strip', () => {
    const typed = makeItem({
      kind: 'anchor',
      title: 'Show the TESTREF123 code at the desk',
      startMin: 700,
    });
    expect(() =>
      buildShareItinerary(
        { ...STRIPPED_INPUT, items: [...INPUT.items, typed] },
        sharePresetSelection('everything'),
      ),
    ).toThrow(ShareSafetyError);
  });
});

describe('buildShareItinerary: strip off is unchanged', () => {
  it('flag absent and flag false both carry the references the selection asks for', () => {
    for (const input of [INPUT, { ...INPUT, stripBookingReferences: false }]) {
      const share = buildShareItinerary(input, sharePresetSelection('everything'));
      const text = renderShareItineraryText(share);
      expect(text).toContain('TESTREF123');
      expect(text).toContain('STAYREF456');
      expect(share.days[0].bookings[0].reference).toBe('TESTREF123');
      expect(share.snapshot.includesBookingReferences).toBe(true);
      expect(share.snapshot.lines).toContain(
        'Booking references: included in this snapshot.',
      );
    }
  });

  it('a reference riding a cutoff label rides verbatim when the strip is off', () => {
    const stayWithRefCutoff = makeItem({
      kind: 'booking',
      title: 'Llama House hostel',
      startMin: 1200,
      booking: makeBooking({
        subtype: 'hotel',
        provider: 'Hostelworld',
        reference: 'STAYREF456',
        address: '123 Avenida Sol, Lima',
        cutoffs: [{ label: 'Quote STAYREF456 to cancel free', atISO: '2026-12-20' }],
      }),
    });
    const share = buildShareItinerary(
      { ...INPUT, items: [FLIGHT, stayWithRefCutoff] },
      shareSelection(['placesAndDates', 'bookingReferences']),
    );
    const stay = share.days[0].bookings.find((b) => b.title === 'Llama House hostel');
    expect(stay?.cutoffs[0].label).toBe('Quote STAYREF456 to cancel free');
  });
});

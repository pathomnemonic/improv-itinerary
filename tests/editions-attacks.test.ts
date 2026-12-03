import { describe, expect, it } from 'vitest';
import {
  buildFamilyEdition,
  buildSafetyBuddyEdition,
  type BuddyEditionsInput,
  type EditionsInput,
} from '../src/core/editions';
import { ShareSafetyError } from '../src/core/share';
import type { BookingDetails, Day, Item, Trip } from '../src/core/types';

// Attack tests for the share editions, from the GPT 6.1 Sol attack review.
// Every fixture is fictional. Each test names the finding it demonstrates:
// the edition must fail closed with ShareSafetyError.

const TRIP: Trip = {
  id: 'trip_attack',
  title: 'Fictional trip',
  startDate: '2027-03-12',
  endDate: '2027-03-15',
  destinations: ['Lisbon'],
  createdBy: 'user_1',
  createdAtISO: '2026-11-01T00:00:00Z',
};

const DAY: Day = {
  id: 'day_a',
  tripId: TRIP.id,
  date: '2027-03-12',
  title: 'Arrival day',
  note: '',
};

const CONTACTS = ['Emergency contact, +1 520-555-0142'];

let seq = 0;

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

function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_a' + seq,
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

function buddyInput(items: Item[], day: Day = DAY): BuddyEditionsInput {
  return { trip: TRIP, days: [day], items, checks: [], emergencyContacts: CONTACTS };
}

function familyInput(items: Item[], day: Day = DAY): EditionsInput {
  return { trip: TRIP, days: [day], items, checks: [] };
}

// ---------------------------------------------------------------------------
// Finding 1: buddy currency validation does not inspect all emitted text.
// ---------------------------------------------------------------------------

describe('finding 1: buddy edition scans every emitted text field for costs', () => {
  it('throws when an item title carries a cost', () => {
    const item = makeItem({ kind: 'anchor', title: 'Museum entry, $25' });
    expect(() => buildSafetyBuddyEdition(buddyInput([item]))).toThrow(ShareSafetyError);
  });

  it('throws when a booking title carries a cost', () => {
    const item = makeItem({
      kind: 'booking',
      title: 'Hotel, paid $120 total',
      booking: makeBooking({ subtype: 'hotel', provider: 'Test Stays', reference: 'HOTELREF1' }),
    });
    expect(() => buildSafetyBuddyEdition(buddyInput([item]))).toThrow(ShareSafetyError);
  });

  it('throws when a day title carries a cost', () => {
    const day: Day = { ...DAY, title: 'Splurge day, $300 budget' };
    const item = makeItem({ kind: 'anchor', title: 'Castle visit' });
    expect(() => buildSafetyBuddyEdition(buddyInput([item], day))).toThrow(ShareSafetyError);
  });

  it('throws when a city field carries a cost', () => {
    const item = makeItem({
      kind: 'booking',
      title: 'Morning flight',
      booking: makeBooking({
        subtype: 'flight',
        provider: 'Test Air',
        reference: 'FLIGHTREF1',
        fromCity: 'Lisbon $40',
        toCity: 'Porto',
      }),
    });
    expect(() => buildSafetyBuddyEdition(buddyInput([item]))).toThrow(ShareSafetyError);
  });
});

// ---------------------------------------------------------------------------
// Finding 2: family known secret validation excludes city fields.
// The secret 'sunnyvale' is letters only, so no share pattern can catch it;
// only the trip's own secret list knows it. It must be checked in the city
// fields the family edition emits, not just in titles.
// ---------------------------------------------------------------------------

describe('finding 2: family edition checks secrets in city fields', () => {
  const secretHolder = makeItem({
    kind: 'booking',
    title: 'Harbor ferry booking',
    booking: makeBooking({
      subtype: 'transport',
      provider: 'Test Ferries',
      reference: 'sunnyvale',
      fromCity: 'Lisbon',
      toCity: 'Porto',
    }),
  });

  it('throws when a known secret sits in a fromCity field', () => {
    const carrier = makeItem({
      kind: 'booking',
      title: 'Morning flight',
      booking: makeBooking({
        subtype: 'flight',
        provider: 'Test Air',
        reference: 'OTHERREF9',
        fromCity: 'sunnyvale',
        toCity: 'Porto',
      }),
    });
    expect(() => buildFamilyEdition(familyInput([secretHolder, carrier]))).toThrow(
      ShareSafetyError,
    );
  });

  it('throws when a known secret sits in a toCity field', () => {
    const carrier = makeItem({
      kind: 'booking',
      title: 'Morning flight',
      booking: makeBooking({
        subtype: 'flight',
        provider: 'Test Air',
        reference: 'OTHERREF9',
        fromCity: 'Lisbon',
        toCity: 'sunnyvale',
      }),
    });
    expect(() => buildFamilyEdition(familyInput([secretHolder, carrier]))).toThrow(
      ShareSafetyError,
    );
  });
});

// ---------------------------------------------------------------------------
// Finding 3: known secret comparison lacks the scanner's normalization.
// The share scanner NFKC folds and strips invisible characters before it
// scans; the editions comparison must fold the same way, or an obfuscated
// secret passes both layers (the secret below matches no pattern even after
// folding, so only the folded known secret comparison can catch it).
// ---------------------------------------------------------------------------

describe('finding 3: family secret comparison uses scanner normalization', () => {
  const secretHolder = makeItem({
    kind: 'booking',
    title: 'Harbor ferry booking',
    booking: makeBooking({
      subtype: 'transport',
      provider: 'Test Ferries',
      reference: 'sunnyvale',
      fromCity: 'Lisbon',
      toCity: 'Porto',
    }),
  });

  it('throws when the secret is split by a zero width character in a title', () => {
    const carrier = makeItem({ kind: 'anchor', title: 'Ferry to sunny\u200Bvale' });
    expect(() => buildFamilyEdition(familyInput([secretHolder, carrier]))).toThrow(
      ShareSafetyError,
    );
  });

  it('throws when the secret is written in full width characters in a title', () => {
    const carrier = makeItem({
      kind: 'anchor',
      title: 'Ferry to ｓｕｎｎｙｖａｌｅ',
    });
    expect(() => buildFamilyEdition(familyInput([secretHolder, carrier]))).toThrow(
      ShareSafetyError,
    );
  });

  it('throws when the secret is split by a space in a title', () => {
    const carrier = makeItem({ kind: 'anchor', title: 'Ferry to sunny vale' });
    expect(() => buildFamilyEdition(familyInput([secretHolder, carrier]))).toThrow(
      ShareSafetyError,
    );
  });
});

// ---------------------------------------------------------------------------
// Finding 4: buddy validation does not recognize known cost values.
// A bare amount with no currency symbol or code word matches no currency
// pattern, so only a comparison against the trip's own cost values catches
// it.
// ---------------------------------------------------------------------------

describe('finding 4: buddy edition rejects the trip known cost values in text', () => {
  it('throws when a cutoff label carries a bare known cost amount', () => {
    const item = makeItem({
      kind: 'booking',
      title: 'Harbor hotel',
      costAmount: 1258,
      costCurrency: 'EUR',
      booking: makeBooking({
        subtype: 'hotel',
        provider: 'Test Stays',
        reference: 'HOTELREF2',
        cutoffs: [{ label: 'Balance 1258 due at check in', atISO: '2027-03-10' }],
      }),
    });
    expect(() => buildSafetyBuddyEdition(buddyInput([item]))).toThrow(ShareSafetyError);
  });

  it('throws when a room type carries a known cost in two decimal form', () => {
    const flight = makeItem({
      kind: 'booking',
      title: 'Flight to Lisbon',
      costAmount: 675.8,
      costCurrency: 'USD',
      booking: makeBooking({ subtype: 'flight', provider: 'Test Air', reference: 'FLIGHTREF2' }),
    });
    const stay = makeItem({
      kind: 'booking',
      title: 'Harbor hotel',
      booking: makeBooking({
        subtype: 'hotel',
        provider: 'Test Stays',
        reference: 'HOTELREF3',
        roomType: 'Prepaid 675.80 rate',
      }),
    });
    expect(() => buildSafetyBuddyEdition(buddyInput([flight, stay]))).toThrow(ShareSafetyError);
  });
});

// ---------------------------------------------------------------------------
// Finding 5: family validation exempts secrets shorter than four characters.
// A three character reference matches no share pattern (patterns need six or
// more characters), so the length filter is the only thing letting it out.
// ---------------------------------------------------------------------------

describe('finding 5: family edition checks short references and codes', () => {
  it('throws when a title embeds a three character booking reference', () => {
    const item = makeItem({
      kind: 'booking',
      title: 'Check in with code X7K',
      booking: makeBooking({ subtype: 'hotel', provider: 'Test Stays', reference: 'X7K' }),
    });
    expect(() => buildFamilyEdition(familyInput([item]))).toThrow(ShareSafetyError);
  });

  it('throws when a title embeds a three character provider name', () => {
    const holder = makeItem({
      kind: 'booking',
      title: 'Harbor ferry booking',
      booking: makeBooking({ subtype: 'transport', provider: 'Voo', reference: 'FERRYREF1' }),
    });
    const carrier = makeItem({ kind: 'anchor', title: 'Booked through Voo last time' });
    expect(() => buildFamilyEdition(familyInput([holder, carrier]))).toThrow(ShareSafetyError);
  });
});

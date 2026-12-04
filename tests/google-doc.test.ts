import { describe, expect, it } from 'vitest';
import {
  buildGoogleDocFile,
  familyEditionGoogleDoc,
  safetyBuddyEditionGoogleDoc,
  GOOGLE_DOC_CONTENT_TYPE,
} from '../src/core/google-doc';
import {
  buildFamilyEdition,
  buildSafetyBuddyEdition,
  type BuddyEditionsInput,
} from '../src/core/editions';
import { ShareSafetyError } from '../src/core/share';
import type { BookingDetails, Day, Item, Trip } from '../src/core/types';

// Fictional fixture, mirroring tests/edition-links.test.ts: a flight
// with a reference and a cost, a stay with a street address, an anchor,
// and a title that needs HTML escaping.
const TRIP: Trip = {
  id: 'trip_test',
  title: 'Andes and Altiplano',
  startDate: '2026-12-29',
  endDate: '2027-01-02',
  destinations: ['Lima', 'Cusco'],
  createdBy: 'user_1',
  createdAtISO: '2026-11-01T00:00:00Z',
};

const DAY: Day = {
  id: 'day_1',
  tripId: TRIP.id,
  date: '2026-12-29',
  title: 'Lima arrival',
  note: '',
};

const CONTACTS = ['Emergency contact, +1 520-555-0142'];

let seq = 0;

function makeBooking(overrides: Partial<BookingDetails> = {}): BookingDetails {
  return { subtype: 'other', provider: '', reference: '', address: '', cutoffs: [], ...overrides };
}

function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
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

const INPUT: BuddyEditionsInput = {
  trip: TRIP,
  days: [DAY],
  items: [
    makeItem({
      kind: 'booking',
      title: 'Flight to Lima',
      startMin: 990,
      endMin: 1125,
      costAmount: 675.8,
      costCurrency: 'USD',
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
    }),
    makeItem({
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
      }),
    }),
    makeItem({ kind: 'anchor', title: 'Santo Domingo Convent visit', startMin: 840, endMin: 960 }),
    makeItem({ kind: 'anchor', title: 'Tom & Jerry <market>', startMin: 600, endMin: 660 }),
  ],
  checks: [],
  emergencyContacts: CONTACTS,
};

describe('Google Doc file for the family edition', () => {
  it('is an HTML file: content type, extension, and document shape', () => {
    const file = buildGoogleDocFile(INPUT, 'family');
    expect(file.contentType).toBe('text/html');
    expect(file.contentType).toBe(GOOGLE_DOC_CONTENT_TYPE);
    expect(file.filename).toBe('family-edition.html');
    expect(file.filename.endsWith('.html')).toBe(true);
    expect(file.content.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(file.content).toContain('<meta charset="utf-8">');
    expect(file.content).toContain('<h1>Share with family</h1>');
    expect(file.content).toContain('</html>');
  });

  it('content matches the family edition text: headings, days, times, places', () => {
    const file = familyEditionGoogleDoc(buildFamilyEdition(INPUT));
    expect(file.content).toContain('<h2>2026-12-29 · Lima arrival</h2>');
    expect(file.content).toContain('2:00 PM to 4:00 PM · Santo Domingo Convent visit');
    expect(file.content).toContain('4:30 PM to 6:45 PM · Flight to Lima (Panama City to Lima)');
    expect(file.content).toContain('Llama House hostel');
  });

  it('carries the family exclusions: no references, money, street addresses, providers, or contacts', () => {
    const file = buildGoogleDocFile(INPUT, 'family');
    for (const needle of [
      'TESTREF123',
      'STAYREF456',
      'SkyAndes',
      'Hostelworld',
      'Sukhumvit',
      '675.8',
      '520-555-0142',
    ]) {
      expect(file.content).not.toContain(needle);
    }
  });

  it('escapes HTML in titles instead of emitting it raw', () => {
    const file = buildGoogleDocFile(INPUT, 'family');
    expect(file.content).toContain('Tom &amp; Jerry &lt;market&gt;');
    expect(file.content).not.toContain('<market>');
  });

  it('fails closed with the edition builder when a title embeds a reference', () => {
    const carrier = makeItem({ kind: 'anchor', title: 'Note TESTREF123 here' });
    const input: BuddyEditionsInput = { ...INPUT, items: [...INPUT.items, carrier] };
    expect(() => buildGoogleDocFile(input, 'family')).toThrow(ShareSafetyError);
  });
});

describe('Google Doc file for the safety buddy edition', () => {
  it('is an HTML file named for the buddy edition', () => {
    const file = buildGoogleDocFile(INPUT, 'buddy');
    expect(file.contentType).toBe('text/html');
    expect(file.filename).toBe('safety-buddy-edition.html');
    expect(file.content).toContain('<h1>Share with a trusted contact</h1>');
  });

  it('content matches the buddy edition: contacts, booking detail, references, addresses', () => {
    const file = safetyBuddyEditionGoogleDoc(buildSafetyBuddyEdition(INPUT));
    expect(file.content).toContain('Emergency contacts: Emergency contact, +1 520-555-0142');
    expect(file.content).toContain('Booking: Flight to Lima');
    expect(file.content).toContain('ref TESTREF123');
    expect(file.content).toContain('123 Avenida Sol, Lima');
    expect(file.content).toContain('check in 2026-12-29');
    expect(file.content).toContain('Santo Domingo Convent visit');
  });

  it('carries the buddy exclusions: no costs or payment data', () => {
    const file = buildGoogleDocFile(INPUT, 'buddy');
    expect(file.content).not.toContain('675.8');
    expect(file.content.toLowerCase()).not.toContain('card');
    expect(file.content.toLowerCase()).not.toContain('payment');
  });
});

describe('prebuilt edition entry points assert safety themselves', () => {
  it('familyEditionGoogleDoc refuses a hand built edition carrying a reference in a title', () => {
    const edition = buildFamilyEdition(INPUT);
    const tampered = {
      ...edition,
      days: edition.days.map((d, i) =>
        i === 0
          ? {
              ...d,
              items: d.items.map((item, j) =>
                j === 0 ? { ...item, title: 'Note TESTREF123 here' } : item,
              ),
            }
          : d,
      ),
    } as typeof edition;
    expect(() => familyEditionGoogleDoc(tampered)).toThrow(ShareSafetyError);
  });

  it('safetyBuddyEditionGoogleDoc refuses a hand built edition carrying a currency amount in a title', () => {
    const edition = buildSafetyBuddyEdition(INPUT);
    const tampered = {
      ...edition,
      days: edition.days.map((d, i) =>
        i === 0
          ? {
              ...d,
              bookings: d.bookings.map((b, j) =>
                j === 0 ? { ...b, title: 'Pay $500 at the desk' } : b,
              ),
            }
          : d,
      ),
    } as typeof edition;
    expect(() => safetyBuddyEditionGoogleDoc(tampered)).toThrow(ShareSafetyError);
  });
});

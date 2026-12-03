import { describe, expect, it } from 'vitest';
import {
  buildEditionSnapshotLabel,
  buildFamilyEdition,
  buildPrintEssentials,
  buildSafetyBuddyEdition,
  buildShareItinerary,
  renderEditionSnapshotLabel,
  renderShareItineraryText,
  sharePresetSelection,
  shareSelection,
  type BuddyEditionsInput,
  type EditionsInput,
} from '../src/core/editions';
import type { BookingDetails, Day, Item, Trip } from '../src/core/types';

// Snapshot label tests, in the spirit of tests/editions-attacks.test.ts.
// Every fixture is fictional. The label is part of each generated edition:
// it must state when the snapshot was generated, what it covers, exactly
// which sections it includes, whether booking references and barcodes or
// document images are in it, and that later changes are not included. It
// must be derived from the payload and selection the builder used, and it
// must never echo a secret value, however the trip tries to smuggle one
// into a field the label might be tempted to quote.

const GENERATED = '2026-11-29T09:30:00Z';

const TRIP: Trip = {
  id: 'trip_label',
  title: 'Fictional label trip',
  startDate: '2027-03-12',
  endDate: '2027-03-15',
  destinations: ['Lisbon'],
  createdBy: 'user_1',
  createdAtISO: '2026-11-01T00:00:00Z',
};

const DAY1: Day = {
  id: 'day_l1',
  tripId: TRIP.id,
  date: '2027-03-12',
  title: 'Arrival day',
  note: '',
};

const DAY2: Day = {
  id: 'day_l2',
  tripId: TRIP.id,
  date: '2027-03-15',
  title: 'Departure day',
  note: '',
};

const CONTACTS = ['Fictional contact, +1 520-555-0142'];

const SECRET_REF = 'SECRETREF99';
const SECRET_PROVIDER = 'Hidden Valley Air';
const SECRET_ADDRESS = '999 Fictional Road, Lisbon';
const SECRET_COST = '4321';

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
    id: 'item_l' + seq,
    tripId: TRIP.id,
    dayId: DAY1.id,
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
  title: 'Flight to Lisbon',
  startMin: 600,
  endMin: 700,
  costAmount: 4321,
  costCurrency: 'USD',
  booking: makeBooking({
    subtype: 'flight',
    provider: SECRET_PROVIDER,
    reference: SECRET_REF,
    address: SECRET_ADDRESS,
    carrier: 'HV',
    flightNumber: '101',
    fromCity: 'Porto',
    toCity: 'Lisbon',
    departureUtc: '2027-03-12T10:00:00Z',
    arrivalUtc: '2027-03-12T11:00:00Z',
  }),
});

const ANCHOR = makeItem({ kind: 'anchor', title: 'Castle visit', startMin: 840, endMin: 960 });

function buddyInput(items: Item[] = [FLIGHT, ANCHOR]): BuddyEditionsInput {
  return {
    trip: TRIP,
    days: [DAY1, DAY2],
    items,
    checks: [],
    emergencyContacts: CONTACTS,
    generatedAtISO: GENERATED,
  };
}

function familyInput(items: Item[] = [FLIGHT, ANCHOR]): EditionsInput {
  const { emergencyContacts: _drop, ...rest } = buddyInput(items);
  return rest;
}

const ALL_LABELS = () => [
  buildFamilyEdition(familyInput()).snapshot,
  buildSafetyBuddyEdition(buddyInput()).snapshot,
  buildPrintEssentials(buddyInput()).snapshot,
  buildShareItinerary(buddyInput(), sharePresetSelection('everything')).snapshot,
];

describe('snapshot label: the required statements', () => {
  it('every edition label states generation date, covered trip dates, references, images, and staleness', () => {
    for (const label of ALL_LABELS()) {
      expect(label.generatedDate).toBe('2026-11-29');
      expect(label.tripStartDate).toBe('2027-03-12');
      expect(label.tripEndDate).toBe('2027-03-15');
      expect(label.includesBarcodesOrDocumentImages).toBe(false);
      const text = renderEditionSnapshotLabel(label);
      expect(text).toContain('Generated on 2026-11-29.');
      expect(text).toContain('Covers 2027-03-12 to 2027-03-15.');
      expect(text).toContain('Barcodes and document images: not included in this snapshot.');
      expect(text).toContain('Later changes to the trip are not included in this snapshot.');
    }
  });

  it('family excludes booking references, buddy and print include them, per their field sets', () => {
    const family = buildFamilyEdition(familyInput());
    expect(family.snapshot.includesBookingReferences).toBe(false);
    expect(family.snapshot.lines.join('\n')).toContain(
      'Booking references: not included in this snapshot.',
    );
    expect(family.snapshot.includedSections).not.toContain('Booking references');

    const buddy = buildSafetyBuddyEdition(buddyInput());
    expect(buddy.snapshot.includesBookingReferences).toBe(true);
    expect(buddy.snapshot.includedSections).toContain('Booking references');
    expect(buddy.snapshot.includedSections).toContain('Emergency contacts');

    const print = buildPrintEssentials(buddyInput());
    expect(print.snapshot.includesBookingReferences).toBe(true);
    expect(print.snapshot.includedSections).toContain('Booking references');
    // Print is the complete copy: its costs are in it, and the label says so.
    expect(print.snapshot.includedSections).toContain('Costs');
  });

  it('the share itinerary text opens with the snapshot label block', () => {
    const share = buildShareItinerary(buddyInput(), sharePresetSelection('family'));
    const text = renderShareItineraryText(share);
    expect(text.startsWith(share.snapshot.lines.join('\n'))).toBe(true);
    expect(text).toContain('Later changes to the trip are not included in this snapshot.');
  });
});

describe('snapshot label: derived, not hand written', () => {
  it('the label changes when the share selection changes', () => {
    const plain = buildShareItinerary(buddyInput(), shareSelection(['placesAndDates']));
    const withRefs = buildShareItinerary(
      buddyInput(),
      shareSelection(['placesAndDates', 'bookingReferences']),
    );
    // The payload always carries the trip title and dates and the stop
    // titles, whatever the selection: the probed label names those too.
    expect(plain.snapshot.includedSections).toEqual([
      'Trip title and dates',
      'Stop titles',
      'Places and dates',
    ]);
    expect(plain.snapshot.includesBookingReferences).toBe(false);
    expect(withRefs.snapshot.includedSections).toContain('Booking references');
    expect(withRefs.snapshot.includesBookingReferences).toBe(true);
    expect(withRefs.snapshot.lines).not.toEqual(plain.snapshot.lines);
  });

  it('the family and buddy labels name only the sections their payloads carry', () => {
    // No bookings and no contacts in the input: the buddy label must stop
    // naming booking sections and contacts, because its payload has none.
    const bare = buildSafetyBuddyEdition({ ...buddyInput([ANCHOR]), emergencyContacts: [] });
    expect(bare.snapshot.includedSections).not.toContain('Booking references');
    expect(bare.snapshot.includedSections).not.toContain('Emergency contacts');
    expect(bare.snapshot.includedSections).toContain('Stop titles');

    const noStops = buildFamilyEdition(familyInput([]));
    expect(noStops.snapshot.includedSections).not.toContain('Stop titles');
    expect(noStops.snapshot.includedSections).not.toContain('Stop times');
  });

  it('the generated date comes from the generation instant the builder was given', () => {
    const later = buildFamilyEdition({ ...familyInput(), generatedAtISO: '2026-12-24T23:59:00Z' });
    expect(later.snapshot.generatedDate).toBe('2026-12-24');
    expect(later.snapshot.lines.join('\n')).toContain('Generated on 2026-12-24.');
    expect(later.snapshot.lines).not.toEqual(buildFamilyEdition(familyInput()).snapshot.lines);
  });

  it('buildEditionSnapshotLabel flips the images flag when a payload carries a document key', () => {
    const label = buildEditionSnapshotLabel(familyInput(), {
      edition: 'Probe edition',
      tripStartDate: TRIP.startDate,
      tripEndDate: TRIP.endDate,
      includedSections: ['Stop titles'],
      includesBookingReferences: false,
      payload: { days: [{ items: [{ title: 'x', documentImage: 'blob' }] }] },
    });
    expect(label.includesBarcodesOrDocumentImages).toBe(true);
    expect(label.lines.join('\n')).toContain(
      'Barcodes and document images: included in this snapshot.',
    );
  });
});

describe('snapshot label attacks: the label never leaks a secret value', () => {
  it('no edition label echoes the reference, provider, address, cost, or contact', () => {
    for (const label of ALL_LABELS()) {
      const json = JSON.stringify(label);
      expect(json).not.toContain(SECRET_REF);
      expect(json).not.toContain(SECRET_PROVIDER);
      expect(json).not.toContain(SECRET_ADDRESS);
      expect(json).not.toContain('Fictional Road');
      expect(json).not.toContain(SECRET_COST);
      expect(json).not.toContain('520-555-0142');
      expect(json).not.toContain('Fictional contact');
    }
  });

  it('a title stuffed with barcode and document words does not flip or enter the label', () => {
    const trap = makeItem({
      kind: 'anchor',
      title: 'Show the QR barcode document image for SECRETREF99',
    });
    // The family builder fails closed on the embedded reference in the
    // title; the buddy builder carries the title, so its label is the
    // one under attack here.
    const buddy = buildSafetyBuddyEdition(buddyInput([FLIGHT, trap]));
    expect(buddy.snapshot.includesBarcodesOrDocumentImages).toBe(false);
    const json = JSON.stringify(buddy.snapshot);
    expect(json).not.toContain('QR barcode');
    expect(json).not.toContain(SECRET_REF);
  });

  it('a section shaped secret value is named as a section only, never quoted', () => {
    // A provider literally called "Booking references" would make a
    // value quoting label leak by naming it. The label names sections
    // from its fixed vocabulary, so the phrase appears once, as the
    // section name, and the provider value itself never does.
    const sneaky = makeItem({
      kind: 'booking',
      title: 'Harbor stay',
      booking: makeBooking({
        subtype: 'hotel',
        provider: 'Booking references',
        reference: 'STAYLABEL1',
        address: '1 Hidden Lane, Lisbon',
        checkInDate: '2027-03-12',
        checkOutDate: '2027-03-15',
      }),
    });
    const buddy = buildSafetyBuddyEdition(buddyInput([sneaky]));
    const json = JSON.stringify(buddy.snapshot);
    expect(json).not.toContain('STAYLABEL1');
    expect(json).not.toContain('Hidden Lane');
    expect(buddy.snapshot.includedSections).toContain('Booking references');
  });
});

describe('fix leg: references flag probes values, not key presence (finding 2)', () => {
  it('buddy days always carry a bookings key, but an empty reference value means the flag is false', () => {
    const noRef = makeItem({
      kind: 'booking',
      title: 'Harbor stay',
      booking: makeBooking({
        subtype: 'hotel',
        provider: 'Fictional Stays',
        reference: '',
        checkInDate: '2027-03-12',
        checkOutDate: '2027-03-15',
      }),
    });
    const buddy = buildSafetyBuddyEdition(buddyInput([noRef]));
    expect(buddy.days[0].bookings).toHaveLength(1);
    expect(buddy.snapshot.includedSections).not.toContain('Booking references');
    expect(buddy.snapshot.includesBookingReferences).toBe(false);
    expect(buddy.snapshot.lines.join('\n')).toContain(
      'Booking references: not included in this snapshot.',
    );
  });

  it('print booking lines always carry a reference key, but an empty value means the flag is false', () => {
    const noRef = makeItem({
      kind: 'booking',
      title: 'Harbor stay',
      booking: makeBooking({
        subtype: 'hotel',
        provider: 'Fictional Stays',
        reference: '',
        checkInDate: '2027-03-12',
      }),
    });
    const print = buildPrintEssentials(buddyInput([noRef]));
    expect(print.snapshot.includesBookingReferences).toBe(false);
    const withRef = makeItem({
      kind: 'booking',
      title: 'Harbor stay',
      booking: makeBooking({ subtype: 'hotel', provider: 'Fictional Stays', reference: 'STAYVALUE1' }),
    });
    expect(buildPrintEssentials(buddyInput([withRef])).snapshot.includesBookingReferences).toBe(true);
  });
});

describe('fix leg: buddy section probes cover the full booking field set (finding 4)', () => {
  it('a booking carrying only arrivalUtc, nights, and roomType names Flight and Lodging details', () => {
    const sparse = makeItem({
      kind: 'booking',
      title: 'Sparse booking',
      booking: makeBooking({
        subtype: 'other',
        arrivalUtc: '2027-03-12T11:00:00Z',
        nights: 2,
        roomType: 'Fictional dorm',
      }),
    });
    const buddy = buildSafetyBuddyEdition(buddyInput([sparse]));
    expect(buddy.snapshot.includedSections).toContain('Flight details');
    expect(buddy.snapshot.includedSections).toContain('Lodging details');
  });

  it('carrierName, fromCode, toCode, and terminal each name Flight details on their own', () => {
    for (const fields of [
      { carrierName: 'Fictional Air' },
      { fromCode: 'OPO' },
      { toCode: 'LIS' },
      { terminal: 'Terminal 1' },
    ]) {
      const item = makeItem({
        kind: 'booking',
        title: 'Flight fragment',
        booking: makeBooking({ subtype: 'flight', ...fields }),
      });
      const buddy = buildSafetyBuddyEdition(buddyInput([item]));
      expect(buddy.snapshot.includedSections).toContain('Flight details');
    }
  });
});

describe('fix leg: No set time is not a stop time (finding 5)', () => {
  it('a day whose only item is untimed names Stop titles but not Stop times', () => {
    const untimed = makeItem({ kind: 'anchor', title: 'Wander the old town', startMin: null, endMin: null });
    const family = buildFamilyEdition(familyInput([untimed]));
    expect(family.days[0].items[0].startLabel).toBe('No set time');
    expect(family.snapshot.includedSections).toContain('Stop titles');
    expect(family.snapshot.includedSections).not.toContain('Stop times');
    const buddy = buildSafetyBuddyEdition(buddyInput([untimed]));
    expect(buddy.snapshot.includedSections).not.toContain('Stop times');
  });

  it('a real clock time still names Stop times', () => {
    const family = buildFamilyEdition(familyInput([ANCHOR]));
    expect(family.snapshot.includedSections).toContain('Stop times');
  });
});

describe('fix leg: the share label is probed from the built payload (finding 3)', () => {
  it('an empty selection still names the unconditional parts the payload carries, never "no sections"', () => {
    const share = buildShareItinerary(buddyInput(), shareSelection([]));
    expect(share.snapshot.includedSections).toContain('Trip title and dates');
    expect(share.snapshot.includedSections).toContain('Stop titles');
    expect(share.snapshot.includedSections.length).toBeGreaterThan(0);
    expect(share.snapshot.lines.join('\n')).not.toContain('Includes: no sections.');
    expect(share.snapshot.includesBookingReferences).toBe(false);
  });

  it('a selected section the payload does not carry is not claimed', () => {
    // No bookings at all: flight details and booking references are
    // selected, but the built payload has no booking records to carry them.
    const share = buildShareItinerary(
      buddyInput([ANCHOR]),
      shareSelection(['flightDetails', 'bookingReferences', 'emergencyContacts']),
    );
    expect(share.snapshot.includedSections).not.toContain('Flight details');
    expect(share.snapshot.includedSections).not.toContain('Booking references');
    expect(share.snapshot.includesBookingReferences).toBe(false);
    // Contacts were selected and the payload does carry them.
    expect(share.snapshot.includedSections).toContain('Emergency contacts');
  });

  it('booking references selected but every reference value empty: the flag and section stay off', () => {
    const noRef = makeItem({
      kind: 'booking',
      title: 'Harbor stay',
      booking: makeBooking({ subtype: 'hotel', provider: '', reference: '', checkInDate: '2027-03-12' }),
    });
    const share = buildShareItinerary(buddyInput([noRef]), shareSelection(['bookingReferences']));
    expect(share.snapshot.includesBookingReferences).toBe(false);
    expect(share.snapshot.includedSections).not.toContain('Booking references');
  });

  it('stop times selected but every item untimed: Stop times is not claimed', () => {
    const untimed = makeItem({ kind: 'anchor', title: 'Wander', startMin: null, endMin: null });
    const share = buildShareItinerary(buddyInput([untimed]), shareSelection(['stopTimes']));
    expect(share.snapshot.includedSections).not.toContain('Stop times');
  });
});

describe('fix leg: the document key scan matches whole key tokens (finding 7)', () => {
  function labelFor(payload: unknown) {
    return buildEditionSnapshotLabel(familyInput(), {
      edition: 'Probe edition',
      tripStartDate: TRIP.startDate,
      tripEndDate: TRIP.endDate,
      includedSections: ['Stop titles'],
      includesBookingReferences: false,
      payload,
    });
  }

  it('a profile key does not flip the images flag (file is only a substring of it)', () => {
    expect(labelFor({ profile: 'x' }).includesBarcodesOrDocumentImages).toBe(false);
    expect(labelFor({ items: [{ profileName: 'x' }] }).includesBarcodesOrDocumentImages).toBe(false);
  });

  it('keys carrying a document token do flip the flag', () => {
    expect(labelFor({ documentImage: 'blob' }).includesBarcodesOrDocumentImages).toBe(true);
    expect(labelFor({ qrCode: 'blob' }).includesBarcodesOrDocumentImages).toBe(true);
    expect(labelFor({ items: [{ vault_id: 'v1' }] }).includesBarcodesOrDocumentImages).toBe(true);
    expect(labelFor({ profileFile: 'blob' }).includesBarcodesOrDocumentImages).toBe(true);
  });
});

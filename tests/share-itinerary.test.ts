import { describe, expect, it } from 'vitest';
import {
  buildFamilyEdition,
  buildSafetyBuddyEdition,
  buildShareItinerary,
  matchingSharePreset,
  renderShareItineraryText,
  sharePresetSelection,
  shareSelection,
  type BuddyEditionsInput,
  type ShareSelection,
} from '../src/core/editions';
import { ShareSafetyError } from '../src/core/share';
import type { BookingDetails, Day, Item, Trip } from '../src/core/types';
import { buildSampleLisbonPorto } from '../src/data/fixture-samples';

// ---------------------------------------------------------------------------
// Presets: the family and safety buddy editions as selections of the
// configurable share. Equivalence is checked on the sample trip: the
// preset payloads must match the fixed editions field for field.
// ---------------------------------------------------------------------------

const SAMPLE = buildSampleLisbonPorto();
const SAMPLE_INPUT: BuddyEditionsInput = {
  trip: SAMPLE.trip,
  days: SAMPLE.days,
  items: SAMPLE.items,
  checks: SAMPLE.checks,
  branches: SAMPLE.branches,
  emergencyContacts: ['Emergency contact, +1 520-555-0142'],
};

describe('share presets', () => {
  it('round trips through matchingSharePreset, and any toggle change is custom', () => {
    for (const preset of ['family', 'buddy', 'everything'] as const) {
      expect(matchingSharePreset(sharePresetSelection(preset))).toBe(preset);
    }
    const changed: ShareSelection = { ...sharePresetSelection('family'), costs: true };
    expect(matchingSharePreset(changed)).toBe('custom');
  });

  it('the Family preset matches the family edition on the sample trip', () => {
    const share = buildShareItinerary(SAMPLE_INPUT, sharePresetSelection('family'));
    const family = buildFamilyEdition(SAMPLE_INPUT);
    expect(share.emergencyContacts).toEqual([]);
    expect(share.days.map((d) => d.date)).toEqual(family.days.map((d) => d.date));
    const projected = share.days.map((d) => ({
      date: d.date,
      title: d.title,
      items: d.items.map((i) => ({
        kind: i.kind,
        title: i.title,
        startLabel: i.startLabel,
        endLabel: i.endLabel,
        fromCity: i.fromCity,
        toCity: i.toCity,
      })),
    }));
    expect(projected).toEqual(
      family.days.map((d) => ({ date: d.date, title: d.title, items: d.items })),
    );
    for (const day of share.days) expect(day.bookings).toEqual([]);
  });

  it('the Safety buddy preset matches the buddy edition on the sample trip', () => {
    const share = buildShareItinerary(SAMPLE_INPUT, sharePresetSelection('buddy'));
    const buddy = buildSafetyBuddyEdition(SAMPLE_INPUT);
    expect(share.emergencyContacts).toEqual(buddy.emergencyContacts);
    expect(share.days).toHaveLength(buddy.days.length);
    for (let i = 0; i < buddy.days.length; i++) {
      const projectedBookings = share.days[i].bookings.map((b) => ({
        title: b.title,
        subtype: b.subtype,
        provider: b.provider,
        reference: b.reference,
        address: b.address,
        carrier: b.carrier,
        carrierName: b.carrierName,
        flightNumber: b.flightNumber,
        fromCode: b.fromCode,
        toCode: b.toCode,
        fromCity: b.fromCity,
        toCity: b.toCity,
        terminal: b.terminal,
        departureUtc: b.departureUtc,
        arrivalUtc: b.arrivalUtc,
        checkInDate: b.checkInDate,
        checkOutDate: b.checkOutDate,
        nights: b.nights,
        roomType: b.roomType,
        cutoffs: b.cutoffs,
      }));
      expect(projectedBookings).toEqual(buddy.days[i].bookings.map((b) => ({ ...b })));
      expect(share.days[i].items.map((x) => x.title)).toEqual(
        buddy.days[i].items.map((x) => x.title),
      );
      for (const b of share.days[i].bookings) {
        expect(b.cost).toBeNull();
        expect(b.balanceDue).toBeNull();
      }
    }
  });
});

// ---------------------------------------------------------------------------
// Custom selections on a local fixture: one flight (reference, cost), one
// stay (street address, balance due), notes on the day and an item.
// ---------------------------------------------------------------------------

const TRIP: Trip = {
  id: 'trip_share',
  title: 'Andes and Altiplano',
  startDate: '2026-12-29',
  endDate: '2027-01-02',
  destinations: ['Lima'],
  createdBy: 'user_1',
  createdAtISO: '2026-11-01T00:00:00Z',
};

const DAY: Day = {
  id: 'day_share',
  tripId: TRIP.id,
  date: '2026-12-29',
  title: 'Lima arrival',
  note: 'Meet under the clock tower.',
};

let seq = 0;

function makeBooking(overrides: Partial<BookingDetails> = {}): BookingDetails {
  return { subtype: 'other', provider: '', reference: '', address: '', cutoffs: [], ...overrides };
}

function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_share_' + seq,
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
  costAmount: 675.8,
  costCurrency: 'USD',
  notes: 'Bring the printed voucher copy.',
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
    balanceDueAmount: 1258,
    balanceDueCurrency: 'PEN',
  }),
});

const INPUT: BuddyEditionsInput = {
  trip: TRIP,
  days: [DAY],
  items: [FLIGHT, STAY],
  checks: [],
  emergencyContacts: ['Emergency contact, +1 520-555-0142'],
};

describe('custom selections', () => {
  it('includes and excludes exactly the chosen sections', () => {
    const placesOnly = buildShareItinerary(INPUT, shareSelection(['placesAndDates']));
    const text = renderShareItineraryText(placesOnly);
    expect(text).toContain('Panama City to Lima');
    expect(text).not.toContain('4:30 PM');
    expect(text).not.toContain('TESTREF123');
    expect(text).not.toContain('Sukhumvit');
    expect(text).not.toContain('675.8');
    expect(text).not.toContain('1258');
    expect(text).not.toContain('520-555-0142');
    expect(text).not.toContain('clock tower');
    expect(text).not.toContain('835');

    const withRefs = buildShareItinerary(
      INPUT,
      shareSelection(['placesAndDates', 'bookingReferences']),
    );
    expect(renderShareItineraryText(withRefs)).toContain('TESTREF123');
    expect(withRefs.days[0].bookings[0].provider).toBe('SkyAndes');
    // Flight details are a separate section: still off.
    expect(withRefs.days[0].bookings[0].flightNumber).toBeNull();

    const withFlight = buildShareItinerary(
      INPUT,
      shareSelection(['placesAndDates', 'flightDetails']),
    );
    expect(withFlight.days[0].bookings[0].flightNumber).toBe('835');
    expect(withFlight.days[0].bookings[0].reference).toBe('');

    const withMoney = buildShareItinerary(INPUT, shareSelection(['placesAndDates', 'costs']));
    expect(withMoney.days[0].items.find((i) => i.title === 'Flight to Lima')?.cost).toBe(
      '675.8 USD',
    );

    const withBalance = buildShareItinerary(
      INPUT,
      shareSelection(['placesAndDates', 'balancesDue']),
    );
    const stay = withBalance.days[0].bookings.find((b) => b.title === 'Llama House hostel');
    expect(stay?.balanceDue).toBe('1258 PEN');

    const withNotes = buildShareItinerary(INPUT, shareSelection(['placesAndDates', 'dayNotes']));
    const notesText = renderShareItineraryText(withNotes);
    expect(notesText).toContain('Meet under the clock tower.');
    expect(notesText).toContain('Bring the printed voucher copy.');

    const withContacts = buildShareItinerary(
      INPUT,
      shareSelection(['placesAndDates', 'emergencyContacts']),
    );
    expect(withContacts.emergencyContacts).toEqual(['Emergency contact, +1 520-555-0142']);
  });

  it('an empty selection carries the skeleton and nothing else', () => {
    const share = buildShareItinerary(INPUT, shareSelection([]));
    const text = renderShareItineraryText(share);
    expect(share.destinations).toEqual([]);
    expect(share.emergencyContacts).toEqual([]);
    expect(share.days[0].bookings).toEqual([]);
    expect(share.days[0].items[0].startLabel).toBeNull();
    expect(share.days[0].items[0].fromCity).toBeNull();
    expect(text).toContain('Flight to Lima');
    expect(text).not.toContain('TESTREF123');
    expect(text).not.toContain('Sukhumvit');
    expect(text).not.toContain('675.8');
    expect(text).not.toContain('Panama City');
  });

  it('the Everything preset carries every section', () => {
    const share = buildShareItinerary(INPUT, sharePresetSelection('everything'));
    const text = renderShareItineraryText(share);
    for (const expected of [
      'TESTREF123',
      'STAYREF456',
      '123 Avenida Sol, Lima',
      '675.8 USD',
      'balance due 1258 PEN',
      'Emergency contact, +1 520-555-0142',
      'Meet under the clock tower.',
      '835',
      '4:30 PM',
      'check in 2026-12-29',
    ]) {
      expect(text).toContain(expected);
    }
  });
});

describe('untimed items in the share', () => {
  const UNTIMED = makeItem({ kind: 'bench', title: 'Sometime street food', startMin: null, endMin: null });
  const WITH_UNTIMED: BuddyEditionsInput = { ...INPUT, items: [...INPUT.items, UNTIMED] };

  it('labels an untimed item No set time when stop times are on, in payload and text', () => {
    const share = buildShareItinerary(
      WITH_UNTIMED,
      shareSelection(['placesAndDates', 'stopTimes']),
    );
    const items = share.days[0].items;
    const untimed = items[items.length - 1];
    expect(untimed.title).toBe('Sometime street food');
    expect(untimed.startLabel).toBe('No set time');
    expect(renderShareItineraryText(share)).toContain('No set time · Sometime street food');
  });

  it('carries no time label at all when stop times are off', () => {
    const share = buildShareItinerary(WITH_UNTIMED, shareSelection(['placesAndDates']));
    const untimed = share.days[0].items.find((i) => i.title === 'Sometime street food');
    expect(untimed?.startLabel).toBeNull();
    expect(renderShareItineraryText(share)).not.toContain('Anytime');
  });
});

describe('fail closed', () => {
  it('a booking reference typed into a day note fails closed even when notes and references are both selected', () => {
    const input: BuddyEditionsInput = {
      ...INPUT,
      days: [{ ...DAY, note: 'Quote TESTREF123 at the desk if anything goes wrong.' }],
    };
    expect(() => buildShareItinerary(input, sharePresetSelection('everything'))).toThrow(
      ShareSafetyError,
    );
    expect(() => buildShareItinerary(input, shareSelection(['dayNotes']))).toThrow(
      ShareSafetyError,
    );
  });

  it('a cost typed into an item title fails closed when costs are not selected', () => {
    const input: BuddyEditionsInput = {
      ...INPUT,
      items: INPUT.items.map((i) =>
        i.title === 'Llama House hostel' ? { ...i, title: 'Llama House hostel 675.80' } : i,
      ),
    };
    expect(() => buildShareItinerary(input, sharePresetSelection('family'))).toThrow(
      ShareSafetyError,
    );
  });
});

describe('share buttons source pin (G-E8)', () => {
  const { readFileSync } = require('node:fs');
  const { resolve } = require('node:path');
  const appSrc = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');

  it('the share itinerary surface calls the shared share helper', () => {
    expect(appSrc).toContain('share-share-text');
    expect(appSrc).toContain("import('../services/push-share/share')");
  });

  it('the location sharing deliver path routes through the shared helper', () => {
    // The deliver function must import and call shareText from the shared helper.
    const deliverRegion = appSrc.slice(appSrc.indexOf('deliver: async (text, phone)'));
    expect(deliverRegion).toContain("import('../services/push-share/share')");
    expect(deliverRegion).toContain('shareHelper');
  });
});

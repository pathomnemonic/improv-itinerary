import { describe, expect, it } from 'vitest';
import {
  buildFamilyEdition,
  buildPrintEssentials,
  buildSafetyBuddyEdition,
  buildShareItinerary,
  shareSelection,
  type BuddyEditionsInput,
  type EditionsInput,
} from '../src/core/editions';
import { ShareSafetyError } from '../src/core/share';
import type { BookingDetails, Branch, Check, Day, Item, Trip } from '../src/core/types';
import { buildSampleLisbonPorto } from '../src/data/fixture-samples';

// ---------------------------------------------------------------------------
// Fixtures: one flight with a reference and a cost, one stay with a street
// address, one anchor, one dropped item, one open check, one done check.
// ---------------------------------------------------------------------------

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

const FLIGHT = makeItem({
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
});

const STAY = makeItem({
  kind: 'booking',
  title: 'Llama House hostel',
  startMin: 1200,
  endMin: null,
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

const ANCHOR = makeItem({ kind: 'anchor', title: 'Santo Domingo Convent visit', startMin: 840, endMin: 960 });

const DROPPED = makeItem({
  kind: 'anchor',
  title: 'Old plan museum',
  startMin: 600,
  endMin: 700,
  status: 'dropped',
});

const OPEN_CHECK: Check = {
  id: 'check_1',
  tripId: TRIP.id,
  dayId: DAY.id,
  itemId: null,
  title: 'Check Bolivia visa result',
  deadline: '2026-12-29',
  done: false,
  createdBy: 'user_1',
  createdAtISO: '2026-11-01T00:00:00Z',
};

const DONE_CHECK: Check = {
  ...OPEN_CHECK,
  id: 'check_2',
  title: 'Already finished task',
  done: true,
};

const INPUT: EditionsInput = {
  trip: TRIP,
  days: [DAY],
  items: [FLIGHT, STAY, ANCHOR, DROPPED],
  checks: [OPEN_CHECK, DONE_CHECK],
};

const BUDDY_INPUT: BuddyEditionsInput = { ...INPUT, emergencyContacts: CONTACTS };

// ---------------------------------------------------------------------------
// Family edition
// ---------------------------------------------------------------------------

describe('buildFamilyEdition', () => {
  it('contains neither references, nor the address, nor any cost', () => {
    const json = JSON.stringify(buildFamilyEdition(INPUT));
    expect(json).not.toContain('TESTREF123');
    expect(json).not.toContain('STAYREF456');
    expect(json).not.toContain('Sukhumvit');
    expect(json).not.toContain('675.8');
    expect(json).not.toContain('Hostelworld');
    expect(json).not.toContain('Emergency contact');
    expect(json).not.toContain('520-555-0142');
  });

  it('excludes dropped items and carries titles with plain times and place names', () => {
    const edition = buildFamilyEdition(INPUT);
    expect(edition.days).toHaveLength(1);
    const day = edition.days[0];
    expect(day.title).toBe('Lima arrival');
    expect(day.items.map((i) => i.title)).toEqual(['Santo Domingo Convent visit', 'Flight to Lima', 'Llama House hostel']);
    expect(JSON.stringify(edition)).not.toContain('Old plan museum');
    const flight = day.items.find((i) => i.title === 'Flight to Lima');
    expect(flight?.startLabel).toBe('4:30 PM');
    expect(flight?.fromCity).toBe('Panama City');
    expect(flight?.toCity).toBe('Lima');
  });
});

// ---------------------------------------------------------------------------
// Untimed items: the No set time label
// ---------------------------------------------------------------------------

describe('untimed items in editions', () => {
  const UNTIMED = makeItem({ kind: 'bench', title: 'Sometime street food', startMin: null, endMin: null });
  const ANYTIME_INPUT: EditionsInput = { ...INPUT, items: [...INPUT.items, UNTIMED] };
  const ANYTIME_BUDDY: BuddyEditionsInput = { ...ANYTIME_INPUT, emergencyContacts: CONTACTS };

  it('labels an untimed item No set time in the family edition, after the timed items', () => {
    const day = buildFamilyEdition(ANYTIME_INPUT).days[0];
    const last = day.items[day.items.length - 1];
    expect(last.title).toBe('Sometime street food');
    expect(last.startLabel).toBe('No set time');
    expect(last.endLabel).toBeNull();
    // Timed items keep their clock labels.
    expect(day.items[0].startLabel).toBe('2:00 PM');
  });

  it('labels an untimed item No set time in the safety buddy edition', () => {
    const day = buildSafetyBuddyEdition(ANYTIME_BUDDY).days[0];
    const untimed = day.items.find((i) => i.title === 'Sometime street food');
    expect(untimed?.startLabel).toBe('No set time');
  });

  it('labels an untimed booking No set time in print essentials', () => {
    const untimedStay = makeItem({
      kind: 'booking',
      title: 'Untimed stay',
      startMin: null,
      booking: makeBooking({ subtype: 'hotel', reference: 'TESTH7' }),
    });
    const print = buildPrintEssentials({ ...BUDDY_INPUT, items: [...INPUT.items, untimedStay] });
    const line = print.sections
      .flatMap((sec) => sec.lines)
      .find((l) => l.type === 'booking' && l.title === 'Untimed stay');
    expect(line?.type).toBe('booking');
    if (line?.type === 'booking') expect(line.startLabel).toBe('No set time');
  });
});

// ---------------------------------------------------------------------------
// Safety buddy edition
// ---------------------------------------------------------------------------

describe('buildSafetyBuddyEdition', () => {
  it('contains the reference and the address, but not the cost', () => {
    const json = JSON.stringify(buildSafetyBuddyEdition(BUDDY_INPUT));
    expect(json).toContain('TESTREF123');
    expect(json).toContain('123 Avenida Sol, Lima');
    expect(json).not.toContain('675.8');
  });

  it('puts emergency contacts on top and keeps the family days', () => {
    const edition = buildSafetyBuddyEdition(BUDDY_INPUT);
    expect(edition.emergencyContacts).toEqual(CONTACTS);
    expect(edition.days[0].items.map((i) => i.title)).toContain('Santo Domingo Convent visit');
    const flight = edition.days[0].bookings.find((b) => b.reference === 'TESTREF123');
    expect(flight?.provider).toBe('SkyAndes');
    expect(flight?.flightNumber).toBe('835');
    expect(flight?.fromCode).toBe('PTY');
    expect(flight?.toCode).toBe('LIM');
    const stay = edition.days[0].bookings.find((b) => b.reference === 'STAYREF456');
    expect(stay?.checkInDate).toBe('2026-12-29');
    expect(stay?.checkOutDate).toBe('2027-01-02');
  });
});

// ---------------------------------------------------------------------------
// Print essentials
// ---------------------------------------------------------------------------

describe('buildPrintEssentials', () => {
  it('contains the reference, the address, and the open check title', () => {
    const json = JSON.stringify(buildPrintEssentials(BUDDY_INPUT));
    expect(json).toContain('TESTREF123');
    expect(json).toContain('123 Avenida Sol, Lima');
    expect(json).toContain('Check Bolivia visa result');
  });

  it('includes costs (the traveler own complete copy) and skips done checks', () => {
    const json = JSON.stringify(buildPrintEssentials(BUDDY_INPUT));
    expect(json).toContain('675.8');
    expect(json).not.toContain('Already finished task');
    const essentials = buildPrintEssentials(BUDDY_INPUT);
    expect(essentials.header.title).toBe('Andes and Altiplano');
    expect(essentials.header.destinations).toEqual(['Lima', 'Cusco']);
    expect(essentials.header.emergencyContacts).toEqual(CONTACTS);
    expect(essentials.sections).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Cross review fixes: visibility, branches, embedded secrets, buddy costs,
// duplicate dates, pre trip checks. All fixtures below are fictional.
// ---------------------------------------------------------------------------

const PRIVATE_BOOKING = makeItem({
  kind: 'booking',
  title: 'Clinic flight home',
  startMin: 600,
  visibility: 'private',
  booking: makeBooking({
    subtype: 'flight',
    provider: 'Test Air',
    reference: 'PRIVREF99',
    fromCity: 'Lima',
    toCity: 'Home City',
  }),
});

describe('visibility rules', () => {
  const input: EditionsInput = { ...INPUT, items: [...INPUT.items, PRIVATE_BOOKING] };

  // The editions are deliberate on demand exports, so the visibility flag
  // (which governs the automatic public share link) does not gate them:
  // every item is created 'private' by default, and gating on the flag
  // rendered every family and buddy edition empty. What still protects
  // the private booking is each edition's content rules, asserted here:
  // family carries the title but never the reference or provider, buddy
  // (the designated person) carries the reference, print carries all.
  it('carries a private item in the on demand editions under their content rules', () => {
    const familyJson = JSON.stringify(buildFamilyEdition(input));
    expect(familyJson).toContain('Clinic flight home');
    expect(familyJson).not.toContain('PRIVREF99');
    expect(familyJson).not.toContain('Test Air');
    const buddyJson = JSON.stringify(buildSafetyBuddyEdition({ ...input, emergencyContacts: CONTACTS }));
    expect(buddyJson).toContain('Clinic flight home');
    expect(buddyJson).toContain('PRIVREF99');
    const printJson = JSON.stringify(buildPrintEssentials({ ...input, emergencyContacts: CONTACTS }));
    expect(printJson).toContain('PRIVREF99');
    expect(printJson).toContain('Clinic flight home');
  });
});

const BRANCH: Branch = {
  id: 'branch_1',
  tripId: TRIP.id,
  dayId: DAY.id,
  label: 'Evening plan',
  scope: 'evening',
  options: [
    { id: 'opt_a', label: 'Kayak' },
    { id: 'opt_b', label: 'Night bus' },
  ],
  selectedOptionId: 'opt_a',
  createdBy: 'user_1',
};

const KAYAK = makeItem({
  kind: 'anchor',
  title: 'Kayak trip',
  branchId: BRANCH.id,
  branchOptionId: 'opt_a',
});

const NIGHT_BUS = makeItem({
  kind: 'anchor',
  title: 'Night bus ride',
  branchId: BRANCH.id,
  branchOptionId: 'opt_b',
});

describe('branch resolution', () => {
  const items = [...INPUT.items, KAYAK, NIGHT_BUS];

  it('withholds branch members from every edition when branches are not provided', () => {
    const input: EditionsInput = { ...INPUT, items };
    expect(JSON.stringify(buildFamilyEdition(input))).not.toContain('Kayak trip');
    expect(JSON.stringify(buildFamilyEdition(input))).not.toContain('Night bus ride');
    const buddyJson = JSON.stringify(buildSafetyBuddyEdition({ ...input, emergencyContacts: CONTACTS }));
    expect(buddyJson).not.toContain('Kayak trip');
    expect(buddyJson).not.toContain('Night bus ride');
  });

  it('publishes only the selected option when branches are provided', () => {
    const input: EditionsInput = { ...INPUT, items, branches: [BRANCH] };
    const familyJson = JSON.stringify(buildFamilyEdition(input));
    expect(familyJson).toContain('Kayak trip');
    expect(familyJson).not.toContain('Night bus ride');
    const buddy = buildSafetyBuddyEdition({ ...input, emergencyContacts: CONTACTS });
    const titles = buddy.days[0].items.map((i) => i.title);
    expect(titles).toContain('Kayak trip');
    expect(titles).not.toContain('Night bus ride');
  });
});

describe('embedded secrets', () => {
  it('throws when a title embeds that item own lowercase reference', () => {
    const item = makeItem({
      kind: 'booking',
      title: 'Hostel testref777',
      booking: makeBooking({ subtype: 'hotel', provider: 'Test Stays', reference: 'testref777' }),
    });
    const input: EditionsInput = { ...INPUT, items: [...INPUT.items, item] };
    expect(() => buildFamilyEdition(input)).toThrow(ShareSafetyError);
  });

  it('throws when a title embeds a numberless foreign street address', () => {
    for (const address of ['Rua das Flores, Lisbon', 'Calle Mayor, Madrid', 'Rue de Rivoli, Paris']) {
      const stay = makeItem({
        kind: 'booking',
        title: 'City stay',
        booking: makeBooking({ subtype: 'hotel', provider: 'Test Stays', reference: 'ADDRREF1', address }),
      });
      const carrier = makeItem({ kind: 'anchor', title: 'Meet at ' + address });
      const input: EditionsInput = { ...INPUT, items: [...INPUT.items, stay, carrier] };
      expect(() => buildFamilyEdition(input)).toThrow(ShareSafetyError);
    }
  });

  it('does not treat a foreign place name as a street address', () => {
    for (const place of ['Alfama, Lisbon', 'Vila Nova de Gaia', 'London Heathrow']) {
      const stay = makeItem({
        kind: 'booking',
        title: 'City stay',
        booking: makeBooking({ subtype: 'hotel', provider: 'Test Stays', reference: 'PLACEREF1', address: place }),
      });
      const carrier = makeItem({ kind: 'anchor', title: 'Meet at ' + place });
      const input: EditionsInput = { ...INPUT, items: [...INPUT.items, stay, carrier] };
      expect(() => buildFamilyEdition(input)).not.toThrow();
    }
  });

  it('builds when a cost folds into the year of the trip dates', () => {
    const fare = makeItem({
      kind: 'booking',
      title: 'Local fare',
      costAmount: 20.26,
      costCurrency: 'USD',
      booking: makeBooking({ subtype: 'other', provider: 'Test Transit', reference: 'FARE26' }),
    });
    const dated = makeItem({ kind: 'anchor', title: 'Depart 2026-12-29 morning' });
    const input: EditionsInput = { ...INPUT, items: [...INPUT.items, fare, dated] };
    expect(() => buildFamilyEdition(input)).not.toThrow();
  });

  it('still throws when a title types the cost outside any date', () => {
    const fare = makeItem({
      kind: 'booking',
      title: 'Local fare',
      costAmount: 20.26,
      costCurrency: 'USD',
      booking: makeBooking({ subtype: 'other', provider: 'Test Transit', reference: 'FARE26' }),
    });
    const carrier = makeItem({ kind: 'anchor', title: 'Paid 20.26 for the visa photo' });
    const input: EditionsInput = { ...INPUT, items: [...INPUT.items, fare, carrier] };
    expect(() => buildFamilyEdition(input)).toThrow(ShareSafetyError);
  });

  it('throws when a title embeds the trip balance due amount', () => {
    const stay = makeItem({
      kind: 'booking',
      title: 'Harbor stay',
      booking: makeBooking({
        subtype: 'hotel',
        provider: 'Test Stays',
        reference: 'BALREF1',
        balanceDueAmount: 4321.5,
        balanceDueCurrency: 'USD',
      }),
    });
    const carrier = makeItem({ kind: 'anchor', title: 'Owe 4321.50 at check in' });
    const input: EditionsInput = { ...INPUT, items: [...INPUT.items, stay, carrier] };
    expect(() => buildFamilyEdition(input)).toThrow(ShareSafetyError);
  });
});

describe('buddy edition decoupling and cost scan', () => {
  it('succeeds when a title trips the family scan with a flight number', () => {
    const item = makeItem({ kind: 'anchor', title: 'Flight UA1234' });
    const input: EditionsInput = { ...INPUT, items: [...INPUT.items, item] };
    expect(() => buildFamilyEdition(input)).toThrow(ShareSafetyError);
    const buddy = buildSafetyBuddyEdition({ ...input, emergencyContacts: CONTACTS });
    expect(buddy.days[0].items.map((i) => i.title)).toContain('Flight UA1234');
  });

  it('throws when a cutoff label contains a cost', () => {
    const item = makeItem({
      kind: 'booking',
      title: 'Airport transfer',
      booking: makeBooking({
        subtype: 'transport',
        provider: 'Example Transfers',
        reference: 'XFERTEST1',
        cutoffs: [{ label: 'Cancellation fee: USD 40', atISO: '2026-12-20' }],
      }),
    });
    const input: BuddyEditionsInput = {
      ...INPUT,
      items: [...INPUT.items, item],
      emergencyContacts: CONTACTS,
    };
    expect(() => buildSafetyBuddyEdition(input)).toThrow(ShareSafetyError);
  });

  it('keeps items on their own day when two days share a date', () => {
    const day2: Day = { ...DAY, id: 'day_2', title: 'Lima evening' };
    const evening = makeItem({ kind: 'anchor', title: 'Evening theatre', dayId: day2.id });
    const input: BuddyEditionsInput = {
      trip: TRIP,
      days: [DAY, day2],
      items: [...INPUT.items, evening],
      checks: INPUT.checks,
      emergencyContacts: CONTACTS,
    };
    const buddy = buildSafetyBuddyEdition(input);
    const arrival = buddy.days.find((d) => d.title === 'Lima arrival');
    const eveningDay = buddy.days.find((d) => d.title === 'Lima evening');
    expect(arrival?.items.map((i) => i.title)).toContain('Santo Domingo Convent visit');
    expect(arrival?.items.map((i) => i.title)).not.toContain('Evening theatre');
    expect(eveningDay?.items.map((i) => i.title)).toContain('Evening theatre');
    expect(eveningDay?.items.map((i) => i.title)).not.toContain('Santo Domingo Convent visit');
  });
});

describe('print essentials completeness', () => {
  it('places a pre trip check with no day under Before the trip', () => {
    const preCheck: Check = {
      id: 'check_pre',
      tripId: TRIP.id,
      dayId: null,
      itemId: null,
      title: 'Apply for Bolivia visa',
      deadline: '2026-12-20',
      done: false,
      createdBy: 'user_1',
      createdAtISO: '2026-11-01T00:00:00Z',
    };
    const input: BuddyEditionsInput = {
      ...INPUT,
      checks: [...INPUT.checks, preCheck],
      emergencyContacts: CONTACTS,
    };
    const essentials = buildPrintEssentials(input);
    expect(essentials.sections[0].title).toBe('Before the trip');
    expect(essentials.sections[0].date).toBe('2026-12-20');
    expect(JSON.stringify(essentials.sections[0])).toContain('Apply for Bolivia visa');
    expect(essentials.sections).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// fix/print-check-shared-date-dupe: a null-dayId check whose deadline
// matches a date shared by two or more days must print once, in the first
// such day's section in trip order, not once per same-date day.
// ---------------------------------------------------------------------------

describe('print check shared date dupe', () => {
  it('prints a null-dayId check once when two days share its deadline date', () => {
    const day1: Day = { id: 'day_dupe_1', tripId: TRIP.id, date: '2026-12-29', title: 'Morning session', note: '' };
    const day2: Day = { id: 'day_dupe_2', tripId: TRIP.id, date: '2026-12-29', title: 'Afternoon session', note: '' };
    const booking1 = makeItem({
      kind: 'booking',
      title: 'Morning flight',
      dayId: day1.id,
      startMin: 480,
      booking: makeBooking({ subtype: 'flight', provider: 'Test Air', reference: 'DUPEFL1' }),
    });
    const booking2 = makeItem({
      kind: 'booking',
      title: 'Afternoon tour',
      dayId: day2.id,
      startMin: 840,
      booking: makeBooking({ subtype: 'tour', provider: 'Test Tours', reference: 'DUPETOUR1' }),
    });
    const floatingCheck: Check = {
      id: 'check_floating',
      tripId: TRIP.id,
      dayId: null,
      itemId: null,
      title: 'Confirm airport pickup',
      deadline: '2026-12-29',
      done: false,
      createdBy: 'user_1',
      createdAtISO: '2026-11-01T00:00:00Z',
    };
    const input: BuddyEditionsInput = {
      trip: TRIP,
      days: [day1, day2],
      items: [booking1, booking2],
      checks: [floatingCheck],
      emergencyContacts: CONTACTS,
    };
    const essentials = buildPrintEssentials(input);
    // The check should appear exactly once across all sections.
    const allCheckLines = essentials.sections.flatMap((s) =>
      s.lines.filter((l) => l.type === 'check'),
    );
    const confirmLines = allCheckLines.filter((l) => l.title === 'Confirm airport pickup');
    expect(confirmLines).toHaveLength(1);
    // It should appear in the first day's section (Morning session), not the second.
    const morningSection = essentials.sections.find((s) => s.title === 'Morning session');
    const afternoonSection = essentials.sections.find((s) => s.title === 'Afternoon session');
    expect(morningSection).toBeDefined();
    expect(afternoonSection).toBeDefined();
    const morningChecks = morningSection!.lines.filter((l) => l.type === 'check');
    const afternoonChecks = afternoonSection!.lines.filter((l) => l.type === 'check');
    expect(morningChecks.map((l) => l.title)).toContain('Confirm airport pickup');
    expect(afternoonChecks.map((l) => l.title)).not.toContain('Confirm airport pickup');
  });

  it('still prints a dayId-keyed check on its own day even when dates overlap', () => {
    const day1: Day = { id: 'day_dk_1', tripId: TRIP.id, date: '2026-12-29', title: 'First half', note: '' };
    const day2: Day = { id: 'day_dk_2', tripId: TRIP.id, date: '2026-12-29', title: 'Second half', note: '' };
    const booking1 = makeItem({
      kind: 'booking',
      title: 'Morning bus',
      dayId: day1.id,
      startMin: 480,
      booking: makeBooking({ subtype: 'transport', provider: 'Test Bus', reference: 'DKBUS1' }),
    });
    const booking2 = makeItem({
      kind: 'booking',
      title: 'Afternoon bus',
      dayId: day2.id,
      startMin: 840,
      booking: makeBooking({ subtype: 'transport', provider: 'Test Bus', reference: 'DKBUS2' }),
    });
    const dayKeyedCheck: Check = {
      id: 'check_dk',
      tripId: TRIP.id,
      dayId: day2.id,
      itemId: null,
      title: 'Bring passport to second session',
      deadline: '2026-12-29',
      done: false,
      createdBy: 'user_1',
      createdAtISO: '2026-11-01T00:00:00Z',
    };
    const input: BuddyEditionsInput = {
      trip: TRIP,
      days: [day1, day2],
      items: [booking1, booking2],
      checks: [dayKeyedCheck],
      emergencyContacts: CONTACTS,
    };
    const essentials = buildPrintEssentials(input);
    const secondSection = essentials.sections.find((s) => s.title === 'Second half');
    expect(secondSection).toBeDefined();
    const checks = secondSection!.lines.filter((l) => l.type === 'check');
    expect(checks.map((l) => l.title)).toContain('Bring passport to second session');
    // The first section should not have this check.
    const firstSection = essentials.sections.find((s) => s.title === 'First half');
    expect(firstSection).toBeDefined();
    const firstChecks = firstSection!.lines.filter((l) => l.type === 'check');
    expect(firstChecks.map((l) => l.title)).not.toContain('Bring passport to second session');
  });

  it('prints a null-dayId check on its date when only one day has that date', () => {
    // Regression guard: the fix must not break the single-day case.
    const singleDay: Day = { id: 'day_single', tripId: TRIP.id, date: '2026-12-30', title: 'Solo day', note: '' };
    const booking = makeItem({
      kind: 'booking',
      title: 'Day tour',
      dayId: singleDay.id,
      startMin: 600,
      booking: makeBooking({ subtype: 'tour', provider: 'Test Tours', reference: 'SOLOTOUR1' }),
    });
    const check: Check = {
      id: 'check_solo',
      tripId: TRIP.id,
      dayId: null,
      itemId: null,
      title: 'Pack sunscreen',
      deadline: '2026-12-30',
      done: false,
      createdBy: 'user_1',
      createdAtISO: '2026-11-01T00:00:00Z',
    };
    const input: BuddyEditionsInput = {
      trip: { ...TRIP, startDate: '2026-12-30', endDate: '2026-12-30' },
      days: [singleDay],
      items: [booking],
      checks: [check],
      emergencyContacts: CONTACTS,
    };
    const essentials = buildPrintEssentials(input);
    const soloSection = essentials.sections.find((s) => s.title === 'Solo day');
    expect(soloSection).toBeDefined();
    const checkLines = soloSection!.lines.filter((l) => l.type === 'check');
    expect(checkLines.map((l) => l.title)).toContain('Pack sunscreen');
  });
});

// ---------------------------------------------------------------------------
// fix/print-orphan-checks-heading: orphan checks that are not genuinely
// before the trip must not print under the "Before the trip" heading.
// Pre-trip orphans keep the heading; all others get "Other open tasks".
// ---------------------------------------------------------------------------

describe('print orphan checks heading (fix/print-orphan-checks-heading)', () => {
  it('heads genuinely pre-trip orphan checks as Before the trip', () => {
    const preCheck: Check = {
      id: 'check_pre_heading',
      tripId: TRIP.id,
      dayId: null,
      itemId: null,
      title: 'Book airport transfer',
      deadline: '2026-12-20',
      done: false,
      createdBy: 'user_1',
      createdAtISO: '2026-11-01T00:00:00Z',
    };
    const input: BuddyEditionsInput = {
      ...INPUT,
      checks: [...INPUT.checks, preCheck],
      emergencyContacts: CONTACTS,
    };
    const essentials = buildPrintEssentials(input);
    const preSection = essentials.sections.find((s) => s.title === 'Before the trip');
    expect(preSection).toBeDefined();
    expect(JSON.stringify(preSection)).toContain('Book airport transfer');
  });

  it('heads a post-trip orphan check as Other open tasks, not Before the trip', () => {
    const postTripCheck: Check = {
      id: 'check_post',
      tripId: TRIP.id,
      dayId: null,
      itemId: null,
      title: 'File travel expense report',
      deadline: '2027-01-15',
      done: false,
      createdBy: 'user_1',
      createdAtISO: '2026-11-01T00:00:00Z',
    };
    const input: BuddyEditionsInput = {
      trip: TRIP,
      days: [DAY],
      items: [FLIGHT, STAY, ANCHOR],
      checks: [postTripCheck],
      emergencyContacts: CONTACTS,
    };
    const essentials = buildPrintEssentials(input);
    const otherSection = essentials.sections.find((s) => s.title === 'Other open tasks');
    expect(otherSection).toBeDefined();
    expect(otherSection!.date).toBe('2027-01-15');
    expect(JSON.stringify(otherSection)).toContain('File travel expense report');
    // Must NOT appear under "Before the trip".
    const preSection = essentials.sections.find((s) => s.title === 'Before the trip');
    expect(preSection).toBeUndefined();
  });

  it('heads an orphan whose dayId points outside the trip as Other open tasks', () => {
    const strayCheck: Check = {
      id: 'check_stray',
      tripId: TRIP.id,
      dayId: 'day_nonexistent',
      itemId: null,
      title: 'Confirm museum tickets',
      deadline: '2026-12-30',
      done: false,
      createdBy: 'user_1',
      createdAtISO: '2026-11-01T00:00:00Z',
    };
    const input: BuddyEditionsInput = {
      trip: TRIP,
      days: [DAY],
      items: [FLIGHT, STAY, ANCHOR],
      checks: [strayCheck],
      emergencyContacts: CONTACTS,
    };
    const essentials = buildPrintEssentials(input);
    const otherSection = essentials.sections.find((s) => s.title === 'Other open tasks');
    expect(otherSection).toBeDefined();
    expect(JSON.stringify(otherSection)).toContain('Confirm museum tickets');
    const preSection = essentials.sections.find((s) => s.title === 'Before the trip');
    expect(preSection).toBeUndefined();
  });

  it('heads a null-dayId orphan whose deadline equals the trip start as Other open tasks', () => {
    const startDateCheck: Check = {
      id: 'check_start',
      tripId: TRIP.id,
      dayId: null,
      itemId: null,
      title: 'Pick up travel pillow',
      // Deadline is the trip start date but no day claims it (the day's
      // date does not match because we use a trip with no day on this
      // date).
      deadline: '2027-06-01',
      done: false,
      createdBy: 'user_1',
      createdAtISO: '2026-11-01T00:00:00Z',
    };
    const tripNoDay: Trip = {
      ...TRIP,
      id: 'trip_noday',
      startDate: '2027-06-01',
      endDate: '2027-06-05',
    };
    const dayLater: Day = {
      id: 'day_later',
      tripId: tripNoDay.id,
      date: '2027-06-02',
      title: 'Day two',
      note: '',
    };
    const item = makeItem({ tripId: tripNoDay.id, dayId: dayLater.id, title: 'Sightseeing' });
    const input: BuddyEditionsInput = {
      trip: tripNoDay,
      days: [dayLater],
      items: [item],
      checks: [{ ...startDateCheck, tripId: tripNoDay.id }],
      emergencyContacts: CONTACTS,
    };
    const essentials = buildPrintEssentials(input);
    const otherSection = essentials.sections.find((s) => s.title === 'Other open tasks');
    expect(otherSection).toBeDefined();
    expect(JSON.stringify(otherSection)).toContain('Pick up travel pillow');
    const preSection = essentials.sections.find((s) => s.title === 'Before the trip');
    expect(preSection).toBeUndefined();
  });

  it('splits a mix of pre-trip and non-pre-trip orphans into two sections', () => {
    const preCheck: Check = {
      id: 'check_mix_pre',
      tripId: TRIP.id,
      dayId: null,
      itemId: null,
      title: 'Get travel insurance',
      deadline: '2026-12-01',
      done: false,
      createdBy: 'user_1',
      createdAtISO: '2026-11-01T00:00:00Z',
    };
    const postCheck: Check = {
      id: 'check_mix_post',
      tripId: TRIP.id,
      dayId: null,
      itemId: null,
      title: 'Send postcards',
      deadline: '2027-02-01',
      done: false,
      createdBy: 'user_1',
      createdAtISO: '2026-11-01T00:00:00Z',
    };
    const input: BuddyEditionsInput = {
      trip: TRIP,
      days: [DAY],
      items: [FLIGHT, STAY, ANCHOR],
      checks: [preCheck, postCheck],
      emergencyContacts: CONTACTS,
    };
    const essentials = buildPrintEssentials(input);
    const preSection = essentials.sections.find((s) => s.title === 'Before the trip');
    const otherSection = essentials.sections.find((s) => s.title === 'Other open tasks');
    expect(preSection).toBeDefined();
    expect(otherSection).toBeDefined();
    expect(JSON.stringify(preSection)).toContain('Get travel insurance');
    expect(JSON.stringify(preSection)).not.toContain('Send postcards');
    expect(JSON.stringify(otherSection)).toContain('Send postcards');
    expect(JSON.stringify(otherSection)).not.toContain('Get travel insurance');
    // Before the trip comes first, then Other open tasks, then day sections.
    const preSectionIndex = essentials.sections.indexOf(preSection!);
    const otherSectionIndex = essentials.sections.indexOf(otherSection!);
    expect(preSectionIndex).toBeLessThan(otherSectionIndex);
  });

  it('produces no orphan sections when all checks are claimed by days', () => {
    // OPEN_CHECK has dayId === DAY.id, so it is claimed by the day section.
    const essentials = buildPrintEssentials(BUDDY_INPUT);
    const preSection = essentials.sections.find((s) => s.title === 'Before the trip');
    const otherSection = essentials.sections.find((s) => s.title === 'Other open tasks');
    expect(preSection).toBeUndefined();
    expect(otherSection).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// The launch capture regression: the fictional sample Lisbon and Porto
// trip (24 items, 6 bookings, every item at the default 'private'
// visibility) exported as an empty family edition ("Nothing to show
// yet.") and an empty safety buddy edition ("No bookings yet."), while
// print essentials on the same page listed the bookings. Both editions
// must render the trip under their content rules.
// ---------------------------------------------------------------------------

describe('sample Lisbon and Porto trip editions', () => {
  const sample = buildSampleLisbonPorto();
  const input: EditionsInput = {
    trip: sample.trip,
    days: sample.days,
    items: sample.items,
    checks: sample.checks,
    branches: sample.branches,
  };

  it('builds a non empty family edition with the days, flights, and stays', () => {
    const edition = buildFamilyEdition(input);
    expect(edition.days).toHaveLength(4);
    const titles = edition.days.flatMap((d) => d.items.map((i) => i.title));
    expect(titles.length).toBeGreaterThan(10);
    expect(titles).toContain('ZZ214 London Heathrow to Lisbon');
    expect(titles).toContain('Sample Guesthouse, Alfama');
    expect(titles).toContain('Train Porto Campanhã to Lisbon Santa Apolónia');
    // The unresolved branch options are still withheld.
    expect(titles).not.toContain('MAAT museum');
    // Content rules unchanged: no references, providers, or costs.
    const json = JSON.stringify(edition);
    expect(json).not.toContain('SAMPLE-LIS-F001');
    expect(json).not.toContain('SAMPLE-LIS-H001');
    expect(json).not.toContain('SAMPLE-LIS-T001');
    expect(json).not.toContain('Sample Stays');
    expect(json).not.toContain('Sample Air');
  });

  it('builds a safety buddy edition listing the flights and stays', () => {
    const edition = buildSafetyBuddyEdition({ ...input, emergencyContacts: CONTACTS });
    const bookings = edition.days.flatMap((d) => d.bookings);
    expect(bookings.length).toBe(6);
    const flight = bookings.find((b) => b.reference === 'SAMPLE-LIS-F001');
    expect(flight?.subtype).toBe('flight');
    expect(flight?.fromCity).toBe('London');
    expect(flight?.toCity).toBe('Lisbon');
    const stay = bookings.find((b) => b.reference === 'SAMPLE-LIS-H001');
    expect(stay?.subtype).toBe('hotel');
    expect(stay?.checkInDate).toBe('2027-05-14');
    expect(stay?.checkOutDate).toBe('2027-05-17');
    // Costs still never reach the buddy.
    expect(JSON.stringify(edition)).not.toContain('390');
  });
});

// ---------------------------------------------------------------------------
// Slice 6 completion addendum, defect 10: the editions cost and balance
// labels checked only for null (or number), so a non finite amount
// rendered raw ("NaN USD") in share and print payloads. The shared
// money label rule is: finite, or the value does not render.
// ---------------------------------------------------------------------------

describe('non finite money labels (slice 6 addendum, defect 10)', () => {
  it('print essentials never render a NaN or Infinity cost', () => {
    const nanCost = makeItem({
      kind: 'booking',
      title: 'Damaged cost booking',
      costAmount: Number.NaN,
      costCurrency: 'USD',
      booking: makeBooking({ subtype: 'tour', provider: 'Test Tours', reference: 'DMGREF1' }),
    });
    const infiniteCost = makeItem({
      kind: 'booking',
      title: 'Infinite cost booking',
      costAmount: Number.POSITIVE_INFINITY,
      costCurrency: 'USD',
      booking: makeBooking({ subtype: 'tour', provider: 'Test Tours', reference: 'DMGREF2' }),
    });
    const essentials = buildPrintEssentials({
      ...BUDDY_INPUT,
      items: [...BUDDY_INPUT.items, nanCost, infiniteCost],
    });
    const json = JSON.stringify(essentials);
    expect(json).toContain('Damaged cost booking');
    expect(json).not.toContain('NaN');
    expect(json).not.toContain('Infinity');
    // The finite flight cost still renders, exactly as before.
    expect(json).toContain('675.8');
  });

  it('a share never renders a NaN balance due', () => {
    const damaged = makeItem({
      kind: 'booking',
      title: 'Damaged balance stay',
      booking: makeBooking({
        subtype: 'hotel',
        provider: 'Test Stays',
        reference: 'DMGREF3',
        balanceDueAmount: Number.NaN,
        balanceDueCurrency: 'USD',
      }),
    });
    const share = buildShareItinerary(
      { ...BUDDY_INPUT, items: [...BUDDY_INPUT.items, damaged] },
      shareSelection(['balancesDue']),
    );
    const json = JSON.stringify(share);
    expect(json).toContain('Damaged balance stay');
    expect(json).not.toContain('NaN');
  });
});

// ---------------------------------------------------------------------------
// fix/edition-cost-needle-dates: a cost whose numeric form matches a date
// or clock label the payload itself generates must not make the edition
// unbuildable. The cost value typed into free text (a title, a note, a
// room type) must still fail the scan.
// ---------------------------------------------------------------------------

describe('cost needle vs payload dates (fix/edition-cost-needle-dates)', () => {
  it('buddy edition builds when a cost of 20.26 matches 2026 dates', () => {
    const item = makeItem({
      kind: 'booking',
      title: 'Museum tour',
      costAmount: 20.26,
      costCurrency: 'EUR',
      booking: makeBooking({ subtype: 'tour', provider: 'Test Tours', reference: 'TOURREF1' }),
    });
    // The trip dates carry "2026", and the cost needle "2026" must not
    // false-positive against them.
    const input: BuddyEditionsInput = {
      ...INPUT,
      items: [...INPUT.items, item],
      emergencyContacts: CONTACTS,
    };
    const edition = buildSafetyBuddyEdition(input);
    expect(edition.days[0].items.map((i) => i.title)).toContain('Museum tour');
  });

  it('buddy edition builds when a cost of 10 produces needle "1000" matching a 10:00 AM label', () => {
    const item = makeItem({
      kind: 'booking',
      title: 'Breakfast buffet',
      startMin: 600, // 10:00 AM
      costAmount: 10,
      costCurrency: 'USD',
      booking: makeBooking({ subtype: 'other', provider: 'Hotel Restaurant', reference: 'BREKREF1' }),
    });
    const input: BuddyEditionsInput = {
      trip: TRIP,
      days: [DAY],
      items: [item],
      checks: [],
      emergencyContacts: CONTACTS,
    };
    const edition = buildSafetyBuddyEdition(input);
    expect(edition.days[0].items.map((i) => i.title)).toContain('Breakfast buffet');
  });

  it('still throws when a cost value is typed into a title', () => {
    const item = makeItem({
      kind: 'booking',
      title: 'Museum tour',
      costAmount: 20.26,
      costCurrency: 'EUR',
      booking: makeBooking({ subtype: 'tour', provider: 'Test Tours', reference: 'TOURREF2' }),
    });
    const carrier = makeItem({ kind: 'anchor', title: 'Paid 20.26 for the tour' });
    const input: BuddyEditionsInput = {
      ...INPUT,
      items: [...INPUT.items, item, carrier],
      emergencyContacts: CONTACTS,
    };
    expect(() => buildSafetyBuddyEdition(input)).toThrow(ShareSafetyError);
  });

  it('still throws when a cost value is typed into a room type', () => {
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
    const input: BuddyEditionsInput = {
      trip: TRIP,
      days: [DAY],
      items: [flight, stay],
      checks: [],
      emergencyContacts: CONTACTS,
    };
    expect(() => buildSafetyBuddyEdition(input)).toThrow(ShareSafetyError);
  });

  it('share builds with costs off when a cost of 20.26 matches 2026 dates', () => {
    const item = makeItem({
      kind: 'booking',
      title: 'Museum tour',
      costAmount: 20.26,
      costCurrency: 'EUR',
      booking: makeBooking({ subtype: 'tour', provider: 'Test Tours', reference: 'TOURREF3' }),
    });
    const input: BuddyEditionsInput = {
      ...INPUT,
      items: [...INPUT.items, item],
      emergencyContacts: CONTACTS,
    };
    // Costs off: the costs-off pass in assertShareSelectionSafe must not
    // false-positive "2026" against the payload's own dates.
    const share = buildShareItinerary(input, shareSelection(['placesAndDates', 'stopTimes']));
    expect(JSON.stringify(share)).toContain('Museum tour');
    expect(JSON.stringify(share)).not.toContain('20.26');
  });

  it('share still throws when a cost value sits in free text with costs off', () => {
    const item = makeItem({
      kind: 'booking',
      title: 'Museum tour',
      costAmount: 20.26,
      costCurrency: 'EUR',
      booking: makeBooking({ subtype: 'tour', provider: 'Test Tours', reference: 'TOURREF4' }),
    });
    const carrier = makeItem({ kind: 'anchor', title: 'Paid 20.26 for the tour' });
    const input: BuddyEditionsInput = {
      ...INPUT,
      items: [...INPUT.items, item, carrier],
      emergencyContacts: CONTACTS,
    };
    expect(() =>
      buildShareItinerary(input, shareSelection(['placesAndDates', 'stopTimes'])),
    ).toThrow(ShareSafetyError);
  });
});

describe('redaction structured fields (fix/edition-redaction-structured-fields)', () => {
  it('a reference equal to a year in a day date does not corrupt the date', () => {
    // A reference of "2026" would previously rewrite "2026-12-29" to
    // "[reference hidden]-12-29". The fix must leave the date intact
    // and fail closed instead.
    const booking = makeItem({
      kind: 'booking',
      title: 'Short ref booking',
      booking: makeBooking({
        subtype: 'hotel',
        provider: 'Test Stays',
        reference: '2026',
        checkInDate: '2026-12-29',
        checkOutDate: '2027-01-02',
      }),
    });
    const input: BuddyEditionsInput = {
      trip: TRIP,
      days: [DAY],
      items: [booking],
      checks: [],
      emergencyContacts: CONTACTS,
      stripBookingReferences: true,
    };
    // The reference "2026" appears inside the structured date field
    // "2026-12-29", so the build must fail closed.
    expect(() => buildSafetyBuddyEdition(input)).toThrow(ShareSafetyError);
  });

  it('a reference equal to a subtype word does not corrupt the subtype discriminator', () => {
    // A reference of "flight" would previously rewrite the subtype
    // discriminator itself.
    const booking = makeItem({
      kind: 'booking',
      title: 'Weird ref booking',
      booking: makeBooking({
        subtype: 'flight',
        provider: 'Test Air',
        reference: 'flight',
        carrier: 'SA',
        flightNumber: '100',
        fromCode: 'PTY',
        toCode: 'LIM',
      }),
    });
    const input: BuddyEditionsInput = {
      trip: TRIP,
      days: [DAY],
      items: [booking],
      checks: [],
      emergencyContacts: CONTACTS,
      stripBookingReferences: true,
    };
    // The reference "flight" appears inside the structured subtype field,
    // so the build must fail closed.
    expect(() => buildSafetyBuddyEdition(input)).toThrow(ShareSafetyError);
  });

  it('a reference equal to an airport code does not corrupt the fromCode', () => {
    const booking = makeItem({
      kind: 'booking',
      title: 'Airport code ref',
      booking: makeBooking({
        subtype: 'flight',
        provider: 'Test Air',
        reference: 'PTY',
        carrier: 'SA',
        flightNumber: '200',
        fromCode: 'PTY',
        toCode: 'LIM',
      }),
    });
    const input: BuddyEditionsInput = {
      trip: TRIP,
      days: [DAY],
      items: [booking],
      checks: [],
      emergencyContacts: CONTACTS,
      stripBookingReferences: true,
    };
    // The reference "PTY" appears inside the structured fromCode field.
    expect(() => buildSafetyBuddyEdition(input)).toThrow(ShareSafetyError);
  });

  it('a reference matching a UTC departure instant does not corrupt it', () => {
    const booking = makeItem({
      kind: 'booking',
      title: 'UTC ref flight',
      booking: makeBooking({
        subtype: 'flight',
        provider: 'Test Air',
        reference: '2026-12-29T08:30:00Z',
        carrier: 'SA',
        flightNumber: '300',
        fromCode: 'LAX',
        toCode: 'NRT',
        departureUtc: '2026-12-29T08:30:00Z',
      }),
    });
    const input: BuddyEditionsInput = {
      trip: TRIP,
      days: [DAY],
      items: [booking],
      checks: [],
      emergencyContacts: CONTACTS,
      stripBookingReferences: true,
    };
    expect(() => buildSafetyBuddyEdition(input)).toThrow(ShareSafetyError);
  });

  it('a reference matching a cutoff atISO does not corrupt it', () => {
    const booking = makeItem({
      kind: 'booking',
      title: 'Cutoff date ref',
      booking: makeBooking({
        subtype: 'hotel',
        provider: 'Test Stays',
        reference: '2026-12-20',
        cutoffs: [{ label: 'Free cancel', atISO: '2026-12-20' }],
      }),
    });
    const input: BuddyEditionsInput = {
      trip: TRIP,
      days: [DAY],
      items: [booking],
      checks: [],
      emergencyContacts: CONTACTS,
      stripBookingReferences: true,
    };
    expect(() => buildSafetyBuddyEdition(input)).toThrow(ShareSafetyError);
  });

  it('normal references that do not collide with structured fields still redact cleanly', () => {
    // The normal case: references like TESTREF123 and STAYREF456 do not
    // appear in any structured field, so the build succeeds and the
    // dates, subtypes, and codes are intact.
    const stripped = buildSafetyBuddyEdition({
      ...BUDDY_INPUT,
      stripBookingReferences: true,
    });
    const json = JSON.stringify(stripped);
    expect(json).not.toContain('TESTREF123');
    expect(json).not.toContain('STAYREF456');
    // Day dates are intact.
    expect(stripped.days[0].date).toBe('2026-12-29');
    // Subtypes are intact.
    const flightBooking = stripped.days[0].bookings.find((b) => b.title === 'Flight to Lima');
    expect(flightBooking?.subtype).toBe('flight');
    // Airport codes are intact.
    expect(flightBooking?.fromCode).toBe('PTY');
    expect(flightBooking?.toCode).toBe('LIM');
    // UTC instants are intact.
    expect(flightBooking?.departureUtc).toBe('2026-12-29T08:30:00Z');
    expect(flightBooking?.arrivalUtc).toBe('2026-12-29T11:45:00Z');
    // Check-in/out dates are intact.
    const stayBooking = stripped.days[0].bookings.find((b) => b.title === 'Llama House hostel');
    expect(stayBooking?.checkInDate).toBe('2026-12-29');
    expect(stayBooking?.checkOutDate).toBe('2027-01-02');
    // Snapshot dates agree with the day dates.
    expect(stripped.snapshot.tripStartDate).toBe(stripped.days[0].date);
  });

  it('the share builder also protects structured fields from redaction', () => {
    // A reference that collides with a structured field on the share
    // path must also fail closed.
    const booking = makeItem({
      kind: 'booking',
      title: 'Date ref share test',
      booking: makeBooking({
        subtype: 'hotel',
        provider: 'Test Stays',
        reference: '2026',
        checkInDate: '2026-12-29',
        checkOutDate: '2027-01-02',
      }),
    });
    const input: BuddyEditionsInput = {
      trip: TRIP,
      days: [DAY],
      items: [booking],
      checks: [],
      emergencyContacts: CONTACTS,
      stripBookingReferences: true,
    };
    expect(() =>
    buildShareItinerary(input, shareSelection(['placesAndDates', 'lodgingNames'])),
    ).toThrow(ShareSafetyError);
  });

  it('the snapshot dates and the returned days agree after stripping', () => {
    // This was the core symptom of the original bug: the buddy builder
    // derived its snapshot dates from the pre-redaction day records, but
    // redaction corrupted the day dates in the returned payload, so the
    // snapshot label said one date and the days said another.
    const stripped = buildSafetyBuddyEdition({
      ...BUDDY_INPUT,
      stripBookingReferences: true,
    });
    expect(stripped.snapshot.tripStartDate).toBe(stripped.days[0].date);
    expect(stripped.snapshot.tripEndDate).toBe(stripped.days[stripped.days.length - 1].date);
  });
});

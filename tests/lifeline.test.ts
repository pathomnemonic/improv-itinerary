import { describe, expect, it } from 'vitest';
import {
  buildFamilyEdition,
  buildPrintEssentials,
  buildSafetyBuddyEdition,
  buildShareItinerary,
  sharePresetSelection,
  type BuddyEditionsInput,
  type EditionsInput,
} from '../src/core/editions';
import {
  buildLifeline,
  lifelineFilename,
  LIFELINE_HEIGHT,
  LIFELINE_TEXT_BUDGETS,
  LIFELINE_WIDTH,
} from '../src/core/lifeline';
import { buildPlanB, PLAN_B_NO_ALTERNATIVE_LINE } from '../src/core/plan-b';
import type { BookingDetails, Check, Day, Item, Trip } from '../src/core/types';

// All fixtures are fictional.

let seq = 0;

function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Item ' + seq,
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
    createdBy: 'wren',
    visibility: 'private',
    createdAtISO: '2027-03-01T00:00:00Z',
    ...overrides,
  };
}

function booking(overrides: Partial<BookingDetails> = {}): BookingDetails {
  return {
    subtype: 'other',
    provider: 'Test Provider',
    reference: 'TESTBK',
    address: '',
    cutoffs: [],
    ...overrides,
  };
}

function makeDay(overrides: Partial<Day> = {}): Day {
  return {
    id: 'day_1',
    tripId: 'trip_1',
    date: '2027-05-14',
    title: '',
    note: '',
    ...overrides,
  };
}

const LISBON_TRIP: Trip = {
  id: 'trip_1',
  title: 'Iberia in spring',
  startDate: '2027-05-14',
  endDate: '2027-05-15',
  destinations: ['Lisbon'],
  createdBy: 'wren',
  createdAtISO: '2027-03-01T00:00:00Z',
};

// Two days in Lisbon. The stay checks in on day 1 and covers both
// nights (check out on the 16th). Day 2's own items name no city the
// essentials content knows, so its country resolves through the stay.
function lisbonFixture(): { days: Day[]; items: Item[]; stay: Item } {
  const days = [
    makeDay({ id: 'day_1', date: '2027-05-14', title: 'Arrival' }),
    makeDay({ id: 'day_2', date: '2027-05-15', title: 'Old town' }),
  ];
  const stay = makeItem({
    dayId: 'day_1',
    kind: 'booking',
    title: 'Casa Exemplo Suites',
    startMin: 1200,
    booking: booking({
      subtype: 'hotel',
      provider: 'Test Stays',
      reference: 'STAY-LIS-1',
      address: 'Rua das Flores 12, Lisbon',
      checkInDate: '2027-05-14',
      checkOutDate: '2027-05-16',
      nights: 2,
    }),
  });
  const items = [
    // Deliberately out of time order on day 1.
    makeItem({ dayId: 'day_1', kind: 'anchor', title: 'Castle viewpoint', startMin: 900, endMin: 1020 }),
    makeItem({
      dayId: 'day_1',
      kind: 'booking',
      title: 'Flight to Lisbon',
      startMin: 570,
      endMin: 690,
      booking: booking({ subtype: 'flight', fromCity: 'Madrid', toCity: 'Lisbon', reference: 'FLT-LIS-1' }),
    }),
    stay,
    makeItem({ dayId: 'day_1', kind: 'bench', title: 'Bench idea not on the lifeline', startMin: 800 }),
    makeItem({ dayId: 'day_1', kind: 'anchor', title: 'Dropped plan', startMin: 700, status: 'dropped' }),
    makeItem({ dayId: 'day_2', kind: 'anchor', title: 'Tram ride', startMin: 600, endMin: 660 }),
    makeItem({ dayId: 'day_2', kind: 'anchor', title: 'Anytime market', startMin: null }),
  ];
  return { days, items, stay };
}

describe('buildLifeline: a full day', () => {
  it('carries the date, the anchors and bookings in time order, the stay, and the emergency number', () => {
    const { days, items } = lisbonFixture();
    const lifeline = buildLifeline({ trip: LISBON_TRIP, day: days[0], days, items });
    expect(lifeline.date).toBe('2027-05-14');
    expect(lifeline.svg).toContain('May 14, 2027');
    // Time order, bench and dropped items excluded.
    expect(lifeline.entries.map((e) => e.title)).toEqual([
      'Flight to Lisbon',
      'Castle viewpoint',
      'Casa Exemplo Suites',
    ]);
    expect(lifeline.entries[0].startLabel).toBe('9:30 AM');
    expect(lifeline.entries[0].endLabel).toBe('11:30 AM');
    expect(lifeline.svg).toContain('Flight to Lisbon');
    expect(lifeline.svg).toContain('9:30 AM to 11:30 AM');
    // The night's lodging, name and stored address.
    expect(lifeline.stay).toEqual({ name: 'Casa Exemplo Suites', address: 'Rua das Flores 12, Lisbon' });
    expect(lifeline.svg).toContain('Casa Exemplo Suites');
    expect(lifeline.svg).toContain('Rua das Flores 12, Lisbon');
    // Portugal's emergency number, with the country named.
    expect(lifeline.emergency?.country).toBe('Portugal');
    expect(lifeline.emergency?.numbers).toContainEqual({ label: 'All emergencies', number: '112' });
    expect(lifeline.svg).toContain('Emergency in Portugal');
    expect(lifeline.svg).toContain('All emergencies: 112');
    // Sized for a phone lock screen.
    expect(lifeline.width).toBe(LIFELINE_WIDTH);
    expect(lifeline.height).toBe(LIFELINE_HEIGHT);
    expect(lifeline.svg).toContain('viewBox="0 0 390 844"');
    expect(lifelineFilename(days[0])).toBe('lifeline-2027-05-14.svg');
    // Nothing the lifeline does not promise: no booking reference, no
    // cost, and no buddy phone (no emergency contacts store exists).
    expect(lifeline.svg).not.toContain('STAY-LIS-1');
    expect(lifeline.svg).not.toContain('FLT-LIS-1');
    expect(lifeline.svg.toLowerCase()).not.toContain('buddy');
  });

  it('resolves the second night to the same stay, the way stay-days covers it', () => {
    const { days, items } = lisbonFixture();
    const lifeline = buildLifeline({ trip: LISBON_TRIP, day: days[1], days, items });
    expect(lifeline.entries.map((e) => e.title)).toEqual(['Tram ride', 'Anytime market']);
    expect(lifeline.entries[1].startLabel).toBe('No set time');
    expect(lifeline.stay?.name).toBe('Casa Exemplo Suites');
    expect(lifeline.stay?.address).toBe('Rua das Flores 12, Lisbon');
    // Day 2 names no resolvable city itself; the country comes
    // through the stay (and the trip), not from invention.
    expect(lifeline.emergency?.country).toBe('Portugal');
  });
});

describe('buildLifeline: omissions', () => {
  it('omits the stay and the emergency block for a day with neither', () => {
    const trip: Trip = {
      ...LISBON_TRIP,
      destinations: ['Atlantis City'],
      startDate: '2027-06-01',
      endDate: '2027-06-01',
    };
    const day = makeDay({ id: 'day_1', date: '2027-06-01', title: 'Atlantis City' });
    const items = [
      makeItem({ dayId: 'day_1', kind: 'anchor', title: 'Harbor walk', startMin: 540 }),
    ];
    const lifeline = buildLifeline({ trip, day, days: [day], items });
    expect(lifeline.stay).toBeNull();
    expect(lifeline.emergency).toBeNull();
    expect(lifeline.svg).not.toContain('Tonight');
    expect(lifeline.svg).not.toContain('Emergency in');
    expect(lifeline.svg).toContain('Harbor walk');
    expect(lifeline.svg).toContain('Jun 1, 2027');
  });

  it('omits only the address when the covering stay stores none', () => {
    const { days, items, stay } = lisbonFixture();
    const noAddress: Item = {
      ...stay,
      booking: { ...(stay.booking as BookingDetails), address: '' },
    };
    const lifeline = buildLifeline({
      trip: LISBON_TRIP,
      day: days[0],
      days,
      items: items.map((i) => (i.id === stay.id ? noAddress : i)),
    });
    expect(lifeline.stay).toEqual({ name: 'Casa Exemplo Suites', address: null });
    expect(lifeline.svg).toContain('Casa Exemplo Suites');
  });
});

describe('buildLifeline: determinism and exact text', () => {
  it('is byte identical for identical input', () => {
    const { days, items } = lisbonFixture();
    const a = buildLifeline({ trip: LISBON_TRIP, day: days[0], days, items });
    const b = buildLifeline({ trip: LISBON_TRIP, day: days[0], days, items });
    expect(a.svg).toBe(b.svg);
    expect(a).toEqual(b);
  });

  it('is byte identical when the same items arrive in a different order, even with two stays covering the night', () => {
    // Cross review probe: stayPresenceForDay returns presences in
    // the caller's array order and the lifeline took the first, so
    // shuffling the input swapped which overlapping stay (and which
    // address) the wallpaper named. The pick must follow the stays'
    // own order (sortOrder, then id), not the array order.
    const day = makeDay({ id: 'day_1', date: '2027-05-14' });
    const stayA = makeItem({
      id: 'stay_a', dayId: 'day_1', kind: 'booking', title: 'Hotel Alpha', startMin: 1200, sortOrder: 1,
      booking: booking({ subtype: 'hotel', address: 'Rua 1, Lisbon', checkInDate: '2027-05-14', checkOutDate: '2027-05-15', nights: 1 }),
    });
    const stayB = makeItem({
      id: 'stay_b', dayId: 'day_1', kind: 'booking', title: 'Kyoto Inn', startMin: 1200, sortOrder: 2,
      booking: booking({ subtype: 'hotel', address: 'Sakura 5, Kyoto', checkInDate: '2027-05-14', checkOutDate: '2027-05-15', nights: 1 }),
    });
    const forward = buildLifeline({ trip: LISBON_TRIP, day, days: [day], items: [stayA, stayB] });
    const shuffled = buildLifeline({ trip: LISBON_TRIP, day, days: [day], items: [stayB, stayA] });
    expect(forward.stay?.name).toBe('Hotel Alpha');
    expect(shuffled.svg).toBe(forward.svg);
    expect(shuffled).toEqual(forward);
  });

  it('strips XML invalid control characters instead of emitting an unparseable document', () => {
    const day = makeDay({ id: 'day_1', date: '2027-05-14' });
    const anchor = makeItem({ dayId: 'day_1', title: 'Bad\x0b\x00Title', startMin: 60 });
    const lifeline = buildLifeline({ trip: LISBON_TRIP, day, days: [day], items: [anchor] });
    expect(/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(lifeline.svg)).toBe(false);
    expect(lifeline.svg).toContain('BadTitle');
  });

  it('carries a local script address exactly as stored', () => {
    const address = '京都市下京区東塩小路町 123, Kyoto';
    const trip: Trip = { ...LISBON_TRIP, destinations: ['Kyoto'] };
    const day = makeDay({ id: 'day_1', date: '2027-05-14', title: 'Kyoto' });
    const stay = makeItem({
      dayId: 'day_1',
      kind: 'booking',
      title: 'Kyoto Test Inn',
      startMin: 900,
      booking: booking({
        subtype: 'hotel',
        address,
        checkInDate: '2027-05-14',
        checkOutDate: '2027-05-15',
        nights: 1,
      }),
    });
    const lifeline = buildLifeline({ trip, day, days: [day], items: [stay] });
    expect(lifeline.stay?.address).toBe(address);
    expect(lifeline.svg).toContain(address);
    expect(lifeline.emergency?.country).toBe('Japan');
    expect(lifeline.emergency?.numbers).toContainEqual({ label: 'Police', number: '110' });
  });
});

// ---------------------------------------------------------------------------
// Print essentials Plan B lines.
// ---------------------------------------------------------------------------

const PRINT_TRIP: Trip = {
  id: 'trip_1',
  title: 'Iberia in spring',
  startDate: '2027-05-14',
  endDate: '2027-05-14',
  destinations: ['Lisbon'],
  createdBy: 'wren',
  createdAtISO: '2027-03-01T00:00:00Z',
};

function printFixture(): { input: BuddyEditionsInput; bookingItem: Item; bench: Item } {
  const day = makeDay({ id: 'day_1', date: '2027-05-14', title: 'Arrival' });
  const bookingItem = makeItem({
    dayId: 'day_1',
    kind: 'booking',
    title: 'Harbor tour',
    startMin: 540,
    endMin: 660,
    booking: booking({
      subtype: 'tour',
      provider: 'Test Tours',
      reference: 'TOUR-LIS-1',
      cutoffs: [{ label: 'Free cancellation until', atISO: '2027-05-10' }],
    }),
  });
  const bench = makeItem({
    dayId: 'day_1',
    kind: 'bench',
    title: 'Harbor walk instead',
    startMin: 570,
    status: 'planned',
  });
  const bare = makeItem({
    dayId: 'day_1',
    kind: 'booking',
    title: 'Bare booking',
    startMin: 1200,
    booking: booking({ subtype: 'other', provider: '', reference: '' }),
  });
  const input: BuddyEditionsInput = {
    trip: PRINT_TRIP,
    days: [day],
    items: [bookingItem, bench, bare],
    checks: [],
    emergencyContacts: [],
  };
  return { input, bookingItem, bench };
}

describe('buildPrintEssentials Plan B lines', () => {
  it('carries the Plan B lines under the booking that has them', () => {
    const { input, bookingItem } = printFixture();
    const print = buildPrintEssentials(input);
    const line = print.sections
      .flatMap((sec) => sec.lines)
      .find((l) => l.type === 'booking' && l.title === 'Harbor tour');
    expect(line?.type).toBe('booking');
    if (line?.type !== 'booking') return;
    const expected = buildPlanB({
      booking: bookingItem,
      days: input.days,
      items: input.items,
      checks: input.checks,
    });
    expect(expected).not.toBeNull();
    // The same lines the expansion shows (this booking has no money
    // line, so nothing is withheld here).
    expect(line.planB).toEqual(expected?.lines);
    expect(line.planB.join('\n')).toContain('Instead: Harbor walk instead');
    expect(line.planB.join('\n')).toContain('Booked with Test Tours, reference TOUR-LIS-1.');
  });

  it('invents no fallback for a booking with no Plan B data', () => {
    const { input } = printFixture();
    const print = buildPrintEssentials(input);
    const line = print.sections
      .flatMap((sec) => sec.lines)
      .find((l) => l.type === 'booking' && l.title === 'Bare booking');
    expect(line?.type).toBe('booking');
    if (line?.type !== 'booking') return;
    // Exactly the honest lines plan-b itself produces: the intro and
    // the plain no alternative line. No invented alternative, no
    // provider line for a booking that names none.
    expect(line.planB).toEqual(['If this booking falls through:', PLAN_B_NO_ALTERNATIVE_LINE]);
    expect(line.planB.join('\n')).not.toContain('Instead:');
  });

  it('never carries the cancellation policy snippet, even through Plan B', () => {
    const day = makeDay({ id: 'day_1', date: '2027-05-14', title: 'Arrival' });
    const item = makeItem({
      dayId: 'day_1',
      kind: 'booking',
      title: 'Policy stay',
      startMin: 900,
      booking: booking({
        subtype: 'hotel',
        provider: 'Test Stays',
        reference: 'POL-LIS-1',
        cancellationDeadlineISO: '2027-05-09T23:59',
        cancellationPolicy: 'Free cancellation until May 9 fictional snippet',
      }),
    });
    const input: BuddyEditionsInput = {
      trip: PRINT_TRIP,
      days: [day],
      items: [item],
      checks: [],
      emergencyContacts: [],
    };
    const json = JSON.stringify(buildPrintEssentials(input));
    expect(json).not.toContain('fictional snippet');
    expect(json).not.toContain('cancellationPolicy');
    expect(json).not.toContain('Cancellation deadline');
  });
});

// ---------------------------------------------------------------------------
// Leak check: the lifeline and the print Plan B lines introduce
// nothing into the family, buddy, or share payloads.
// ---------------------------------------------------------------------------

describe('lifeline and print Plan B leak check', () => {
  it('leaves the family, buddy, and share payloads exactly as they were', () => {
    const { days, items } = lisbonFixture();
    const { input: printInput } = printFixture();
    const editionsInput: EditionsInput = {
      trip: LISBON_TRIP,
      days,
      items,
      checks: [] as Check[],
    };
    const buddyInput: BuddyEditionsInput = { ...editionsInput, emergencyContacts: [] };
    const payloadsBefore = [
      JSON.stringify(buildFamilyEdition(editionsInput)),
      JSON.stringify(buildSafetyBuddyEdition(buddyInput)),
      JSON.stringify(buildShareItinerary(buddyInput, sharePresetSelection('family'))),
      JSON.stringify(buildShareItinerary(buddyInput, sharePresetSelection('buddy'))),
      JSON.stringify(buildShareItinerary(buddyInput, sharePresetSelection('everything'))),
    ];
    // Build the lifeline and the print edition (with its Plan B lines).
    const lifeline = buildLifeline({ trip: LISBON_TRIP, day: days[0], days, items });
    const print = buildPrintEssentials(printInput);
    expect(lifeline.svg.length).toBeGreaterThan(0);
    expect(JSON.stringify(print)).toContain('Instead: Harbor walk instead');
    const payloadsAfter = [
      JSON.stringify(buildFamilyEdition(editionsInput)),
      JSON.stringify(buildSafetyBuddyEdition(buddyInput)),
      JSON.stringify(buildShareItinerary(buddyInput, sharePresetSelection('family'))),
      JSON.stringify(buildShareItinerary(buddyInput, sharePresetSelection('buddy'))),
      JSON.stringify(buildShareItinerary(buddyInput, sharePresetSelection('everything'))),
    ];
    expect(payloadsAfter).toEqual(payloadsBefore);
    // And no Plan B phrasing rides any of those payloads.
    for (const json of payloadsAfter) {
      expect(json).not.toContain('Instead:');
      expect(json).not.toContain('falls through');
      expect(json).not.toContain('LIFELINE');
    }
  });
});

// ---------------------------------------------------------------------------
// Cross review fixes 2 and 3: horizontal and vertical overflow in
// renderSvg. No emitted text line may exceed its per size character
// budget, and the entry list is capped to the rows that fit above
// the footer zone.
// ---------------------------------------------------------------------------

interface SvgText {
  x: number;
  y: number;
  size: number;
  fill: string;
  value: string;
}

function unescapeXml(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function svgTexts(svg: string): SvgText[] {
  const out: SvgText[] = [];
  const re = /<text x="(\d+)" y="(\d+)" font-family="[^"]*" font-size="(\d+)"(?: font-weight="[^"]*")? fill="([^"]*)">([^<]*)<\/text>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(svg)) !== null) {
    out.push({
      x: Number(m[1]),
      y: Number(m[2]),
      size: Number(m[3]),
      fill: m[4],
      value: unescapeXml(m[5]),
    });
  }
  return out;
}


function addressLinesOf(svg: string): SvgText[] {
  // The footer is emitted bottom up, so sort by y for reading order.
  return svgTexts(svg)
    .filter((t) => t.size === 13 && t.fill === '#e8e2d9')
    .sort((a, b) => a.y - b.y);
}

function stayWithAddress(address: string, name = 'Casa Exemplo Suites'): Item {
  return makeItem({
    dayId: 'day_1',
    kind: 'booking',
    title: name,
    startMin: 1200,
    booking: booking({
      subtype: 'hotel',
      provider: 'Test Stays',
      reference: 'STAY-LIS-1',
      address,
      checkInDate: '2027-05-14',
      checkOutDate: '2027-05-16',
      nights: 2,
    }),
  });
}

describe('buildLifeline: horizontal fitting (fix 2)', () => {
  it('keeps every emitted line within its per size budget for a 277 character address, a long stay name, and a long entry title', () => {
    const address277 = 'Rua das Flores 12, Bairro Alto, Lisbon 4050-262, Portugal, Europe, '
      .repeat(10)
      .slice(0, 277);
    expect([...address277].length).toBe(277);
    const day = makeDay({
      id: 'day_1',
      date: '2027-05-14',
      title: 'A very long day title that keeps going well past the canvas edge',
    });
    const stay = stayWithAddress(
      address277,
      'Casa Exemplo Suites Grand Deluxe Riverside Residence and Spa Lisboa',
    );
    const anchor = makeItem({
      dayId: 'day_1',
      kind: 'anchor',
      title: 'An extremely long entry title describing the morning visit to the castle viewpoint',
      startMin: 540,
    });
    const lifeline = buildLifeline({ trip: LISBON_TRIP, day, days: [day], items: [stay, anchor] });
    const texts = svgTexts(lifeline.svg);
    expect(texts.length).toBeGreaterThan(0);
    for (const t of texts) {
      const budget = LIFELINE_TEXT_BUDGETS[t.size];
      expect(budget, 'budget for size ' + t.size).toBeDefined();
      expect([...t.value].length, 'line at size ' + t.size + ': ' + t.value).toBeLessThanOrEqual(budget);
    }
    // The address is capped at 2 lines and its last line carries the
    // ellipsis backstop.
    const addressLines = addressLinesOf(lifeline.svg);
    expect(addressLines.length).toBe(2);
    expect(addressLines[1].value.endsWith('…')).toBe(true);
    // Titles truncate rather than wrap: exactly one line each, ending
    // with the ellipsis.
    const truncated = texts.filter((t) => t.value.endsWith('…'));
    expect(truncated.length).toBeGreaterThanOrEqual(3);
  });

  it('wraps an address that fits in 2 lines at spaces and loses nothing', () => {
    const address = 'Rua das Flores 12, Bairro Alto District, Lisbon, Portugal';
    const day = makeDay({ id: 'day_1', date: '2027-05-14' });
    const lifeline = buildLifeline({
      trip: LISBON_TRIP,
      day,
      days: [day],
      items: [stayWithAddress(address)],
    });
    const addressLines = addressLinesOf(lifeline.svg);
    expect(addressLines.length).toBe(2);
    expect(addressLines.map((t) => t.value).join(' ')).toBe(address);
    for (const line of addressLines) {
      expect([...line.value].length).toBeLessThanOrEqual(LIFELINE_TEXT_BUDGETS[13]);
      expect(line.value.endsWith('…')).toBe(false);
    }
  });

  it('truncates a 3 line address with the ellipsis as the only mark', () => {
    const address = 'Rua das Flores 12, Bairro Alto, Lisbon, Portugal, '.repeat(3).trim();
    const day = makeDay({ id: 'day_1', date: '2027-05-14' });
    const lifeline = buildLifeline({
      trip: LISBON_TRIP,
      day,
      days: [day],
      items: [stayWithAddress(address)],
    });
    const addressLines = addressLinesOf(lifeline.svg);
    expect(addressLines.length).toBe(2);
    expect(addressLines[1].value.endsWith('…')).toBe(true);
    expect([...addressLines[1].value].length).toBeLessThanOrEqual(LIFELINE_TEXT_BUDGETS[13]);
    expect(addressLines.map((t) => t.value).join(' ')).not.toBe(address);
    expect(lifeline.svg.toLowerCase()).not.toContain('truncated');
    expect(lifeline.svg).not.toContain('more at');
  });

  it('truncates a single unbroken token longer than the budget with the ellipsis', () => {
    const day = makeDay({ id: 'day_1', date: '2027-05-14' });
    const anchor = makeItem({
      dayId: 'day_1',
      kind: 'anchor',
      title: 'X'.repeat(80),
      startMin: 540,
    });
    const lifeline = buildLifeline({ trip: LISBON_TRIP, day, days: [day], items: [anchor] });
    const titleLine = svgTexts(lifeline.svg).find((t) => t.size === 15);
    expect(titleLine).toBeDefined();
    expect([...(titleLine?.value ?? '')].length).toBe(LIFELINE_TEXT_BUDGETS[15]);
    expect(titleLine?.value.endsWith('…')).toBe(true);
  });
});

describe('buildLifeline: vertical cap (fix 3)', () => {
  // The stay checks in the day before, so the target day's entries
  // are exactly the anchors built here; the stay and the Portugal
  // emergency block still render in the footer (Tonight at y=704
  // with a one line address and one emergency number, so 10 rows
  // fit above the footer zone).
  function crowdedFixture(count: number, anytimeCount = 0): { days: Day[]; items: Item[]; day: Day } {
    const days = [
      makeDay({ id: 'day_0', date: '2027-05-13', title: 'Travel' }),
      makeDay({ id: 'day_1', date: '2027-05-14', title: 'Crowded' }),
      makeDay({ id: 'day_2', date: '2027-05-15', title: 'Next' }),
    ];
    const stay = makeItem({
      dayId: 'day_0',
      kind: 'booking',
      title: 'Casa Exemplo Suites',
      startMin: 1200,
      booking: booking({
        subtype: 'hotel',
        provider: 'Test Stays',
        reference: 'STAY-LIS-1',
        address: 'Rua das Flores 12, Lisbon',
        checkInDate: '2027-05-13',
        checkOutDate: '2027-05-16',
        nights: 3,
      }),
    });
    const items: Item[] = [stay];
    for (let i = 0; i < count; i++) {
      items.push(
        makeItem({
          dayId: 'day_1',
          kind: 'anchor',
          title: 'Stop ' + String(i + 1).padStart(2, '0'),
          startMin: 360 + i * 30,
        }),
      );
    }
    for (let i = 0; i < anytimeCount; i++) {
      items.push(
        makeItem({
          dayId: 'day_1',
          kind: 'anchor',
          title: 'Anytime stop ' + (i + 1),
          startMin: null,
        }),
      );
    }
    return { days, items, day: days[1] };
  }

  it('caps a 14 entry day with the true omitted count and keeps entry text above the footer zone', () => {
    const { days, items, day } = crowdedFixture(14);
    const lifeline = buildLifeline({ trip: LISBON_TRIP, day, days, items });
    expect(lifeline.entries.length).toBe(14);
    // 10 rows fit: 9 entries plus the cap line, so 5 are omitted.
    expect(lifeline.svg).toContain('+ 5 more stops');
    expect(lifeline.svg).toContain('Stop 09');
    expect(lifeline.svg).not.toContain('Stop 10');
    expect(lifeline.svg).not.toContain('Stop 14');
    const texts = svgTexts(lifeline.svg);
    const tonight = texts.find((t) => t.value === 'Tonight');
    expect(tonight).toBeDefined();
    const footerTop = tonight?.y ?? 0;
    const entryTexts = texts.filter(
      (t) => t.value.startsWith('Stop ') || t.value.startsWith('+ '),
    );
    expect(entryTexts.length).toBeGreaterThan(0);
    for (const t of entryTexts) {
      expect(t.y, t.value).toBeLessThan(footerTop);
    }
    // The cap line itself also sits above the footer zone.
    const cap = texts.find((t) => t.value === '+ 5 more stops');
    expect(cap).toBeDefined();
    expect(cap?.y).toBeLessThan(footerTop);
    // The Tonight and Emergency blocks still render.
    expect(lifeline.svg).toContain('Tonight');
    expect(lifeline.svg).toContain('Casa Exemplo Suites');
    expect(lifeline.svg).toContain('Emergency in Portugal');
  });

  it('renders no cap line for a day at exactly the cap', () => {
    const { days, items, day } = crowdedFixture(10);
    const lifeline = buildLifeline({ trip: LISBON_TRIP, day, days, items });
    expect(lifeline.entries.length).toBe(10);
    expect(lifeline.svg).toContain('Stop 10');
    expect(lifeline.svg).not.toContain('more stops');
  });

  it('counts untimed rows toward the cap under the same rule', () => {
    const { days, items, day } = crowdedFixture(12, 2);
    const lifeline = buildLifeline({ trip: LISBON_TRIP, day, days, items });
    expect(lifeline.entries.length).toBe(14);
    expect(lifeline.svg).toContain('+ 5 more stops');
    // Untimed rows sort last, so they are among the omitted.
    expect(lifeline.svg).not.toContain('Anytime stop 1');
  });
});

describe('buildLifeline: carry forward through an earlier day stay', () => {
  it('carries the place forward when an earlier day only has a stay booking', () => {
    // The stay checks in on day 1 and checks out on day 3, so day 3
    // has no stay of its own. The stay's address tail names no place
    // the essentials content knows (a postcode alone), so day 1's own
    // city derivation resolves nothing; the only place evidence on
    // the earlier days is the stay booking's toCity. Day 3's own
    // items name nothing either, and the trip destination resolves
    // nothing, so day 3's emergency block can only arrive by the
    // carry forward reading the earlier days' stay chain.
    const trip: Trip = {
      id: 'trip_1',
      title: 'Carry forward trip',
      startDate: '2027-05-14',
      endDate: '2027-05-16',
      destinations: ['Unlisted Meadows'],
      createdBy: 'wren',
      createdAtISO: '2027-03-01T00:00:00Z',
    };
    const days = [
      makeDay({ id: 'day_1', date: '2027-05-14', title: 'Arrival' }),
      makeDay({ id: 'day_2', date: '2027-05-15', title: '' }),
      makeDay({ id: 'day_3', date: '2027-05-16', title: 'Slow morning' }),
    ];
    const stay = makeItem({
      dayId: 'day_1',
      kind: 'booking',
      title: 'Hotel Exemplo',
      startMin: 1200,
      booking: booking({
        subtype: 'hotel',
        provider: 'Test Stays',
        reference: 'STAY-CF-1',
        address: 'Avenida Paulista 1000, 1100-053',
        toCity: 'Lisbon',
        checkInDate: '2027-05-14',
        checkOutDate: '2027-05-16',
        nights: 2,
      }),
    });
    const items = [
      stay,
      makeItem({ dayId: 'day_3', kind: 'anchor', title: 'Wander', startMin: 600, endMin: 660 }),
    ];
    const lifeline = buildLifeline({ trip, day: days[2], days, items });
    expect(lifeline.stay).toBeNull();
    expect(lifeline.emergency?.country).toBe('Portugal');
    expect(lifeline.svg).toContain('Emergency in Portugal');
  });
});

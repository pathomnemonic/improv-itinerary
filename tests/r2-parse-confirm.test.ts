import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseTier1, parseTier1Extended } from '../src/parse/tier1';
import type { ParsedEvent, ParsedFlight, ParsedStay } from '../src/parse/tier1';
import { reviewFlagsFor, sourceExcerptFor } from '../src/parse/review-flags';
import { applyParsedBookings } from '../src/parse/apply';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import {
  hasNeedsCheck,
  needsCheckForItem,
  needsCheckForParsedBooking,
} from '../src/core/needs-check';
import { buildPlanB } from '../src/core/plan-b';
import { dateLabel, parseDateText } from '../src/core/time';
import { mount } from '../src/ui/expansion';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';
import type { BookingDetails, Day, Item, Trip } from '../src/core/types';

// Round 2, items 5 and 10a: parsed versus confirmed. The shared
// needs check derivation (review, expansion, and the exported Now
// gate), the source excerpt on a disputed flag, the amount at stake
// on the cancellation deadline line, and the ambiguous numeric date
// question. All samples fictional.

const DAY_FLIGHT = [
  'ZZ Airways booking confirmation',
  'Booking reference: FLAG01',
  'ZZ100 Lisbon (LIS) to London Heathrow (LHR)',
  'Friday 11 June 2027 10:35 AM - 1:05 PM, Terminal 3',
].join('\n');

const OVERNIGHT_DERIVED = [
  'ZZ Airways booking confirmation',
  'Booking reference: FLAG02',
  'ZZ101 London Heathrow (LHR) to Lisbon (LIS)',
  'Friday 11 June 2027 10:35 PM - 1:05 AM, Terminal 5',
].join('\n');

const UNMAPPED = [
  'ZZ Airways booking confirmation',
  'Booking reference: FLAG04',
  'ZZ103 London Heathrow (LHR) to Nowhereville (NOW)',
  'Friday 11 June 2027 7:40 AM - 10:35 AM',
].join('\n');

const STAY = [
  'Hostelworld booking confirmation',
  'Booking reference: 11111-222222222',
  'Probe House Lisbon',
  'Check-in: Fri, Jun 11, 2027',
  'Check-out: Mon, Jun 14, 2027',
  '3 nights',
  'Double Room',
].join('\n');

const STAY_FULL = [
  'Harbor Lights Hotel',
  'Check-in: Fri, Mar 12, 2027',
  'Check-out: Sun, Mar 14, 2027',
  '2 nights',
  'Double Room, Sea View',
  'Address: 12 Fictional Harbor Road, Lisbon',
  'Free cancellation before Mar 9, 2027',
  'Total paid: USD 240.00',
].join('\n');

function fieldLabels(text: string): string[] {
  const parsed = parseTier1(text).bookings[0];
  return needsCheckForParsedBooking(parsed, text).fields.map((f) => f.label);
}

// ---------------------------------------------------------------------------
// The shared derivation, on parsed bookings.
// ---------------------------------------------------------------------------

describe('needs check for parsed bookings', () => {
  it('a fully stated day flight needs a check only on its cancellation deadline', () => {
    const parsed = parseTier1(DAY_FLIGHT).bookings[0];
    const needs = needsCheckForParsedBooking(parsed, DAY_FLIGHT);
    expect(needs.fields.map((f) => f.field)).toEqual(['cancellation-deadline']);
    // The certain fields are in the assessments, not in the list.
    const byField = new Map(needs.assessments.map((a) => [a.field, a.certainty]));
    expect(byField.get('date')).toBe('certain');
    expect(byField.get('time')).toBe('certain');
    expect(byField.get('terminal-or-station')).toBe('certain');
  });

  it('flags a missing terminal and a derived arrival day as guessed', () => {
    expect(fieldLabels(UNMAPPED)).toContain('Terminal');
    const parsed = parseTier1(OVERNIGHT_DERIVED).bookings[0];
    const needs = needsCheckForParsedBooking(parsed, OVERNIGHT_DERIVED);
    const date = needs.fields.find((f) => f.field === 'date');
    expect(date?.certainty).toBe('guessed');
    expect(date?.value).toBe('2027-06-12');
    // Terminal 5 was read, so no terminal entry.
    expect(needs.fields.map((f) => f.field)).not.toContain('terminal-or-station');
  });

  it('marks times unverified when a zone is unknown and no instant converted', () => {
    const parsed = parseTier1(UNMAPPED).bookings[0];
    const needs = needsCheckForParsedBooking(parsed, UNMAPPED);
    const time = needs.fields.find((f) => f.field === 'time');
    expect(time?.certainty).toBe('unverified');
    expect(time?.value).toBe('NOW');
  });

  it('a parsed stay needs time, address, and deadline checks, but not its dates', () => {
    expect(fieldLabels(STAY)).toEqual(['Time', 'Address', 'Cancellation deadline']);
  });

  it('a stay with a printed address and deadline needs only its check in time', () => {
    const parsed = parseTier1(STAY_FULL).bookings;
    const stay = parsed.find((b): b is ParsedStay => b.kind === 'hotel');
    expect(stay?.address).toBe('12 Fictional Harbor Road, Lisbon');
    expect(stay?.cancellationDeadlineISO).toBe('2027-03-09');
    expect(needsCheckForParsedBooking(stay as ParsedStay, STAY_FULL).fields.map((f) => f.label)).toEqual([
      'Time',
    ]);
  });

  it('a train assesses its stations as certain and skips fields tier 1 never reads for trains', () => {
    const trainText = [
      'Amtrak booking confirmation',
      'Booking reference: TRAIN1',
      'Travel date: Sat, Jun 19, 2027',
      'Depart: Fictional Central Station 9:00 AM',
      'Arrive: Invented Bay Station 11:30 AM',
      'Train number: 42',
      'Seat: 14A',
    ].join('\n');
    const parsed = parseTier1Extended(trainText).bookings;
    expect(parsed).toHaveLength(1);
    const needs = needsCheckForParsedBooking(parsed[0], trainText);
    expect(needs.hasNeedsCheck).toBe(false);
    expect(needs.assessments.map((a) => a.field)).toEqual(['date', 'time', 'terminal-or-station']);
  });
});

// ---------------------------------------------------------------------------
// The shared derivation, on stored items (expansion and Now gate).
// ---------------------------------------------------------------------------

const TRIP: Trip = {
  id: 'trip_nc',
  title: 'Fictional needs check trip',
  startDate: '2027-03-12',
  endDate: '2027-03-14',
  destinations: [],
  createdBy: 'tester',
  createdAtISO: '2027-01-01T00:00:00.000Z',
};
const DAY1: Day = { id: 'day_1', tripId: TRIP.id, date: '2027-03-12', title: '', note: '' };

function makeItem(booking: Partial<BookingDetails>, extra: Partial<Item> = {}): Item {
  return {
    id: 'item_nc',
    tripId: TRIP.id,
    dayId: DAY1.id,
    kind: 'booking',
    title: 'Fictional booking',
    notes: '',
    startMin: 600,
    endMin: 700,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: {
      subtype: 'flight',
      provider: 'ZZ Airways',
      reference: 'FLAG01',
      address: '',
      cutoffs: [],
      ...booking,
    },
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 10,
    costAmount: null,
    costCurrency: null,
    createdBy: 'tester',
    visibility: 'private',
    createdAtISO: '2027-01-01T00:00:00.000Z',
    ...extra,
  };
}

describe('needs check for stored items', () => {
  it('a complete flight item needs no check, and the Now gate helper agrees', () => {
    const item = makeItem({
      subtype: 'flight',
      terminal: '3',
      departureUtc: '2027-03-12T10:00:00.000Z',
      arrivalUtc: '2027-03-12T12:00:00.000Z',
      cancellationDeadlineISO: '2027-03-09',
    });
    expect(needsCheckForItem(item, { dayDate: DAY1.date }).hasNeedsCheck).toBe(false);
    expect(hasNeedsCheck(item, { dayDate: DAY1.date })).toBe(false);
  });

  it('a flight with no terminal, no UTC instants, and no deadline needs all three', () => {
    const item = makeItem({ subtype: 'flight' });
    const needs = needsCheckForItem(item, { dayDate: DAY1.date });
    expect(needs.fields.map((f) => f.label)).toEqual(['Time', 'Terminal', 'Cancellation deadline']);
    expect(needs.fields[0].certainty).toBe('unverified');
    expect(hasNeedsCheck(item, { dayDate: DAY1.date })).toBe(true);
  });

  it('a stay with no time, address, or deadline needs all three; a hand set time counts as present', () => {
    const bare = makeItem(
      { subtype: 'hotel', checkInDate: '2027-03-12', checkOutDate: '2027-03-14' },
      { startMin: null, endMin: null },
    );
    expect(needsCheckForItem(bare, { dayDate: DAY1.date }).fields.map((f) => f.label)).toEqual([
      'Time',
      'Address',
      'Cancellation deadline',
    ]);
    const timed = { ...bare, startMin: 900 };
    expect(
      needsCheckForItem(timed, { dayDate: DAY1.date }).fields.map((f) => f.label),
    ).not.toContain('Time');
  });

  it('non bookings and bookings without details need nothing', () => {
    const anchor: Item = { ...makeItem({}), kind: 'anchor', booking: null };
    expect(needsCheckForItem(anchor, { dayDate: DAY1.date })).toEqual({
      fields: [],
      assessments: [],
      hasNeedsCheck: false,
    });
  });

  it('stores nothing: the item is untouched by the derivation', () => {
    const item = makeItem({ subtype: 'flight' });
    const before = JSON.stringify(item);
    needsCheckForItem(item, { dayDate: DAY1.date });
    expect(JSON.stringify(item)).toBe(before);
    expect(Object.keys(item)).not.toContain('needsCheck');
  });
});

// ---------------------------------------------------------------------------
// The expansion consumes the same derivation.
// ---------------------------------------------------------------------------

describe('needs check in the expansion', () => {
  it('renders the needs check block for a booking that needs one, and none for a complete one', () => {
    installFakeDocument();
    const g = globalThis as { HTMLButtonElement?: unknown; HTMLAnchorElement?: unknown };
    g.HTMLButtonElement = FakeElement;
    g.HTMLAnchorElement = FakeElement;

    const container = new FakeElement('div');
    const bare = makeItem({ subtype: 'flight' });
    const handle = mount(container as unknown as HTMLElement, { item: bare, dayDate: DAY1.date });
    const block = findAll(container, 'div').find((d) => d.className === 'expansion__needs-check');
    expect(block?.textContent).toContain('Needs a check');
    expect(block?.textContent).toContain('Terminal');
    expect(block?.textContent).toContain('Cancellation deadline');
    handle.destroy();

    const complete = new FakeElement('div');
    const done = makeItem({
      subtype: 'flight',
      terminal: '3',
      departureUtc: '2027-03-12T10:00:00.000Z',
      arrivalUtc: '2027-03-12T12:00:00.000Z',
      cancellationDeadlineISO: '2027-03-09',
    });
    const handle2 = mount(complete as unknown as HTMLElement, { item: done, dayDate: DAY1.date });
    expect(findAll(complete, 'div').some((d) => d.className === 'expansion__needs-check')).toBe(false);
    handle2.destroy();
  });

  it('the needs check heading sits inside the card padding like its sibling headings (UI phase 2)', () => {
    // Capture defect: the heading started at the card's left edge
    // and was clipped, because the block had no CSS rules at all
    // and the heading fell back to a zero inset. The stylesheet
    // now gives the block the same 16px side inset as the sibling
    // setup block and the card title, and the heading itself no
    // side margin of its own.
    const css = readFileSync(join(process.cwd(), 'src/style.css'), 'utf8');
    const ruleFor = (selector: string): string => {
      const start = css.indexOf(selector + ' {');
      expect(start, selector).toBeGreaterThanOrEqual(0);
      return css.slice(start, css.indexOf('}', start));
    };
    const block = ruleFor('.expansion__needs-check');
    expect(block).toContain('margin: 4px 16px 14px');
    // The sibling whose inset it mirrors.
    expect(ruleFor('.expansion__setup')).toContain('margin: 4px 16px 14px');
    const heading = ruleFor('.expansion__needs-check-title');
    expect(heading).toContain('margin: 0 0 6px');
    expect(ruleFor('.expansion__needs-check-lines')).toContain('padding-left: 18px');
  });
});

// ---------------------------------------------------------------------------
// Source excerpt on a disputed field's flag.
// ---------------------------------------------------------------------------

describe('review flag source excerpts', () => {
  it('the derived arrival day flag carries the flight lines it was read from', () => {
    const flags = reviewFlagsFor(parseTier1(OVERNIGHT_DERIVED).bookings, OVERNIGHT_DERIVED);
    const flag = flags.find((f) => f.kind === 'arrival-day-derived');
    expect(flag?.sourceExcerpt).toContain('ZZ101');
    expect(flag?.sourceExcerpt).toContain('10:35 PM - 1:05 AM');
  });

  it('the missing check in cutoff flag carries the flight line, not unrelated paste lines', () => {
    const flags = reviewFlagsFor(parseTier1(DAY_FLIGHT).bookings, DAY_FLIGHT);
    const flag = flags.find((f) => f.kind === 'missing-check-in-cutoff');
    expect(flag?.sourceExcerpt).toContain('ZZ100');
    expect(flag?.sourceExcerpt).not.toContain('Booking reference');
  });

  it('a stay flag carries the property and check in lines', () => {
    const flags = reviewFlagsFor(parseTier1(STAY).bookings, STAY);
    expect(flags[0].sourceExcerpt).toContain('Probe House Lisbon');
    expect(flags[0].sourceExcerpt).toContain('Check-in: Fri, Jun 11, 2027');
  });
});

// ---------------------------------------------------------------------------
// Cancellation deadline consequence: the amount at stake, from the
// booking's own money data only, in its own terms.
// ---------------------------------------------------------------------------

function hotelItem(booking: Partial<BookingDetails>, extra: Partial<Item> = {}): Item {
  return makeItem(
    {
      subtype: 'hotel',
      provider: 'TestStays',
      checkInDate: '2027-03-12',
      checkOutDate: '2027-03-14',
      cancellationDeadlineISO: '2027-03-09',
      cancellationPolicy: 'Free cancellation before Mar 9, 2027',
      ...booking,
    },
    { startMin: null, endMin: null, ...extra },
  );
}

describe('cancellation deadline amount at stake', () => {
  it('states the booking total at stake when the booking carries one', () => {
    const item = hotelItem({}, { costAmount: 240, costCurrency: 'USD' });
    const plan = buildPlanB({ booking: item, days: [DAY1], items: [item], checks: [] });
    expect(plan?.moneyLine).toContain('Amount at stake: 240.00 USD total');
    // Finding 4: the line never claims the amount was paid (see the
    // provenance cases below).
    expect(plan?.moneyLine).not.toContain('total paid');
    expect(plan?.moneyLine?.toLowerCase()).not.toContain('refund');
    expect(plan?.moneyLine?.toLowerCase()).not.toContain('eligible');
    expect(plan?.moneyLine?.toLowerCase()).not.toContain('you will lose');
  });

  it('states the balance due at stake when there is no booking total', () => {
    const item = hotelItem({ balanceDueAmount: 96, balanceDueCurrency: 'USD' });
    const plan = buildPlanB({ booking: item, days: [DAY1], items: [item], checks: [] });
    expect(plan?.moneyLine).toContain('Amount at stake: 96.00 USD balance due');
  });

  it('states both amounts when the booking carries both', () => {
    const item = hotelItem(
      { balanceDueAmount: 96, balanceDueCurrency: 'USD' },
      { costAmount: 240, costCurrency: 'USD' },
    );
    const plan = buildPlanB({ booking: item, days: [DAY1], items: [item], checks: [] });
    expect(plan?.moneyLine).toContain('Amount at stake: 240.00 USD total plus 96.00 USD balance due');
  });

  it('invents no amount when the booking carries no money data', () => {
    const item = hotelItem({});
    const plan = buildPlanB({ booking: item, days: [DAY1], items: [item], checks: [] });
    expect(plan?.moneyLine).not.toContain('at stake');
    expect(plan?.moneyLine).toBe(
      'Cancellation deadline: ' +
        dateLabel('2027-03-09') +
        '. Policy as written: Free cancellation before Mar 9, 2027.',
    );
  });

  it('states no amount when there is no deadline line at all', () => {
    const item = hotelItem(
      { cancellationDeadlineISO: undefined, cancellationPolicy: undefined },
      { costAmount: 240, costCurrency: 'USD' },
    );
    const plan = buildPlanB({ booking: item, days: [DAY1], items: [item], checks: [] });
    expect(plan?.moneyLine).toBeNull();
  });

  it('a parsed stay deadline line gets its amount through apply-shaped money fields', () => {
    // The parsed reading's own terms: total paid as printed on the
    // first booking, balance due as printed on the stay.
    const flight = parseTier1(STAY_FULL).bookings.find(
      (b): b is ParsedFlight => b.kind === 'flight',
    );
    expect(flight).toBeUndefined();
    const stay = parseTier1(STAY_FULL).bookings.find((b): b is ParsedStay => b.kind === 'hotel');
    expect(stay?.totalPaidAmount).toBe(240);
    expect(stay?.totalPaidCurrency).toBe('USD');
    expect(stay?.cancellationDeadlineISO).toBe('2027-03-09');
  });
});

// ---------------------------------------------------------------------------
// Ambiguous numeric dates: tier 1 refuses them already. These tests
// pin that refusal, so a future format addition cannot silently
// start resolving 01/02 style dates one way or the other. (The task
// asked for a choice flag only where the parser actually accepts
// such a format today; it does not, so there is no path to build.)
// ---------------------------------------------------------------------------

describe('ambiguous numeric dates are refused, pinned', () => {
  it('parseDateText reads no slash or dot numeric date, in either order', () => {
    expect(parseDateText('01/02/2027')).toBeNull();
    expect(parseDateText('02/01/2027')).toBeNull();
    expect(parseDateText('01.02.2027')).toBeNull();
    expect(parseDateText('2027/01/02')).toBeNull();
  });

  it('the unambiguous year first ISO form still reads, and is not the ambiguous case', () => {
    expect(parseDateText('2027-01-02')).toBe('2027-01-02');
  });

  it('a flight whose only date is a numeric slash date is not parsed at all', () => {
    const text = [
      'ZZ Airways booking confirmation',
      'Booking reference: NUMD01',
      'ZZ100 Lisbon (LIS) to London Heathrow (LHR)',
      '01/02/2027 10:35 AM - 1:05 PM, Terminal 3',
    ].join('\n');
    expect(parseTier1(text).bookings).toEqual([]);
    expect(parseTier1Extended(text).bookings).toEqual([]);
  });

  it('a stay whose check in and check out are numeric slash dates is not parsed', () => {
    const text = [
      'Hostelworld booking confirmation',
      'Booking reference: 11111-333333333',
      'Probe House Lisbon',
      'Check-in: 01/02/2027',
      'Check-out: 04/02/2027',
      '3 nights',
      'Double Room',
    ].join('\n');
    expect(parseTier1(text).bookings).toEqual([]);
  });

  it('a numeric slash date elsewhere in a paste does not become a booking date', () => {
    // The stated arrival date in words still governs; the numeric
    // line is ignored rather than resolved as Jan 2 or Feb 1.
    const text = DAY_FLIGHT + '\nPayment date: 01/02/2027';
    const parsed = parseTier1(text).bookings;
    expect(parsed).toHaveLength(1);
    expect((parsed[0] as ParsedFlight).dateIso).toBe('2027-06-11');
  });
});

// ---------------------------------------------------------------------------
// Impossible calendar dates: every parseDateText path validates
// against the real calendar (code pass slice 2 finding, Nov 30,
// 2026). Before the fix the ISO form returned its match verbatim
// and the named month forms never checked, so "2027-02-31" and
// "31 April 2027" both produced dates that do not exist.
// ---------------------------------------------------------------------------

describe('impossible calendar dates are refused on every path', () => {
  it('the ISO form rejects days the month does not have', () => {
    expect(parseDateText('2027-02-31')).toBeNull();
    expect(parseDateText('2027-04-31')).toBeNull();
    expect(parseDateText('2027-06-31')).toBeNull();
    expect(parseDateText('2027-13-01')).toBeNull();
    expect(parseDateText('2027-00-10')).toBeNull();
    expect(parseDateText('2027-01-00')).toBeNull();
  });

  it('the ISO form rejects Feb 29 outside a leap year, and Feb 30 always', () => {
    expect(parseDateText('2027-02-29')).toBeNull();
    expect(parseDateText('2028-02-30')).toBeNull();
  });

  it('the named month forms reject impossible dates in both orders', () => {
    expect(parseDateText('31 April 2027')).toBeNull();
    expect(parseDateText('April 31, 2027')).toBeNull();
    expect(parseDateText('29 February 2027')).toBeNull();
    expect(parseDateText('February 30, 2028')).toBeNull();
    expect(parseDateText("31 April '27")).toBeNull();
  });

  it('the ISO form does not match part of a longer digit run', () => {
    expect(parseDateText('12027-02-28')).toBeNull();
    expect(parseDateText('2027-02-285')).toBeNull();
  });

  it('an impossible ISO token does not hide a real named date in the same text', () => {
    expect(parseDateText('Moved from 2027-02-31 to 5 March 2027')).toBe('2027-03-05');
  });

  it('valid leap year and month end dates parse exactly as before', () => {
    expect(parseDateText('2028-02-29')).toBe('2028-02-29');
    expect(parseDateText('29 February 2028')).toBe('2028-02-29');
    expect(parseDateText('February 29, 2028')).toBe('2028-02-29');
    expect(parseDateText('2027-01-31')).toBe('2027-01-31');
    expect(parseDateText('31 January 2027')).toBe('2027-01-31');
    expect(parseDateText('30 April 2027')).toBe('2027-04-30');
    expect(parseDateText('April 30, 2027')).toBe('2027-04-30');
    expect(parseDateText('2027-12-31')).toBe('2027-12-31');
  });

  it('valid dates embedded in surrounding text still read, as the chunk callers rely on', () => {
    expect(parseDateText('Check-in: 2027-03-05, 2 guests')).toBe('2027-03-05');
    expect(parseDateText('Departing 15 March 2027 from Lisbon')).toBe('2027-03-15');
  });
});

// ---------------------------------------------------------------------------
// Cross review fixes for this leg (findings 1, 2, and 4, plus the one
// missing case the reviewer noted under finding 3). All samples
// fictional.
// ---------------------------------------------------------------------------

const CITY_FALLBACK = [
  'ZZ Airways booking confirmation',
  'Booking reference: FLAG05',
  'ZZ104 Tokyo (HND) to Kyoto (UKB)',
  'Friday 11 June 2027 9:00 AM - 10:15 AM',
].join('\n');

describe('needs check time rule: the catalog city fallback case (finding 3)', () => {
  it('a code the catalog city fallback converted reads certain on time', () => {
    const parsed = parseTier1(CITY_FALLBACK).bookings;
    // UKB has no zone of its own, but the fallback converted its
    // instant through the catalog city, so "not converted" is false
    // and the time assessment is certain, not unverified.
    expect((parsed[0] as ParsedFlight).arrivalUtc).not.toBeNull();
    const needs = needsCheckForParsedBooking(parsed[0], CITY_FALLBACK);
    const time = needs.assessments.find((a) => a.field === 'time');
    expect(time?.certainty).toBe('certain');
    expect(needs.fields.map((f) => f.field)).not.toContain('time');
  });
});

// Finding 1: stay and event excerpts are scoped to the booking's own
// section of a combined paste, never the whole paste.

const TWO_STAYS = [
  'Hostelworld booking confirmation',
  'Booking reference: 11111-444444444',
  'Alpha House Lisbon',
  'Check-in: Fri, Jun 11, 2027',
  'Check-out: Mon, Jun 14, 2027',
  '3 nights',
  'Double Room',
  'Hostelworld booking confirmation',
  'Booking reference: 11111-555555555',
  'Beta Lodge Porto',
  'Check-in: Fri, Jul 2, 2027',
  'Check-out: Mon, Jul 5, 2027',
  '3 nights',
  'Single Room',
].join('\n');

function stayReading(
  propertyName: string,
  checkInDate: string,
  checkOutDate: string,
  reference: string,
): ParsedStay {
  return {
    kind: 'hotel',
    propertyName,
    provider: 'Hostelworld',
    checkInDate,
    checkOutDate,
    nights: 3,
    reference,
    roomType: 'Double Room',
  };
}

const TWO_EVENTS = [
  'Ticketmaster order confirmation',
  'Event: The Fictional Quartet Live',
  'Venue: Riverside Hall',
  'Date: Sat, Jun 19, 2027',
  'Start time: 7:30 PM',
  'Ticketmaster order confirmation',
  'Event: The Invented Trio Live',
  'Venue: Hilltop Arena',
  'Date: Sat, Jul 24, 2027',
  'Start time: 8:00 PM',
].join('\n');

function eventReading(title: string, venue: string, dateIso: string): ParsedEvent {
  return {
    kind: 'event',
    title,
    venue,
    provider: 'Ticketmaster',
    dateIso,
    startMin: 1170,
    endMin: null,
    doorsMin: null,
    section: 'GA',
    row: '',
    seat: '12',
    reference: '',
  };
}

describe('source excerpts scoped to the booking own section (finding 1)', () => {
  it('two stays in one paste: each excerpt carries only its own lines', () => {
    const a = stayReading('Alpha House Lisbon', '2027-06-11', '2027-06-14', '11111-444444444');
    const b = stayReading('Beta Lodge Porto', '2027-07-02', '2027-07-05', '11111-555555555');
    const exA = sourceExcerptFor(a, TWO_STAYS);
    expect(exA).toContain('Alpha House Lisbon');
    expect(exA).toContain('Check-in: Fri, Jun 11, 2027');
    expect(exA).toContain('Check-out: Mon, Jun 14, 2027');
    expect(exA).not.toContain('Beta Lodge Porto');
    expect(exA).not.toContain('Jul 2, 2027');
    expect(exA).not.toContain('Jul 5, 2027');
    const exB = sourceExcerptFor(b, TWO_STAYS);
    expect(exB).toContain('Beta Lodge Porto');
    expect(exB).toContain('Check-in: Fri, Jul 2, 2027');
    expect(exB).toContain('Check-out: Mon, Jul 5, 2027');
    expect(exB).not.toContain('Alpha House Lisbon');
    expect(exB).not.toContain('Jun 11, 2027');
    expect(exB).not.toContain('Jun 14, 2027');
    // The flags the review renders carry the same scoped excerpts.
    const flags = reviewFlagsFor([a, b], TWO_STAYS);
    const flagA = flags.find((f) => f.booking === a);
    const flagB = flags.find((f) => f.booking === b);
    expect(flagA?.sourceExcerpt).toBe(exA);
    expect(flagB?.sourceExcerpt).toBe(exB);
  });

  it('two events in one paste: each excerpt carries only its own lines', () => {
    // Seatless readings, so each event carries a missing seat flag
    // whose excerpt the assertions below compare. (Events used to
    // be flagged as not saveable; since Nov 30, 2026 they are
    // saved as tours and that flag no longer exists.)
    const a = { ...eventReading('The Fictional Quartet Live', 'Riverside Hall', '2027-06-19'), seat: '' };
    const b = { ...eventReading('The Invented Trio Live', 'Hilltop Arena', '2027-07-24'), seat: '' };
    const exA = sourceExcerptFor(a, TWO_EVENTS);
    expect(exA).toContain('The Fictional Quartet Live');
    expect(exA).toContain('Riverside Hall');
    expect(exA).toContain('Date: Sat, Jun 19, 2027');
    expect(exA).not.toContain('The Invented Trio Live');
    expect(exA).not.toContain('Hilltop Arena');
    expect(exA).not.toContain('Jul 24, 2027');
    const exB = sourceExcerptFor(b, TWO_EVENTS);
    expect(exB).toContain('The Invented Trio Live');
    expect(exB).toContain('Hilltop Arena');
    expect(exB).toContain('Date: Sat, Jul 24, 2027');
    expect(exB).not.toContain('The Fictional Quartet Live');
    expect(exB).not.toContain('Riverside Hall');
    expect(exB).not.toContain('Jun 19, 2027');
    const flags = reviewFlagsFor([a, b], TWO_EVENTS);
    const flagA = flags.find((f) => f.booking === a && f.kind === 'missing-seat');
    const flagB = flags.find((f) => f.booking === b && f.kind === 'missing-seat');
    expect(flagA?.sourceExcerpt).toBe(exA);
    expect(flagB?.sourceExcerpt).toBe(exB);
  });
});

describe('amount at stake needs a deadline (finding 2)', () => {
  it('a policy snippet with money data but no deadline gets no amount line', () => {
    const item = hotelItem(
      {
        cancellationDeadlineISO: undefined,
        cancellationPolicy: 'Free cancellation before Mar 9, 2027',
      },
      { costAmount: 240, costCurrency: 'USD' },
    );
    const plan = buildPlanB({ booking: item, days: [DAY1], items: [item], checks: [] });
    expect(plan?.moneyLine).toContain('Policy as written: Free cancellation before Mar 9, 2027');
    expect(plan?.moneyLine).not.toContain('at stake');
    expect(plan?.moneyLine).not.toContain('240');
  });
});

describe('money line wording never claims paid without provenance (finding 4)', () => {
  it('a hand entered cost on a manually created booking is stated as the booking total', () => {
    // A manually created booking: the traveler typed the cost in by
    // hand, and nothing in the item establishes it was ever paid.
    const item = hotelItem({}, { costAmount: 180, costCurrency: 'USD' });
    const plan = buildPlanB({ booking: item, days: [DAY1], items: [item], checks: [] });
    expect(plan?.moneyLine).toContain('Amount at stake: 180.00 USD total');
    expect(plan?.moneyLine).not.toContain('paid');
  });

  it('an apply written item, whose cost is the extracted printed total, gets the same honest wording', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    const applied = await applyParsedBookings(repo, TRIP, parseTier1(STAY_FULL).bookings, 'tester');
    const item = applied.items[0];
    // Apply wrote the cost from the confirmation's printed total.
    expect(item.costAmount).toBe(240);
    const days = await repo.listDays(TRIP.id);
    const plan = buildPlanB({ booking: item, days, items: [item], checks: [] });
    expect(plan?.moneyLine).toContain('Amount at stake: 240.00 USD total');
    expect(plan?.moneyLine).not.toContain('total paid');
  });
});

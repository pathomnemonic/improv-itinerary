import { beforeAll, describe, expect, it } from 'vitest';
import type { BookingDetails, Day, Item } from '../src/core/types';
import { buildPlanB } from '../src/core/plan-b';
import { EXPANSION_STRINGS, mount as mountExpansion } from '../src/ui/expansion';
import { TICKET_STRINGS, flightStatusUrl, mount as mountTicket } from '../src/ui/ticket';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// Flight status link out (ideal form round 1, proposal 13): the link
// is built at render time from the booking's carrier code and flight
// number only, never stored, and renders in the flight expansion and
// the ticket pass only when both fields are present. All carriers,
// flights, and numbers below are fictional.

beforeAll(() => {
  installFakeDocument();
  const g = globalThis as { HTMLButtonElement?: unknown; HTMLAnchorElement?: unknown };
  g.HTMLButtonElement = FakeElement;
  g.HTMLAnchorElement = FakeElement;
});

let seq = 0;

function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'booking',
    title: 'Fictional flight',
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
    visibility: 'private',
    createdAtISO: '2027-03-01T00:00:00Z',
    ...overrides,
  };
}

function makeBooking(overrides: Partial<BookingDetails> = {}): BookingDetails {
  return { subtype: 'flight', provider: '', reference: '', address: '', cutoffs: [], ...overrides };
}

function flightItem(overrides: Partial<BookingDetails> = {}, item: Partial<Item> = {}): Item {
  return makeItem({
    booking: makeBooking({
      carrier: 'ZZ',
      carrierName: 'Fictional Air',
      flightNumber: '214',
      provider: 'Fictional Air',
      reference: 'SAMPLE-ZZ-214',
      fromCode: 'AAA',
      toCode: 'BBB',
      ...overrides,
    }),
    ...item,
  });
}

function anchorsByClass(root: FakeElement, className: string): FakeElement[] {
  return findAll(root, 'a').filter((a) => a.className.split(/\s+/).includes(className));
}

function hrefOf(el: FakeElement | undefined): string | undefined {
  return (el as unknown as { href?: string } | undefined)?.href;
}

function rowsOf(container: FakeElement): Array<[string, string]> {
  const dts = findAll(container, 'dt');
  const dds = findAll(container, 'dd');
  return dts.map((dt, i) => [dt.textContent, dds[i]?.textContent ?? '']);
}

const EXPECTED_URL = 'https://www.google.com/search?q=ZZ214%20flight%20status';

describe('flightStatusUrl', () => {
  it('builds a search URL from the carrier code and flight number', () => {
    expect(flightStatusUrl('ZZ', '214')).toBe(EXPECTED_URL);
  });

  it('does not double the carrier code when the stored number already carries it', () => {
    // The parser stores carrier + number as one designation.
    expect(flightStatusUrl('ZZ', 'ZZ214')).toBe(EXPECTED_URL);
    expect(flightStatusUrl('SA', 'SA541')).toBe(
      'https://www.google.com/search?q=SA541%20flight%20status',
    );
  });

  it('never merges two different carriers’ codes (codeshare stored under the marketing carrier)', () => {
    // Cross review probe: "AA1234" beside carrier "BA" is itself the
    // printed designation; prefixing BA would search "BAAA1234", a
    // designation nobody printed.
    expect(flightStatusUrl('BA', 'AA1234')).toBe(
      'https://www.google.com/search?q=AA1234%20flight%20status',
    );
  });

  it('does not double a three letter ICAO prefix already on the number', () => {
    // "BAW502" beside carrier "BA" already carries the carrier's
    // ICAO form; prefixing the IATA code would search "BABAW502",
    // a designation nobody printed (slice 13, claim 13).
    expect(flightStatusUrl('BA', 'BAW502')).toBe(
      'https://www.google.com/search?q=BAW502%20flight%20status',
    );
    // A different carrier's three letter prefix is likewise the
    // printed designation, searched verbatim like the two letter
    // codeshare case.
    expect(flightStatusUrl('ZZ', 'BAW502')).toBe(
      'https://www.google.com/search?q=BAW502%20flight%20status',
    );
  });

  it('produces no URL when the flight number carries no digit', () => {
    expect(flightStatusUrl('ZZ', 'ZZ')).toBeNull();
  });

  it('normalizes case and stray spaces in both fields', () => {
    expect(flightStatusUrl(' zz ', ' 214 ')).toBe(EXPECTED_URL);
  });

  it('produces no URL when either field is missing or blank', () => {
    expect(flightStatusUrl(undefined, '214')).toBeNull();
    expect(flightStatusUrl('', '214')).toBeNull();
    expect(flightStatusUrl('   ', '214')).toBeNull();
    expect(flightStatusUrl('ZZ', undefined)).toBeNull();
    expect(flightStatusUrl('ZZ', '')).toBeNull();
    expect(flightStatusUrl('ZZ', '   ')).toBeNull();
    expect(flightStatusUrl(undefined, undefined)).toBeNull();
  });
});

describe('ticket pass: flight status link', () => {
  it('renders the link out with the built URL for a flight booking', () => {
    const container = new FakeElement('div');
    const handle = mountTicket(container as unknown as HTMLElement, { item: flightItem() });
    const links = anchorsByClass(container, 'ticket-pass__status-link');
    expect(links).toHaveLength(1);
    expect(links[0].textContent).toBe(TICKET_STRINGS.checkFlightStatus);
    expect(hrefOf(links[0])).toBe(EXPECTED_URL);
    handle.destroy();
  });

  it('renders no link when the carrier code or the flight number is absent', () => {
    for (const overrides of [{ carrier: undefined }, { flightNumber: undefined }, { carrier: '' }]) {
      const container = new FakeElement('div');
      const handle = mountTicket(container as unknown as HTMLElement, {
        item: flightItem(overrides),
      });
      expect(anchorsByClass(container, 'ticket-pass__status-link')).toHaveLength(0);
      handle.destroy();
    }
  });

  it('renders no link on a stay pass, even one carrying flight shaped fields', () => {
    const container = new FakeElement('div');
    const handle = mountTicket(container as unknown as HTMLElement, {
      item: flightItem({ subtype: 'hotel' }),
    });
    expect(anchorsByClass(container, 'ticket-pass__status-link')).toHaveLength(0);
    handle.destroy();
  });
});

describe('flight expansion: flight status link', () => {
  it('renders the link out with the built URL for a flight booking', () => {
    const container = new FakeElement('div');
    const handle = mountExpansion(container as unknown as HTMLElement, { item: flightItem() });
    const links = anchorsByClass(container, 'expansion__flight-status');
    expect(links).toHaveLength(1);
    expect(links[0].textContent).toBe(EXPANSION_STRINGS.checkFlightStatus);
    expect(hrefOf(links[0])).toBe(EXPECTED_URL);
    handle.destroy();
  });

  it('renders no link when the carrier code or the flight number is absent', () => {
    for (const overrides of [{ carrier: undefined }, { flightNumber: undefined }]) {
      const container = new FakeElement('div');
      const handle = mountExpansion(container as unknown as HTMLElement, {
        item: flightItem(overrides),
      });
      expect(anchorsByClass(container, 'expansion__flight-status')).toHaveLength(0);
      handle.destroy();
    }
  });

  it('renders no link for a non flight booking carrying flight shaped fields', () => {
    const container = new FakeElement('div');
    const handle = mountExpansion(container as unknown as HTMLElement, {
      item: flightItem({ subtype: 'transport' }),
    });
    expect(anchorsByClass(container, 'expansion__flight-status')).toHaveLength(0);
    handle.destroy();
  });

  it('building and rendering the link stores nothing on the booking', () => {
    const item = flightItem();
    const before = JSON.stringify(item.booking);
    const container = new FakeElement('div');
    const handle = mountExpansion(container as unknown as HTMLElement, { item });
    handle.destroy();
    const ticketContainer = new FakeElement('div');
    const ticketHandle = mountTicket(ticketContainer as unknown as HTMLElement, { item });
    ticketHandle.destroy();
    expect(JSON.stringify(item.booking)).toBe(before);
    expect(before).not.toContain('google.com');
    expect(before).not.toContain('flight%20status');
  });
});

describe('flight expansion: rebooking contact from labeled segments', () => {
  it('shows a labeled Contact segment as a tap to call row on a flight', () => {
    const container = new FakeElement('div');
    const item = flightItem(
      {},
      { notes: 'Contact: +44 20 7946 0958 for rebooking. Seats together.' },
    );
    const handle = mountExpansion(container as unknown as HTMLElement, { item });
    const rows = rowsOf(container);
    expect(rows.find(([l]) => l === EXPANSION_STRINGS.contact)?.[1]).toBe('+44 20 7946 0958');
    const contact = anchorsByClass(container, 'expansion__contact');
    expect(contact).toHaveLength(1);
    expect(hrefOf(contact[0])).toBe('tel:+442079460958');
    handle.destroy();
  });

  it('shows a labeled Phone segment the same way', () => {
    const container = new FakeElement('div');
    const item = flightItem({}, { notes: 'Phone: +44 20 7946 0958' });
    const handle = mountExpansion(container as unknown as HTMLElement, { item });
    expect(rowsOf(container).find(([l]) => l === EXPANSION_STRINGS.contact)?.[1]).toBe(
      '+44 20 7946 0958',
    );
    handle.destroy();
  });

  it('reads no contact from unlabeled digit runs in a flight’s notes', () => {
    const container = new FakeElement('div');
    const item = flightItem({}, { notes: 'Call 020 7946 0958 if anything changes.' });
    const handle = mountExpansion(container as unknown as HTMLElement, { item });
    expect(rowsOf(container).some(([l]) => l === EXPANSION_STRINGS.contact)).toBe(false);
    expect(anchorsByClass(container, 'expansion__contact')).toHaveLength(0);
    handle.destroy();
  });
});

describe('Plan B: provider line pin', () => {
  const day: Day = {
    id: 'day_1',
    tripId: 'trip_1',
    date: '2027-03-13',
    title: 'Travel day',
    note: '',
  };

  it('already surfaces the flight booking’s provider and reference', () => {
    const booking = flightItem();
    const plan = buildPlanB({ booking, days: [day], items: [booking], checks: [] });
    expect(plan?.providerLine).toBe(
      'Booked with Fictional Air, reference SAMPLE-ZZ-214.',
    );
    expect(plan?.lines).toContain('Booked with Fictional Air, reference SAMPLE-ZZ-214.');
  });
});

import { describe, expect, it } from 'vitest';
import type { BookingDetails, Day, Item } from '../src/core/types';
import { deviceZone, utcToLocalInZone } from '../src/core/tz';
import { buildDayList } from '../src/ui/day-list';
import { flightZonedLabel, mount } from '../src/ui/expansion';
import { dayZoneFor, dayZoneTextFor, mount as mountJourney } from '../src/ui/journey';
import { FakeElement, findAll } from './fake-dom';

function findByClass(root: FakeElement, cls: string): FakeElement[] {
  const found: FakeElement[] = [];
  const walk = (el: FakeElement): void => {
    if (el.className.split(/\s+/).includes(cls)) found.push(el);
    for (const child of el.children) walk(child);
  };
  walk(root);
  return found;
}

// Round 2 item 10b: every time labeled whose time it is, beyond
// flights. The day surfaces state the zone their times are shown
// in, by name, derived from the day's place; a flight's expansion
// states each instant in the endpoint's local zone plus, when a
// device zone is supplied and differs, that zone too. All places,
// flights, and instants below are fictional.

function makeDay(partial: Partial<Day>): Day {
  return {
    id: 'day_1',
    tripId: 'trip_1',
    date: '2027-06-11',
    title: '',
    note: '',
    ...partial,
  };
}

function makeItem(partial: Partial<Item> & { booking?: Item['booking'] }): Item {
  return {
    id: 'item_1',
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Stop',
    notes: '',
    startMin: 540,
    endMin: 600,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 1,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'private',
    createdAtISO: '2027-03-01T00:00:00Z',
    ...partial,
  };
}

function flightBooking(partial: Partial<BookingDetails>): Item['booking'] {
  return {
    subtype: 'flight',
    provider: '',
    reference: '',
    address: '',
    cutoffs: [],
    ...partial,
  };
}

describe('dayZoneFor', () => {
  it('derives the zone from the day place through the city zone table', () => {
    const day = makeDay({ title: 'Lisbon' });
    expect(dayZoneFor(day, [])).toBe('Europe/Lisbon');
    expect(dayZoneTextFor(day, [])).toBe('Lisbon time');
  });

  it('derives the zone from a trip destination naming the day place', () => {
    const day = makeDay({ title: 'Lisbon and the riverside' });
    expect(dayZoneFor(day, [], ['Lisbon'])).toBe('Europe/Lisbon');
  });

  it('falls back to the landing airport zone when the city has none', () => {
    const day = makeDay({ title: '' });
    const flight = makeItem({
      kind: 'booking',
      booking: flightBooking({
        fromCode: 'LHR',
        fromCity: 'London',
        toCode: 'LIS',
        toCity: 'Unlisted Town',
      }),
    });
    expect(dayZoneFor(day, [flight])).toBe('Europe/Lisbon');
  });

  it('derives the label from the zone id when the day place does not map to it', () => {
    const day = makeDay({ title: '' });
    const flight = makeItem({
      kind: 'booking',
      booking: flightBooking({
        fromCode: 'LHR',
        fromCity: 'London',
        toCode: 'JFK',
        toCity: 'Unlisted Town',
      }),
    });
    expect(dayZoneFor(day, [flight])).toBe('America/New_York');
    expect(dayZoneTextFor(day, [flight])).toBe('New York time');
  });

  it('returns null when the place has no zone anywhere', () => {
    const day = makeDay({ title: 'Nowhereville' });
    expect(dayZoneFor(day, [])).toBeNull();
    expect(dayZoneTextFor(day, [])).toBeNull();
  });

  it('prefers the flight landing zone over an earlier trip destination', () => {
    const day = makeDay({ title: '' });
    const flight = makeItem({
      kind: 'booking',
      booking: flightBooking({
        fromCode: 'LHR',
        fromCity: 'London',
        toCode: 'LIS',
        toCity: 'Unlisted Town',
      }),
    });
    expect(dayZoneFor(day, [flight], ['London', 'Lisbon'])).toBe('Europe/Lisbon');
  });

  it('returns null for a zoneless day even when trip destinations have zones', () => {
    const day = makeDay({ title: 'Nowhereville' });
    expect(dayZoneFor(day, [], ['London', 'Lisbon'])).toBeNull();
    expect(dayZoneTextFor(day, [], ['London', 'Lisbon'])).toBeNull();
  });

  it('takes the last flight by sortOrder, not by array order', () => {
    const day = makeDay({ title: '' });
    const laterBySort = makeItem({
      id: 'item_lis',
      kind: 'booking',
      sortOrder: 5,
      booking: flightBooking({
        fromCode: 'LHR',
        fromCity: 'London',
        toCode: 'LIS',
        toCity: 'Unlisted Town',
      }),
    });
    const earlierBySort = makeItem({
      id: 'item_jfk',
      kind: 'booking',
      sortOrder: 1,
      booking: flightBooking({
        fromCode: 'LHR',
        fromCity: 'London',
        toCode: 'JFK',
        toCity: 'Unlisted Town',
      }),
    });
    expect(dayZoneFor(day, [laterBySort, earlierBySort])).toBe('Europe/Lisbon');
  });

  it('ignores a flight booking carried by an item that is not a booking', () => {
    const day = makeDay({ title: 'Nowhereville' });
    const notABooking = makeItem({
      kind: 'anchor',
      booking: flightBooking({
        fromCode: 'LHR',
        fromCity: 'London',
        toCode: 'LIS',
        toCity: 'Unlisted Town',
      }),
    });
    expect(dayZoneFor(day, [notABooking])).toBeNull();
  });
});

describe('day list zone line', () => {
  it('buildDayList carries the zone and its text for a zoned place', () => {
    const day = makeDay({ title: 'Lisbon' });
    const data = buildDayList({ day, items: [makeItem({})], nowMin: 0 });
    expect(data.zone).toBe('Europe/Lisbon');
    expect(data.zoneText).toBe('Lisbon time');
  });

  it('buildDayList carries no zone for a place with none', () => {
    const day = makeDay({ title: 'Nowhereville' });
    const data = buildDayList({ day, items: [makeItem({})], nowMin: 0 });
    expect(data.zone).toBeNull();
    expect(data.zoneText).toBeNull();
  });
});

function installFakeDom(): void {
  const doc = {
    createElement: (tag: string) => new FakeElement(tag),
    createElementNS: (_ns: string, tag: string) => new FakeElement(tag),
    createTextNode: (text: string) => {
      const node = new FakeElement('#text');
      node.textContent = text;
      return node;
    },
    activeElement: null,
  };
  (globalThis as { document?: unknown }).document = doc;
  const g = globalThis as { HTMLButtonElement?: unknown; HTMLAnchorElement?: unknown };
  g.HTMLButtonElement = FakeElement;
  g.HTMLAnchorElement = FakeElement;
}

describe('journey header zone line', () => {
  it('states the zone in the journey day header for a zoned place', () => {
    installFakeDom();
    const container = new FakeElement('div');
    mountJourney(container as unknown as HTMLElement, {
      day: makeDay({ title: 'Lisbon' }),
      items: [makeItem({})],
      nowMin: 0,
    });
    expect(findByClass(container, 'journey__dayhead-zone').length).toBe(0);
    const span = findByClass(container, 'journey__dayhead-span');
    expect(span.length).toBe(1);
    expect(span[0].textContent).toBe('9:00 AM to 10:00 AM · Lisbon time');
  });

  it('renders nothing about a zone when the place has none', () => {
    installFakeDom();
    const container = new FakeElement('div');
    mountJourney(container as unknown as HTMLElement, {
      day: makeDay({ title: 'Nowhereville' }),
      items: [makeItem({})],
      nowMin: 0,
    });
    expect(findByClass(container, 'journey__dayhead-zone').length).toBe(0);
    const span = findByClass(container, 'journey__dayhead-span');
    expect(span[0].textContent).toBe('9:00 AM to 10:00 AM');
    expect(container.textContent).not.toContain('time');
  });
});

// BA502 style fictional flight: 06:40 UTC is 7:40 AM in London
// (BST) and 2:40 AM in New York (EDT) on Jun 11, 2027.
const DEP_UTC = '2027-06-11T06:40:00Z';

describe('flightZonedLabel', () => {
  it('names the endpoint zone after the local time', () => {
    expect(flightZonedLabel(DEP_UTC, 'LHR', 'London')).toBe(
      'Fri, Jun 11 · 7:40 AM Europe/London · London',
    );
  });

  it('adds the supplied second zone, labeled as device time, when it differs', () => {
    expect(
      flightZonedLabel(DEP_UTC, 'LHR', 'London', { secondZone: 'America/New_York' }),
    ).toBe(
      'Fri, Jun 11 · 7:40 AM Europe/London · London · Fri, Jun 11 · 2:40 AM America/New_York (device time)',
    );
  });

  it('adds no second label when the second zone is the local zone', () => {
    expect(flightZonedLabel(DEP_UTC, 'LHR', 'London', { secondZone: 'Europe/London' })).toBe(
      'Fri, Jun 11 · 7:40 AM Europe/London · London',
    );
  });

  it('adds no second label for an unknown second zone', () => {
    expect(flightZonedLabel(DEP_UTC, 'LHR', 'London', { secondZone: 'Nowhere/Zone' })).toBe(
      'Fri, Jun 11 · 7:40 AM Europe/London · London',
    );
  });

  it('keeps the day change marker against the reference end', () => {
    // Auckland to Los Angeles across the date line (see expansion.test.ts).
    expect(
      flightZonedLabel('2027-01-15T23:30:00.000Z', 'LAX', 'Los Angeles', {
        relativeTo: { iso: '2027-01-15T11:30:00.000Z', code: 'AKL', city: 'Auckland' },
      }),
    ).toBe('Fri, Jan 15 · 3:30 PM America/Los_Angeles · -1 day · Los Angeles');
  });

  it('returns null when the endpoint zone cannot be resolved', () => {
    expect(flightZonedLabel(DEP_UTC, 'ZZZ', 'Unlisted Town')).toBeNull();
  });
});

describe('expansion flight rows with a device zone', () => {
  function rowsByLabel(container: FakeElement): Map<string, string> {
    const labels = findAll(container, 'dt').map((el) => el.textContent);
    const values = findAll(container, 'dd').map((el) => el.textContent);
    const rows = new Map<string, string>();
    labels.forEach((label, i) => rows.set(label, values[i] ?? ''));
    return rows;
  }

  it('shows each instant in the local zone plus the device zone', () => {
    installFakeDom();
    const container = new FakeElement('div');
    const item = makeItem({
      kind: 'booking',
      title: 'Flight',
      booking: flightBooking({
        carrierName: 'British Airways',
        flightNumber: 'BA502',
        fromCode: 'LHR',
        fromCity: 'London',
        toCode: 'LIS',
        toCity: 'Lisbon',
        departureUtc: DEP_UTC,
        arrivalUtc: '2027-06-11T09:35:00Z',
      }),
    });
    mount(container as unknown as HTMLElement, { item, deviceZone: 'America/New_York' });
    const rows = rowsByLabel(container);
    expect(rows.get('Departs')).toBe(
      'Fri, Jun 11 · 7:40 AM Europe/London · London · Fri, Jun 11 · 2:40 AM America/New_York (device time)',
    );
    expect(rows.get('Arrives')).toBe(
      'Fri, Jun 11 · 10:35 AM Europe/Lisbon · Lisbon · Fri, Jun 11 · 5:35 AM America/New_York (device time)',
    );
  });
});

describe('deviceZone', () => {
  it('reports the runtime zone or null, and any named zone converts', () => {
    const zone = deviceZone();
    expect(zone === null || (typeof zone === 'string' && zone.length > 0)).toBe(true);
    if (zone !== null) {
      expect(utcToLocalInZone(zone, DEP_UTC)).not.toBeNull();
    }
    expect(utcToLocalInZone('Nowhere/Zone', DEP_UTC)).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import type { BookingDetails, Item } from '../src/core/types';
import { mount } from '../src/ui/expansion';
import { FakeElement, findAll } from './fake-dom';

// The detail card's Departs and Arrives rows read as local times at
// each endpoint's airport (local times fix, Nov 29, 2026): a traveler
// reads local times, and the ticket view already presents them that
// way. UTC survives only where no zone resolves for the endpoint,
// and then it keeps its explicit UTC label.

function installFakeDom(): void {
  const doc = {
    createElement: (tag: string) => new FakeElement(tag),
    createElementNS: (_ns: string, tag: string) => new FakeElement(tag),
    activeElement: null,
  };
  (globalThis as { document?: unknown }).document = doc;
  const g = globalThis as { HTMLButtonElement?: unknown; HTMLAnchorElement?: unknown };
  g.HTMLButtonElement = FakeElement;
  g.HTMLAnchorElement = FakeElement;
}

function makeItem(booking: Partial<BookingDetails>): Item {
  return {
    id: 'item_1',
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'booking',
    title: 'Flight',
    notes: '',
    startMin: 460,
    endMin: 635,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: {
      subtype: 'flight',
      provider: '',
      reference: '',
      address: '',
      cutoffs: [],
      ...booking,
    },
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 1,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'shared',
    createdAtISO: '2027-03-01T00:00:00Z',
  };
}

function rowsByLabel(container: FakeElement): Map<string, string> {
  const labels = findAll(container, 'dt').map((el) => el.textContent);
  const values = findAll(container, 'dd').map((el) => el.textContent);
  const rows = new Map<string, string>();
  labels.forEach((label, i) => rows.set(label, values[i] ?? ''));
  return rows;
}

function mountFlight(booking: Partial<BookingDetails>): Map<string, string> {
  installFakeDom();
  const container = new FakeElement('div');
  mount(container as unknown as HTMLElement, { item: makeItem(booking) });
  return rowsByLabel(container);
}

// The thin seed's BA502: stored in UTC as 06:40 and 09:35, which are
// 07:40 in London (BST) and 10:35 in Lisbon (WEST) on Jun 11, 2027.
const BA502: Partial<BookingDetails> = {
  carrierName: 'British Airways',
  flightNumber: 'BA502',
  fromCode: 'LHR',
  fromCity: 'London',
  toCode: 'LIS',
  toCity: 'Lisbon',
  departureUtc: '2027-06-11T06:40:00Z',
  arrivalUtc: '2027-06-11T09:35:00Z',
};

describe('expansion flight times', () => {
  it('renders both rows in the endpoint local time, labeled with its zone and city', () => {
    const rows = mountFlight(BA502);
    expect(rows.get('Departs')).toBe('Fri, Jun 11 · 7:40 AM Europe/London · London');
    expect(rows.get('Arrives')).toBe('Fri, Jun 11 · 10:35 AM Europe/Lisbon · Lisbon');
  });

  it('resolves the zone through the catalog city when the airport code is unmapped', () => {
    const rows = mountFlight({ ...BA502, toCode: 'ZZZ' });
    expect(rows.get('Arrives')).toBe('Fri, Jun 11 · 10:35 AM Europe/Lisbon · Lisbon');
  });

  it('falls back to labeled UTC only where no zone resolves', () => {
    const rows = mountFlight({
      ...BA502,
      fromCode: 'ZZZ',
      fromCity: 'Unlisted Town',
      toCode: 'YYY',
      toCity: 'Elsewhere',
    });
    expect(rows.get('Departs')).toBe('Jun 11, 2027, 6:40 AM UTC');
    expect(rows.get('Arrives')).toBe('Jun 11, 2027, 9:35 AM UTC');
  });
});

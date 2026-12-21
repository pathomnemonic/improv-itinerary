import { describe, expect, it } from 'vitest';
import type { Check, Day, Item } from '../src/core/types';
import { buildSearchIndex, searchTrip } from '../src/core/search';
import type { SearchGroup, SearchResult } from '../src/core/search';
import { readFileSync } from 'node:fs';
import { formatDate, mountSearchView } from '../src/ui/search';
import { FakeElement, installFakeDocument } from './fake-dom';

const TRIP = 'trip-1';

function makeItem(over: Partial<Item> & Pick<Item, 'id' | 'dayId' | 'kind' | 'title'>): Item {
  return {
    tripId: TRIP,
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    notes: '',
    status: 'planned',
    sortOrder: 0,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    costAmount: null,
    costCurrency: null,
    visibility: 'private',
    createdBy: 'u1',
    createdAtISO: '2025-04-01T10:00:00Z',
    ...over,
  };
}

function booking(over: NonNullable<Item['booking']>): NonNullable<Item['booking']> {
  return over;
}

function makeCheck(over: Partial<Check> & Pick<Check, 'id' | 'title'>): Check {
  return {
    tripId: TRIP,
    dayId: null,
    itemId: null,
    deadline: '2025-05-09',
    done: false,
    createdBy: 'u1',
    createdAtISO: '2025-04-01T10:00:00Z',
    ...over,
  };
}

const days: Day[] = [
  { id: 'd1', tripId: TRIP, date: '2025-05-10', title: 'Lisbon', note: '' },
  { id: 'd2', tripId: TRIP, date: '2025-05-11', title: 'Lisbon to London', note: '' },
];

const items: Item[] = [
  makeItem({ id: 'a1', dayId: 'd1', kind: 'anchor', title: 'Lunch in Alfama', startMin: 780 }),
  makeItem({
    id: 'b1',
    dayId: 'd1',
    kind: 'bench',
    title: 'Miradouro walk',
    notes: 'Viewpoints above Alfama',
    durationMin: 90,
    conditions: { weather: 'dry' },
    sortOrder: 1,
  }),
  makeItem({ id: 'b2', dayId: 'd1', kind: 'bench', title: 'Tile museum', notes: 'Rainy day option' }),
  makeItem({
    id: 'h1',
    dayId: 'd1',
    kind: 'booking',
    title: 'Stay in Lisbon',
    booking: booking({
      subtype: 'hotel',
      provider: 'Memmo',
      reference: 'HTL-88213',
      address: 'Travessa das Merceeiras 27, Alfama, Lisbon',
      cutoffs: [],
    }),
  }),
  makeItem({
    id: 'f1',
    dayId: 'd2',
    kind: 'booking',
    title: 'Flight to London',
    startMin: 600,
    booking: booking({
      subtype: 'flight',
      provider: 'TAP',
      reference: 'XK7Q2M',
      address: '',
      carrier: 'TP',
      carrierName: 'TAP Air Portugal',
      flightNumber: '1350',
      fromCode: 'LIS',
      toCode: 'LHR',
      fromCity: 'Lisbon',
      toCity: 'London',
      departureUtc: '2025-05-11T09:00:00Z',
      cutoffs: [],
    }),
  }),
];

const checks: Check[] = [
  makeCheck({ id: 'c1', dayId: 'd1', itemId: 'h1', title: 'Print hotel voucher', done: true }),
  makeCheck({ id: 'c2', dayId: 'd1', title: 'Book hotel airport transfer', done: false }),
];

const index = buildSearchIndex(days, items, checks);

function flat(groups: SearchGroup[]): SearchResult[] {
  return groups.flatMap((g) => g.results);
}

function ids(groups: SearchGroup[]): string[] {
  return flat(groups).map((r) => r.id);
}

describe('searchTrip', () => {
  it('finds a flight booking by flight number', () => {
    for (const q of ['TP1350', 'tp 1350', '1350']) {
      const groups = searchTrip(index, q);
      expect(ids(groups)).toEqual(['f1']);
      expect(groups[0].dayId).toBe('d2');
      expect(groups[0].date).toBe('2025-05-11');
      const fields = groups[0].results[0].matches.map((m) => m.field);
      expect(fields).toContain('flightNumber');
    }
  });

  it('finds bench and anchor items alike by place name', () => {
    const groups = searchTrip(index, 'Alfama');
    expect(ids(groups)).toEqual(['a1', 'h1', 'b1']);
  });

  it('excludes other kinds when a kind filter is applied', () => {
    const groups = searchTrip(index, 'Alfama', { kinds: ['bench'] });
    expect(ids(groups)).toEqual(['b1']);
  });

  it('excludes completed checks when the status filter excludes done', () => {
    const groups = searchTrip(index, 'hotel', { statuses: ['planned'] });
    expect(ids(groups)).toEqual(['h1', 'c2']);
  });

  it('returns an empty result for an empty query', () => {
    expect(searchTrip(index, '')).toEqual([]);
    expect(searchTrip(index, '   ')).toEqual([]);
  });
});

describe('searchTrip: non Latin and accented text', () => {
  const unicodeItems: Item[] = [
    makeItem({
      id: 'j1',
      dayId: 'd1',
      kind: 'anchor',
      title: '東京スカイツリー見学',
      startMin: 600,
    }),
    makeItem({
      id: 'u1',
      dayId: 'd1',
      kind: 'anchor',
      title: 'Café Central in Zürich',
      startMin: 700,
    }),
    makeItem({
      id: 'u2',
      dayId: 'd2',
      kind: 'booking',
      title: 'Stay in São Paulo',
      booking: booking({
        subtype: 'hotel',
        provider: 'Exemplo',
        reference: 'SP-1',
        address: 'Avenida Paulista 1000, São Paulo',
        cutoffs: [],
      }),
    }),
  ];
  const unicodeIndex = buildSearchIndex(days, unicodeItems, []);

  it('finds a Japanese titled booking by a Japanese query', () => {
    expect(ids(searchTrip(unicodeIndex, '東京'))).toEqual(['j1']);
    expect(ids(searchTrip(unicodeIndex, '東京スカイ'))).toEqual(['j1']);
  });

  it('finds accented names by their accented form', () => {
    expect(ids(searchTrip(unicodeIndex, 'café'))).toEqual(['u1']);
    expect(ids(searchTrip(unicodeIndex, 'zürich'))).toEqual(['u1']);
    expect(ids(searchTrip(unicodeIndex, 'são'))).toEqual(['u2']);
    expect(ids(searchTrip(unicodeIndex, 'são paulo'))).toEqual(['u2']);
  });

  it('keeps Latin prefix matching unchanged', () => {
    expect(ids(searchTrip(unicodeIndex, 'caf'))).toEqual(['u1']);
    expect(ids(searchTrip(unicodeIndex, 'zur'))).toEqual([]);
  });
});

describe('formatDate (search view)', () => {
  it('formats a valid date', () => {
    expect(formatDate('2025-05-10')).toBe('Sat, May 10');
  });

  it('falls back to the raw string for an impossible date instead of rolling over', () => {
    // The numeric Date constructor normalizes February 31 into
    // March; the view must show the stored string, unformatted,
    // rather than a different plausible date (slice 13, claim 6).
    expect(formatDate('2027-02-31')).toBe('2027-02-31');
    expect(formatDate('2027-13-01')).toBe('2027-13-01');
    expect(formatDate('2027-04-31')).toBe('2027-04-31');
  });

  it('reads a year below 100 as its own year, not 19xx', () => {
    // May 9 in the year 99 was a Saturday; in 1999 it was a
    // Sunday. The constructor's 0 to 99 mapping must not leak.
    expect(formatDate('0099-05-09')).toBe('Sat, May 9');
  });

  it('still formats the date part of a full timestamp', () => {
    expect(formatDate('2025-05-10T09:00:00Z')).toBe('Sat, May 10');
    expect(formatDate('2027-02-31T09:00:00Z')).toBe('2027-02-31T09:00:00Z');
  });
});

// Gate G-C6: search input type and result routing.
describe('search view rendering (G-C6)', () => {
  it('renders the search input as type="search"', () => {
    installFakeDocument();
    const root = document.createElement('div') as unknown as FakeElement;
    const handle = mountSearchView(root as unknown as HTMLElement, {
      index: buildSearchIndex([], [], []),
      onSelect: () => {},
    });
    const input = root.querySelector('input') as unknown as { type: string };
    expect(input).not.toBeNull();
    expect(input.type).toBe('search');
    handle.destroy();
  });

  it('passes both dayId and itemId to the onSelect callback', () => {
    installFakeDocument();
    const root = document.createElement('div') as unknown as FakeElement;
    let receivedDayId: string | null = null;
    let receivedItemId: string | null = null;
    const handle = mountSearchView(root as unknown as HTMLElement, {
      index,
      onSelect: (dayId: string | null, itemId: string | null) => {
        receivedDayId = dayId;
        receivedItemId = itemId;
      },
    });
    const input = root.querySelector('input') as unknown as FakeElement & { value: string };
    input.value = 'Alfama';
    input.dispatch('input', {});
    const button = root.querySelector('.search__result-button') as unknown as FakeElement;
    expect(button).not.toBeNull();
    button.click();
    expect(receivedDayId).toBe('d1');
    expect(receivedItemId).toBe('a1');
    handle.destroy();
  });

  it('the app search callback routes to the item element (source pin)', () => {
    const appSource = readFileSync(new URL('../src/ui/app.ts', import.meta.url), 'utf8');
    expect(appSource).toContain('onSelect: (dayId, itemId)');
    expect(appSource).toContain("document.getElementById('item-' + itemId)");
    expect(appSource).toContain('plan-item--highlight');
  });
});

import { describe, expect, it } from 'vitest';
import type { BookingDetails, Day, Item, Trip } from '../src/core/types';
import { buildLinePoster, POSTER_COLORS } from '../src/core/line-poster';
import { ShareSafetyError } from '../src/core/share';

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
    visibility: 'shared',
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
    date: '2027-04-03',
    title: '',
    note: '',
    ...overrides,
  };
}

const trip: Trip = {
  id: 'trip_1',
  title: 'Iberia in spring',
  startDate: '2027-04-03',
  endDate: '2027-04-07',
  destinations: ['Lisbon', 'Porto'],
  createdBy: 'wren',
  createdAtISO: '2027-03-01T00:00:00Z',
};

// Madrid to Lisbon to Porto to Madrid over five days: three places,
// Madrid visited twice.
function fixture(): { days: Day[]; items: Item[] } {
  const days = [
    makeDay({ id: 'day_1', date: '2027-04-03' }),
    makeDay({ id: 'day_2', date: '2027-04-04' }),
    makeDay({ id: 'day_3', date: '2027-04-05' }),
    makeDay({ id: 'day_4', date: '2027-04-06' }),
    makeDay({ id: 'day_5', date: '2027-04-07' }),
  ];
  const items = [
    makeItem({
      dayId: 'day_1',
      kind: 'booking',
      startMin: 570,
      booking: booking({
        subtype: 'flight',
        fromCode: 'MAD',
        fromCity: 'Madrid',
        toCode: 'LIS',
        toCity: 'Lisbon',
      }),
    }),
    makeItem({
      dayId: 'day_3',
      kind: 'booking',
      startMin: 480,
      booking: booking({ subtype: 'transport', fromCity: 'Lisbon', toCity: 'Porto' }),
    }),
    makeItem({
      dayId: 'day_5',
      kind: 'booking',
      startMin: 660,
      booking: booking({
        subtype: 'flight',
        fromCode: 'OPO',
        fromCity: 'Porto',
        toCode: 'MAD',
        toCity: 'Madrid',
      }),
    }),
  ];
  return { days, items };
}

function occurrences(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

describe('buildLinePoster', () => {
  it('produces a valid, print ready SVG document', () => {
    const { days, items } = fixture();
    const poster = buildLinePoster(trip, days, items);
    expect(poster.svg.startsWith('<svg')).toBe(true);
    expect(poster.svg.trimEnd().endsWith('</svg>')).toBe(true);
    expect(poster.svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    // A3 portrait, sized in millimetres for print.
    expect(poster.svg).toContain('viewBox="0 0 297 420"');
    expect(poster.svg).toContain('width="297mm"');
    expect(poster.svg).toContain('height="420mm"');
    expect(poster.widthMm).toBe(297);
    expect(poster.heightMm).toBe(420);
    // The app's color language: warm paper ground, coral line.
    expect(poster.svg).toContain('fill="' + POSTER_COLORS.paper + '"');
    expect(poster.svg).toContain(POSTER_COLORS.coralFrom);
    expect(poster.svg).toContain(POSTER_COLORS.coralTo);
    expect(poster.svg).toContain('font-family="sans-serif"');
  });

  it('labels every place exactly once, in visit order, with title and day count', () => {
    const { days, items } = fixture();
    const poster = buildLinePoster(trip, days, items);
    // Madrid is visited twice but gets one node, at its first visit.
    expect(poster.nodes.map((n) => n.city)).toEqual(['Madrid', 'Lisbon', 'Porto']);
    for (const place of ['Madrid', 'Lisbon', 'Porto']) {
      expect(occurrences(poster.svg, '>' + place + '<')).toBe(1);
    }
    const order = ['Madrid', 'Lisbon', 'Porto'].map((p) => poster.svg.indexOf('>' + p + '<'));
    expect(order[0]).toBeLessThan(order[1]);
    expect(order[1]).toBeLessThan(order[2]);
    // The only other text: the trip title and the day count. No dates.
    expect(poster.svg).toContain('>Iberia in spring<');
    expect(poster.svg).toContain('>5 days<');
    expect(poster.dayCount).toBe(5);
    expect(poster.dayCountLabel).toBe('5 days');
    expect(poster.svg).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    // A smooth path joins the nodes.
    expect(poster.pathD.startsWith('M ')).toBe(true);
    expect(poster.pathD).toContain(' C ');
    expect(poster.svg).toContain('<path d="' + poster.pathD + '"');
  });

  it('is deterministic: the same trip builds the identical poster', () => {
    const { days, items } = fixture();
    const a = buildLinePoster(trip, days, items);
    const b = buildLinePoster(trip, days, items);
    expect(a.svg).toBe(b.svg);
    expect(a.nodes).toEqual(b.nodes);
  });

  it('escapes the trip title as XML text', () => {
    const days = [makeDay({ id: 'day_1', date: '2027-04-03', title: 'Kyoto' })];
    const named: Trip = { ...trip, title: 'Tom & Ana <3 Kyoto' };
    const poster = buildLinePoster(named, days, []);
    expect(poster.svg).toContain('Tom &amp; Ana &lt;3 Kyoto');
    expect(poster.svg).not.toContain('<3');
  });

  it('draws a single place as one node with no path', () => {
    const days = [makeDay({ id: 'day_1', date: '2027-04-03' })];
    const items = [
      makeItem({
        dayId: 'day_1',
        kind: 'booking',
        title: 'Hotel in Kyoto',
        booking: booking({ subtype: 'hotel', address: '12 Sakura Lane, Kyoto' }),
      }),
    ];
    const poster = buildLinePoster(trip, days, items);
    expect(poster.nodes.length).toBe(1);
    expect(poster.nodes[0].city).toBe('Kyoto');
    expect(poster.pathD).toBe('');
    expect(poster.svg).not.toContain('<path');
    expect(poster.dayCountLabel).toBe('1 day');
  });

  it('fails closed on an unpublishable place name, like the trail', () => {
    const days = [makeDay({ id: 'day_1', date: '2027-04-03' })];
    const items = [
      makeItem({
        dayId: 'day_1',
        kind: 'booking',
        booking: booking({
          subtype: 'flight',
          fromCity: 'Madrid',
          toCity: 'Bangkok, budget $500',
        }),
      }),
    ];
    expect(() => buildLinePoster(trip, days, items)).toThrow(ShareSafetyError);
  });

  it('builds no line from day titles alone: no places, no nodes', () => {
    const days = [
      makeDay({ id: 'day_1', date: '2027-04-03', title: 'Day one' }),
      makeDay({ id: 'day_2', date: '2027-04-04', title: 'Day two' }),
    ];
    const poster = buildLinePoster(trip, days, []);
    expect(poster.nodes).toEqual([]);
    expect(poster.pathD).toBe('');
    expect(poster.svg).not.toContain('Day one');
  });
});

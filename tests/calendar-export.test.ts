import { describe, expect, it } from 'vitest';
import type { BookingDetails, Branch, Check, Day, Item, Trip } from '../src/core/types';
import {
  buildTripCalendar,
  escapeText,
  foldLine,
  formatDuration,
} from '../src/services/calendar-export';

const NOW = new Date('2025-05-20T12:00:00Z');

const trip: Trip = {
  id: 'trp_1',
  title: 'Lisbon, Porto; and more',
  startDate: '2025-06-01',
  endDate: '2025-06-03',
  destinations: ['Lisbon', 'Porto'],
  createdBy: 'usr_a',
  createdAtISO: '2025-05-01T00:00:00Z',
};

const day1: Day = { id: 'day_1', tripId: 'trp_1', date: '2025-06-01', title: 'Arrive', note: '' };
const day2: Day = { id: 'day_2', tripId: 'trp_1', date: '2025-06-02', title: 'Lisbon', note: '' };

function makeItem(overrides: Partial<Item>): Item {
  return {
    id: 'itm_x',
    tripId: 'trp_1',
    dayId: 'day_2',
    kind: 'anchor',
    title: 'Item',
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
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    visibility: 'shared',
    createdBy: 'usr_a',
    createdAtISO: '2025-05-01T00:00:00Z',
    ...overrides,
  };
}

function makeBooking(overrides: Partial<BookingDetails>): BookingDetails {
  return {
    subtype: 'other',
    provider: '',
    reference: '',
    address: '',
    cutoffs: [],
    ...overrides,
  };
}

function makeCheck(overrides: Partial<Check>): Check {
  return {
    id: 'chk_x',
    tripId: 'trp_1',
    dayId: null,
    itemId: null,
    title: 'Check',
    deadline: '2025-06-01',
    done: false,
    createdBy: 'usr_a',
    createdAtISO: '2025-05-01T00:00:00Z',
    ...overrides,
  };
}

function build(overrides: {
  items?: Item[];
  checks?: Check[];
  branches?: never[];
  viewerId?: string;
} = {}) {
  return buildTripCalendar(
    {
      trip,
      days: [day1, day2],
      items: overrides.items ?? [],
      branches: overrides.branches ?? [],
      checks: overrides.checks ?? [],
    },
    { now: NOW, viewerId: overrides.viewerId },
  );
}

function unfold(ics: string): string {
  return ics.replace(/\r\n /g, '');
}

function events(ics: string): string[] {
  return unfold(ics).split('BEGIN:VEVENT').slice(1);
}

function eventFor(ics: string, id: string): string {
  const ev = events(ics).find((e) => e.includes(`UID:${id}@daybench`));
  expect(ev).toBeDefined();
  return ev!;
}

describe('calendar export', () => {
  it('exports a flight as a UTC event', () => {
    const ics = build({
      items: [
        makeItem({
          id: 'itm_flight',
          dayId: 'day_1',
          kind: 'booking',
          title: 'Flight to Lisbon',
          booking: makeBooking({
            subtype: 'flight',
            provider: 'TP',
            reference: 'TP1023',
            address: '',
            carrier: 'TAP Air Portugal',
            flightNumber: 'TP1023',
            fromCity: 'Paris',
            fromCode: 'CDG',
            toCity: 'Lisbon',
            toCode: 'LIS',
            terminal: '1',
            departureUtc: '2025-06-01T16:05:00+02:00',
            arrivalUtc: '2025-06-01T18:15:00+01:00',
          }),
        }),
      ],
    });
    const ev = eventFor(ics, 'itm_flight');
    expect(ev).toContain('DTSTART:20250601T140500Z');
    expect(ev).toContain('DTEND:20250601T171500Z');
    expect(ev).not.toContain('TZID');
    expect(ev).toContain('LOCATION:Paris (CDG)\\, Terminal 1');
    expect(ev).toContain('DESCRIPTION:Flight: TAP Air Portugal TP1023\\nRoute: CDG to LIS');
  });

  it('renders a timed anchor in the day local time, with the day zone named', () => {
    // Day 2 is the Lisbon day (its title names the city, the same
    // derivation the Today header uses), so the event carries
    // Europe/Lisbon as its TZID instead of floating: a calendar that
    // imports it in another zone anchors the event and its reminders
    // in Lisbon's timeline. (Time math audit finding 8: this test
    // previously asserted the floating form, the defect itself.)
    const ics = build({
      items: [
        makeItem({
          id: 'itm_museum',
          title: 'Museum',
          startMin: 570,
          endMin: 660,
        }),
      ],
    });
    const ev = eventFor(ics, 'itm_museum');
    expect(ev).toContain('DTSTART;TZID=Europe/Lisbon:20250602T093000');
    expect(ev).toContain('DTEND;TZID=Europe/Lisbon:20250602T110000');
    expect(ev).not.toContain('DTSTART:20250602T093000Z');
    expect(ev).not.toContain('DTEND:20250602T110000Z');
  });

  it('a start only anchor exports a start only event: no DTEND, no invented length (R58-1)', () => {
    const ics = build({ items: [makeItem({ id: 'itm_start', title: 'Check in', startMin: 840, endMin: null, durationMin: null })] });
    const ev = eventFor(ics, 'itm_start');
    expect(ev).toContain('DTSTART;TZID=Europe/Lisbon:20250602T140000');
    expect(ev).not.toContain('DTEND');
    expect(ev).not.toContain('DURATION');
  });

  it('exports no event for a bench item', () => {
    const ics = build({
      items: [
        makeItem({
          id: 'itm_bench',
          kind: 'bench',
          title: 'Rainy backup',
          startMin: 600,
        }),
      ],
    });
    expect(events(ics)).toHaveLength(0);
  });

  it('adds a VALARM to a linked item for a check with a deadline', () => {
    const ics = build({
      items: [
        makeItem({
          id: 'itm_museum',
          title: 'Museum',
          startMin: 570,
        }),
      ],
      checks: [
        makeCheck({
          id: 'chk_passport',
          itemId: 'itm_museum',
          title: 'Check passport',
          deadline: '2025-06-01',
        }),
      ],
    });
    const ev = eventFor(ics, 'itm_museum');
    // Deadline 2025-06-01 at 9:00 is 1 day 30 minutes before 2025-06-02 at 9:30.
    expect(ev).toContain('BEGIN:VALARM');
    expect(ev).toContain('TRIGGER:-P1DT30M');
    expect(ev).toContain('DESCRIPTION:Check due: Check passport');
  });

  it('exports a check with no linked item as its own all-day event with an alarm', () => {
    const ics = build({
      checks: [
        makeCheck({
          id: 'chk_hotel',
          title: 'Book hotel',
          deadline: '2025-06-01',
        }),
      ],
    });
    const ev = eventFor(ics, 'chk_hotel');
    expect(ev).toContain('DTSTART;VALUE=DATE:20250601');
    expect(ev).toContain('DTEND;VALUE=DATE:20250602');
    expect(ev).toContain('SUMMARY:Check: Book hotel');
    expect(ev).toContain('BEGIN:VALARM');
    expect(ev).toContain('TRIGGER:PT9H');
  });

  it('never leaks checks of items the export leaves out', () => {
    const branch: Branch = {
      id: 'br_1',
      tripId: 'trp_1',
      dayId: 'day_2',
      label: 'Rain plan',
      scope: 'day',
      options: [
        { id: 'opt_a', label: 'A' },
        { id: 'opt_b', label: 'B' },
      ],
      selectedOptionId: 'opt_b',
      createdBy: 'usr_a',
    };
    const ics = buildTripCalendar(
      {
        trip,
        days: [day1, day2],
        branches: [branch],
        items: [
          makeItem({ id: 'itm_private', title: 'Private stop', visibility: 'private', startMin: 600 }),
          makeItem({ id: 'itm_dropped', title: 'Dropped stop', status: 'dropped', startMin: 600 }),
          makeItem({ id: 'itm_bench', title: 'Bench stop', kind: 'bench', startMin: 600 }),
          makeItem({
            id: 'itm_hidden',
            title: 'Hidden stop',
            branchId: 'br_1',
            branchOptionId: 'opt_a',
            startMin: 600,
          }),
          makeItem({ id: 'itm_untimed', title: 'Untimed stop' }),
        ],
        checks: [
          makeCheck({ id: 'chk_private', itemId: 'itm_private', title: 'Secret private check' }),
          makeCheck({ id: 'chk_dropped', itemId: 'itm_dropped', title: 'Secret dropped check' }),
          makeCheck({ id: 'chk_bench', itemId: 'itm_bench', title: 'Secret bench check' }),
          makeCheck({ id: 'chk_hidden', itemId: 'itm_hidden', title: 'Secret hidden check' }),
          makeCheck({ id: 'chk_trip', itemId: null, title: 'Trip level check' }),
          makeCheck({ id: 'chk_untimed', itemId: 'itm_untimed', title: 'Untimed item check' }),
        ],
      },
      { now: NOW },
    );
    for (const leaked of [
      'Secret private check',
      'Secret dropped check',
      'Secret bench check',
      'Secret hidden check',
    ]) {
      expect(ics).not.toContain(leaked);
    }
    // The trip level check keeps its standalone event, and the check on
    // a visible item that produced no timed event falls back to one too.
    expect(eventFor(ics, 'chk_trip')).toContain('SUMMARY:Check: Trip level check');
    expect(eventFor(ics, 'chk_untimed')).toContain('SUMMARY:Check: Untimed item check');
  });

  it('exports an untimed booking as an all-day event, and a stay as a multi-day event', () => {
    const ics = build({
      items: [
        makeItem({
          id: 'itm_hotel',
          dayId: 'day_1',
          kind: 'booking',
          title: 'Hotel',
          booking: makeBooking({
            subtype: 'hotel',
            provider: 'Hotel',
            reference: 'H1',
            checkInDate: '2025-06-01',
            checkOutDate: '2025-06-03',
          }),
        }),
      ],
    });
    const ev = eventFor(ics, 'itm_hotel');
    expect(ev).toContain('DTSTART;VALUE=DATE:20250601');
    expect(ev).toContain('DTEND;VALUE=DATE:20250603');
    expect(ev).toContain('TRANSP:TRANSPARENT');
  });

  it('skips a private item for another viewer', () => {
    const ics = build({
      items: [
        makeItem({
          id: 'itm_secret',
          startMin: 600,
          visibility: 'private',
          createdBy: 'usr_b',
        }),
      ],
      viewerId: 'usr_a',
    });
    expect(events(ics)).toHaveLength(0);
  });

  it('escapes text and folds long lines', () => {
    expect(escapeText('a\\b;c,d\ne')).toBe('a\\\\b\\;c\\,d\\ne');
    const long = 'x'.repeat(100);
    const folded = foldLine(long);
    expect(folded.length).toBeGreaterThan(1);
    expect(folded[0]).not.toContain(' ');
    for (const line of folded.slice(1)) {
      expect(line.startsWith(' ')).toBe(true);
      expect(line.slice(1)).not.toContain(' ');
    }
    expect(folded.map((l, idx) => (idx === 0 ? l : l.slice(1))).join('')).toBe(long);
    const ics = build({
      items: [
        makeItem({
          id: 'itm_long',
          title: 'Café, tour; ' + 'é'.repeat(80),
          notes: 'Line one\nLine two',
          startMin: 600,
        }),
      ],
    });
    const ev = eventFor(ics, 'itm_long');
    expect(ev).toContain('SUMMARY:Café\\, tour\\; ' + 'é'.repeat(80));
    expect(ev).toContain('DESCRIPTION:Line one\\nLine two');
    expect(foldLine('short')).toEqual(['short']);
    expect(unfold(ics)).toContain('X-WR-CALNAME:Lisbon\\, Porto\\; and more');
  });

  it('formats durations, including negatives and zero', () => {
    expect(formatDuration(0)).toBe('PT0M');
    expect(formatDuration(90)).toBe('PT1H30M');
    expect(formatDuration(1500)).toBe('P1DT1H');
    expect(formatDuration(-30)).toBe('-PT30M');
  });

  it('wraps the whole trip in a VCALENDAR with a stable DTSTAMP', () => {
    const ics = build({ items: [makeItem({ id: 'itm_a', startMin: 600 })] });
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('VERSION:2.0');
    expect(ics).toContain('PRODID:-//Improv Itinerary//Calendar Export//EN');
    expect(ics).toContain('DTSTAMP:20250520T120000Z');
    expect(ics).toContain('END:VCALENDAR');
    expect(ics.endsWith('\r\n')).toBe(true);
  });
});

describe('leave-by alarm', () => {
  it('a timed stop carries a Time to leave alarm before its start', () => {
    const ics = unfold(build({ items: [makeItem({ id: 'itm_lb', title: 'Castle', startMin: 600, endMin: 660 })] }));
    expect(ics).toContain('Time to leave for Castle');
    expect(ics).toMatch(/TRIGGER:-PT\d+M/);
  });
  it('an untimed stop has none', () => {
    const ics = unfold(build({ items: [makeItem({ id: 'itm_un', title: 'Loose' })] }));
    expect(ics).not.toContain('Time to leave for');
  });
});

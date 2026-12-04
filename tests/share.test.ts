import { describe, expect, it } from 'vitest';
import {
  assertShareSafe,
  sanitizeTripForShare,
  ShareSafetyError,
  type ShareFinding,
  type ShareFindingCategory,
  type ShareTrip,
} from '../src/core/share';
import type { BookingDetails, Day, Item, ItemKind, Trip } from '../src/core/types';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const TRIP: Trip = {
  id: 'trip_1',
  title: 'Japan with Sam, budget $4,200', // must never appear in the share view
  startDate: '2025-04-01',
  endDate: '2025-04-03',
  destinations: ['Tokyo'],
  createdBy: 'user_1',
  createdAtISO: '2025-01-01T00:00:00Z',
};

let seq = 0;

function makeDay(id: string, date: string, overrides: Partial<Day> = {}): Day {
  return { id, tripId: TRIP.id, date, title: '', note: '', ...overrides };
}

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
    dayId: 'day_1',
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
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'shared',
    createdAtISO: '2025-01-01T00:00:00Z',
    ...overrides,
  };
}

function expectBlocked(model: ShareTrip, category: ShareFindingCategory): ShareFinding[] {
  let err: unknown;
  try {
    assertShareSafe(model);
  } catch (e) {
    err = e;
  }
  expect(err).toBeInstanceOf(ShareSafetyError);
  const findings = (err as ShareSafetyError).findings;
  expect(findings.map((f) => f.category)).toContain(category);
  return [...findings];
}

const SHARE_ITEM_KEYS = ['endMin', 'fromCity', 'kind', 'startMin', 'title', 'toCity'];

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('sanitizeTripForShare + assertShareSafe', () => {
  it('clean trip: exact allowlisted model, secrets absent, passes the scan', () => {
    const trip: Trip = { ...TRIP, title: 'Japan with Sam, budget $4,200' };
    const days = [makeDay('day_2', '2025-04-02', { note: 'Cash ¥10,000' }), makeDay('day_1', '2025-04-01')];
    const items = [
      makeItem({
        dayId: 'day_1',
        kind: 'booking',
        title: 'Flight to Tokyo',
        startMin: 660,
        endMin: 1530,
        notes: 'Seat 32A, paid $1,180',
        costAmount: 1180,
        costCurrency: 'USD',
        booking: makeBooking({
          subtype: 'flight',
          provider: 'United',
          reference: 'K7QX2P',
          carrier: 'UA',
          flightNumber: 'UA7',
          fromCode: 'TUS',
          toCode: 'HND',
          fromCity: 'Tucson',
          toCity: 'Tokyo',
          terminal: 'B',
          departureUtc: '2025-04-01T18:00:00Z',
          cutoffs: [{ label: 'Online check in', atISO: '2025-03-31T18:00:00Z' }],
        }),
      }),
      makeItem({
        dayId: 'day_2',
        kind: 'anchor',
        title: 'Senso-ji temple walk',
        startMin: 600,
        endMin: 720,
      }),
      makeItem({
        dayId: 'day_2',
        kind: 'booking',
        title: 'Check in at the hotel',
        startMin: 900,
        booking: makeBooking({
          subtype: 'hotel',
          provider: 'Gracery',
          reference: 'HTL-88213',
          fromCity: 'Tokyo',
          toCity: 'Tokyo',
          address: '1-1 Asakusa',
        }),
      }),
      makeItem({
        dayId: 'day_2',
        kind: 'bench',
        title: 'Teamlab Borderless',
      }),
    ];
    const view = sanitizeTripForShare(trip, days, items);
    expect(view).toEqual({
      days: [
        {
          date: '2025-04-01',
          items: [
            { kind: 'booking', title: 'Flight to Tokyo', startMin: 660, endMin: 1530, fromCity: 'Tucson', toCity: 'Tokyo' },
          ],
        },
        {
          date: '2025-04-02',
          items: [
            { kind: 'anchor', title: 'Senso-ji temple walk', startMin: 600, endMin: 720, fromCity: null, toCity: null },
            { kind: 'booking', title: 'Check in at the hotel', startMin: 900, endMin: null, fromCity: 'Tokyo', toCity: 'Tokyo' },
            { kind: 'bench', title: 'Teamlab Borderless', startMin: null, endMin: null, fromCity: null, toCity: null },
          ],
        },
      ],
    });
    const wire = JSON.stringify(view);
    for (const secret of [
      'K7QX2P',
      'HTL-88213',
      '1180',
      '1,180',
      '3,800',
      '10,000',
      'Asakusa',
      'United',
      'Gracery',
      'UA7',
      'TUS',
      'HND',
      '32A',
      'Japan',
      'user_1',
      'trip_1',
      'item_',
    ]) {
      expect(wire).not.toContain(secret);
    }
    expect(() => assertShareSafe(view)).not.toThrow();
  });

  it('booking reference hidden in nested and smuggled fields never reaches the payload', () => {
    const booking = makeBooking({
      subtype: 'hotel',
      reference: '',
      cutoffs: [{ label: 'Free cancel, ref ZX9Q8W', atISO: '2025-03-30' }],
      roomType: 'Twin, conf 88123456',
    });
    Object.assign(booking, { extra: { confirmation: 'ZX9Q8W', pin: '88123456' } });
    const item = makeItem({
      kind: 'booking',
      title: 'Hotel stay',
      startMin: 960,
      booking,
    });
    Object.assign(item, { meta: { booking: { reference: 'ZX9Q8W' } } });
    const view = sanitizeTripForShare(TRIP, [makeDay('day_1', '2025-04-01')], [item]);
    const wire = JSON.stringify(view);
    expect(wire).not.toContain('ZX9Q8W');
    expect(wire).not.toContain('88123456');
    expect(Object.keys(view.days[0].items[0]).sort()).toEqual(SHARE_ITEM_KEYS);
    expect(() => assertShareSafe(view)).not.toThrow();
  });

  it('a price in notes (item, day, bench conditions) and cost fields never leaks', () => {
    const day = makeDay('day_1', '2025-04-01', { note: 'Bring €120 cash' });
    const item = makeItem({
      title: 'Sushi lunch',
      startMin: 720,
      endMin: 810,
      notes: 'Paid $340 deposit, balance 200 USD',
      costAmount: 340,
      costCurrency: 'USD',
    });
    const bench = makeItem({
      kind: 'bench',
      title: 'Onsen',
      conditions: { energy: 'low', note: 'about 50 dollars' },
    });
    const view = sanitizeTripForShare(TRIP, [day], [item, bench]);
    const wire = JSON.stringify(view);
    for (const s of ['340', '$', '€', '120', 'USD', 'deposit', 'dollars']) {
      expect(wire).not.toContain(s);
    }
    expect(() => assertShareSafe(view)).not.toThrow();
  });

  // Titles are allowlisted, so sanitizeTripForShare copies them verbatim and
  // cannot tell a phone number from a restaurant name. By design, the
  // assertShareSafe scan is the backstop: it runs on every share payload and
  // throws on any phone number it finds, even when the number is inside an
  // otherwise allowed title. This is the correct layering: the allowlist
  // decides which fields exist, and the scan decides whether their content
  // is safe to publish. Titles are allowed, phone numbers are not.
  it.each<[string, string]>([
    ['a plain number', 'Call 520-555-0142'],
    ['an international number', 'Call +44 20 7946 0958'],
    ['a parenthesised number', 'Call (520) 555-0142'],
    ['full width digits', 'Dinner, call ５２０-５５５-０１４２'],
    ['zero width split', 'Dinner, call 520\u200B-555\u200B-0142'],
  ])('a title containing a phone number (%s) is blocked by the scan', (_label, title) => {
    const view = sanitizeTripForShare(TRIP, [makeDay('day_1', '2025-04-01')], [makeItem({ title, startMin: 1140 })]);
    expect(view.days[0].items).toHaveLength(1); // the allowlist let it through
    expectBlocked(view, 'phone');
  });

  it('the error message masks matched content', () => {
    const view = sanitizeTripForShare(
      TRIP,
      [makeDay('day_1', '2025-04-01')],
      [makeItem({ title: 'Call +1 (520) 555-0142' })],
    );
    try {
      assertShareSafe(view);
      expect.unreachable('should have thrown');
    } catch (e) {
      expect((e as Error).message).not.toContain('555-0142');
    }
  });

  it.each<[ShareFindingCategory, string]>([
    ['currency', 'Dinner $340'],
    ['currency', 'Dinner €120'],
    ['currency', 'Dinner 120 EUR'],
    ['currency', 'Dinner 3,800 yen'],
    ['reference', 'Conf K7QX2P'],
    ['reference', 'Hotel conf HTL-88213'],
    ['reference', 'Conf 88123456'],
    ['email', 'Email ana@example.com'],
    ['phone', 'Call +1 (520) 555-0142'],
    ['phone', 'Call +44 20 7946 0958'],
    ['street-address', 'Meet at 123 Main St'],
    ['street-address', 'Meet at 12 Rue de la Paix'],
    ['street-address', 'Meet at Friedrichstraße 12'],
    ['street-address', 'Meet at PO Box 123'],
  ])('a title leaking %s is blocked by the scan', (category, title) => {
    const view = sanitizeTripForShare(TRIP, [makeDay('day_1', '2025-04-01')], [makeItem({ title })]);
    expectBlocked(view, category);
  });

  it('a hand built model with an unlisted nested field is rejected', () => {
    const smuggled = {
      days: [
        {
          date: '2025-04-01',
          items: [
            {
              kind: 'booking',
              title: 'Hotel',
              startMin: null,
              endMin: null,
              fromCity: null,
              toCity: null,
              booking: { provider: 'Acme' },
            },
          ],
        },
      ],
    } as unknown as ShareTrip;
    const findings = expectBlocked(smuggled, 'unexpected-field');
    expect(findings[0].match).toBe('days[0].items[0].booking');
  });

  it('withholds invalid dates, days from other trips, private, dropped and branch items', () => {
    const days = [
      makeDay('day_1', '2025-04-01'),
      makeDay('day_2', '2025-13-01'),
      makeDay('day_3', '2025-04-03', { tripId: 'trip_2' }),
      makeDay('day_1', '2025-04-01'),
    ];
    const items = [
      makeItem({ title: 'Kept' }),
      makeItem({ title: 'Private', visibility: 'private' }),
      makeItem({ title: 'Dropped', status: 'dropped' }),
      makeItem({ title: 'Branched', branchId: 'branch_1' }),
      makeItem({ title: 'Odd kind', kind: 'secret' as unknown as ItemKind }),
      makeItem({ title: 'No day', dayId: 'missing_day' }),
      makeItem({ title: 'Wrong trip', tripId: 'trip_2' }),
      makeItem({ title: 'Bad time', startMin: 'nine' as unknown as number, endMin: 99999 }),
      makeItem({ title: 'Odd date', dayId: 'day_2' }),
      makeItem({ title: 'Trip 2', dayId: 'day_3' }),
    ];
    const view = sanitizeTripForShare(TRIP, days, items);
    expect(view).toEqual({
      days: [
        {
          date: '2025-04-01',
          items: [{ kind: 'anchor', title: 'Kept', startMin: null, endMin: null, fromCity: null, toCity: null }],
        },
      ],
    });
    expect(() => assertShareSafe(view)).not.toThrow();
  });
});

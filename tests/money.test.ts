import { describe, expect, it } from 'vitest';
import { buildMoneyView, moneySummary } from '../src/core/money';
import type { BookingDetails, Day, Item, Trip } from '../src/core/types';

// ---------------------------------------------------------------------------
// Fixtures: two days, a flight and two stays in USD, an anchor in THB, a
// dropped booking, and one costed item with no currency. All data fictional.
// ---------------------------------------------------------------------------

const TRIP: Trip = {
  id: 'trip_test',
  title: 'Test Trip',
  startDate: '2027-03-01',
  endDate: '2027-03-02',
  destinations: ['Testville'],
  createdBy: 'user_1',
  createdAtISO: '2026-11-01T00:00:00Z',
};

const DAY1: Day = { id: 'day_1', tripId: TRIP.id, date: '2027-03-01', title: 'Arrival', note: '' };
const DAY2: Day = { id: 'day_2', tripId: TRIP.id, date: '2027-03-02', title: 'Second day', note: '' };
const DAY3: Day = { id: 'day_3', tripId: TRIP.id, date: '2027-03-03', title: 'No costs', note: '' };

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
    dayId: DAY1.id,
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
  title: 'Flight to Testville',
  costAmount: 300,
  costCurrency: 'usd',
  booking: makeBooking({ subtype: 'flight', provider: 'Test Air', reference: 'TESTF1' }),
});

const STAY_A = makeItem({
  kind: 'booking',
  title: 'Hotel Alpha',
  costAmount: 200,
  costCurrency: 'USD',
  booking: makeBooking({
    subtype: 'hotel',
    provider: 'TestStays',
    reference: 'TESTH1',
    checkInDate: '2027-03-01',
    checkOutDate: '2027-03-02',
    nights: 1,
  }),
});

const STAY_B = makeItem({
  kind: 'booking',
  dayId: DAY2.id,
  title: 'Hotel Beta',
  costAmount: 150,
  costCurrency: 'USD',
  booking: makeBooking({
    subtype: 'hotel',
    provider: 'TestStays',
    reference: 'TESTH2',
    checkInDate: '2027-03-02',
    checkOutDate: '2027-03-03',
    nights: 1,
  }),
});

const ANCHOR_THB = makeItem({
  kind: 'anchor',
  dayId: DAY2.id,
  title: 'Temple tour',
  costAmount: 900,
  costCurrency: 'THB',
});

const DROPPED_BOOKING = makeItem({
  kind: 'booking',
  title: 'Cancelled flight',
  costAmount: 999,
  costCurrency: 'USD',
  status: 'dropped',
  booking: makeBooking({ subtype: 'flight', reference: 'TESTX9' }),
});

const NO_CURRENCY = makeItem({
  kind: 'anchor',
  title: 'Mystery snack',
  costAmount: 12,
  costCurrency: null,
});

const ITEMS = [FLIGHT, STAY_A, STAY_B, ANCHOR_THB, DROPPED_BOOKING, NO_CURRENCY];
const DAYS = [DAY1, DAY2, DAY3];

function view(items: Item[] = ITEMS, days: Day[] = DAYS) {
  return buildMoneyView({ trip: TRIP, days, items });
}

// ---------------------------------------------------------------------------

describe('buildMoneyView spendByCurrency', () => {
  it('groups by currency and splits bookings from other items', () => {
    const v = view();
    expect(v.spendByCurrency).toEqual([
      { currency: 'THB', bookings: 0, other: 900, total: 900 },
      { currency: 'USD', bookings: 650, other: 0, total: 650 },
    ]);
  });

  it('normalizes currency codes and never guesses a missing currency', () => {
    const v = view();
    // FLIGHT was stored as lowercase 'usd' and lands in the USD bucket.
    expect(v.spendByCurrency.map((s) => s.currency)).toEqual(['THB', 'USD']);
    expect(v.missingCurrencyItemIds).toEqual([NO_CURRENCY.id]);
    expect(JSON.stringify(v.spendByCurrency)).not.toContain('12');
  });

  it('excludes dropped items from every figure', () => {
    const v = view();
    const usd = v.spendByCurrency.find((s) => s.currency === 'USD');
    expect(usd?.total).toBe(650); // not 650 + 999
    expect(v.spendingPriority.map((p) => p.title)).not.toContain('Cancelled flight');
    expect(v.spendByDay.flatMap((d) => d.totals).reduce((n, t) => n + t.amount, 0)).toBe(1550);
  });
});

describe('buildMoneyView spendItemsByCurrency', () => {
  it('itemises every currency total, the Other lump included', () => {
    const v = view();
    expect(v.spendItemsByCurrency.map((e) => e.currency)).toEqual(['THB', 'USD']);
    const thb = v.spendItemsByCurrency.find((e) => e.currency === 'THB');
    // The THB total is all "other" (an anchor, not a booking): the
    // item itself is listed, not just the lump figure.
    expect(thb?.items).toEqual([
      { itemId: ANCHOR_THB.id, title: 'Temple tour', date: '2027-03-02', amount: 900, booking: false },
    ]);
    const usd = v.spendItemsByCurrency.find((e) => e.currency === 'USD');
    expect(usd?.items.map((i) => [i.title, i.amount, i.booking])).toEqual([
      ['Flight to Testville', 300, true],
      ['Hotel Alpha', 200, true],
      ['Hotel Beta', 150, true],
    ]);
  });

  it('adds back up to the totals it itemises, bookings and other alike', () => {
    const v = view();
    for (const entry of v.spendItemsByCurrency) {
      const total = v.spendByCurrency.find((s) => s.currency === entry.currency);
      expect(entry.items.reduce((n, i) => n + i.amount, 0)).toBe(total?.total);
      expect(entry.items.filter((i) => i.booking).reduce((n, i) => n + i.amount, 0)).toBe(
        total?.bookings,
      );
      expect(entry.items.filter((i) => !i.booking).reduce((n, i) => n + i.amount, 0)).toBe(
        total?.other,
      );
    }
  });

  it('leaves dropped and currency-less items out', () => {
    const v = view();
    const titles = v.spendItemsByCurrency.flatMap((e) => e.items.map((i) => i.title));
    expect(titles).not.toContain('Cancelled flight');
    expect(titles).not.toContain('Mystery snack');
  });
});

describe('buildMoneyView balancesDue', () => {
  it('lists each stay with its recorded cost and the balance honestly unknown', () => {
    const v = view();
    expect(v.balancesDue).toHaveLength(2);
    const alpha = v.balancesDue[0];
    expect(alpha.title).toBe('Hotel Alpha');
    expect(alpha.date).toBe('2027-03-01');
    expect(alpha.recordedCost).toBe(200);
    expect(alpha.currency).toBe('USD');
    expect(alpha.balanceDue).toBeNull();
    expect(alpha.balanceKnown).toBe(false);
    expect(alpha.balanceCurrency).toBeNull();
    expect(alpha.nights).toBe(1);
    expect(v.stillDueByCurrency).toEqual([]);
    expect(v.balancesDue[1].title).toBe('Hotel Beta');
  });

  it('carries the night count a stay cost covers, null when the booking has none', () => {
    const longStay = makeItem({
      kind: 'booking',
      title: 'Hotel Long',
      costAmount: 390,
      costCurrency: 'EUR',
      booking: makeBooking({
        subtype: 'hotel',
        reference: 'TESTH3',
        checkInDate: '2027-03-01',
        checkOutDate: '2027-03-04',
        nights: 3,
      }),
    });
    const noNights = makeItem({
      kind: 'booking',
      title: 'Hotel Nonights',
      costAmount: 90,
      costCurrency: 'EUR',
      booking: makeBooking({ subtype: 'hotel', reference: 'TESTH4' }),
    });
    const v = view([longStay, noNights]);
    expect(v.balancesDue.find((b) => b.title === 'Hotel Long')?.nights).toBe(3);
    expect(v.balancesDue.find((b) => b.title === 'Hotel Nonights')?.nights).toBeNull();
    const line = moneySummary(v).find((l) => l.includes('Hotel Long'));
    expect(line).toContain('recorded cost 390.00 EUR · 3 nights');
  });

  it('does not list flights or dropped stays as balances', () => {
    const droppedStay = makeItem({
      kind: 'booking',
      title: 'Dropped hotel',
      costAmount: 80,
      costCurrency: 'USD',
      status: 'dropped',
      booking: makeBooking({ subtype: 'hotel', reference: 'TESTH9' }),
    });
    const v = view([...ITEMS, droppedStay]);
    expect(v.balancesDue.map((b) => b.title)).toEqual(['Hotel Alpha', 'Hotel Beta']);
  });
});

describe('buildMoneyView spendByDay', () => {
  it('includes every day of the trip in date order, cost free days with empty totals', () => {
    const v = view();
    expect(v.spendByDay.map((d) => d.date)).toEqual(['2027-03-01', '2027-03-02', '2027-03-03']);
    expect(v.spendByDay[0].totals).toEqual([{ currency: 'USD', amount: 500, itemCount: 2 }]);
    expect(v.spendByDay[0].missingCurrencyItemIds).toEqual([NO_CURRENCY.id]);
    expect(v.spendByDay[1].totals).toEqual([
      { currency: 'THB', amount: 900, itemCount: 1 },
      { currency: 'USD', amount: 150, itemCount: 1 },
    ]);
    // DAY3 carries no items at all: it is still a day of the trip, so
    // it appears with nothing logged rather than vanishing.
    expect(v.spendByDay[2].dayId).toBe(DAY3.id);
    expect(v.spendByDay[2].totals).toEqual([]);
    expect(v.spendByDay[2].missingCurrencyItemIds).toEqual([]);
  });
});

describe('buildMoneyView spendingPriority', () => {
  it('orders costed bookings by date, then amount descending', () => {
    const v = view();
    expect(v.spendingPriority.map((p) => [p.title, p.date, p.amount])).toEqual([
      ['Flight to Testville', '2027-03-01', 300],
      ['Hotel Alpha', '2027-03-01', 200],
      ['Hotel Beta', '2027-03-02', 150],
    ]);
  });
});

describe('buildMoneyView branch handling', () => {
  it('counts branch member items once, exactly as stored, with no branch logic', () => {
    const optionA = makeItem({
      kind: 'booking',
      title: 'Branch option A',
      costAmount: 100,
      costCurrency: 'USD',
      branchId: 'branch_1',
      branchOptionId: 'opt_a',
      booking: makeBooking({ subtype: 'tour', reference: 'TESTB1' }),
    });
    const optionB = makeItem({
      kind: 'booking',
      title: 'Branch option B',
      costAmount: 40,
      costCurrency: 'USD',
      branchId: 'branch_1',
      branchOptionId: 'opt_b',
      booking: makeBooking({ subtype: 'tour', reference: 'TESTB2' }),
    });
    const v = view([optionA, optionB]);
    // Both alternatives count, once each: 100 + 40, no selection applied.
    expect(v.spendByCurrency).toEqual([{ currency: 'USD', bookings: 140, other: 0, total: 140 }]);
  });
});

describe('buildMoneyView scoping and empty trips', () => {
  it('ignores items and days from other trips', () => {
    const foreign = makeItem({ tripId: 'trip_other', costAmount: 5000, costCurrency: 'USD' });
    const v = view([...ITEMS, foreign]);
    expect(v.spendByCurrency.find((s) => s.currency === 'USD')?.total).toBe(650);
  });

  it('returns empty collections for an empty trip', () => {
    const v = buildMoneyView({ trip: TRIP, days: [], items: [] });
    expect(v.balancesDue).toEqual([]);
    expect(v.spendByCurrency).toEqual([]);
    expect(v.spendByDay).toEqual([]);
    expect(v.spendingPriority).toEqual([]);
    expect(v.missingCurrencyItemIds).toEqual([]);
    expect(moneySummary(v)).toEqual([]);
  });
});

describe('moneySummary', () => {
  it('emits one line per currency and one per stay, no balance wording when none is recorded', () => {
    const lines = moneySummary(view());
    // Four content lines plus the missing currency disclosure for the
    // bench item that carries a cost with no currency (panel 24). No
    // Still due lines: neither stay carries a balance.
    expect(lines).toHaveLength(5);
    expect(lines[0]).toContain('THB 900.00 total');
    expect(lines[1]).toContain('USD 650.00 total');
    expect(lines[1]).toContain('650.00 bookings');
    const alpha = lines.find((l) => l.includes('Hotel Alpha'));
    expect(alpha).toContain('recorded cost 200.00 USD');
    // Silence beats a disclaimer: no balance is recorded, so no line
    // mentions a balance at all.
    expect(lines.join('\n')).not.toContain('balance');
    expect(lines.join('\n')).not.toContain('Still due');
    expect(lines[4]).toContain('1 item has a cost but no currency');
  });
});

describe('panel 24 money disclosures', () => {
  it('groups the priority list by currency within a date before amount', () => {
    const yen = makeItem({
      kind: 'booking',
      title: 'Big yen booking',
      costAmount: 50000,
      costCurrency: 'JPY',
      booking: makeBooking({ subtype: 'tour', reference: 'TESTJ1' }),
    });
    const usd = makeItem({
      kind: 'booking',
      title: 'Small dollar booking',
      costAmount: 40,
      costCurrency: 'USD',
      booking: makeBooking({ subtype: 'tour', reference: 'TESTU1' }),
    });
    const v = view([yen, usd]);
    // Same date: JPY group before USD group, so the raw 50000 never
    // ranks above the 40 as if it were worth more.
    expect(v.spendingPriority.map((p) => p.title)).toEqual([
      'Big yen booking',
      'Small dollar booking',
    ]);
  });

  it('discloses uncosted bookings and never prints a NaN recorded cost', () => {
    const free = makeItem({
      kind: 'booking',
      title: 'Uncosted tour',
      booking: makeBooking({ subtype: 'tour', reference: 'TESTF2' }),
    });
    const nanStay = makeItem({
      kind: 'booking',
      title: 'Hotel Broken',
      costAmount: Number.NaN,
      costCurrency: 'USD',
      booking: makeBooking({ subtype: 'hotel', reference: 'TESTN1' }),
    });
    const v = view([free, nanStay]);
    expect(v.uncostedBookings).toBe(2);
    expect(v.balancesDue[0].recordedCost).toBeNull();
    const lines = moneySummary(v);
    expect(lines.join('\n')).not.toContain('NaN');
    expect(lines.some((l) => l.includes('2 bookings have no cost recorded'))).toBe(true);
  });

  it('reconciles spend on items attached to no day', () => {
    const orphan = makeItem({
      kind: 'anchor',
      title: 'Orphan cost',
      dayId: 'day_gone',
      costAmount: 25,
      costCurrency: 'USD',
    });
    const v = view([orphan]);
    expect(v.spendNotOnAnyDay.totals).toEqual([
      { currency: 'USD', amount: 25, itemCount: 1 },
    ]);
    expect(moneySummary(v).some((l) => l.includes('not attached to any day'))).toBe(true);
    expect(v.branchOptionTotal).toBe(0);
    expect(v.benchTotal).toBe(0);
  });
});

describe('money amounts always render exactly two decimals', () => {
  it('keeps the trailing zero on a one decimal total and pads a whole total', () => {
    const oneDecimal = makeItem({
      kind: 'booking',
      title: 'One decimal booking',
      costAmount: 10.1,
      costCurrency: 'USD',
      booking: makeBooking({ subtype: 'tour', reference: 'TESTD1' }),
    });
    const lines = moneySummary(view([oneDecimal]));
    expect(lines[0]).toContain('USD 10.10 total');
    expect(lines[0]).toContain('10.10 bookings');
    expect(lines[0]).not.toContain('10.1 bookings');

    const whole = makeItem({
      kind: 'booking',
      title: 'Whole amount booking',
      costAmount: 30,
      costCurrency: 'USD',
      booking: makeBooking({ subtype: 'tour', reference: 'TESTD2' }),
    });
    expect(moneySummary(view([whole]))[0]).toContain('USD 30.00 total');
  });
});

import { describe, expect, it } from 'vitest';
import { buildBudgetView, categoryForItem } from '../src/core/budget';
import { parseEcbRates } from '../src/core/ecb';
import type { Day, Expense, Item, Trip } from '../src/core/types';

// Trip budget view (money completion): planned versus spent per day
// and per category, converted to the home currency at ECB rates.
// All trips, people, and amounts fictional.

const TRIP: Trip = {
  id: 'trip_1',
  title: 'Budget Trip',
  startDate: '2027-05-14',
  endDate: '2027-05-15',
  destinations: ['Testville'],
  createdBy: 'user_1',
  createdAtISO: '2027-01-01T00:00:00Z',
};

const DAYS: Day[] = [
  { id: 'day_1', tripId: 'trip_1', date: '2027-05-14', title: 'One', note: '' },
  { id: 'day_2', tripId: 'trip_1', date: '2027-05-15', title: 'Two', note: '' },
];

let seq = 0;

function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'booking',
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
    createdBy: 'user_1',
    visibility: 'shared',
    createdAtISO: '2027-01-01T00:00:00Z',
    ...overrides,
  };
}

function makeExpense(overrides: Partial<Expense> = {}): Expense {
  seq += 1;
  return {
    id: 'exp_' + seq,
    tripId: 'trip_1',
    dayId: null,
    date: '2027-05-14',
    title: 'Expense ' + seq,
    category: 'food',
    amountCents: 3000,
    currency: 'EUR',
    paidById: 'owner',
    shareMode: 'equal',
    shares: [{ memberId: 'owner' }],
    createdBy: 'user_1',
    createdAtISO: '2027-05-14T12:00:00Z',
    ...overrides,
  };
}

const TABLE = parseEcbRates(
  '<Cube><Cube time="2027-05-14"><Cube currency="USD" rate="1.0800"/></Cube>' +
    '<Cube time="2027-05-15"><Cube currency="USD" rate="1.0800"/></Cube></Cube>',
);

describe('categoryForItem', () => {
  it('maps booking subtypes and kinds onto the shared categories', () => {
    const booking = (subtype: Item['booking']): Item =>
      makeItem({ kind: 'booking', booking: subtype });
    const details = (subtype: string) =>
      ({
        subtype,
        provider: '',
        reference: '',
        address: '',
        cutoffs: [],
      }) as Item['booking'];
    expect(categoryForItem(booking(details('hotel')))).toBe('lodging');
    expect(categoryForItem(booking(details('flight')))).toBe('transport');
    expect(categoryForItem(booking(details('transport')))).toBe('transport');
    expect(categoryForItem(booking(details('tour')))).toBe('activities');
    expect(categoryForItem(booking(details('other')))).toBe('other');
    expect(categoryForItem(makeItem({ kind: 'anchor', booking: null }))).toBe('activities');
    expect(categoryForItem(makeItem({ kind: 'bench', booking: null }))).toBe('other');
  });
});

describe('buildBudgetView', () => {
  const hotel = makeItem({
    dayId: 'day_1',
    costAmount: 300,
    costCurrency: 'EUR',
    booking: {
      subtype: 'hotel',
      provider: '',
      reference: '',
      address: '',
      cutoffs: [],
    } as Item['booking'],
  });
  const tourDone = makeItem({
    dayId: 'day_1',
    kind: 'anchor',
    status: 'done',
    costAmount: 50,
    costCurrency: 'EUR',
  });
  const flightUsd = makeItem({
    dayId: 'day_2',
    costAmount: 108,
    costCurrency: 'USD',
    booking: {
      subtype: 'flight',
      provider: '',
      reference: '',
      address: '',
      cutoffs: [],
    } as Item['booking'],
  });
  const benchIdea = makeItem({ kind: 'bench', costAmount: 999, costCurrency: 'EUR' });
  const dropped = makeItem({ status: 'dropped', costAmount: 999, costCurrency: 'EUR' });
  const noCurrency = makeItem({ costAmount: 40, costCurrency: null });
  const dinner = makeExpense({ date: '2027-05-15', amountCents: 3000, currency: 'EUR' });
  const offTrip = makeExpense({ date: '2027-05-20', amountCents: 1000, currency: 'EUR' });

  const view = buildBudgetView({
    trip: TRIP,
    days: DAYS,
    items: [hotel, tourDone, flightUsd, benchIdea, dropped, noCurrency],
    expenses: [dinner, offTrip],
    homeCurrency: 'EUR',
    table: TABLE,
  });

  it('counts planned items and spent actuals per day', () => {
    const day1 = view.days.find((d) => d.date === '2027-05-14');
    const day2 = view.days.find((d) => d.date === '2027-05-15');
    // Day 1: hotel 300 planned plus the tour 50 planned; the done
    // tour is also the day's spent.
    expect(day1?.plannedCents).toBe(35000);
    expect(day1?.spentCents).toBe(5000);
    // Day 2: the flight converts from 108.00 USD at 1.08 to 100.00 EUR
    // planned; dinner 30.00 EUR spent.
    expect(day2?.plannedCents).toBe(10000);
    expect(day2?.spentCents).toBe(3000);
  });

  it('counts planned and spent per category in the home currency', () => {
    const byCategory = new Map(view.categories.map((c) => [c.category, c]));
    expect(byCategory.get('lodging')?.plannedCents).toBe(30000);
    expect(byCategory.get('transport')?.plannedCents).toBe(10000);
    expect(byCategory.get('activities')?.plannedCents).toBe(5000);
    expect(byCategory.get('activities')?.spentCents).toBe(5000);
    // Dinner plus the off trip expense both land in food.
    expect(byCategory.get('food')?.spentCents).toBe(4000);
    expect(view.totals.plannedCents).toBe(45000);
    // Spent: the done tour (50.00) plus both expenses (30.00 + 10.00).
    expect(view.totals.spentCents).toBe(9000);
  });

  it('discloses what the totals cannot hold', () => {
    expect(view.expensesOffTripDays).toBe(1);
    expect(view.missingCurrencyItemIds).toEqual([noCurrency.id]);
    // Bench ideas and dropped items are in no total.
    expect(view.totals.plannedCents).not.toBe(45000 + 99900);
  });

  it('reports the ECB dates its conversions used', () => {
    const day2 = view.days.find((d) => d.date === '2027-05-15');
    expect(day2?.rateDates).toEqual(['2027-05-15']);
  });

  it('leaves amounts unconverted, in their own currency, when no rate exists', () => {
    const thb = makeExpense({ amountCents: 5000, currency: 'THB', date: '2027-05-14' });
    const v = buildBudgetView({
      trip: TRIP,
      days: DAYS,
      items: [],
      expenses: [thb],
      homeCurrency: 'EUR',
      table: TABLE,
    });
    expect(v.totals.spentCents).toBe(0);
    expect(v.totals.unconvertedSpent).toEqual([{ currency: 'THB', amountCents: 5000 }]);
  });

  it('shows native totals and null home totals when no home currency is chosen', () => {
    const v = buildBudgetView({
      trip: TRIP,
      days: DAYS,
      items: [hotel],
      expenses: [dinner],
      homeCurrency: null,
      table: TABLE,
    });
    expect(v.totals.plannedCents).toBeNull();
    expect(v.totals.unconvertedPlanned).toEqual([{ currency: 'EUR', amountCents: 30000 }]);
    expect(v.totals.unconvertedSpent).toEqual([{ currency: 'EUR', amountCents: 3000 }]);
  });
});

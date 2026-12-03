import { describe, expect, it } from 'vitest';
import { buildBudgetView } from '../src/core/budget';
import { parseAmountToCents } from '../src/core/expenses';
import { buildMoneyView } from '../src/core/money';
import {
  parseStatementAmountToCents,
  parseStatementCsv,
  parseStatementDate,
} from '../src/core/statement';
import type { Day, Expense, Item, Trip } from '../src/core/types';

// Pass 3 slice 05 settlements (Claude Opus 4.6 review, verified against
// the code): branch contingent money disclosure in the Money view, the
// budget view's duplicate spend disclosure, the deliberate bench
// difference between the two views, the statement amount parser's
// distinct name, and file level slash date detection. All trips,
// people, and amounts fictional.

const TRIP: Trip = {
  id: 'trip_1',
  title: 'Pass Three Trip',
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

describe('pass3 slice05 #2: branch contingent money is disclosed in money, not only as an item count', () => {
  it('sums live branch item costs per currency beside branchOptionTotal', () => {
    const items = [
      makeItem({ branchId: 'branch_1', costAmount: 100, costCurrency: 'EUR' }),
      makeItem({ branchId: 'branch_1', costAmount: 50, costCurrency: 'EUR' }),
      makeItem({ branchId: 'branch_2', costAmount: 20, costCurrency: 'USD' }),
      makeItem({ costAmount: 999, costCurrency: 'EUR' }),
      makeItem({ branchId: 'branch_1', costAmount: 70, costCurrency: 'EUR', status: 'dropped' }),
    ];
    const view = buildMoneyView({ trip: TRIP, days: DAYS, items });
    expect(view.branchOptionTotal).toBe(3);
    expect(view.branchSpendByCurrency).toEqual([
      { currency: 'EUR', amount: 150, itemCount: 2 },
      { currency: 'USD', amount: 20, itemCount: 1 },
    ]);
  });
});

describe('pass3 slice05 #7: a spend recorded as both a done item and a ledger expense is disclosed as a likely duplicate', () => {
  const hotel = makeItem({
    id: 'item_hotel',
    kind: 'booking',
    status: 'done',
    costAmount: 200,
    costCurrency: 'EUR',
    booking: {
      subtype: 'hotel',
      provider: '',
      reference: '',
      address: '',
      cutoffs: [],
    },
  });

  it('pairs the done item with the matching expense and keeps both in spent, as documented', () => {
    const expense = makeExpense({
      id: 'exp_hotel',
      category: 'lodging',
      amountCents: 20000,
      currency: 'EUR',
      date: '2027-05-14',
    });
    const view = buildBudgetView({
      trip: TRIP,
      days: DAYS,
      items: [hotel],
      expenses: [expense],
      homeCurrency: 'EUR',
      table: null,
    });
    expect(view.possibleDuplicateSpends).toEqual([
      { itemId: 'item_hotel', expenseId: 'exp_hotel' },
    ]);
    // The documented definition of spent counts both records; the pair
    // above is the warning, not a silent deduction.
    expect(view.totals.spentCents).toBe(40000);
  });

  it('does not pair an expense that differs in amount or date', () => {
    const otherAmount = makeExpense({
      category: 'lodging',
      amountCents: 15000,
      currency: 'EUR',
      date: '2027-05-14',
    });
    const otherDate = makeExpense({
      category: 'lodging',
      amountCents: 20000,
      currency: 'EUR',
      date: '2027-05-15',
    });
    const view = buildBudgetView({
      trip: TRIP,
      days: DAYS,
      items: [hotel],
      expenses: [otherAmount, otherDate],
      homeCurrency: 'EUR',
      table: null,
    });
    expect(view.possibleDuplicateSpends).toEqual([]);
  });
});

describe('pass3 slice05 #8: the bench difference between the Money and Budget views is deliberate', () => {
  it('money totals include a costed bench idea; budget planned excludes it', () => {
    const bench = makeItem({ kind: 'bench', costAmount: 999, costCurrency: 'EUR' });
    const money = buildMoneyView({ trip: TRIP, days: DAYS, items: [bench] });
    expect(money.benchTotal).toBe(1);
    expect(money.spendByCurrency).toEqual([
      { currency: 'EUR', bookings: 0, other: 999, total: 999 },
    ]);
    const budget = buildBudgetView({
      trip: TRIP,
      days: DAYS,
      items: [bench],
      expenses: [],
      homeCurrency: 'EUR',
      table: null,
    });
    expect(budget.totals.plannedCents).toBe(0);
    expect(budget.totals.spentCents).toBe(0);
  });
});

describe('pass3 slice05 #4: the statement amount parser carries its own name and contract', () => {
  it('reads printed statement amounts the traveler typed parser refuses', () => {
    expect(parseStatementAmountToCents('-49,99')).toBe(-4999);
    expect(parseStatementAmountToCents('$1,234.56')).toBe(123456);
    // The expenses parser is a different contract on purpose: plain
    // non negative decimals only.
    expect(parseAmountToCents('-49,99')).toBeNull();
    expect(parseAmountToCents('1,234.56')).toBeNull();
  });
});

describe('pass3 slice05 #10: a statement file proves its own slash date convention', () => {
  it('reads ambiguous rows day first when one row can only be day first', () => {
    const csv = [
      'Date,Description,Amount',
      '05/06/2027,NOODLE HOUSE TESTVILLE,-24.50',
      '13/06/2027,METRO CARD KIOSK,-7.25',
    ].join('\n');
    const parsed = parseStatementCsv(csv, 'EUR');
    expect(parsed.error).toBeNull();
    expect(parsed.spends.map((r) => r.date)).toEqual(['2027-06-05', '2027-06-13']);
  });

  it('keeps month first when a row can only be month first', () => {
    const csv = [
      'Date,Description,Amount',
      '05/06/2027,NOODLE HOUSE TESTVILLE,-24.50',
      '06/13/2027,METRO CARD KIOSK,-7.25',
    ].join('\n');
    const parsed = parseStatementCsv(csv, 'USD');
    expect(parsed.error).toBeNull();
    expect(parsed.spends.map((r) => r.date)).toEqual(['2027-05-06', '2027-06-13']);
  });

  it('a lone ambiguous date still reads month first unless an order is given', () => {
    expect(parseStatementDate('05/06/2027')).toBe('2027-05-06');
    expect(parseStatementDate('05/06/2027', 'DMY')).toBe('2027-06-05');
    expect(parseStatementDate('13/06/2027', 'MDY')).toBe('2027-06-13');
  });
});

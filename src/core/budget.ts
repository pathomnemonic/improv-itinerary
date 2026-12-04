// Trip budget view (money completion). Pure functions, no I/O.
// Planned versus spent, per day and per category, in the trip's home
// currency: planned is what the plan commits to (live items with a
// cost, bench ideas excluded since they are not commitments), spent
// is what has actually gone out (done items plus the expense ledger).
// A done item counts on both sides: it was planned, and it was spent.
//
// One consequence of that definition: a spend recorded in BOTH places
// (a booking marked done, and the same payment logged in the expense
// ledger) counts twice in spent. There is no link between an expense
// and an item, so the view cannot prove two records are one spend and
// never deduplicates on a guess; instead it discloses the likely
// pairs in possibleDuplicateSpends below, for the surface to warn
// about. Bench items are excluded here even though the Money view
// (core/money.ts) includes their costs in its totals: that view
// answers "every recorded cost", this one "commitments versus
// actuals". The difference is deliberate and pinned by
// tests/pass3-slice05-money-budget.test.ts.
//
// CONVERSION: amounts are summed per currency inside a bucket first
// and converted once per currency (the fx.ts rule: converting line by
// line would round repeatedly and drift), at the ECB rate for the
// bucket's date: a day row converts at that day's date, a category
// row and the totals convert at the trip's end date, since a category
// spans the trip. A currency with no ECB rate is never estimated: its
// amounts ride on the bucket as unconverted totals, in their own
// currency, exactly like the Money view's missing currency
// disclosures. With no home currency chosen there is nothing to
// convert into, so home totals are null and every amount rides as
// unconverted.

import { convertCentsEcb, type EcbRateTable } from './ecb';
import type { Day, Expense, ExpenseCategory, Item, Trip } from './types';

export function categoryForItem(item: Item): ExpenseCategory {
  if (item.kind === 'booking') {
    switch (item.booking?.subtype) {
      case 'hotel':
        return 'lodging';
      case 'flight':
      case 'transport':
        return 'transport';
      case 'tour':
        return 'activities';
      default:
        return 'other';
    }
  }
  if (item.kind === 'anchor') return 'activities';
  return 'other';
}

export interface UnconvertedTotal {
  currency: string;
  amountCents: number;
}

export interface BudgetBucket {
  /** Home currency totals; null when no home currency is chosen. */
  plannedCents: number | null;
  /** The planned total with every range item at its top end. Equals
   *  plannedCents when nothing is a range; null when no home currency. */
  plannedMaxCents: number | null;
  spentCents: number | null;
  /** Native amounts no ECB rate could convert, per currency. */
  unconvertedPlanned: UnconvertedTotal[];
  unconvertedSpent: UnconvertedTotal[];
  /** Published ECB dates the conversions in this bucket used. */
  rateDates: string[];
}

export interface BudgetDayRow extends BudgetBucket {
  dayId: string;
  date: string;
}

export interface BudgetCategoryRow extends BudgetBucket {
  category: ExpenseCategory;
}

export interface BudgetView {
  tripId: string;
  homeCurrency: string | null;
  days: BudgetDayRow[];
  categories: BudgetCategoryRow[];
  totals: BudgetBucket;
  /** Done items and ledger expenses that look like the same spend
   *  recorded in both places: same category, currency, amount, and
   *  date. Both records are inside spent (see the header), so each
   *  pair names a spend the totals likely count twice. Disclosed for
   *  the surface to warn about, never silently deduplicated. */
  possibleDuplicateSpends: { itemId: string; expenseId: string }[];
  /** Expenses dated outside the trip's days: in the category rows
   *  and totals, in no day row, disclosed here. */
  expensesOffTripDays: number;
  /** Items carrying a cost but no currency; in no total anywhere. */
  missingCurrencyItemIds: string[];
  /** Ledger rows with an unusable amount or currency; in no total. */
  skippedExpenseIds: string[];
}

interface BucketAcc {
  planned: Map<string, number>;
  plannedMax: Map<string, number>;
  spent: Map<string, number>;
}

function newAcc(): BucketAcc {
  return { planned: new Map(), plannedMax: new Map(), spent: new Map() };
}

function add(acc: Map<string, number>, currency: string, cents: number): void {
  acc.set(currency, (acc.get(currency) ?? 0) + cents);
}

function finalizeBucket(
  acc: BucketAcc,
  date: string,
  homeCurrency: string | null,
  table: EcbRateTable | null,
): BudgetBucket {
  const rateDates = new Set<string>();
  const convertSide = (side: Map<string, number>): { home: number | null; unconverted: UnconvertedTotal[] } => {
    if (homeCurrency === null) {
      return {
        home: null,
        unconverted: Array.from(side.entries())
          .map(([currency, amountCents]) => ({ currency, amountCents }))
          .sort((a, b) => a.currency.localeCompare(b.currency)),
      };
    }
    let home = 0;
    const unconverted: UnconvertedTotal[] = [];
    for (const [currency, amountCents] of side) {
      if (amountCents === 0) continue;
      if (currency === homeCurrency) {
        home += amountCents;
        continue;
      }
      const converted = table ? convertCentsEcb(amountCents, currency, homeCurrency, date, table) : null;
      if (converted) {
        home += converted.cents;
        rateDates.add(converted.rateDate);
      } else {
        unconverted.push({ currency, amountCents });
      }
    }
    return { home, unconverted: unconverted.sort((a, b) => a.currency.localeCompare(b.currency)) };
  };
  const planned = convertSide(acc.planned);
  const plannedMax = convertSide(acc.plannedMax);
  const spent = convertSide(acc.spent);
  return {
    plannedCents: planned.home,
    plannedMaxCents: plannedMax.home,
    spentCents: spent.home,
    unconvertedPlanned: planned.unconverted,
    unconvertedSpent: spent.unconverted,
    rateDates: Array.from(rateDates).sort(),
  };
}

function normalizeCurrency(code: string | null): string | null {
  if (typeof code !== 'string') return null;
  const trimmed = code.trim().toUpperCase();
  return /^[A-Z]{3}$/.test(trimmed) ? trimmed : null;
}

export function buildBudgetView(input: {
  trip: Trip;
  days: readonly Day[];
  items: readonly Item[];
  expenses: readonly Expense[];
  homeCurrency: string | null;
  table: EcbRateTable | null;
}): BudgetView {
  const { trip } = input;
  const homeCurrency = normalizeCurrency(input.homeCurrency);
  const days = input.days
    .filter((d) => d.tripId === trip.id)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const dayAcc = new Map<string, BucketAcc>(days.map((d) => [d.id, newAcc()]));
  const dayByDate = new Map(days.map((d) => [d.date, d] as const));
  const categoryAcc = new Map<ExpenseCategory, BucketAcc>();
  const totalsAcc = newAcc();
  const missingCurrencyItemIds: string[] = [];
  const skippedExpenseIds: string[] = [];
  const possibleDuplicateSpends: { itemId: string; expenseId: string }[] = [];
  // Done items' spent records, kept for the duplicate pairing below:
  // category, currency, cents, and the item's day date.
  const doneSpends: {
    itemId: string;
    category: ExpenseCategory;
    currency: string;
    cents: number;
    date: string | null;
  }[] = [];
  const dayDateById = new Map(days.map((d) => [d.id, d.date] as const));
  let expensesOffTripDays = 0;

  const accFor = (category: ExpenseCategory): BucketAcc => {
    let acc = categoryAcc.get(category);
    if (!acc) {
      acc = newAcc();
      categoryAcc.set(category, acc);
    }
    return acc;
  };

  for (const item of input.items) {
    if (item.tripId !== trip.id) continue;
    if (item.status === 'dropped' || item.kind === 'bench') continue;
    if (item.costAmount === null || !Number.isFinite(item.costAmount)) continue;
    const currency = normalizeCurrency(item.costCurrency);
    if (currency === null) {
      missingCurrencyItemIds.push(item.id);
      continue;
    }
    const cents = Math.round(item.costAmount * 100);
    const category = categoryForItem(item);
    const maxRaw = item.costMaxAmount;
    const maxCents =
      typeof maxRaw === 'number' && Number.isFinite(maxRaw) && maxRaw > item.costAmount
        ? Math.round(maxRaw * 100)
        : cents;
    add(accFor(category).planned, currency, cents);
    add(accFor(category).plannedMax, currency, maxCents);
    add(totalsAcc.planned, currency, cents);
    add(totalsAcc.plannedMax, currency, maxCents);
    const dayAccEntry = dayAcc.get(item.dayId);
    if (dayAccEntry) {
      add(dayAccEntry.planned, currency, cents);
      add(dayAccEntry.plannedMax, currency, maxCents);
    }
    if (item.status === 'done') {
      add(accFor(category).spent, currency, cents);
      add(totalsAcc.spent, currency, cents);
      if (dayAccEntry) add(dayAccEntry.spent, currency, cents);
      doneSpends.push({
        itemId: item.id,
        category,
        currency,
        cents,
        date: dayDateById.get(item.dayId) ?? null,
      });
    }
  }

  for (const expense of input.expenses) {
    if (expense.tripId !== trip.id) continue;
    const currency = normalizeCurrency(expense.currency);
    if (
      currency === null ||
      typeof expense.amountCents !== 'number' ||
      !Number.isInteger(expense.amountCents) ||
      expense.amountCents <= 0
    ) {
      skippedExpenseIds.push(expense.id);
      continue;
    }
    add(accFor(expense.category).spent, currency, expense.amountCents);
    add(totalsAcc.spent, currency, expense.amountCents);
    for (const done of doneSpends) {
      if (
        done.category === expense.category &&
        done.currency === currency &&
        done.cents === expense.amountCents &&
        done.date !== null &&
        done.date === expense.date
      ) {
        possibleDuplicateSpends.push({ itemId: done.itemId, expenseId: expense.id });
      }
    }
    const day = dayByDate.get(expense.date);
    if (day) {
      const entry = dayAcc.get(day.id);
      if (entry) add(entry.spent, currency, expense.amountCents);
    } else {
      expensesOffTripDays += 1;
    }
  }

  const categoryOrder: ExpenseCategory[] = [
    'lodging',
    'food',
    'transport',
    'activities',
    'shopping',
    'other',
  ];
  return {
    tripId: trip.id,
    homeCurrency,
    days: days.map((d) => ({
      dayId: d.id,
      date: d.date,
      ...finalizeBucket(dayAcc.get(d.id) ?? newAcc(), d.date, homeCurrency, input.table),
    })),
    categories: categoryOrder
      .filter((c) => categoryAcc.has(c))
      .map((category) => ({
        category,
        ...finalizeBucket(categoryAcc.get(category) as BucketAcc, trip.endDate, homeCurrency, input.table),
      })),
    totals: finalizeBucket(totalsAcc, trip.endDate, homeCurrency, input.table),
    possibleDuplicateSpends,
    expensesOffTripDays,
    missingCurrencyItemIds,
    skippedExpenseIds,
  };
}

// Shared expenses for group trips (money completion). Pure functions,
// no I/O. An Expense (core/types.ts) records who paid and how the cost
// is shared; this module resolves the shares to exact integer cents,
// nets what each member has paid against what they owe, and works out
// the smallest set of payments that settles a trip.
//
// EXACTNESS: all money here is integer minor units. Equal splits hand
// the remainder cents to the earliest members in share order (the
// rule core/money.ts splitCost already uses, reused here). Percent
// splits resolve by largest remainder: floor shares first, then the
// leftover cents one at a time to the largest fractional parts, ties
// broken by share order. Either way the resolved shares sum to the
// expense total exactly, by construction, and a split whose inputs do
// not sum to the total (custom amounts, percents) is refused at build
// time and excluded from balances if one is ever found stored.

import { splitCost } from './money';
import { convertCentsEcb, type EcbRateTable } from './ecb';
import type { Expense, ExpenseShare, ExpenseShareMode } from './types';

export interface ResolvedShare {
  memberId: string;
  amountCents: number;
}

function isInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

/**
 * Why an expense's split cannot be resolved, or null when it can.
 * Balances and settle up only ever read expenses that pass this
 * check; a stored record that fails it is disclosed by id, never
 * silently half counted.
 */
export function expenseShareError(
  expense: Pick<Expense, 'amountCents' | 'shareMode' | 'shares'>,
): string | null {
  if (!isInt(expense.amountCents) || expense.amountCents <= 0) {
    return 'The amount must be a positive whole number of minor units.';
  }
  if (!Array.isArray(expense.shares) || expense.shares.length === 0) {
    return 'Nobody shares this expense yet.';
  }
  const seen = new Set<string>();
  for (const share of expense.shares) {
    if (typeof share.memberId !== 'string' || share.memberId === '') {
      return 'A share names nobody.';
    }
    if (seen.has(share.memberId)) return 'A member shares this expense twice.';
    seen.add(share.memberId);
  }
  if (expense.shareMode === 'custom') {
    let sum = 0;
    for (const share of expense.shares) {
      if (!isInt(share.amountCents) || share.amountCents < 0) {
        return 'A custom share must be a whole number of minor units, zero or more.';
      }
      sum += share.amountCents;
    }
    if (sum !== expense.amountCents) {
      return 'The custom shares must add up to the expense total.';
    }
  }
  if (expense.shareMode === 'percent') {
    let sum = 0;
    for (const share of expense.shares) {
      if (!isInt(share.percentBps) || share.percentBps < 0 || share.percentBps > 10000) {
        return 'A percentage share must be a whole number of basis points, 0 to 10000.';
      }
      sum += share.percentBps;
    }
    if (sum !== 10000) {
      return 'The percentage shares must add up to 100%.';
    }
  }
  return null;
}

/**
 * Parse a traveler typed major unit amount ("12", "12.3", "12.34")
 * into integer minor units, digit by digit so no float ever holds
 * the value. Extra decimals round half up ("12.345" is 1235). Null
 * for anything that is not a plain non negative decimal.
 */
export function parseAmountToCents(text: string): number | null {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(typeof text === 'string' ? text.trim() : '');
  if (!match) return null;
  const whole = Number(match[1]);
  const frac = match[2] ?? '';
  let cents = whole * 100 + Number((frac + '00').slice(0, 2));
  if (frac.length > 2 && frac[2] >= '5') cents += 1;
  return Number.isSafeInteger(cents) ? cents : null;
}

export interface BuildSharesResult {
  shares: ExpenseShare[];
  error: string | null;
}

/**
 * Build the stored share list for one expense from the traveler's
 * split inputs, or refuse: custom amounts that do not sum to the
 * total and percents that do not sum to 100% come back with an error
 * and no shares, so an unbalanced split can never be saved. Member
 * order is the order given, deduplicated; it is also the order
 * remainder cents land in, so callers pass members in the repo's
 * deterministic order.
 */
export function buildExpenseShares(input: {
  mode: ExpenseShareMode;
  totalCents: number;
  memberIds: readonly string[];
  customAmounts?: Readonly<Record<string, number>>;
  percentBps?: Readonly<Record<string, number>>;
}): BuildSharesResult {
  const memberIds = Array.from(new Set(input.memberIds.filter((id) => id !== '')));
  if (memberIds.length === 0) return { shares: [], error: 'Nobody shares this expense yet.' };
  if (!isInt(input.totalCents) || input.totalCents <= 0) {
    return { shares: [], error: 'The amount must be a positive whole number of minor units.' };
  }
  let shares: ExpenseShare[];
  if (input.mode === 'equal') {
    shares = memberIds.map((memberId) => ({ memberId }));
  } else if (input.mode === 'custom') {
    shares = memberIds.map((memberId) => ({
      memberId,
      amountCents: input.customAmounts?.[memberId],
    }));
  } else {
    shares = memberIds.map((memberId) => ({
      memberId,
      percentBps: input.percentBps?.[memberId],
    }));
  }
  const error = expenseShareError({
    amountCents: input.totalCents,
    shareMode: input.mode,
    shares,
  });
  return error ? { shares: [], error } : { shares, error: null };
}

/**
 * Resolve an expense's shares to exact cents. Assumes the expense
 * passes expenseShareError; a record that does not still resolves
 * deterministically (custom amounts as stored, percents by largest
 * remainder over whatever basis points are present), but balances
 * never read such records (see expenseBalances).
 */
export function resolveExpenseShares(
  expense: Pick<Expense, 'amountCents' | 'shareMode' | 'shares'>,
): ResolvedShare[] {
  const total = isInt(expense.amountCents) ? expense.amountCents : 0;
  if (expense.shareMode === 'custom') {
    return expense.shares.map((share) => ({
      memberId: share.memberId,
      amountCents: isInt(share.amountCents) ? share.amountCents : 0,
    }));
  }
  if (expense.shareMode === 'percent') {
    const parts = expense.shares.map((share, index) => {
      const bps = isInt(share.percentBps) ? share.percentBps : 0;
      const exact = total * bps;
      return {
        memberId: share.memberId,
        index,
        cents: Math.floor(exact / 10000),
        fraction: exact % 10000,
      };
    });
    let remainder = total - parts.reduce((n, p) => n + p.cents, 0);
    const byFraction = [...parts].sort(
      (a, b) => b.fraction - a.fraction || a.index - b.index,
    );
    for (const part of byFraction) {
      if (remainder <= 0) break;
      part.cents += 1;
      remainder -= 1;
    }
    return parts.map((p) => ({ memberId: p.memberId, amountCents: p.cents }));
  }
  return splitCost(total, expense.shares.map((s) => s.memberId)).map((share) => ({
    memberId: share.companionId,
    amountCents: share.amountCents,
  }));
}

export interface MemberBalance {
  memberId: string;
  currency: string;
  /** Everything this member fronted for the group, in cents. */
  paidCents: number;
  /** Everything this member owes as their shares, in cents. */
  shareCents: number;
  /** paidCents - shareCents: positive, the group owes them; negative, they owe. */
  netCents: number;
}

export interface ExpenseBalances {
  balances: MemberBalance[];
  /** Stored expenses whose split cannot be resolved; excluded above. */
  invalidExpenseIds: string[];
}

/**
 * The running balance per member, per currency. Currencies are never
 * netted against each other (the app's standing money rule): a member
 * can be owed euros and owe dollars at once, and both rows show.
 * Within one currency the nets always sum to zero, because every
 * counted expense's shares sum to its total. Rows come back by
 * currency, then by the order members first appear across the
 * expenses (as payer, then as share holder), so output is
 * deterministic for a given input order.
 */
export function expenseBalances(expenses: readonly Expense[]): ExpenseBalances {
  const invalidExpenseIds: string[] = [];
  const byCurrency = new Map<string, Map<string, { paid: number; share: number }>>();
  const memberOrder = new Map<string, number>();
  const noteMember = (id: string): void => {
    if (!memberOrder.has(id)) memberOrder.set(id, memberOrder.size);
  };
  for (const expense of expenses) {
    if (expenseShareError(expense) !== null) {
      invalidExpenseIds.push(expense.id);
      continue;
    }
    const currency =
      typeof expense.currency === 'string' ? expense.currency.trim().toUpperCase() : '';
    if (!/^[A-Z]{3}$/.test(currency)) {
      invalidExpenseIds.push(expense.id);
      continue;
    }
    noteMember(expense.paidById);
    let byMember = byCurrency.get(currency);
    if (!byMember) {
      byMember = new Map();
      byCurrency.set(currency, byMember);
    }
    const payer = byMember.get(expense.paidById) ?? { paid: 0, share: 0 };
    payer.paid += expense.amountCents;
    byMember.set(expense.paidById, payer);
    for (const share of resolveExpenseShares(expense)) {
      noteMember(share.memberId);
      const entry = byMember.get(share.memberId) ?? { paid: 0, share: 0 };
      entry.share += share.amountCents;
      byMember.set(share.memberId, entry);
    }
  }
  const balances: MemberBalance[] = [];
  for (const currency of Array.from(byCurrency.keys()).sort()) {
    const byMember = byCurrency.get(currency) as Map<string, { paid: number; share: number }>;
    const rows = Array.from(byMember.entries())
      .map(([memberId, e]) => ({
        memberId,
        currency,
        paidCents: e.paid,
        shareCents: e.share,
        netCents: e.paid - e.share,
      }))
      .sort(
        (a, b) =>
          (memberOrder.get(a.memberId) ?? 0) - (memberOrder.get(b.memberId) ?? 0) ||
          a.memberId.localeCompare(b.memberId),
      );
    balances.push(...rows);
  }
  return { balances, invalidExpenseIds };
}

export interface SettlePayment {
  fromId: string;
  toId: string;
  amountCents: number;
  currency: string;
}

/**
 * The smallest set of payments that clears a set of balances,
 * computed per currency: debtors (negative net) pay creditors
 * (positive net), largest first on both sides, each payment clearing
 * at least one side completely, so a currency with d debtors and c
 * creditors settles in at most d + c - 1 payments. A member only ever
 * pays or only ever receives within a currency (their net has one
 * sign), so the payment graph cannot contain a cycle. Members whose
 * net is zero take no part. Output order is deterministic: currency,
 * then the greedy matching order.
 */
export function settleUpPayments(balances: readonly MemberBalance[]): SettlePayment[] {
  const payments: SettlePayment[] = [];
  const currencies = Array.from(new Set(balances.map((b) => b.currency))).sort();
  for (const currency of currencies) {
    const rows = balances.filter((b) => b.currency === currency);
    const debtors = rows
      .filter((b) => b.netCents < 0)
      .map((b) => ({ id: b.memberId, left: -b.netCents }))
      .sort((a, b) => b.left - a.left || a.id.localeCompare(b.id));
    const creditors = rows
      .filter((b) => b.netCents > 0)
      .map((b) => ({ id: b.memberId, left: b.netCents }))
      .sort((a, b) => b.left - a.left || a.id.localeCompare(b.id));
    let di = 0;
    let ci = 0;
    while (di < debtors.length && ci < creditors.length) {
      const amount = Math.min(debtors[di].left, creditors[ci].left);
      if (amount > 0) {
        payments.push({
          fromId: debtors[di].id,
          toId: creditors[ci].id,
          amountCents: amount,
          currency,
        });
      }
      debtors[di].left -= amount;
      creditors[ci].left -= amount;
      if (debtors[di].left === 0) di += 1;
      if (creditors[ci].left === 0) ci += 1;
    }
  }
  return payments;
}

// ---------------------------------------------------------------------------
// CSV export. One row per share of every valid expense: a spreadsheet
// can pivot it back into per person or per day totals, and the payer
// and the expense total ride on every row so no row needs its sibling
// to make sense. Home currency columns are filled only when an ECB
// rate converts the share (services/ecb-rates.ts supplies the table);
// a share with no rate exports with those fields empty, never with an
// estimated figure. Amounts are major units with two decimals.
// ---------------------------------------------------------------------------

function formatMajor(amountCents: number): string {
  const sign = amountCents < 0 ? '-' : '';
  const abs = Math.abs(amountCents);
  return sign + Math.floor(abs / 100) + '.' + String(abs % 100).padStart(2, '0');
}

function csvField(value: string): string {
  return /[",\n\r]/.test(value) ? '"' + value.replace(/"/g, '""') + '"' : value;
}

export function expensesToCsv(
  expenses: readonly Expense[],
  input: {
    memberName: (memberId: string) => string;
    homeCurrency: string | null;
    table: EcbRateTable | null;
  },
): string {
  const header = [
    'date',
    'title',
    'category',
    'paid_by',
    'shared_with',
    'share_amount',
    'share_currency',
    'expense_total',
    'expense_currency',
    'share_amount_home',
    'home_currency',
    'rate_date',
  ];
  const lines: string[] = [header.join(',')];
  const sorted = [...expenses].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.createdAtISO.localeCompare(b.createdAtISO) ||
      a.id.localeCompare(b.id),
  );
  for (const expense of sorted) {
    if (expenseShareError(expense) !== null) continue;
    const currency =
      typeof expense.currency === 'string' ? expense.currency.trim().toUpperCase() : '';
    for (const share of resolveExpenseShares(expense)) {
      let homeAmount = '';
      let homeCurrency = '';
      let rateDate = '';
      if (input.homeCurrency && input.table) {
        const converted = convertCentsEcb(
          share.amountCents,
          currency,
          input.homeCurrency,
          expense.date,
          input.table,
        );
        if (converted) {
          homeAmount = formatMajor(converted.cents);
          homeCurrency = input.homeCurrency;
          rateDate = converted.rateDate;
        }
      }
      lines.push(
        [
          expense.date,
          expense.title,
          expense.category,
          input.memberName(expense.paidById),
          input.memberName(share.memberId),
          formatMajor(share.amountCents),
          currency,
          formatMajor(expense.amountCents),
          currency,
          homeAmount,
          homeCurrency,
          rateDate,
        ]
          .map(csvField)
          .join(','),
      );
    }
  }
  return lines.join('\n') + '\n';
}

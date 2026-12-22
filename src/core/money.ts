import { isStatementImport } from './statement';
import type { Check, CostSplit, Day, Item, Trip } from './types';
import {
  costByDay,
  reconcileSpendByDay,
  sumByCurrency,
  type CostRollup,
  type CurrencyTotal,
} from './rollup';

// Money view core. Pure functions, no I/O. This module assembles the data
// behind the trip level Money view described in UI-SPEC.md: spend totals,
// per day spend, the bookings to pay attention to first, and what is owed
// at each stay. Totals reuse rollup.ts (sumByCurrency, costByDay), so the
// conventions match the rest of the app: money is never summed across
// currencies, dropped items are excluded, and an item with a cost but no
// currency is reported by id rather than assigned a guessed currency.
//
// Branch handling: none, deliberately. Branch member items are counted
// once, exactly as stored, whether or not their option is the selected
// one. If both alternatives of a branch carry a cost, both count. That
// overstates a decided branch, but resolving branches here would silently
// disagree with what is stored; the recap in rollup.ts is the place that
// applies branch visibility, not the money totals.
//
// Bench handling: an idea still on the bench is a maybe, not a cost, so
// a bench item is not inside the spend totals while it sits on the
// bench; it counts once it is done, or when it is a statement line
// (money already spent). The Budget view (core/budget.ts) excludes
// bench items from its totals likewise. benchTotal below counts every
// live bench item, costed or not: a count of waiting ideas, not of
// money in the totals. The rule is pinned by
// tests/pass3-slice05-money-budget.test.ts.
//
// Balances due: BookingDetails.balanceDueAmount is the amount still to
// pay at the property, in balanceDueCurrency, distinct from the item's
// costAmount (the stay's total cost). It is set only when a confirmation
// prints it, so a stay without the field has an unknown balance:
// balanceDue null, balanceKnown false, and the summary says nothing
// about a balance for that stay. This module never derives a balance
// from the total or from anything else the data does not carry.

export interface MoneyViewInput {
  trip: Trip;
  days: Day[];
  items: Item[];
  // Accepted for the caller's convenience and future use: the spec has
  // balances falling due ride the checks system, but no money output is
  // derived from checks today.
  checks?: Check[];
}

export interface StayBalance {
  itemId: string;
  title: string;
  dayId: string;
  // The day the stay sits on; falls back to the booking's check in date
  // when the day record is not in the input, null when neither is known.
  date: string | null;
  checkInDate: string | null;
  checkOutDate: string | null;
  // The item's costAmount, as recorded. Null when the stay carries no cost.
  recordedCost: number | null;
  currency: string | null;
  // The stay's length from the booking details, so the row can say what
  // the recorded cost covers ("390 EUR · 3 nights") instead of leaving a
  // multi night total looking like one night's price. Null when the
  // booking carries no night count.
  nights: number | null;
  // The amount still to pay at the property, from the booking details.
  // Null when the booking carries no balance: unknown, not zero.
  balanceDue: number | null;
  // The balance's own currency, normalized. Null when there is no
  // balance, or when the balance was recorded without one.
  balanceCurrency: string | null;
  balanceKnown: boolean;
}

export interface CurrencySpend {
  currency: string;
  bookings: number;
  other: number;
  total: number;
}

export interface CurrencySpendItem {
  itemId: string;
  title: string;
  // Day date for the item, falling back to a booking's check in date
  // (the spendingPriority rule); null when neither is known.
  date: string | null;
  amount: number;
  // Bookings on one side, everything else on the other, so the view
  // can itemise the hero's "Other" lump item by item instead of
  // leaving it a bare figure.
  booking: boolean;
}

export interface CurrencySpendItems {
  currency: string;
  items: CurrencySpendItem[];
}

export interface DaySpend {
  dayId: string;
  date: string;
  totals: CurrencyTotal[];
  // Costed items on this day whose currency is missing; never guessed.
  missingCurrencyItemIds: string[];
}

export interface PrioritySpend {
  itemId: string;
  title: string;
  // Day date for the booking, falling back to its check in date.
  date: string | null;
  amount: number;
  currency: string | null;
}

export interface MoneyView {
  tripId: string;
  balancesDue: StayBalance[];
  // Balances still to pay at properties, summed per currency across the
  // trip's stays. Only a balance that carries a currency can be summed;
  // one recorded without a currency still shows on its own stay row.
  stillDueByCurrency: CurrencyTotal[];
  spendByCurrency: CurrencySpend[];
  // The items inside each currency total, in the spendByCurrency
  // order: the same population the totals sum (live items with a
  // finite cost and a currency), so the lines of one currency add
  // back up to that currency's total exactly.
  spendItemsByCurrency: CurrencySpendItems[];
  // Items with a cost but no currency, across the whole trip.
  missingCurrencyItemIds: string[];
  // Bookings carrying no cost at all. Their spend is invisible in every
  // total until a cost is recorded, so the view discloses the count.
  uncostedBookings: number;
  // Live items that belong to a branch option: both alternatives of an
  // undecided branch count in the totals above (see the header). This
  // is a count of ITEMS, not a sum of money; the money itself is in
  // branchSpendByCurrency below.
  branchOptionTotal: number;
  // The branch contingent money, per currency: the recorded costs of
  // the live branch items counted above, summed the way the spend
  // totals are (never across currencies), so the view can say how
  // much of the total is branch contingent, not only how many items.
  branchSpendByCurrency: CurrencyTotal[];
  // Every live bench item, costed or not: a count of waiting ideas,
  // not money inside the totals above.
  benchTotal: number;
  // Costed items whose dayId names no day of the trip (an import or a
  // legacy row pointing at a deleted day). In the trip totals, in no
  // per day total.
  spendNotOnAnyDay: CostRollup;
  spendByDay: DaySpend[];
  spendingPriority: PrioritySpend[];
}

// Same normalization as rollup.ts (trim, upper case, empty is missing).
function normalizeCurrency(code: string | null): string | null {
  if (code === null) return null;
  const trimmed = code.trim().toUpperCase();
  return trimmed === '' ? null : trimmed;
}

function compareText(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

// Null dates sort after every real date.
function compareDates(a: string | null, b: string | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return compareText(a, b);
}

// An idea still on the bench is a maybe, not a cost. A bench item counts
// once it is done, or when it is a statement line (money already spent).
function countsAsSpend(i: Item): boolean {
  return i.kind !== 'bench' || i.status === 'done' || isStatementImport(i);
}

export function buildMoneyView(input: MoneyViewInput): MoneyView {
  const { trip } = input;
  const tripDays = input.days.filter((d) => d.tripId === trip.id);
  const tripItems = input.items.filter((i) => i.tripId === trip.id);
  const live = tripItems.filter((i) => i.status !== 'dropped');
  const dayDate = new Map(tripDays.map((d) => [d.id, d.date] as const));

  // --- Balances: one entry per stay booking. The balance is the amount
  // the booking details say is still owed at the property; a stay whose
  // details carry none has an unknown balance, reported as null. ---
  const balancesDue: StayBalance[] = live
    .filter((i) => i.kind === 'booking' && i.booking?.subtype === 'hotel')
    .map((i) => {
      // A non finite balance is data damage, not a number: report it as
      // no balance recorded rather than letting NaN reach a summary.
      // A balance of zero or less is no balance due (the shared rule,
      // stated for labels in ui/expansion.ts balanceDueLabel): it is
      // reported as no balance recorded, so it never sums into still
      // due below and no Money view row renders one for it.
      const due = i.booking?.balanceDueAmount;
      const balanceDue =
        typeof due === 'number' && Number.isFinite(due) && due > 0 ? due : null;
      return {
        itemId: i.id,
        title: i.title,
        dayId: i.dayId,
        date: dayDate.get(i.dayId) ?? i.booking?.checkInDate ?? null,
        checkInDate: i.booking?.checkInDate ?? null,
        checkOutDate: i.booking?.checkOutDate ?? null,
        // A non finite recorded cost is data damage, not a number: report
        // it as no cost recorded rather than letting NaN reach a summary.
        recordedCost:
          i.costAmount !== null && Number.isFinite(i.costAmount) ? i.costAmount : null,
        currency: normalizeCurrency(i.costCurrency),
        nights:
          typeof i.booking?.nights === 'number' && Number.isFinite(i.booking.nights)
            ? i.booking.nights
            : null,
        balanceDue,
        balanceCurrency:
          balanceDue === null ? null : normalizeCurrency(i.booking?.balanceDueCurrency ?? null),
        balanceKnown: balanceDue !== null,
      };
    })
    .sort((a, b) => compareDates(a.date, b.date) || compareText(a.title, b.title));

  // --- Still due totals: balances summed per currency, never across. ---
  const dueTotals = new Map<string, { amount: number; count: number }>();
  for (const stay of balancesDue) {
    if (stay.balanceDue === null || stay.balanceCurrency === null) continue;
    const entry = dueTotals.get(stay.balanceCurrency) ?? { amount: 0, count: 0 };
    entry.amount += stay.balanceDue;
    entry.count += 1;
    dueTotals.set(stay.balanceCurrency, entry);
  }
  const stillDueByCurrency: CurrencyTotal[] = Array.from(dueTotals.entries())
    .map(([currency, e]) => ({ currency, amount: e.amount, itemCount: e.count }))
    .sort((a, b) => compareText(a.currency, b.currency));

  // --- Spend by currency, bookings split from everything else. ---
  // Ideas on the bench are not in the plan yet: an idea's price is a
  // maybe, never part of what the trip costs.
  const planned = live.filter(countsAsSpend);
  const bookingRollup = sumByCurrency(planned.filter((i) => i.kind === 'booking'));
  const otherRollup = sumByCurrency(planned.filter((i) => i.kind !== 'booking'));
  const byCurrency = new Map<string, CurrencySpend>();
  for (const t of bookingRollup.totals) {
    byCurrency.set(t.currency, { currency: t.currency, bookings: t.amount, other: 0, total: t.amount });
  }
  for (const t of otherRollup.totals) {
    const entry = byCurrency.get(t.currency);
    if (entry) {
      entry.other = t.amount;
      entry.total += t.amount;
    } else {
      byCurrency.set(t.currency, { currency: t.currency, bookings: 0, other: t.amount, total: t.amount });
    }
  }
  const spendByCurrency = Array.from(byCurrency.values()).sort((a, b) => compareText(a.currency, b.currency));
  const missingCurrencyItemIds = [...bookingRollup.missingCurrencyItemIds, ...otherRollup.missingCurrencyItemIds];

  // --- The items inside the totals: every live costed item with a
  // currency, grouped by that currency, in the spendByCurrency order.
  // Dates follow the spendingPriority rule (the item's day, falling
  // back to a booking's check in date); within a date, bookings come
  // before other items, then title, so the order is deterministic. ---
  const itemsByCurrency = new Map<string, CurrencySpendItem[]>();
  for (const item of planned) {
    if (item.costAmount === null || !Number.isFinite(item.costAmount)) continue;
    const currency = normalizeCurrency(item.costCurrency);
    if (currency === null) continue;
    const entry: CurrencySpendItem = {
      itemId: item.id,
      title: item.title,
      date: dayDate.get(item.dayId) ?? item.booking?.checkInDate ?? null,
      amount: item.costAmount,
      booking: item.kind === 'booking',
    };
    const list = itemsByCurrency.get(currency);
    if (list) list.push(entry);
    else itemsByCurrency.set(currency, [entry]);
  }
  const spendItemsByCurrency: CurrencySpendItems[] = spendByCurrency.map((spend) => ({
    currency: spend.currency,
    items: (itemsByCurrency.get(spend.currency) ?? [])
      .slice()
      .sort(
        (a, b) =>
          compareDates(a.date, b.date) ||
          Number(b.booking) - Number(a.booking) ||
          compareText(a.title, b.title),
      ),
  }));

  // --- Spend by day: every day of the trip, in date order. A day with
  // no costs is part of the trip's shape, not a gap in the table: it
  // comes back with empty totals and the view renders it as a quiet
  // "No costs logged" row. ---
  const spendByDay: DaySpend[] = costByDay(tripDays, tripItems.filter(countsAsSpend))
    .map((d) => ({
      dayId: d.dayId,
      date: d.date,
      totals: d.rollup.totals,
      missingCurrencyItemIds: d.rollup.missingCurrencyItemIds,
    }))
    .sort((a, b) => compareDates(a.date, b.date));

  // --- Spending priority: costed bookings, earliest first. Within a
  // date, amounts group by currency before size: a raw number sort
  // across currencies would rank a large number in a small unit above
  // a larger value in a big unit, which reads as a value ranking the
  // data cannot support. This is an attention order within each
  // currency, never a conversion. ---
  const spendingPriority: PrioritySpend[] = live
    .filter((i) => i.kind === 'booking' && i.costAmount !== null && Number.isFinite(i.costAmount))
    .map((i) => ({
      itemId: i.id,
      title: i.title,
      date: dayDate.get(i.dayId) ?? i.booking?.checkInDate ?? null,
      amount: i.costAmount as number,
      currency: normalizeCurrency(i.costCurrency),
    }))
    .sort(
      (a, b) =>
        compareDates(a.date, b.date) ||
        compareText(a.currency ?? '￿', b.currency ?? '￿') ||
        b.amount - a.amount ||
        compareText(a.title, b.title),
    );

  const uncostedBookings = live.filter(
    (i) => i.kind === 'booking' && (i.costAmount === null || !Number.isFinite(i.costAmount)),
  ).length;
  const branchOptionTotal = live.filter((i) => i.branchId !== null).length;
  const branchSpendByCurrency = sumByCurrency(
    live.filter((i) => i.branchId !== null),
  ).totals;
  const benchTotal = live.filter((i) => i.kind === 'bench').length;
  const spendNotOnAnyDay = reconcileSpendByDay(tripDays, tripItems).notOnAnyDay;

  return {
    tripId: trip.id,
    balancesDue,
    stillDueByCurrency,
    spendByCurrency,
    spendItemsByCurrency,
    missingCurrencyItemIds,
    uncostedBookings,
    branchOptionTotal,
    branchSpendByCurrency,
    benchTotal,
    spendNotOnAnyDay,
    spendByDay,
    spendingPriority,
  };
}

// Display only: rounds to cents (trims float dust like 0.1 + 0.2) and
// always renders exactly two decimals, without touching stored totals.
function formatAmount(amount: number): string {
  return amount.toFixed(2);
}

// ---------------------------------------------------------------------------
// Cost splits (group trips). A CostSplit names the companions sharing one
// item's cost; the amounts are always derived here from the item's stored
// cost, never stored themselves. Splitting is done in integer minor units
// (cents) so the shares always add back up to the exact cost: the model's
// costAmount is a major unit number (300 means 300.00), converted with
// Math.round(amount * 100). Currencies are never mixed, dropped items
// never split, and an item with a cost but no currency is skipped rather
// than assigned a guessed currency, matching the rest of this module.
// ---------------------------------------------------------------------------

export interface SplitShare {
  companionId: string;
  amountCents: number;
}

/**
 * Divide amountCents evenly among the companions. The remainder after
 * even division is handed out one cent at a time to the earliest
 * companions, in the order the ids are given (callers pass companions in
 * the repo's deterministic order). A companion listed twice shares once.
 * A non positive amount splits as all zero shares; no companions, no
 * shares.
 */
export function splitCost(amountCents: number, companionIds: readonly string[]): SplitShare[] {
  const ids = Array.from(new Set(companionIds));
  if (ids.length === 0) return [];
  const total = Number.isFinite(amountCents) ? Math.round(amountCents) : 0;
  if (total <= 0) return ids.map((companionId) => ({ companionId, amountCents: 0 }));
  const base = Math.floor(total / ids.length);
  let remainder = total - base * ids.length;
  return ids.map((companionId) => {
    const extra = remainder > 0 ? 1 : 0;
    remainder -= extra;
    return { companionId, amountCents: base + extra };
  });
}

/**
 * Return a copy of the split with one companion's share marked settled.
 * Idempotent, and a companion who does not share this split cannot be
 * settled on it (the split itself comes back, not a copy, so callers
 * can tell nothing changed). Settled ids are kept in companionIds
 * order, deduplicated, so stored records stay deterministic.
 */
export function settleShare(split: CostSplit, companionId: string): CostSplit {
  if (!split.companionIds.includes(companionId)) return split;
  const settled = new Set(split.settledCompanionIds ?? []);
  settled.add(companionId);
  return {
    ...split,
    settledCompanionIds: split.companionIds.filter((id) => settled.has(id)),
  };
}

/** Return a copy of the split with one companion's share unsettled. */
export function unsettleShare(split: CostSplit, companionId: string): CostSplit {
  return {
    ...split,
    settledCompanionIds: (split.settledCompanionIds ?? []).filter((id) => id !== companionId),
  };
}

export interface SplitShareWithSettled extends SplitShare {
  settled: boolean;
}

/**
 * The shares of one split, each marked settled or outstanding from the
 * split's settledCompanionIds. Settled ids that do not share the split
 * are ignored, matching settleShare.
 */
export function splitSharesForSplit(
  amountCents: number,
  split: CostSplit,
): SplitShareWithSettled[] {
  const settled = new Set(split.settledCompanionIds ?? []);
  return splitCost(amountCents, split.companionIds).map((share) => ({
    ...share,
    settled: settled.has(share.companionId),
  }));
}

export interface CompanionTotal {
  companionId: string;
  currency: string;
  amountCents: number;
  settledAmountCents: number;
  outstandingAmountCents: number;
}

/**
 * What each companion owes, per currency, across every split item in the
 * trip, separated into settled and outstanding cents (amountCents is
 * their sum). Only items named by a split count, and only splits whose
 * item is present, not dropped, and carries a cost with a currency.
 * Rows come back in the order companions first appear across the
 * splits, then by currency, so the output is deterministic for a given
 * input order.
 */
export function perPersonTotals(
  items: readonly Item[],
  splits: readonly CostSplit[],
): CompanionTotal[] {
  const itemById = new Map(items.map((i) => [i.id, i] as const));
  const byCompanion = new Map<string, Map<string, { total: number; settled: number }>>();
  for (const split of splits) {
    const item = itemById.get(split.itemId);
    if (!item || item.status === 'dropped') continue;
    if (item.costAmount === null || !Number.isFinite(item.costAmount)) continue;
    const currency = normalizeCurrency(item.costCurrency);
    if (currency === null) continue;
    const cents = Math.round(item.costAmount * 100);
    for (const share of splitSharesForSplit(cents, split)) {
      let byCurrency = byCompanion.get(share.companionId);
      if (!byCurrency) {
        byCurrency = new Map();
        byCompanion.set(share.companionId, byCurrency);
      }
      const entry = byCurrency.get(currency) ?? { total: 0, settled: 0 };
      entry.total += share.amountCents;
      if (share.settled) entry.settled += share.amountCents;
      byCurrency.set(currency, entry);
    }
  }
  const out: CompanionTotal[] = [];
  for (const [companionId, byCurrency] of byCompanion) {
    for (const currency of Array.from(byCurrency.keys()).sort(compareText)) {
      const entry = byCurrency.get(currency) ?? { total: 0, settled: 0 };
      out.push({
        companionId,
        currency,
        amountCents: entry.total,
        settledAmountCents: entry.settled,
        outstandingAmountCents: entry.total - entry.settled,
      });
    }
  }
  return out;
}

/** Display form for a cents amount: 1250 becomes "12.50", 1200 "12.00". */
export function formatCents(amountCents: number): string {
  return formatAmount(amountCents / 100);
}

/**
 * The largest open balance in each currency: the stay with the greatest
 * balance due among the stays whose balance carries that currency.
 * Balances are never compared across currencies (a bigger number in a
 * smaller unit is not a bigger debt), so there is one answer per
 * currency, in currency order. Ties go to the earliest stay, then by
 * title, matching the balancesDue order. Empty when no stay carries a
 * balance with a currency.
 */
export function largestBalancePerCurrency(view: MoneyView): StayBalance[] {
  const byCurrency = new Map<string, StayBalance>();
  for (const stay of view.balancesDue) {
    if (stay.balanceDue === null || stay.balanceCurrency === null) continue;
    const current = byCurrency.get(stay.balanceCurrency);
    if (!current || (current.balanceDue ?? 0) < stay.balanceDue) {
      byCurrency.set(stay.balanceCurrency, stay);
    }
  }
  return Array.from(byCurrency.values()).sort((a, b) =>
    compareText(a.balanceCurrency ?? '', b.balanceCurrency ?? ''),
  );
}

/** The exact wording for a stay whose balance due is not in the data. */
export const BALANCE_NOT_RECORDED_LINE = 'Balance due not recorded for this stay';

/**
 * The summary card lines for the top of the Money view: the few numbers
 * a traveler needs first. Totals per currency, what is still due per
 * currency, and the largest open balance per currency. Every figure
 * comes from the built view; nothing is summed across currencies.
 */
export function moneySummaryCard(view: MoneyView): string[] {
  const lines: string[] = [];
  for (const spend of view.spendByCurrency) {
    lines.push(formatAmount(spend.total) + ' ' + spend.currency + ' total spend');
  }
  for (const due of view.stillDueByCurrency) {
    lines.push(formatAmount(due.amount) + ' ' + due.currency + ' still due at properties');
  }
  for (const stay of largestBalancePerCurrency(view)) {
    lines.push(
      'Largest balance still due: ' +
        formatAmount(stay.balanceDue ?? 0) +
        ' ' +
        (stay.balanceCurrency ?? '') +
        ' at ' +
        stay.title,
    );
  }
  if (lines.length === 0) lines.push('No costs recorded yet.');
  return lines;
}

// Plain lines for the view: one per currency total, then one per stay,
// each stay marked with its recorded cost and, when the booking carries
// one, its balance due at the property. A stay with no recorded balance
// says so plainly (BALANCE_NOT_RECORDED_LINE): unknown is not zero, and
// silence read as nothing owed. One Still due line per currency closes
// the balances section.
export function moneySummary(view: MoneyView): string[] {
  const lines: string[] = [];
  for (const spend of view.spendByCurrency) {
    lines.push(
      spend.currency +
        ' ' +
        formatAmount(spend.total) +
        ' total: ' +
        formatAmount(spend.bookings) +
        ' bookings, ' +
        formatAmount(spend.other) +
        ' other',
    );
  }
  for (const stay of view.balancesDue) {
    const when = stay.date ?? 'date unknown';
    const recorded =
      stay.recordedCost === null
        ? 'no cost recorded'
        : 'recorded cost ' +
          formatAmount(stay.recordedCost) +
          (stay.currency ? ' ' + stay.currency : '') +
          (stay.nights !== null
            ? ' · ' + stay.nights + (stay.nights === 1 ? ' night' : ' nights')
            : '');
    let line = stay.title + ' (' + when + '): ' + recorded;
    if (stay.balanceDue !== null) {
      line +=
        ', balance due at property ' +
        formatAmount(stay.balanceDue) +
        (stay.balanceCurrency ? ' ' + stay.balanceCurrency : '');
    } else {
      line += '. ' + BALANCE_NOT_RECORDED_LINE + '.';
    }
    lines.push(line);
  }
  for (const due of view.stillDueByCurrency) {
    lines.push('Still due: ' + formatAmount(due.amount) + ' ' + due.currency);
  }
  // Disclosures: money the totals cannot show, named instead of hidden.
  if (view.missingCurrencyItemIds.length > 0) {
    lines.push(
      view.missingCurrencyItemIds.length +
        (view.missingCurrencyItemIds.length === 1 ? ' item has' : ' items have') +
        ' a cost but no currency, so those amounts are not in the totals above.',
    );
  }
  if (view.uncostedBookings > 0) {
    lines.push(
      view.uncostedBookings +
        (view.uncostedBookings === 1 ? ' booking has' : ' bookings have') +
        ' no cost recorded.',
    );
  }
  if (view.spendNotOnAnyDay.totals.length > 0 || view.spendNotOnAnyDay.missingCurrencyItemIds.length > 0) {
    for (const t of view.spendNotOnAnyDay.totals) {
      lines.push(
        t.currency + ' ' + formatAmount(t.amount) + ' is on items not attached to any day.',
      );
    }
  }
  return lines;
}

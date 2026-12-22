// The Money view's page builders: the totals overview and the
// exchange rate section. Pure functions of their arguments (moved out
// of ui/app.ts unchanged apart from taking the rate notice as a
// parameter); every figure comes from core/money and core/fx.

import {
  BALANCE_NOT_RECORDED_LINE,
  buildMoneyView,
  formatCents,
  moneySummaryCard,
  perPersonTotals,
  splitSharesForSplit,
} from '../core/money';
import {
  EMPTY_FX_SETTINGS,
  convertedLine,
  convertedTotals,
  currenciesInMoneyView,
  estimatedCardFeeCents,
  homeBottomLine,
  rateFor,
  type FxSettings,
} from '../core/fx';
import { dateLabel } from '../core/time';
import type { BudgetBucket, BudgetView } from '../core/budget';
import { OWNER_COMPANION_ID } from '../core/votes';
import { convertCentsEcb } from '../core/ecb';
import { expenseBalances, expenseShareError, resolveExpenseShares, settleUpPayments } from '../core/expenses';
import type { EcbRatesResult } from '../services/ecb-rates';
import type { Companion, CostSplit, Expense, ExpenseCategory, Item, Trip } from '../core/types';
import { segmentedGroupHtml } from './segmented';

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// The Money overview, composed as a page rather than a flat list of
// summary lines (the launch capture: correct totals filling the top
// 40 percent of the screen, then empty background). A totals hero
// per currency, a still due band when properties are owed, the
// stays with their balances, spend day by day, and the honest
// disclosures as quiet notes at the foot. All figures come from
// buildMoneyView; money is never summed across currencies, except
// the one bottom line headline: total spend converted into the
// traveler's home currency at their own set rates, labelled as a
// conversion, with any total that has no rate named as left out.
export function moneyOverviewHtml(
  view: ReturnType<typeof buildMoneyView>,
  fx: FxSettings = EMPTY_FX_SETTINGS,
  tripId?: string,
): string {
  const fmt = (n: number): string => n.toFixed(2);
  // Display only conversions from the traveler's own rates
  // (core/fx.ts): beside each original total, never summed into it,
  // and absent entirely where no rate was set.
  const convertedSpend = new Map(
    convertedTotals(
      view.spendByCurrency.map((sp) => ({
        currency: sp.currency,
        amount: sp.total,
        itemCount: 0,
      })),
      fx,
    ).map((c) => [c.currency, c] as const),
  );
  const convertedDue = new Map(
    convertedTotals(view.stillDueByCurrency, fx).map((c) => [c.currency, c] as const),
  );
  // The bottom line (core/fx.ts homeBottomLine): total spend as one
  // figure in the traveler's home currency, at their own rates,
  // shown as the headline above the per currency totals. It only
  // exists when foreign spend exists to bring home: when every
  // total is already in the home currency, the hero total below
  // already is the bottom line. Totals with no rate set stay out
  // of the figure and are named on it, never estimated.
  const bottomLine = homeBottomLine(view, fx);
  const showBottomLine =
    bottomLine !== null &&
    bottomLine.totalCents > 0 &&
    view.spendByCurrency.some((sp) => sp.currency !== bottomLine.homeCurrency);
  // The items inside each currency total, for the openable
  // breakdown under each hero total.
  const spendItems = new Map(
    view.spendItemsByCurrency.map((entry) => [entry.currency, entry.items] as const),
  );
  const breakdownHtml = (currency: string): string => {
    const items = spendItems.get(currency) ?? [];
    if (items.length === 0) return '';
    const row = (item: (typeof items)[number]): string =>
      '<li class="money__breakdown-item"><span class="money__breakdown-title">' +
      esc(item.title) +
      '</span><span class="money__breakdown-meta">' +
      (item.date ? dateLabel(item.date) + ' · ' : '') +
      fmt(item.amount) +
      ' ' +
      esc(currency) +
      '</span></li>';
    const group = (label: string, groupItems: typeof items): string =>
      groupItems.length === 0
        ? ''
        : '<p class="money__breakdown-group">' +
          esc(label) +
          '</p><ul class="plain money__breakdown-list">' +
          groupItems.map(row).join('') +
          '</ul>';
    return (
      '<details class="money__breakdown"><summary>What this adds up from</summary>' +
      group('Bookings', items.filter((i) => i.booking)) +
      group('Other', items.filter((i) => !i.booking)) +
      '</details>'
    );
  };
  if (view.spendByCurrency.length === 0 && view.balancesDue.length === 0) {
    return (
      '<section class="card money__empty"><h2>No costs recorded yet</h2>' +
      '<p class="muted">When a booking carries a cost, or you add one to an item, the trip totals, what is still due at each property, and the day by day spend appear here.</p>' +
      (tripId
        ? '<p><a class="button" href="#/trip/' +
          esc(tripId) +
          '">Add a booking on the plan</a></p>'
        : '') +
      '</section>'
    );
  }
  let out =
    '<section class="card money__summary"><h2>At a glance</h2><ul class="plain">' +
    moneySummaryCard(view)
      .map((line) => '<li class="money__summary-line">' + esc(line) + '</li>')
      .join('') +
    '</ul></section>';
  if (view.spendByCurrency.length > 0) {
    out +=
      '<section class="money__hero">' +
      (showBottomLine && bottomLine
        ? '<div class="money__bottomline"><span class="money__bottomline-currency">' +
          esc(bottomLine.homeCurrency) +
          '</span><span class="money__bottomline-amount">' +
          formatCents(bottomLine.totalCents) +
          '</span><span class="money__bottomline-status">Total spend in your home currency</span>' +
          '<span class="money__bottomline-note">' +
          [
            ...(bottomLine.convertedCurrencies.length > 0 ? ['Converted at your rates'] : []),
            ...bottomLine.unconverted.map(
              (u) => fmt(u.amount) + ' ' + esc(u.currency) + ' has no rate set and is not included',
            ),
          ].join(' · ') +
          '</span>' +
          (() => {
            const feeCents = estimatedCardFeeCents(bottomLine, fx);
            return feeCents === null
              ? ''
              : '<span class="money__bottomline-note money__bottomline-fee">Card fees at about ' +
                  esc(String(fx.cardFeePercent)) +
                  '% would add roughly ' +
                  formatCents(feeCents) +
                  ' ' +
                  esc(bottomLine.homeCurrency) +
                  ' (an estimate, not in the total)</span>';
          })() +
          '</div>'
        : '') +
      view.spendByCurrency
        .map(
          (spend) =>
            '<div class="money__total"><span class="money__total-currency">' +
            esc(spend.currency) +
            '</span><span class="money__total-amount">' +
            fmt(spend.total) +
            '</span><span class="money__total-status">Total spend</span><span class="money__total-split">' +
            'Bookings ' +
            esc(spend.currency) +
            ' ' +
            fmt(spend.bookings) +
            ' · Other ' +
            esc(spend.currency) +
            ' ' +
            fmt(spend.other) +
            '</span>' +
            (convertedSpend.has(spend.currency)
              ? '<span class="money__total-converted">' +
                esc(convertedLine(convertedSpend.get(spend.currency)!)) +
                '</span>'
              : '') +
            breakdownHtml(spend.currency) +
            '</div>',
        )
        .join('') +
      '</section>';
  }
  if (view.stillDueByCurrency.length > 0) {
    out +=
      '<section class="money__due"><h2>Still due at properties</h2>' +
      view.stillDueByCurrency
        .map(
          (due) =>
            '<p class="money__due-line"><span class="money__due-amount">' +
            fmt(due.amount) +
            ' ' +
            esc(due.currency) +
            '</span><span class="money__due-count">' +
            (due.itemCount === 1 ? '1 stay' : due.itemCount + ' stays') +
            '</span>' +
            (convertedDue.has(due.currency)
              ? '<span class="money__due-converted">' +
                esc(convertedLine(convertedDue.get(due.currency)!)) +
                '</span>'
              : '') +
            '</p>',
        )
        .join('') +
      '</section>';
  }
  if (view.balancesDue.length > 0) {
    out +=
      '<section class="card money__stays"><h2>Stays</h2><ul class="plain">' +
      view.balancesDue
        .map((stay) => {
          // The figure is the stay's cost, labeled as such, with the
          // night count it covers: an unlabeled 390 read as one
          // night's price when it was three nights' total.
          const recorded =
            stay.recordedCost === null
              ? '<span class="muted">no cost recorded</span>'
              : 'Stay cost ' +
                fmt(stay.recordedCost) +
                (stay.currency ? ' ' + esc(stay.currency) : '') +
                (stay.nights !== null
                  ? ' · ' + stay.nights + (stay.nights === 1 ? ' night' : ' nights')
                  : '');
          const balance =
            stay.balanceDue !== null
              ? '<span class="money__stay-due">Balance due at property: ' +
                fmt(stay.balanceDue) +
                (stay.balanceCurrency ? ' ' + esc(stay.balanceCurrency) : '') +
                '</span>' +
                // Per stay converted balance, beside the original, with
                // the same dated label as the aggregate totals: a stay
                // balance is a balance surface too, so it carries the
                // conversion the still due total above it carries.
                (stay.balanceCurrency
                  ? convertedTotals(
                      [
                        {
                          currency: stay.balanceCurrency,
                          amount: stay.balanceDue,
                          itemCount: 1,
                        },
                      ],
                      fx,
                    )
                      .map(
                        (c) =>
                          '<span class="money__stay-converted">' +
                          esc(convertedLine(c)) +
                          '</span>',
                      )
                      .join('')
                  : '')
              : '<span class="money__stay-balance muted">' +
                esc(BALANCE_NOT_RECORDED_LINE) +
                '</span>';
          return (
            '<li class="money__stay"><span class="money__stay-title">' +
            esc(stay.title) +
            '</span><span class="money__stay-meta">' +
            (stay.date ? dateLabel(stay.date) + ' · ' : '') +
            recorded +
            '</span>' +
            balance +
            '</li>'
          );
        })
        .join('') +
      '</ul></section>';
  }
  if (view.spendByDay.length > 0) {
    out +=
      '<section class="card money__days"><h2>Day by day</h2><ul class="plain">' +
      view.spendByDay
        .map(
          (day) =>
            '<li class="money__day"><span class="money__day-date">' +
            dateLabel(day.date) +
            '</span><span class="money__day-totals">' +
            (day.totals.length > 0
              ? day.totals.map((t) => fmt(t.amount) + ' ' + esc(t.currency)).join(' · ')
              : '<span class="muted">No costs logged</span>') +
            (day.missingCurrencyItemIds.length > 0
              ? ' <span class="muted">(plus a cost with no currency)</span>'
              : '') +
            '</span></li>',
        )
        .join('') +
      '</ul></section>';
  }
  const notes: string[] = [];
  if (view.uncostedBookings > 0) {
    notes.push(
      view.uncostedBookings +
        (view.uncostedBookings === 1
          ? ' booking has no cost recorded, so it is not in the totals.'
          : ' bookings have no cost recorded, so they are not in the totals.'),
    );
  }
  if (view.missingCurrencyItemIds.length > 0) {
    notes.push(
      view.missingCurrencyItemIds.length +
        (view.missingCurrencyItemIds.length === 1
          ? ' item has a cost but no currency, so it is not in the totals.'
          : ' items have a cost but no currency, so they are not in the totals.'),
    );
  }
  for (const t of view.spendNotOnAnyDay.totals) {
    notes.push(fmt(t.amount) + ' ' + esc(t.currency) + ' sits on items not attached to any day.');
  }
  if (notes.length > 0) {
    out +=
      '<section class="card money__notes">' +
      notes.map((n) => '<p class="muted">' + esc(n) + '</p>').join('') +
      '</section>';
  }
  return out;
}

// The exchange rate section of the Money view (ideal form round 1,
// proposal 27): the traveler types in the rates they use, one per
// foreign currency the trip's money data carries. Rates are device
// local settings (core/fx.ts, the repo's settings collection);
// nothing is fetched, and where no rate exists the totals above
// show no conversion and nothing is estimated.
export function moneyFxSectionHtml(
  view: ReturnType<typeof buildMoneyView>,
  fx: FxSettings,
  notice: string | null = null,
): string {
  const currencies = currenciesInMoneyView(view);
  if (currencies.length === 0) return '';
  const home = fx.homeCurrency;
  const rows = currencies
    .filter((code) => code !== home)
    .map((code) => {
      const rate = rateFor(fx, code);
      return (
        '<li class="money__fx-row"><label>' +
        esc(code) +
        ' rate: 1 ' +
        esc(code) +
        ' = <input class="fx-rate-input" data-currency="' +
        esc(code) +
        '" type="number" step="any" min="0" inputmode="decimal" autocomplete="off" value="' +
        (rate ? esc(String(rate.homePerUnit)) : '') +
        '" /> ' +
        esc(home ?? 'home currency') +
        '</label>' +
        (rate
          ? ' <span class="muted">set on ' +
            esc(dateLabel(rate.setOn)) +
            '</span> <button class="btn-tertiary" data-action="fx-clear" data-currency="' +
            esc(code) +
            '">Clear</button>'
          : '') +
        '</li>'
      );
    })
    .join('');
  return (
    '<section class="card money__fx"><h2>Exchange rates</h2>' +
    '<p class="muted">Type your own rates: nothing is fetched, and a currency with no rate shows no conversion.</p>' +
    (notice
      ? '<p class="money__fx-notice">' + esc(notice) + '</p>'
      : '') +
    '<p><label>Home currency <input id="fx-home" type="text" size="4" maxlength="3" autocomplete="off" value="' +
    esc(home ?? '') +
    '" placeholder="USD" /></label></p>' +
    '<p><label>Card or bank fee on foreign spend, % <input id="fx-fee" type="text" inputmode="decimal" size="4" maxlength="5" autocomplete="off" value="' +
    esc(fx.cardFeePercent !== undefined ? String(fx.cardFeePercent) : '') +
    '" placeholder="0" /></label></p>' +
    '<p class="muted">Optional. Shown as a separate estimate, never added into your totals.</p>' +
    (rows
      ? '<ul class="plain">' + rows + '</ul>'
      : '<p class="muted">Every currency in this trip is your home currency, so there is nothing to convert.</p>') +
    '<p><button class="btn-primary" data-action="fx-save">Save rates</button></p></section>'
  );
}

/** The display name for a companion id: You for the owner, the saved
 *  name for a companion, a fallback for one that was removed. The
 *  fallback carries a short suffix from the id, so two removed
 *  companions still render as two distinguishable parties on the
 *  expense list, the balances and the settle up payments. */
export function companionDisplayName(companions: Companion[], companionId: string): string {
  if (companionId === OWNER_COMPANION_ID) return 'You';
  return companions.find((c) => c.id === companionId)?.name ?? 'A companion (' + companionId.slice(-4) + ')';
}

// The shared expense ledger section of the Money view (money
// completion): every expense with its resolved shares, the running
// balance per member, the settle up payments, and the add form.
// Guests are companions: nobody here needs an account.
/** The expense form's currency list, exported for reuse by the profile (C8). */
export const EXPENSE_CURRENCY_LIST: readonly string[] = [
  'USD', 'EUR', 'GBP', 'JPY', 'THB', 'VND', 'KHR', 'INR', 'AUD', 'CAD',
];

export function moneyExpensesSectionHtml(
  trip: Trip,
  expenses: Expense[],
  companions: Companion[],
  homeCurrency: string | null,
  ecb: EcbRatesResult,
  expenseError: string | null = null,
): string {
  const people: { id: string; name: string }[] = [
    { id: OWNER_COMPANION_ID, name: 'You' },
    ...companions.map((c) => ({ id: c.id, name: c.name })),
  ];
  const nameOf = (id: string): string => companionDisplayName(companions, id);
  const { balances, invalidExpenseIds } = expenseBalances(expenses);
  const payments = settleUpPayments(balances);

  let out = '<section class="card money__expenses"><h2>Shared expenses</h2>';
  if (expenses.length === 0) {
    out += '<p class="muted">No shared expenses logged yet. Add the first one below.</p>';
  } else {
    out += '<ul class="plain money__expense-list">';
    for (const expense of expenses) {
      const currency = esc(expense.currency.toUpperCase());
      const error = expenseShareError(expense);
      let line =
        '<li class="money__expense"><span class="money__expense-title">' +
        esc(expense.title) +
        '</span> <span class="money__expense-meta">' +
        esc(expense.date) +
        ' · ' +
        esc(EXPENSE_CATEGORY_LABELS[expense.category]) +
        ' · ' +
        formatCents(expense.amountCents) +
        ' ' +
        currency +
        ' · paid by ' +
        esc(nameOf(expense.paidById)) +
        '</span>';
      if (error) {
        line +=
          '<div class="money__expense-shares muted">This split does not resolve, so it is not counted in the balances below.</div>';
      } else {
        line +=
          '<div class="money__expense-shares">' +
          resolveExpenseShares(expense)
            .map(
              (share) =>
                esc(nameOf(share.memberId)) + ' ' + formatCents(share.amountCents) + ' ' + currency,
            )
            .join(' · ') +
          '</div>';
        if (homeCurrency && expense.currency.toUpperCase() !== homeCurrency) {
          const converted = convertCentsEcb(
            expense.amountCents,
            expense.currency,
            homeCurrency,
            expense.date,
            ecb.table,
          );
          if (converted) {
            line +=
              '<div class="money__expense-converted muted">≈ ' +
              formatCents(converted.cents) +
              ' ' +
              esc(homeCurrency) +
              ' at the ECB rate for ' +
              esc(converted.rateDate) +
              '</div>';
          }
        }
      }
      line +=
        ' <button class="btn-tertiary" data-action="expense-remove" data-expense="' +
        esc(expense.id) +
        '">Remove</button></li>';
      out += line;
    }
    out += '</ul>';
  }
  if (invalidExpenseIds.length > 0) {
    out +=
      '<p class="muted">' +
      invalidExpenseIds.length +
      (invalidExpenseIds.length === 1 ? ' expense has' : ' expenses have') +
      ' a split that does not add up and ' +
      (invalidExpenseIds.length === 1 ? 'is' : 'are') +
      ' left out of the balances.</p>';
  }
  const open = balances.filter((b) => b.netCents !== 0);
  if (expenses.length > 0) {
    if (open.length === 0) {
      out += '<h3>Balances</h3><p class="muted">Everyone is settled up.</p>';
    } else {
      out +=
        '<h3>Balances</h3><ul class="plain money__expense-balances">' +
        open
          .map((b) =>
            b.netCents > 0
              ? '<li>' +
                esc(nameOf(b.memberId)) +
                ' is owed ' +
                formatCents(b.netCents) +
                ' ' +
                esc(b.currency) +
                '</li>'
              : '<li>' +
                esc(nameOf(b.memberId)) +
                ' owes ' +
                formatCents(-b.netCents) +
                ' ' +
                esc(b.currency) +
                '</li>',
          )
          .join('') +
        '</ul>';
    }
    if (payments.length > 0) {
      out +=
        '<h3>Settle up</h3><ul class="plain money__expense-settle">' +
        payments
          .map(
            (p) =>
              '<li>' +
              esc(nameOf(p.fromId)) +
              ' pays ' +
              esc(nameOf(p.toId)) +
              ' ' +
              formatCents(p.amountCents) +
              ' ' +
              esc(p.currency) +
              '</li>',
          )
          .join('') +
        '</ul>';
    }
  }

  // The add form. Split inputs for all three modes render together;
  // the save reads only the chosen mode's fields. Custom amounts
  // and percents are per member text inputs beside the member's
  // checkbox; only checked members share the expense.
  const currencies = Array.from(
    new Set([
      ...expenses.map((e) => e.currency.toUpperCase()),
      ...(homeCurrency ? [homeCurrency] : []),
      'USD', 'EUR', 'GBP', 'JPY', 'THB', 'VND', 'KHR', 'INR', 'AUD', 'CAD',
    ]),
  );
  out += '<h3>Add an expense</h3>';
  if (expenseError) {
    out += '<p class="money__expense-error">' + esc(expenseError) + '</p>';
  }
  out +=
    '<p><label>What for <input type="text" id="exp-title" autocomplete="off" /></label></p>' +
    '<p><label>Amount <input type="text" id="exp-amount" inputmode="decimal" autocomplete="off" placeholder="0.00" /></label> ' +
    '<label>Currency <select id="exp-currency" autocomplete="off">' +
    currencies.map((c) => '<option value="' + esc(c) + '">' + esc(c) + '</option>').join('') +
    '</select></label></p>' +
    '<p><label>Date <input type="date" id="exp-date" autocomplete="off" value="' +
    esc(trip.startDate) +
    '" /></label> ' +
    '<label>Category <select id="exp-category" autocomplete="off">' +
    EXPENSE_CATEGORIES.map(
      (c) =>
        '<option value="' + c + '">' + esc(EXPENSE_CATEGORY_LABELS[c]) + '</option>',
    ).join('') +
    '</select></label> ' +
    '<label>Paid by <select id="exp-paidby" autocomplete="off">' +
    people
      .map((p) => '<option value="' + esc(p.id) + '">' + esc(p.name) + '</option>')
      .join('') +
    '</select></label></p>' +
    '<p>' + segmentedGroupHtml('exp-mode', 'Split', 'equal', [['equal', 'Equally'], ['custom', 'By exact amounts'], ['percent', 'By percentage']]) + '</p>' +
    '<div class="money__expense-members">' +
    people
      .map(
        (p) =>
          '<div class="money__expense-member"><label><input type="checkbox" name="exp-member" value="' +
          esc(p.id) +
          '" checked /> ' +
          esc(p.name) +
          '</label> <input type="text" name="exp-custom-' +
          esc(p.id) +
          '" placeholder="Exact share" inputmode="decimal" autocomplete="off" /> <input type="text" name="exp-percent-' +
          esc(p.id) +
          '" placeholder="%" inputmode="decimal" autocomplete="off" /></div>',
      )
      .join('') +
    '</div>' +
    '<p><button class="btn-primary" data-action="expense-add" data-trip="' +
    esc(trip.id) +
    '">Add expense</button></p>';
  if (companions.length === 0) {
    out +=
      '<p class="muted">Add travellers on the More tab to split costs.</p>';
  }
  if (expenses.length > 0) {
    out +=
      '<p><button class="btn-secondary" data-action="export-expenses" data-trip="' +
      esc(trip.id) +
      '">Export expenses as CSV</button></p>';
  }
  out += '</section>';
  return out;
}

// Expense categories and their labels (money completion): the one
// list the expense form and the budget view both render, matching
// core/types.ts ExpenseCategory and core/budget.ts's category order.
export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'lodging',
  'food',
  'transport',
  'activities',
  'shopping',
  'other',
];
export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  lodging: 'Lodging',
  food: 'Food',
  transport: 'Transport',
  activities: 'Activities',
  shopping: 'Shopping',
  other: 'Other',
};

// The ECB freshness note shared by the expense and budget
// sections: fresh rates name the latest published date; stale
// rates say plainly that the live feed could not be reached and
// the last cached copy is what conversions used.
export function ecbRateNote(ecb: EcbRatesResult): string {
  if (ecb.table.latestDate === null) {
    return '<p class="muted">No European Central Bank rates are available yet, so amounts are shown in their own currencies.</p>';
  }
  if (ecb.stale) {
    return (
      '<p class="muted">The live ECB feed could not be reached, so conversions use the last cached rates' +
      (ecb.fetchedOn ? ' (fetched ' + esc(ecb.fetchedOn) + ')' : '') +
      ', latest published ' +
      esc(ecb.table.latestDate) +
      '.</p>'
    );
  }
  return (
    '<p class="muted">Conversions use European Central Bank reference rates, latest published ' +
    esc(ecb.table.latestDate) +
    '.</p>'
  );
}

// One budget bucket as a line: home totals when a home currency is
// chosen, the native per currency amounts when it is not, and any
// amounts no ECB rate could convert named in their own currency.
function budgetBucketLine(label: string, bucket: BudgetBucket, homeCurrency: string | null): string {
  const side = (
    home: number | null,
    unconverted: { currency: string; amountCents: number }[],
  ): string => {
    const parts: string[] = [];
    if (home !== null) parts.push(formatCents(home) + ' ' + (homeCurrency ?? ''));
    for (const u of unconverted) parts.push(formatCents(u.amountCents) + ' ' + u.currency);
    return parts.length > 0 ? parts.join(' + ') : '0.00' + (homeCurrency ? ' ' + homeCurrency : '');
  };
  return (
    '<li><span class="money__budget-label">' +
    esc(label) +
    '</span> <span class="money__budget-planned">Planned ' +
    esc(
      bucket.plannedCents !== null &&
        bucket.plannedMaxCents !== null &&
        bucket.plannedMaxCents > bucket.plannedCents &&
        bucket.unconvertedPlanned.length === 0
        ? formatCents(bucket.plannedCents) + ' to ' + formatCents(bucket.plannedMaxCents) + ' ' + (homeCurrency ?? '')
        : side(bucket.plannedCents, bucket.unconvertedPlanned),
    ) +
    '</span><span class="money__budget-spent">Spent ' +
    esc(side(bucket.spentCents, bucket.unconvertedSpent)) +
    '</span></li>'
  );
}

// The budget section of the Money view (money completion): planned
// versus spent per day and per category in the home currency.
export function moneyBudgetSectionHtml(budget: BudgetView, ecb: EcbRatesResult): string {
  let out = '<section class="card money__budget"><h2>Budget</h2>';
  if (budget.homeCurrency === null) {
    out +=
      '<p class="muted">Pick a home currency above to total in one currency.</p>';
  }
  out +=
    '<h3>Day by day</h3><ul class="plain money__budget-days">' +
    budget.days.map((d) => budgetBucketLine(dateLabel(d.date), d, budget.homeCurrency)).join('') +
    '</ul>' +
    '<h3>By category</h3><ul class="plain money__budget-categories">' +
    budget.categories
      .map((c) => budgetBucketLine(EXPENSE_CATEGORY_LABELS[c.category], c, budget.homeCurrency))
      .join('') +
    '</ul>' +
    '<ul class="plain money__budget-totals">' +
    budgetBucketLine('Whole trip', budget.totals, budget.homeCurrency) +
    '</ul>';
  if (budget.expensesOffTripDays > 0) {
    out +=
      '<p class="muted">' +
      budget.expensesOffTripDays +
      (budget.expensesOffTripDays === 1 ? ' expense is' : ' expenses are') +
      ' dated outside the trip days: counted in the categories and the whole trip, in no day row.</p>';
  }
  if (budget.missingCurrencyItemIds.length > 0) {
    out +=
      '<p class="muted">' +
      budget.missingCurrencyItemIds.length +
      (budget.missingCurrencyItemIds.length === 1 ? ' item has' : ' items have') +
      ' a cost but no currency, so those amounts are not in the budget.</p>';
  }
  out += ecbRateNote(ecb);
  out += '</section>';
  return out;
}

// The Split costs section of the Money view: per person totals and, once
// there are companions and costed items, a split form per item. A pure
// function of the data the caller has already loaded.
export function moneySplitSectionHtml(
  trip: Trip,
  items: Item[],
  companions: Companion[],
  splits: CostSplit[],
): string {
  const splitByItem = new Map(splits.map((sp) => [sp.itemId, sp] as const));
  const people: { id: string; name: string }[] = [
    { id: OWNER_COMPANION_ID, name: 'You' },
    ...companions.map((c) => ({ id: c.id, name: c.name })),
  ];
  const nameOf = (id: string): string => companionDisplayName(companions, id);
  const costed = items.filter(
    (i) => i.status !== 'dropped' && i.costAmount !== null && Number.isFinite(i.costAmount),
  );

  const totals = perPersonTotals(items, splits);
  const totalsLines = people
    .map((person) => {
      const mine = totals.filter((t) => t.companionId === person.id);
      if (mine.length === 0) return '';
      return (
        '<li>' +
        esc(person.name) +
        ' owes ' +
        mine
          .map(
            (t) =>
              formatCents(t.outstandingAmountCents) +
              ' ' +
              esc(t.currency) +
              ' outstanding' +
              (t.settledAmountCents > 0
                ? ', ' + formatCents(t.settledAmountCents) + ' ' + esc(t.currency) + ' settled'
                : ''),
          )
          .join(', ') +
        '</li>'
      );
    })
    .filter(Boolean)
    .join('');
  const totalsHtml = totalsLines
    ? '<h3>Per person</h3><ul class="plain money__split-totals">' + totalsLines + '</ul>'
    : '';

  if (companions.length === 0) {
    return (
      '<section class="card money__split"><h2>Split costs</h2>' +
      '<p class="muted">Add the people travelling with you to split costs with them.</p>' +
      '<p><a class="button" data-action="goto-companions" href="#/trip/' +
      esc(trip.id) +
      '/trip">Add companions</a></p>' +
      totalsHtml +
      '</section>'
    );
  }
  if (costed.length === 0) {
    return (
      '<section class="card money__split"><h2>Split costs</h2>' +
      '<p class="muted">No costs recorded yet, so there is nothing to split.</p>' +
      totalsHtml +
      '</section>'
    );
  }

  const rows = costed
    .map((item) => {
      const split = splitByItem.get(item.id);
      const inSplit = new Set(split?.companionIds ?? []);
      const boxes = people
        .map(
          (person) =>
            '<label><input type="checkbox" name="split-' +
            item.id +
            '" value="' +
            person.id +
            '"' +
            (inSplit.has(person.id) ? ' checked' : '') +
            ' /> ' +
            esc(person.name) +
            '</label>',
        )
        .join(' ');
      const shares =
        split && item.costCurrency
          ? '<div class="split-shares">' +
            splitSharesForSplit(Math.round((item.costAmount ?? 0) * 100), split)
              .map((share) => {
                const displayName = nameOf(share.companionId);
                const possessive =
                  share.companionId === OWNER_COMPANION_ID ? 'your' : displayName + "'s";
                const action = share.settled ? 'split-unsettle' : 'split-settle';
                const label = share.settled
                  ? "Mark " + possessive + ' share as unpaid'
                  : "Mark " + possessive + ' share as paid';
                return (
                  '<div class="split-share">' +
                  '<span>' +
                  esc(displayName) +
                  ' ' +
                  formatCents(share.amountCents) +
                  ' ' +
                  esc(item.costCurrency!.toUpperCase()) +
                  (share.settled ? ' · settled' : ' · outstanding') +
                  '</span> ' +
                  '<button class="btn-tertiary" data-action="' +
                  action +
                  '" data-split="' +
                  split.id +
                  '" data-companion="' +
                  esc(share.companionId) +
                  '">' +
                  esc(label) +
                  '</button></div>'
                );
              })
              .join('') +
            '</div>'
          : '';
      return (
        '<li><span class="title">' +
        esc(item.title) +
        '</span> <span class="muted">' +
        item.costAmount +
        ' ' +
        esc(item.costCurrency ?? '') +
        '</span><div class="split-people">' +
        boxes +
        '</div>' +
        shares +
        '<p><button class="btn-secondary" data-action="split-save" data-item="' +
        item.id +
        '">Save split</button>' +
        (split
          ? ' <button class="btn-tertiary" data-action="split-clear" data-split="' + split.id + '">Clear split</button>'
          : '') +
        '</p></li>'
      );
    })
    .join('');
  return (
    '<section class="card money__split"><h2>Split costs</h2>' +
    '<p class="muted">Tick who shares each cost, then save. Shares are equal; an odd cent goes to the earliest people ticked. When a share is paid, mark it settled with one tap.</p>' +
    '<ul class="plain money__split-rows">' +
    rows +
    '</ul>' +
    totalsHtml +
    '</section>'
  );
}

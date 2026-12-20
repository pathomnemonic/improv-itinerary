// The Money view's page builders: the totals overview and the
// exchange rate section. Pure functions of their arguments (moved out
// of ui/app.ts unchanged apart from taking the rate notice as a
// parameter); every figure comes from core/money and core/fx.

import {
  BALANCE_NOT_RECORDED_LINE,
  buildMoneyView,
  formatCents,
  moneySummaryCard,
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

// Where the money goes: spend grouped by kind as proportional bars, each
// opening to the items inside it. Pure HTML from the money view's own
// per-currency item lists, so the bars always add back up to the totals
// the rest of the page shows. One currency at a time, never mixed.

import type { Item } from '../core/types';
import type { CurrencySpendItems } from '../core/money';

export interface MoneyGroup {
  key: string;
  label: string;
  total: number;
  share: number;
  lines: { title: string; date: string | null; amount: number }[];
}

const LABELS: Record<string, string> = {
  hotel: 'Stays',
  flight: 'Flights',
  transport: 'Getting around',
  tour: 'Tours and tickets',
  other: 'Other bookings',
  activity: 'Things to do',
};

function kindOf(item: Item | undefined, booking: boolean): string {
  if (item?.booking) return item.booking.subtype;
  return booking ? 'other' : 'activity';
}

/** Groups for one currency, biggest first. */
export function moneyGroups(spend: CurrencySpendItems, items: readonly Item[]): MoneyGroup[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const groups = new Map<string, MoneyGroup>();
  let sum = 0;
  for (const line of spend.items) {
    if (!(line.amount > 0)) continue;
    const key = kindOf(byId.get(line.itemId), line.booking);
    let g = groups.get(key);
    if (!g) {
      g = { key, label: LABELS[key] ?? 'Other', total: 0, share: 0, lines: [] };
      groups.set(key, g);
    }
    g.total += line.amount;
    g.lines.push({ title: line.title, date: line.date, amount: line.amount });
    sum += line.amount;
  }
  const out = [...groups.values()].sort((a, b) => b.total - a.total);
  for (const g of out) {
    g.share = sum > 0 ? g.total / sum : 0;
    g.lines.sort((a, b) => b.amount - a.amount);
  }
  return out;
}

const esc = (v: string): string =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const money = (n: number): string => (Math.round(n * 100) / 100).toLocaleString('en', { maximumFractionDigits: 2 });

/** The chart card, or '' when there is nothing costed. */
export function moneyChartHtml(spend: readonly CurrencySpendItems[], items: readonly Item[]): string {
  const cards = spend
    .map((s) => ({ s, groups: moneyGroups(s, items) }))
    .filter((c) => c.groups.length > 0);
  if (!cards.length) return '';
  return (
    '<section class="card money-chart"><h2>Where the money goes</h2>' +
    cards
      .map(
        ({ s, groups }) =>
          '<div class="money-chart__cur"><h3>' + esc(s.currency) + '</h3><ul class="money-chart__bars">' +
          groups
            .map(
              (g, i) =>
                '<li><details class="money-chart__row"><summary><span class="money-chart__label">' + esc(g.label) +
                '</span><span class="money-chart__amt">' + money(g.total) + ' <small>' + Math.round(g.share * 100) + '%</small></span>' +
                '<span class="money-chart__bar" aria-hidden="true"><i class="money-chart__fill money-chart__fill--' + (i % 5) +
                '" style="width:' + Math.max(2, Math.round(g.share * 100)) + '%"></i></span></summary>' +
                '<ul class="plain money-chart__lines">' +
                g.lines.map((l) => '<li><span>' + esc(l.title) + (l.date ? ' <small>' + esc(l.date) + '</small>' : '') + '</span><b>' + money(l.amount) + '</b></li>').join('') +
                '</ul></details></li>',
            )
            .join('') +
          '</ul></div>',
      )
      .join('') +
    '</section>'
  );
}

// The extra summary rows on the wide planner's trip card: what the trip is planned to cost, what is
// spent, the traveler's own budget, and how many ideas are saved. Pure; every figure comes from the
// budget view and the items the app already holds. A row with nothing true to say is not returned.

import { formatCents } from './money';
import type { BudgetView } from './budget';
import type { Item } from './types';

export interface SummaryRow {
  label: string;
  value: string;
}

export function savedIdeaCount(items: readonly Item[]): number {
  return items.filter((i) => i.kind === 'bench' && i.status === 'planned').length;
}

export function tripSummaryRows(input: {
  view: BudgetView | null;
  /** The traveler's own trip budget in home currency cents, when they set one. */
  budgetCents: number | null;
  items: readonly Item[];
}): SummaryRow[] {
  const rows: SummaryRow[] = [];
  const { view } = input;
  if (view && view.homeCurrency) {
    const cur = view.homeCurrency;
    const money = (c: number): string => formatCents(c) + ' ' + cur;
    const planned = view.totals.plannedCents;
    if (planned !== null && planned > 0) rows.push({ label: 'Planned costs', value: money(planned) });
    const spent = view.totals.spentCents;
    if (spent !== null && spent > 0) rows.push({ label: 'Spent so far', value: money(spent) });
    if (input.budgetCents && input.budgetCents > 0) rows.push({ label: 'Your budget', value: money(input.budgetCents) });
  }
  const saved = savedIdeaCount(input.items);
  if (saved > 0) rows.push({ label: 'Saved ideas', value: String(saved) });
  return rows;
}

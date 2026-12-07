// Budget forecast: what you can still spend per day. Pure. The traveler sets one number for the trip
// (device local, never synced), and this reads the budget view's own totals: what has gone out, and
// what the remaining days already commit you to. No guessing at future spending beyond what the plan
// says; amounts that could not be converted to the home currency are named, never ignored.

import { formatCents } from './money';
import type { BudgetView } from './budget';

export interface Forecast {
  totalCents: number;
  spentCents: number;
  /** Planned cost still ahead (today included) that is not yet spent. */
  committedCents: number;
  /** total - spent - committed: what is free to spend. Negative means over. */
  freeCents: number;
  daysLeft: number;
  /** Free money divided over the days left; null when no days are left. */
  perDayCents: number | null;
  state: 'ok' | 'tight' | 'over';
  /** True when some amounts had no rate, so the totals are a floor. */
  incomplete: boolean;
}

export function forecastBudget(input: { totalCents: number; view: BudgetView; todayISO: string }): Forecast | null {
  const { totalCents, view, todayISO } = input;
  if (!(totalCents > 0) || view.homeCurrency === null || view.totals.spentCents === null) return null;
  const spent = view.totals.spentCents;
  let committed = 0;
  let daysLeft = 0;
  for (const d of view.days) {
    if (d.date < todayISO) continue;
    daysLeft += 1;
    committed += Math.max(0, (d.plannedCents ?? 0) - (d.spentCents ?? 0));
  }
  const free = totalCents - spent - committed;
  const state: Forecast['state'] = free < 0 ? 'over' : free < totalCents * 0.1 ? 'tight' : 'ok';
  const incomplete = view.totals.unconvertedSpent.length > 0 || view.totals.unconvertedPlanned.length > 0;
  return {
    totalCents,
    spentCents: spent,
    committedCents: committed,
    freeCents: free,
    daysLeft,
    perDayCents: daysLeft > 0 ? Math.floor(free / daysLeft) : null,
    state,
    incomplete,
  };
}

export function forecastWords(f: Forecast, currency: string): string[] {
  const money = (c: number): string => formatCents(Math.abs(c)) + ' ' + currency;
  const lines: string[] = [];
  if (f.state === 'over') {
    lines.push('You are on course to go over by ' + money(f.freeCents) + ' once what is already planned is paid.');
  } else if (f.perDayCents !== null) {
    lines.push('About ' + money(f.perDayCents) + ' a day left to spend, after what is already planned (' + f.daysLeft + (f.daysLeft === 1 ? ' day' : ' days') + ' to go).');
  } else {
    lines.push('The trip is over. You came in ' + money(f.freeCents) + ' under budget.');
  }
  lines.push('Spent ' + money(f.spentCents) + ', planned ahead ' + money(f.committedCents) + ', of ' + money(f.totalCents) + '.');
  if (f.incomplete) lines.push('Some amounts had no exchange rate, so these figures are a floor.');
  return lines;
}

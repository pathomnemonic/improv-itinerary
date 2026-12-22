import { describe, expect, it } from 'vitest';
import { tripSummaryRows, savedIdeaCount } from '../src/core/trip-summary';
import type { BudgetView } from '../src/core/budget';
import type { Item } from '../src/core/types';

const bucket = (planned: number | null, spent: number | null) =>
  ({ plannedCents: planned, plannedMaxCents: planned, spentCents: spent, unconvertedPlanned: [], unconvertedSpent: [], rateDates: [] });
const view = (home: string | null, planned: number | null, spent: number | null): BudgetView =>
  ({ tripId: 't', homeCurrency: home, days: [], categories: [], totals: bucket(planned, spent), possibleDuplicateSpends: [], expensesOffTripDays: 0, missingCurrencyItemIds: [], skippedExpenseIds: [] }) as unknown as BudgetView;
const item = (id: string, kind: string, status: string) => ({ id, kind, status }) as unknown as Item;

describe('tripSummaryRows', () => {
  it('lists planned, spent, budget and saved ideas when each is real', () => {
    const rows = tripSummaryRows({ view: view('EUR', 120000, 4500), budgetCents: 200000, items: [item('a', 'bench', 'planned'), item('b', 'bench', 'planned')] });
    expect(rows.map((r) => r.label)).toEqual(['Planned costs', 'Spent so far', 'Your budget', 'Saved ideas']);
    expect(rows[0].value).toContain('EUR');
    expect(rows[3].value).toBe('2');
  });
  it('omits money rows with no home currency or nothing to say', () => {
    expect(tripSummaryRows({ view: view(null, null, null), budgetCents: 5000, items: [] })).toEqual([]);
    expect(tripSummaryRows({ view: view('EUR', 0, 0), budgetCents: null, items: [] })).toEqual([]);
    expect(tripSummaryRows({ view: null, budgetCents: null, items: [] })).toEqual([]);
  });
  it('counts only planned bench items as saved ideas', () => {
    expect(savedIdeaCount([item('a', 'bench', 'planned'), item('b', 'bench', 'dropped'), item('c', 'bench', 'done'), item('d', 'anchor', 'planned')])).toBe(1);
  });
});

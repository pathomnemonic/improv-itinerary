import { describe, expect, it } from 'vitest';
import { forecastBudget, forecastWords } from '../src/core/budget-forecast';

const row = (date: string, planned: number, spent: number) => ({ dayId: date, date, plannedCents: planned, spentCents: spent });
const view = (days: ReturnType<typeof row>[], spent: number, extra: Record<string, unknown> = {}) =>
  ({ tripId: 't', homeCurrency: 'EUR', days, totals: { spentCents: spent, plannedCents: 0, unconvertedPlanned: [], unconvertedSpent: [] }, ...extra }) as never;

describe('budget forecast', () => {
  const days = [row('2027-06-01', 5000, 5000), row('2027-06-02', 8000, 2000), row('2027-06-03', 6000, 0), row('2027-06-04', 0, 0)];

  it('divides what is free over the days left, after what is planned', () => {
    // total 100000, spent 7000 (all so far), today is June 2: committed = (8000-2000)+6000 = 12000, free = 81000, 3 days left.
    const f = forecastBudget({ totalCents: 100000, view: view(days, 7000), todayISO: '2027-06-02' })!;
    expect(f.committedCents).toBe(12000);
    expect(f.freeCents).toBe(81000);
    expect(f.daysLeft).toBe(3);
    expect(f.perDayCents).toBe(27000);
    expect(f.state).toBe('ok');
    expect(forecastWords(f, 'EUR')[0]).toContain('270.00 EUR a day');
  });

  it('says tight below ten percent and over when negative', () => {
    expect(forecastBudget({ totalCents: 20000, view: view(days, 7000), todayISO: '2027-06-02' })!.state).toBe('tight');
    const over = forecastBudget({ totalCents: 15000, view: view(days, 7000), todayISO: '2027-06-02' })!;
    expect(over.state).toBe('over');
    expect(forecastWords(over, 'EUR')[0]).toContain('over by');
  });

  it('wraps up after the last day', () => {
    const f = forecastBudget({ totalCents: 100000, view: view(days, 40000), todayISO: '2027-07-01' })!;
    expect(f.perDayCents).toBeNull();
    expect(forecastWords(f, 'EUR')[0]).toContain('under budget');
  });

  it('has no forecast without a budget, a home currency, or converted spending', () => {
    expect(forecastBudget({ totalCents: 0, view: view(days, 0), todayISO: '2027-06-02' })).toBeNull();
    expect(forecastBudget({ totalCents: 1000, view: view(days, 0, { homeCurrency: null }), todayISO: '2027-06-02' })).toBeNull();
  });

  it('says so when some amounts could not be converted', () => {
    const v = view(days, 7000);
    (v as { totals: { unconvertedSpent: unknown[] } }).totals.unconvertedSpent = [{ currency: 'THB', amountCents: 100 }];
    const f = forecastBudget({ totalCents: 100000, view: v, todayISO: '2027-06-02' })!;
    expect(f.incomplete).toBe(true);
    expect(forecastWords(f, 'EUR').join(' ')).toContain('floor');
  });
});

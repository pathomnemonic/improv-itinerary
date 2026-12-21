import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { formatCents, perPersonTotals, splitCost } from '../src/core/money';
import { moneyExpensesSectionHtml } from '../src/ui/money-view';
import type { Companion, Expense, Trip } from '../src/core/types';
import { EMPTY_ECB_TABLE } from '../src/core/ecb';
import type { EcbRatesResult } from '../src/services/ecb-rates';
import type { CostSplit, Item } from '../src/core/types';

// Split costs for group trips: integer cents, remainder to the earliest
// companions, totals per person per currency. All data fictional.

let seq = 0;

function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'booking',
    title: 'Cost ' + seq,
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: seq,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'shared',
    createdAtISO: '2026-11-01T00:00:00Z',
    ...overrides,
  };
}

function split(
  itemId: string,
  companionIds: string[],
  settledCompanionIds: string[] = [],
): CostSplit {
  seq += 1;
  return { id: 'split_' + seq, tripId: 'trip_1', itemId, companionIds, settledCompanionIds };
}

describe('splitCost', () => {
  it('divides evenly when the amount splits clean', () => {
    expect(splitCost(1000, ['a', 'b', 'c', 'd'])).toEqual([
      { companionId: 'a', amountCents: 250 },
      { companionId: 'b', amountCents: 250 },
      { companionId: 'c', amountCents: 250 },
      { companionId: 'd', amountCents: 250 },
    ]);
  });

  it('gives the remainder cents to the earliest companions, in order', () => {
    expect(splitCost(100, ['a', 'b', 'c'])).toEqual([
      { companionId: 'a', amountCents: 34 },
      { companionId: 'b', amountCents: 33 },
      { companionId: 'c', amountCents: 33 },
    ]);
    expect(splitCost(101, ['a', 'b', 'c']).map((s) => s.amountCents)).toEqual([34, 34, 33]);
  });

  it('shares always add back up to the original amount', () => {
    for (const amount of [1, 2, 99, 100, 101, 9999]) {
      const shares = splitCost(amount, ['a', 'b', 'c']);
      expect(shares.reduce((n, s) => n + s.amountCents, 0)).toBe(amount);
    }
  });

  it('gives everything to a single companion', () => {
    expect(splitCost(1234, ['a'])).toEqual([{ companionId: 'a', amountCents: 1234 }]);
  });

  it('returns no shares for no companions', () => {
    expect(splitCost(1000, [])).toEqual([]);
  });

  it('splits a zero or negative amount as all zero shares', () => {
    expect(splitCost(0, ['a', 'b'])).toEqual([
      { companionId: 'a', amountCents: 0 },
      { companionId: 'b', amountCents: 0 },
    ]);
    expect(splitCost(-50, ['a'])).toEqual([{ companionId: 'a', amountCents: 0 }]);
  });

  it('rounds a fractional cent amount before splitting', () => {
    expect(splitCost(100.6, ['a', 'b']).map((s) => s.amountCents)).toEqual([51, 50]);
  });

  it('counts a companion listed twice only once', () => {
    expect(splitCost(100, ['a', 'a', 'b'])).toEqual([
      { companionId: 'a', amountCents: 50 },
      { companionId: 'b', amountCents: 50 },
    ]);
  });
});

describe('perPersonTotals', () => {
  it('sums what each companion owes per currency across split items', () => {
    const dinner = makeItem({ costAmount: 90, costCurrency: 'USD' });
    const taxi = makeItem({ costAmount: 30, costCurrency: 'USD' });
    const tour = makeItem({ costAmount: 1000, costCurrency: 'THB' });
    const totals = perPersonTotals(
      [dinner, taxi, tour],
      [split(dinner.id, ['a', 'b', 'c']), split(taxi.id, ['a', 'b']), split(tour.id, ['a', 'b'])],
    );
    expect(totals).toEqual([
      { companionId: 'a', currency: 'THB', amountCents: 50000, settledAmountCents: 0, outstandingAmountCents: 50000 },
      { companionId: 'a', currency: 'USD', amountCents: 4500, settledAmountCents: 0, outstandingAmountCents: 4500 },
      { companionId: 'b', currency: 'THB', amountCents: 50000, settledAmountCents: 0, outstandingAmountCents: 50000 },
      { companionId: 'b', currency: 'USD', amountCents: 4500, settledAmountCents: 0, outstandingAmountCents: 4500 },
      { companionId: 'c', currency: 'USD', amountCents: 3000, settledAmountCents: 0, outstandingAmountCents: 3000 },
    ]);
  });

  it('converts major unit costs to cents and applies the remainder rule', () => {
    const item = makeItem({ costAmount: 10.01, costCurrency: 'USD' });
    const totals = perPersonTotals([item], [split(item.id, ['a', 'b', 'c'])]);
    // 1001 cents over three people: 334, 334, 333.
    expect(totals.map((t) => t.amountCents)).toEqual([334, 334, 333]);
  });

  it('skips dropped items, unsplit items, and splits for missing items', () => {
    const dropped = makeItem({ costAmount: 50, costCurrency: 'USD', status: 'dropped' });
    const unsplit = makeItem({ costAmount: 50, costCurrency: 'USD' });
    const live = makeItem({ costAmount: 20, costCurrency: 'USD' });
    const totals = perPersonTotals(
      [dropped, unsplit, live],
      [split(dropped.id, ['a']), split('item_missing', ['a']), split(live.id, ['a', 'b'])],
    );
    expect(totals).toEqual([
      { companionId: 'a', currency: 'USD', amountCents: 1000, settledAmountCents: 0, outstandingAmountCents: 1000 },
      { companionId: 'b', currency: 'USD', amountCents: 1000, settledAmountCents: 0, outstandingAmountCents: 1000 },
    ]);
  });

  it('never guesses a currency for a costed item that has none', () => {
    const item = makeItem({ costAmount: 42, costCurrency: null });
    expect(perPersonTotals([item], [split(item.id, ['a'])])).toEqual([]);
  });

  it('normalizes currency codes the same way as the rest of money', () => {
    const item = makeItem({ costAmount: 10, costCurrency: 'usd' });
    expect(perPersonTotals([item], [split(item.id, ['a'])])).toEqual([
      { companionId: 'a', currency: 'USD', amountCents: 1000, settledAmountCents: 0, outstandingAmountCents: 1000 },
    ]);
  });

  it('returns nothing when there are no splits', () => {
    const item = makeItem({ costAmount: 10, costCurrency: 'USD' });
    expect(perPersonTotals([item], [])).toEqual([]);
  });
});

describe('formatCents', () => {
  it('formats cents as a major unit amount with exactly two decimals', () => {
    expect(formatCents(1250)).toBe('12.50');
    expect(formatCents(1200)).toBe('12.00');
    expect(formatCents(33)).toBe('0.33');
    expect(formatCents(0)).toBe('0.00');
  });
});

// Gate G-C7: the expense form hides the split mode you did not choose.
// On current main the mechanism is the members container's data-mode:
// bindCommon syncs it from the Split segmented control, and style.css
// shows only the matching mode's share inputs. (The MN3 hand back's
// alternate mechanism, data-split-mode attributes with an inline
// display:none on the percent input, was not landed: the inline style
// would override the data-mode CSS and percent inputs could never
// appear. Settlement: build-mn3-settlement.md.)
describe('expense form split mode visibility (G-C7)', () => {
  const trip: Trip = {
    id: 'trip_test',
    title: 'Test',
    startDate: '2027-06-01',
    endDate: '2027-06-02',
    destinations: ['Testville'],
    createdBy: 'u1',
    createdAtISO: '2027-01-01T00:00:00Z',
  };
  const companions: Companion[] = [{ id: 'c1', tripId: 'trip_test', name: 'Ana', createdBy: 'u1' }];
  const ecb: EcbRatesResult = { table: EMPTY_ECB_TABLE, stale: true, fetchedOn: null };

  it('renders both modes of share inputs inside the members container', () => {
    const html = moneyExpensesSectionHtml(trip, [] as Expense[], companions, 'EUR', ecb);
    expect(html).toContain('money__expense-members');
    expect(html).toContain('name="exp-custom-');
    expect(html).toContain('name="exp-percent-');
    // No inline hiding: visibility belongs to the data-mode CSS alone.
    expect(html).not.toContain('style="display:none"');
  });

  it('style.css hides both share inputs until data-mode names one', () => {
    const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
    expect(css).toContain('.money__expense-members input[name^="exp-custom-"]');
    expect(css).toContain('.money__expense-members[data-mode="custom"] input[name^="exp-custom-"]');
    expect(css).toContain('.money__expense-members[data-mode="percent"] input[name^="exp-percent-"]');
  });

  it('the app syncs the container data-mode from the Split control', () => {
    const app = readFileSync(new URL('../src/ui/app.ts', import.meta.url), 'utf8');
    expect(app).toContain("members.dataset.mode = modeGroup.dataset.value || 'equal'");
  });
});

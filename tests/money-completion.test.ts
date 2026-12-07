import { describe, expect, it } from 'vitest';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { ensureEcbRates, type EcbFetcher } from '../src/services/ecb-rates';
import { parseEcbRates } from '../src/core/ecb';
import { buildBudgetView } from '../src/core/budget';
import type { EcbRatesResult } from '../src/services/ecb-rates';
import { App } from '../src/ui/app';
import type { ParseService } from '../src/services/parse';
import type { LocateService, NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';
import type { Companion, Day, Expense, Trip } from '../src/core/types';
import { OWNER_COMPANION_ID } from '../src/core/votes';

// Money completion wiring: the repo ledger, the ECB feed seam with
// its on device cache, and the Money view sections. All fictional.

const HIST_XML =
  '<Cube><Cube time="2027-05-14"><Cube currency="USD" rate="1.0800"/></Cube>' +
  '<Cube time="2027-05-15"><Cube currency="USD" rate="1.0900"/></Cube></Cube>';

const TRIP: Trip = {
  id: 'trip_1',
  title: 'Ledger Trip',
  startDate: '2027-05-14',
  endDate: '2027-05-15',
  destinations: ['Testville'],
  createdBy: 'user_1',
  createdAtISO: '2027-01-01T00:00:00Z',
};

const DAY1: Day = { id: 'day_1', tripId: 'trip_1', date: '2027-05-14', title: 'One', note: '' };

const ANA: Companion = { id: 'cmp_ana', tripId: 'trip_1', name: 'Ana', createdBy: 'user_1' };
const BEN: Companion = { id: 'cmp_ben', tripId: 'trip_1', name: 'Ben', createdBy: 'user_1' };

function makeExpense(overrides: Partial<Expense> = {}): Expense {
  return {
    id: 'exp_x',
    tripId: 'trip_1',
    dayId: 'day_1',
    date: '2027-05-14',
    title: 'Dinner',
    category: 'food',
    amountCents: 9000,
    currency: 'EUR',
    paidById: OWNER_COMPANION_ID,
    shareMode: 'equal',
    shares: [
      { memberId: OWNER_COMPANION_ID },
      { memberId: ANA.id },
      { memberId: BEN.id },
    ],
    createdBy: 'user_1',
    createdAtISO: '2027-05-14T12:00:00Z',
    ...overrides,
  };
}

async function makeRepo(): Promise<Repo> {
  const store = new MemoryStore();
  await store.init();
  return new Repo(store);
}

describe('repo expense ledger', () => {
  it('saves, lists in date order, and removes expenses', async () => {
    const repo = await makeRepo();
    await repo.saveExpense(makeExpense({ id: 'exp_b', date: '2027-05-15' }));
    await repo.saveExpense(makeExpense({ id: 'exp_a', date: '2027-05-14' }));
    await repo.saveExpense(makeExpense({ id: 'exp_other', tripId: 'trip_2' }));
    expect((await repo.listExpenses('trip_1')).map((e) => e.id)).toEqual(['exp_a', 'exp_b']);
    await repo.removeExpense('exp_a');
    expect((await repo.listExpenses('trip_1')).map((e) => e.id)).toEqual(['exp_b']);
  });

  it('round trips the ECB cache through settings', async () => {
    const repo = await makeRepo();
    expect(await repo.getEcbRateCache()).toBeNull();
    const table = parseEcbRates(HIST_XML);
    await repo.saveEcbRateCache({ id: 'ecb-rates', fetchedOn: '2027-05-15', table });
    const cache = await repo.getEcbRateCache();
    expect(cache?.fetchedOn).toBe('2027-05-15');
    expect(cache?.table.latestDate).toBe('2027-05-15');
  });
});

describe('ensureEcbRates', () => {
  it('fetches once, caches, and does not refetch the same day', async () => {
    const repo = await makeRepo();
    let calls = 0;
    const fetcher: EcbFetcher = async () => {
      calls += 1;
      return HIST_XML;
    };
    const first = await ensureEcbRates(repo, fetcher, '2027-05-15');
    expect(first.stale).toBe(false);
    expect(first.table.latestDate).toBe('2027-05-15');
    const callsAfterFirst = calls;
    expect(callsAfterFirst).toBeGreaterThan(0);
    const second = await ensureEcbRates(repo, fetcher, '2027-05-15');
    expect(second.stale).toBe(false);
    expect(calls).toBe(callsAfterFirst);
  });

  it('falls back to the last cached rates offline and says so', async () => {
    const repo = await makeRepo();
    const good: EcbFetcher = async () => HIST_XML;
    await ensureEcbRates(repo, good, '2027-05-15');
    const failing: EcbFetcher = async () => {
      throw new Error('offline');
    };
    const result = await ensureEcbRates(repo, failing, '2027-05-16');
    expect(result.stale).toBe(true);
    expect(result.fetchedOn).toBe('2027-05-15');
    expect(result.table.latestDate).toBe('2027-05-15');
  });

  it('marks a partial fetch stale, tries again next open, and survives a failing cache save', async () => {
    const repo = await makeRepo();
    let calls = 0;
    const half: EcbFetcher = async (url) => {
      calls += 1;
      if (url.includes('daily')) throw new Error('daily down');
      return HIST_XML;
    };
    const first = await ensureEcbRates(repo, half, '2027-05-15');
    expect(first.stale).toBe(true);
    expect(first.table.latestDate).toBe('2027-05-15');
    const before = calls;
    await ensureEcbRates(repo, half, '2027-05-15');
    expect(calls).toBeGreaterThan(before);

    const repo2 = await makeRepo();
    repo2.saveEcbRateCache = async () => {
      throw new Error('disk full');
    };
    const ok = await ensureEcbRates(repo2, async () => HIST_XML, '2027-05-15');
    expect(ok.stale).toBe(false);
    expect(ok.table.latestDate).toBe('2027-05-15');
  });

  it('reports an empty stale table when nothing was ever fetched', async () => {
    const repo = await makeRepo();
    const failing: EcbFetcher = async () => {
      throw new Error('offline');
    };
    const result = await ensureEcbRates(repo, failing, '2027-05-16');
    expect(result.stale).toBe(true);
    expect(result.table.latestDate).toBeNull();
    expect(result.fetchedOn).toBeNull();
  });
});

type MoneySections = {
  moneyExpensesSection(
    trip: Trip,
    expenses: Expense[],
    companions: Companion[],
    homeCurrency: string | null,
    ecb: EcbRatesResult,
  ): string;
  moneyBudgetSection(
    budget: ReturnType<typeof buildBudgetView>,
    ecb: EcbRatesResult,
  ): string;
  handleAction(data: Record<string, string>, el: unknown): Promise<void>;
  render(): Promise<void>;
  expenseError: string | null;
};

function makeApp(repo: Repo, root: unknown): MoneySections {
  const app = new App(
    root as HTMLElement,
    repo,
    {} as unknown as ParseService,
    {} as unknown as LocateService,
    {} as unknown as NotifyService,
    {} as unknown as VaultService,
    null,
    null,
    null,
    null,
    async () => HIST_XML,
  ) as unknown as MoneySections;
  app.render = async () => {};
  return app;
}

const ECB_OK: EcbRatesResult = {
  table: parseEcbRates(HIST_XML),
  stale: false,
  fetchedOn: '2027-05-15',
};

describe('money view completion sections', () => {
  it('renders expenses, balances, and the settle up payments', async () => {
    const repo = await makeRepo();
    const app = makeApp(repo, {});
    const html = app.moneyExpensesSection(TRIP, [makeExpense()], [ANA, BEN], 'EUR', ECB_OK);
    expect(html).toContain('Shared expenses');
    expect(html).toContain('Dinner');
    expect(html).toContain('90.00 EUR');
    expect(html).toContain('Ana 30.00 EUR');
    expect(html).toContain('Balances');
    expect(html).toContain('You is owed 60.00 EUR');
    expect(html).toContain('Settle up');
    expect(html).toContain('Ana pays You 30.00 EUR');
    expect(html).toContain('Ben pays You 30.00 EUR');
    expect(html).toContain('Export expenses as CSV');
  });

  it('renders the budget with planned and spent per day and category', async () => {
    const repo = await makeRepo();
    const app = makeApp(repo, {});
    const budget = buildBudgetView({
      trip: TRIP,
      days: [DAY1],
      items: [],
      expenses: [makeExpense()],
      homeCurrency: 'EUR',
      table: ECB_OK.table,
    });
    const html = app.moneyBudgetSection(budget, ECB_OK);
    expect(html).toContain('Budget');
    expect(html).toContain('Day by day');
    expect(html).toContain('By category');
    expect(html).toContain('Food');
    expect(html).toContain('Spent 90.00 EUR');
    expect(html).toContain('latest published 2027-05-15');
  });

  it('says the rates are cached when the feed could not be reached', async () => {
    const repo = await makeRepo();
    const app = makeApp(repo, {});
    const budget = buildBudgetView({
      trip: TRIP,
      days: [DAY1],
      items: [],
      expenses: [],
      homeCurrency: 'EUR',
      table: ECB_OK.table,
    });
    const html = app.moneyBudgetSection(budget, { ...ECB_OK, stale: true });
    expect(html).toContain('last cached rates');
  });
});

describe('expense add through the app handler', () => {
  function formRoot(customOwner = '', customAna = '') {
    const fields: Record<string, { value: string }> = {
      '#exp-title': { value: 'Dinner' },
      '#exp-amount': { value: '90.00' },
      '#exp-currency': { value: 'EUR' },
      '#exp-date': { value: '2027-05-14' },
      '#exp-category': { value: 'food' },
      '#exp-paidby': { value: OWNER_COMPANION_ID },
      '#exp-mode': { value: 'equal' },
      ['input[name="exp-custom-' + OWNER_COMPANION_ID + '"]']: { value: customOwner },
      ['input[name="exp-custom-' + ANA.id + '"]']: { value: customAna },
    };
    return {
      innerHTML: '',
      querySelector: (sel: string) => fields[sel] ?? null,
      querySelectorAll: (sel: string) =>
        sel === 'input[name="exp-member"]'
          ? [
              { checked: true, value: OWNER_COMPANION_ID },
              { checked: true, value: ANA.id },
            ]
          : [],
    };
  }

  it('saves a resolving expense split between the checked members', async () => {
    const repo = await makeRepo();
    await repo.saveTrip(TRIP);
    await repo.saveDay(DAY1);
    await repo.saveCompanion(ANA);
    const app = makeApp(repo, formRoot());
    await app.handleAction({ action: 'expense-add', trip: TRIP.id }, null);
    const saved = await repo.listExpenses(TRIP.id);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      title: 'Dinner',
      amountCents: 9000,
      currency: 'EUR',
      dayId: 'day_1',
      shareMode: 'equal',
    });
    expect(saved[0].shares.map((s) => s.memberId)).toEqual([OWNER_COMPANION_ID, ANA.id]);
    expect(app.expenseError).toBeNull();
  });

  it('refuses a custom split that does not add up and saves nothing', async () => {
    const repo = await makeRepo();
    await repo.saveTrip(TRIP);
    await repo.saveDay(DAY1);
    await repo.saveCompanion(ANA);
    const root = formRoot('50.00', '30.00');
    (root.querySelector as (sel: string) => { value: string } | null) = ((sel: string) => {
      if (sel === '#exp-mode') return { value: 'custom' };
      return {
        '#exp-title': { value: 'Dinner' },
        '#exp-amount': { value: '90.00' },
        '#exp-currency': { value: 'EUR' },
        '#exp-date': { value: '2027-05-14' },
        '#exp-category': { value: 'food' },
        '#exp-paidby': { value: OWNER_COMPANION_ID },
        ['input[name="exp-custom-' + OWNER_COMPANION_ID + '"]']: { value: '50.00' },
        ['input[name="exp-custom-' + ANA.id + '"]']: { value: '30.00' },
      }[sel] ?? null;
    }) as (sel: string) => { value: string } | null;
    const app = makeApp(repo, root);
    await app.handleAction({ action: 'expense-add', trip: TRIP.id }, null);
    expect(await repo.listExpenses(TRIP.id)).toEqual([]);
    expect(app.expenseError).toContain('add up to the expense total');
  });
});

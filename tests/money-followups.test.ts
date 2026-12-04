import { describe, expect, it } from 'vitest';
import {
  convertedTotals,
  makeFxRate,
  rateFor,
  withHomeCurrency,
  withRate,
  type FxSettings,
} from '../src/core/fx';
import { buildMoneyView, type MoneyView } from '../src/core/money';
import { App } from '../src/ui/app';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import type { ParseService } from '../src/services/parse';
import type { LocateService, NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';
import type { BookingDetails, Day, Item, Trip } from '../src/core/types';

// Money surface followups (cross review findings 3 and 5): a conversion
// that rounds to zero shows nothing, and an unusable rate entry says so
// instead of silently keeping the old rate. All fixtures fictional.

const TRIP: Trip = {
  id: 'trip_fx2',
  title: 'Test Trip',
  startDate: '2027-03-12',
  endDate: '2027-03-13',
  destinations: ['Testville'],
  createdBy: 'tester',
  createdAtISO: '2026-11-01T00:00:00Z',
};

const DAY1: Day = { id: 'day_1', tripId: TRIP.id, date: '2027-03-12', title: 'Arrival', note: '' };

let seq = 0;

function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
    tripId: TRIP.id,
    dayId: DAY1.id,
    kind: 'booking',
    title: 'Hotel Euro',
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: {
      subtype: 'hotel',
      provider: 'TestStays',
      reference: '',
      address: '',
      cutoffs: [],
      checkInDate: '2027-03-12',
      balanceDueAmount: 50,
      balanceDueCurrency: 'EUR',
    } as BookingDetails,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: seq,
    costAmount: 200,
    costCurrency: 'EUR',
    createdBy: 'tester',
    visibility: 'shared',
    createdAtISO: '2026-11-01T00:00:00Z',
    ...overrides,
  };
}

const EUR_USD = makeFxRate('eur', 'usd', 1.08, '2026-11-20')!;

// ---------------------------------------------------------------------------
// Finding 5: a conversion that rounds to zero is dropped.
// ---------------------------------------------------------------------------

describe('converted totals that round to zero (finding 5)', () => {
  it('drops a 1 cent THB total at 0.03 instead of emitting a zero conversion', () => {
    const thb = makeFxRate('THB', 'USD', 0.03, '2026-11-21')!;
    const settings: FxSettings = withRate({ homeCurrency: null, rates: {} }, thb);
    expect(
      convertedTotals([{ currency: 'THB', amount: 0.01, itemCount: 1 }], settings),
    ).toEqual([]);
    // A THB total that converts to a real cent amount still converts.
    const real = convertedTotals([{ currency: 'THB', amount: 1, itemCount: 1 }], settings);
    expect(real).toHaveLength(1);
    expect(real[0].convertedAmount).toBe(0.03);
  });
});

// ---------------------------------------------------------------------------
// Finding 3: an unusable rate entry keeps the stored rate and says so.
// ---------------------------------------------------------------------------

type FxApp = {
  handleAction(data: Record<string, string>, el: unknown): Promise<void>;
  render(): Promise<void>;
  moneyFxSectionHtml(view: MoneyView, fx: FxSettings): string;
};

async function makeFxApp(input: {
  preload: FxSettings | null;
  homeValue: string;
  rateValue: string;
  currency?: string;
}) {
  const store = new MemoryStore();
  await store.init();
  const repo = new Repo(store);
  if (input.preload) await repo.saveFxSettings(input.preload);
  const currency = input.currency ?? 'EUR';
  const rateInput = { value: input.rateValue, dataset: { currency } };
  const homeInput = { value: input.homeValue };
  const root = {
    innerHTML: '',
    querySelector: (sel: string) => (sel === '#fx-home' ? homeInput : null),
    querySelectorAll: (sel: string) => (sel === '.fx-rate-input' ? [rateInput] : []),
  };
  const app = new App(
    root as unknown as HTMLElement,
    repo,
    {} as unknown as ParseService,
    {} as unknown as LocateService,
    {} as unknown as NotifyService,
    {} as unknown as VaultService,
  ) as unknown as FxApp;
  app.render = async () => {};
  return { repo, app };
}

function fxSection(app: FxApp, fx: FxSettings): string {
  const view = buildMoneyView({ trip: TRIP, days: [DAY1], items: [makeItem()] });
  return app.moneyFxSectionHtml(view, fx);
}

describe('fx save with an unusable rate entry (finding 3)', () => {
  it.each(['0', '-1.5', 'abc'])(
    'keeps the previous rate for %s and shows a notice in the Exchange rates section',
    async (bad) => {
      const preload = withRate({ homeCurrency: null, rates: {} }, EUR_USD);
      const { repo, app } = await makeFxApp({ preload, homeValue: 'USD', rateValue: bad });
      await app.handleAction({ action: 'fx-save' }, null);
      const saved = await repo.getFxSettings();
      expect(saved.rates.EUR).toEqual(EUR_USD);
      expect(rateFor(saved, 'EUR')).toEqual(EUR_USD);
      const html = fxSection(app, saved);
      expect(html).toContain('Exchange rates');
      expect(html).toContain('not usable');
      expect(html).toContain('previous rate was kept');
      // The editor re renders with the stored value, not the bad entry.
      expect(html).toContain('value="1.08"');
    },
  );

  it('with no previous rate, sets none and says no rate was set', async () => {
    const { repo, app } = await makeFxApp({
      preload: { homeCurrency: 'USD', rates: {} },
      homeValue: 'USD',
      rateValue: '0',
    });
    await app.handleAction({ action: 'fx-save' }, null);
    const saved = await repo.getFxSettings();
    expect(saved.rates).toEqual({});
    const html = fxSection(app, saved);
    expect(html).toContain('not usable');
    expect(html).toContain('no rate was set');
  });

  it('a valid save shows no notice', async () => {
    const preload = withRate({ homeCurrency: null, rates: {} }, EUR_USD);
    const { repo, app } = await makeFxApp({ preload, homeValue: 'USD', rateValue: '1.2' });
    await app.handleAction({ action: 'fx-save' }, null);
    const saved = await repo.getFxSettings();
    expect(saved.rates.EUR.homePerUnit).toBe(1.2);
    expect(fxSection(app, saved)).not.toContain('not usable');
  });
});

// ---------------------------------------------------------------------------
// Slice 6 completion addendum, GPT 8: clearing the home currency must
// not resurrect the rates recorded against it. A null home means no
// rate applies, the same as a mismatched one.
// ---------------------------------------------------------------------------

describe('cleared home currency (slice 6 addendum, GPT 8)', () => {
  it('rateFor applies no rate while the home currency is cleared', () => {
    const settings: FxSettings = { homeCurrency: null, rates: { EUR: EUR_USD } };
    expect(rateFor(settings, 'EUR')).toBeNull();
  });

  it('clearing the home inerts every stored rate and every conversion', () => {
    const withHome: FxSettings = withRate({ homeCurrency: null, rates: {} }, EUR_USD);
    expect(rateFor(withHome, 'EUR')).toEqual(EUR_USD);
    const cleared = withHomeCurrency(withHome, null);
    expect(cleared.homeCurrency).toBeNull();
    // The rate stays recorded; it just no longer applies.
    expect(cleared.rates.EUR).toEqual(EUR_USD);
    expect(rateFor(cleared, 'EUR')).toBeNull();
    expect(convertedTotals([{ currency: 'EUR', amount: 200, itemCount: 1 }], cleared)).toEqual([]);
  });

  it('a rate recorded against a different home stays inert (unchanged)', () => {
    const settings: FxSettings = { homeCurrency: 'GBP', rates: { EUR: EUR_USD } };
    expect(rateFor(settings, 'EUR')).toBeNull();
  });
});

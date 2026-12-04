import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  perPersonTotals,
  settleShare,
  splitSharesForSplit,
  unsettleShare,
} from '../src/core/money';
import { buildMoneyView } from '../src/core/money';
import {
  convertedLine,
  convertedTotals,
  makeFxRate,
  withRate,
  type FxSettings,
} from '../src/core/fx';
import { sanitizeTripForShare } from '../src/core/share';
import {
  buildFamilyEdition,
  buildPrintEssentials,
  buildSafetyBuddyEdition,
  type BuddyEditionsInput,
  type EditionsInput,
} from '../src/core/editions';
import { buildEditionSharePayload } from '../src/core/edition-links';
import { App } from '../src/ui/app';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import type { ParseService } from '../src/services/parse';
import type { LocateService, NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';
import type { MoneyView } from '../src/core/money';
import type { CostSplit, Day, Item, Trip } from '../src/core/types';

// One tap settle for cost splits (ideal form round 2, item 8), plus the
// round 1 FX verification for balance surfaces. All data fictional:
// invented companions Ana and Bea, invented stays and rates.

const TRIP: Trip = {
  id: 'trip_settle',
  title: 'Settle Trip',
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
    createdBy: 'tester',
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
  return {
    id: 'split_' + seq,
    tripId: TRIP.id,
    itemId,
    companionIds,
    settledCompanionIds,
  };
}

describe('settleShare and unsettleShare', () => {
  it('marks one companion settled, in companion order, without mutating the input', () => {
    const base = split('item_1', ['ana', 'bea', 'owner']);
    const settled = settleShare(base, 'bea');
    expect(settled.settledCompanionIds).toEqual(['bea']);
    expect(settleShare(settled, 'ana').settledCompanionIds).toEqual(['ana', 'bea']);
    expect(base.settledCompanionIds).toEqual([]);
  });

  it('is idempotent and deduplicates', () => {
    const base = split('item_1', ['ana', 'bea'], ['ana', 'ana']);
    expect(settleShare(base, 'ana').settledCompanionIds).toEqual(['ana']);
  });

  it('cannot settle a companion who does not share the split', () => {
    const base = split('item_1', ['ana']);
    expect(settleShare(base, 'bea').settledCompanionIds).toEqual([]);
  });

  it('unsettle removes only that companion and is idempotent', () => {
    const base = split('item_1', ['ana', 'bea'], ['ana', 'bea']);
    expect(unsettleShare(base, 'ana').settledCompanionIds).toEqual(['bea']);
    expect(unsettleShare(base, 'zzz').settledCompanionIds).toEqual(['ana', 'bea']);
  });

  it('tolerates a legacy stored split with no settled field', () => {
    const legacy = { id: 's', tripId: TRIP.id, itemId: 'i', companionIds: ['ana'] } as CostSplit;
    expect(settleShare(legacy, 'ana').settledCompanionIds).toEqual(['ana']);
    expect(unsettleShare(legacy, 'ana').settledCompanionIds).toEqual([]);
  });
});

describe('splitSharesForSplit', () => {
  it('marks each derived share settled or outstanding, ignoring stray settled ids', () => {
    const s = split('item_1', ['ana', 'bea'], ['bea', 'ghost']);
    expect(splitSharesForSplit(1001, s)).toEqual([
      { companionId: 'ana', amountCents: 501, settled: false },
      { companionId: 'bea', amountCents: 500, settled: true },
    ]);
  });
});

describe('perPersonTotals settled versus outstanding', () => {
  it('separates settled from outstanding per person and currency', () => {
    const dinner = makeItem({ costAmount: 90, costCurrency: 'USD' });
    const taxi = makeItem({ costAmount: 30, costCurrency: 'USD' });
    const totals = perPersonTotals(
      [dinner, taxi],
      [split(dinner.id, ['ana', 'bea'], ['ana']), split(taxi.id, ['ana', 'bea'])],
    );
    expect(totals).toEqual([
      {
        companionId: 'ana',
        currency: 'USD',
        amountCents: 6000,
        settledAmountCents: 4500,
        outstandingAmountCents: 1500,
      },
      {
        companionId: 'bea',
        currency: 'USD',
        amountCents: 6000,
        settledAmountCents: 0,
        outstandingAmountCents: 6000,
      },
    ]);
    for (const t of totals) {
      expect(t.settledAmountCents + t.outstandingAmountCents).toBe(t.amountCents);
    }
  });

  it('settles the exact remainder cents a companion was derived', () => {
    const item = makeItem({ costAmount: 10.01, costCurrency: 'USD' });
    const totals = perPersonTotals([item], [split(item.id, ['ana', 'bea', 'cy'], ['cy'])]);
    const cy = totals.find((t) => t.companionId === 'cy')!;
    expect(cy).toEqual({
      companionId: 'cy',
      currency: 'USD',
      amountCents: 333,
      settledAmountCents: 333,
      outstandingAmountCents: 0,
    });
  });
});

describe('settled state stays local only', () => {
  it('costSplits stays out of the sync order', () => {
    const source = readFileSync(new URL('../src/services/supabase-store.ts', import.meta.url), 'utf8');
    const syncOrder = source.slice(source.indexOf('const SYNC_ORDER'), source.indexOf('];', source.indexOf('const SYNC_ORDER')));
    expect(syncOrder).not.toContain('costSplits');
    expect(source).toContain("'costSplits'");
    const localOnly = source.slice(source.indexOf('const LOCAL_ONLY'), source.indexOf(']);', source.indexOf('const LOCAL_ONLY')));
    expect(localOnly).toContain('costSplits');
  });

  it('never enters share or edition payloads', () => {
    const item = makeItem({
      title: 'Fictional Dinner',
      costAmount: 60,
      costCurrency: 'USD',
      visibility: 'shared',
    });
    const s = split(item.id, ['ana', 'bea'], ['ana']);
    const input: EditionsInput = { trip: TRIP, days: [DAY1], items: [item], checks: [] };
    const buddy: BuddyEditionsInput = { ...input, emergencyContacts: [] };
    const payloads = [
      JSON.stringify(sanitizeTripForShare(TRIP, [DAY1], [item])),
      JSON.stringify(buildFamilyEdition(input)),
      JSON.stringify(buildSafetyBuddyEdition(buddy)),
      JSON.stringify(buildPrintEssentials(buddy)),
      JSON.stringify(buildEditionSharePayload(buddy, 'family')),
    ];
    for (const payload of payloads) {
      expect(payload).not.toContain('settledCompanionIds');
      expect(payload).not.toContain(s.id);
      expect(payload).not.toContain('settled');
    }
  });
});

// ---------------------------------------------------------------------------
// Money view: one tap settle buttons with real names, and totals that
// show outstanding versus settled.
// ---------------------------------------------------------------------------

type SplitRenderer = {
  moneySplitSection(trip: Trip, items: Item[]): Promise<string>;
  moneyOverviewHtml(view: MoneyView, fx?: FxSettings): string;
};

async function makeApp(): Promise<{ app: SplitRenderer; repo: Repo }> {
  const store = new MemoryStore();
  await store.init();
  const repo = new Repo(store);
  const app = new App(
    {} as HTMLElement,
    repo,
    {} as unknown as ParseService,
    {} as unknown as LocateService,
    {} as unknown as NotifyService,
    {} as unknown as VaultService,
  ) as unknown as SplitRenderer;
  return { app, repo };
}

describe('money view settle controls', () => {
  it('renders one tap settle per share, labeled with the companion real name', async () => {
    const { app, repo } = await makeApp();
    await repo.saveCompanion({ id: 'companion_ana', tripId: TRIP.id, name: 'Ana', createdBy: 'tester' });
    await repo.saveCompanion({ id: 'companion_bea', tripId: TRIP.id, name: 'Bea', createdBy: 'tester' });
    const dinner = makeItem({ title: 'Fictional Dinner', costAmount: 60, costCurrency: 'USD' });
    await repo.saveCostSplit({
      id: 'split_view',
      tripId: TRIP.id,
      itemId: dinner.id,
      companionIds: ['companion_ana', 'companion_bea'],
      settledCompanionIds: ['companion_bea'],
    });
    const html = await app.moneySplitSection(TRIP, [dinner]);
    expect(html).toContain('data-action="split-settle"');
    expect(html).toContain("Mark Ana's share as paid");
    expect(html).toContain('data-action="split-unsettle"');
    expect(html).toContain("Mark Bea's share as unpaid");
    expect(html).toContain('Bea 30.00 USD · settled');
    expect(html).toContain('Ana 30.00 USD · outstanding');
    // Per person totals separate outstanding from settled.
    expect(html).toContain('Ana owes 30.00 USD outstanding');
    expect(html).toContain('Bea owes 0.00 USD outstanding, 30.00 USD settled');
  });

  it('the settle action handler settles and unsettles through the repo', async () => {
    const { repo } = await makeApp();
    const full = new App(
      {} as HTMLElement,
      repo,
      {} as unknown as ParseService,
      {} as unknown as LocateService,
      {} as unknown as NotifyService,
      {} as unknown as VaultService,
    ) as unknown as {
      handleAction(data: Record<string, string>, el: unknown): Promise<void>;
      render(): Promise<void>;
      route(): string[];
    };
    full.render = async () => {};
    full.route = () => ['trip', TRIP.id];
    await repo.saveCostSplit({
      id: 'split_handler',
      tripId: TRIP.id,
      itemId: 'item_handler',
      companionIds: ['companion_ana'],
      settledCompanionIds: [],
    });
    await full.handleAction(
      { action: 'split-settle', split: 'split_handler', companion: 'companion_ana' },
      null,
    );
    expect((await repo.listCostSplits(TRIP.id))[0].settledCompanionIds).toEqual(['companion_ana']);
    await full.handleAction(
      { action: 'split-unsettle', split: 'split_handler', companion: 'companion_ana' },
      null,
    );
    expect((await repo.listCostSplits(TRIP.id))[0].settledCompanionIds).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Round 1 FX verification: every balance surface in the Money overview
// (spend hero, still due total, and the per stay balance) shows its
// conversion in the home currency with the rate's set date labeled.
// ---------------------------------------------------------------------------

describe('fx verification: balances converted with the dated label', () => {
  const fxRate = makeFxRate('EUR', 'USD', 1.08, '2026-11-20')!;
  const settings = withRate({ homeCurrency: null, rates: {} }, fxRate);
  const stay = makeItem({
    title: 'Hotel Euro',
    kind: 'booking',
    costAmount: 200,
    costCurrency: 'EUR',
    booking: {
      subtype: 'hotel',
      provider: 'TestStays',
      reference: '',
      address: '',
      cutoffs: [],
      checkInDate: '2027-03-12',
      balanceDueAmount: 50,
      balanceDueCurrency: 'EUR',
    },
  });
  const view = buildMoneyView({ trip: TRIP, days: [DAY1], items: [stay] });

  it('aggregate spend and still due conversions carry the dated label', () => {
    const spend = convertedTotals(
      view.spendByCurrency.map((sp) => ({ currency: sp.currency, amount: sp.total, itemCount: 0 })),
      settings,
    );
    const due = convertedTotals(view.stillDueByCurrency, settings);
    expect(convertedLine(spend[0])).toBe('≈ 216.00 USD · Converted at your rate set on 2026-11-20');
    expect(convertedLine(due[0])).toBe('≈ 54.00 USD · Converted at your rate set on 2026-11-20');
  });

  it('the per stay balance surface carries the dated converted line too', async () => {
    const { app } = await makeApp();
    const html = app.moneyOverviewHtml(view, settings);
    expect(html).toContain('Balance due at property: 50.00 EUR');
    expect(html).toContain('≈ 54.00 USD · Converted at your rate set on 2026-11-20');
    // Still due aggregate and hero conversions are present as well.
    expect(html).toContain('≈ 216.00 USD · Converted at your rate set on 2026-11-20');
  });

  it('no balance surface shows a conversion when no rate is set', async () => {
    const { app } = await makeApp();
    const html = app.moneyOverviewHtml(view, { homeCurrency: 'USD', rates: {} });
    expect(html).toContain('Balance due at property: 50.00 EUR');
    expect(html).not.toContain('Converted at your rate');
  });
});

// ---------------------------------------------------------------------------
// Slice 6 completion addendum, Claude 11: settling a companion who does
// not share the split returns the split itself, not a copy, so callers
// can tell nothing changed.
// ---------------------------------------------------------------------------

describe('settleShare identity when nothing can change (slice 6 addendum)', () => {
  it('returns the identical object for a companion who does not share the split', () => {
    const base = split('item_1', ['ana', 'bea'], ['ana']);
    expect(settleShare(base, 'zzz')).toBe(base);
  });

  it('still returns a new object when a companion is settled', () => {
    const base = split('item_1', ['ana', 'bea']);
    const settled = settleShare(base, 'ana');
    expect(settled).not.toBe(base);
    expect(settled.settledCompanionIds).toEqual(['ana']);
  });
});

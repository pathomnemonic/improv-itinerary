import { describe, expect, it } from 'vitest';
import {
  convertAmount,
  convertCents,
  convertedLabel,
  convertedLine,
  convertedTotals,
  currenciesInMoneyView,
  fxSettingsFromRecord,
  fxSettingsToRecord,
  homeBottomLine,
  makeFxRate,
  rateFor,
  withHomeCurrency,
  withRate,
  withoutRate,
  type FxSettings,
} from '../src/core/fx';
import { buildMoneyView } from '../src/core/money';
import { sanitizeTripForShare } from '../src/core/share';
import {
  buildFamilyEdition,
  buildPrintEssentials,
  buildSafetyBuddyEdition,
  buildShareItinerary,
  sharePresetSelection,
  type BuddyEditionsInput,
  type EditionsInput,
} from '../src/core/editions';
import { buildEditionSharePayload, createEditionShareLink } from '../src/core/edition-links';
import { mount as mountJourney } from '../src/ui/journey';
import { App } from '../src/ui/app';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import type { ParseService } from '../src/services/parse';
import type { LocateService, NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';
import type { MoneyView } from '../src/core/money';
import { FakeElement, installFakeDocument } from './fake-dom';
import type { BookingDetails, Day, Item, Trip } from '../src/core/types';

// Money surface (ideal form round 1, proposals 26 and 27): the balance
// due on the stay's journey card, and offline currency conversion from
// traveler set rates. All fixtures fictional: invented properties and
// rates, no real bookings.

const TRIP: Trip = {
  id: 'trip_fx',
  title: 'Test Trip',
  startDate: '2027-03-12',
  endDate: '2027-03-13',
  destinations: ['Testville'],
  createdBy: 'tester',
  createdAtISO: '2026-11-01T00:00:00Z',
};

const DAY1: Day = { id: 'day_1', tripId: TRIP.id, date: '2027-03-12', title: 'Arrival', note: '' };
const DAY2: Day = { id: 'day_2', tripId: TRIP.id, date: '2027-03-13', title: 'Second day', note: '' };

let seq = 0;

function makeBooking(overrides: Partial<BookingDetails> = {}): BookingDetails {
  return { subtype: 'other', provider: '', reference: '', address: '', cutoffs: [], ...overrides };
}

function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
    tripId: TRIP.id,
    dayId: DAY1.id,
    kind: 'anchor',
    title: 'Untitled',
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

function hotelStay(overrides: Partial<Item> = {}, booking: Partial<BookingDetails> = {}): Item {
  return makeItem({
    kind: 'booking',
    booking: makeBooking({ subtype: 'hotel', provider: 'TestStays', ...booking }),
    ...overrides,
  });
}

// ---------------------------------------------------------------------------
// fx: rate direction, conversion, and the one rounding rule.
// ---------------------------------------------------------------------------

const EUR_USD = makeFxRate('eur', 'usd', 1.08, '2026-11-20')!;

describe('fx rates', () => {
  it('normalizes codes and stores home units per one foreign unit', () => {
    expect(EUR_USD).toEqual({
      currency: 'EUR',
      homeCurrency: 'USD',
      homePerUnit: 1.08,
      setOn: '2026-11-20',
    });
    // Direction: 1 EUR is 1.08 USD, so converting multiplies.
    expect(convertAmount(100, EUR_USD)).toBe(108);
    expect(convertAmount(250, EUR_USD)).toBe(270);
  });

  it('rejects rates that cannot be rates', () => {
    expect(makeFxRate('EUR', 'USD', 0, '2026-11-20')).toBeNull();
    expect(makeFxRate('EUR', 'USD', -1.08, '2026-11-20')).toBeNull();
    expect(makeFxRate('EUR', 'USD', NaN, '2026-11-20')).toBeNull();
    expect(makeFxRate('EUR', 'USD', Infinity, '2026-11-20')).toBeNull();
    expect(makeFxRate('EURO', 'USD', 1.08, '2026-11-20')).toBeNull();
    expect(makeFxRate('EUR', 'EUR', 1, '2026-11-20')).toBeNull();
    expect(makeFxRate('EUR', 'USD', 1.08, 'Nov 20, 2026')).toBeNull();
  });

  it('converts in integer cents, rounding a half cent up', () => {
    const half = makeFxRate('THB', 'USD', 0.5, '2026-11-20')!;
    // 3 cents at 0.5 is exactly 1.5 cents: the documented rule rounds
    // the half up, to 2.
    expect(convertCents(3, half)).toBe(2);
    expect(convertCents(1, half)).toBe(1);
    expect(convertCents(1050, half)).toBe(525);
    // The major unit path goes through cents first, so float dust in
    // the stored amount (19.99 stored as 19.989999...) cannot leak.
    expect(convertAmount(19.99, EUR_USD)).toBe(21.59);
    expect(convertAmount(NaN, EUR_USD)).toBe(0);
  });

  it('sets, replaces, and clears rates without mutating the input', () => {
    const empty: FxSettings = { homeCurrency: null, rates: {} };
    const one = withRate(empty, EUR_USD);
    expect(one.homeCurrency).toBe('USD');
    expect(rateFor(one, 'eur')).toEqual(EUR_USD);
    expect(empty.rates).toEqual({});
    const newer = makeFxRate('EUR', 'USD', 1.1, '2026-11-25')!;
    expect(rateFor(withRate(one, newer), 'EUR')).toEqual(newer);
    expect(rateFor(withoutRate(one, 'EUR'), 'EUR')).toBeNull();
  });

  it('stops applying a rate when the home currency changes', () => {
    const settings = withRate({ homeCurrency: null, rates: {} }, EUR_USD);
    const moved = withHomeCurrency(settings, 'GBP');
    expect(moved.homeCurrency).toBe('GBP');
    // The rate is still recorded, but it was set against USD: it must
    // not silently convert EUR into GBP.
    expect(moved.rates.EUR).toEqual(EUR_USD);
    expect(rateFor(moved, 'EUR')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// fx storage: the record round trip, and the repo settings round trip.
// ---------------------------------------------------------------------------

describe('fx settings storage', () => {
  it('round trips through its stored record', () => {
    const settings = withRate(
      withRate({ homeCurrency: null, rates: {} }, EUR_USD),
      makeFxRate('THB', 'USD', 0.03, '2026-11-21')!,
    );
    const record = fxSettingsToRecord(settings);
    expect(record.id).toBe('fx-rates');
    expect(fxSettingsFromRecord(record)).toEqual(settings);
    // The record is plain JSON data, as the store persists it.
    expect(fxSettingsFromRecord(JSON.parse(JSON.stringify(record)))).toEqual(settings);
  });

  it('drops unreadable stored rates instead of guessing', () => {
    const parsed = fxSettingsFromRecord({
      id: 'fx-rates',
      homeCurrency: 'usd',
      rates: [
        { currency: 'EUR', homeCurrency: 'USD', homePerUnit: 1.08, setOn: '2026-11-20' },
        { currency: 'THB', homeCurrency: 'USD', homePerUnit: -3, setOn: '2026-11-20' },
        { currency: 'JPY', homePerUnit: 0.006 },
        'nonsense',
        null,
      ],
    });
    expect(parsed.homeCurrency).toBe('USD');
    expect(Object.keys(parsed.rates)).toEqual(['EUR']);
    expect(fxSettingsFromRecord(null)).toEqual({ homeCurrency: null, rates: {} });
    expect(fxSettingsFromRecord('junk')).toEqual({ homeCurrency: null, rates: {} });
  });

  it('round trips through the repo settings collection', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    expect(await repo.getFxSettings()).toEqual({ homeCurrency: null, rates: {} });
    const settings = withRate({ homeCurrency: null, rates: {} }, EUR_USD);
    await repo.saveFxSettings(settings);
    expect(await repo.getFxSettings()).toEqual(settings);
    // Device local only: the record lives in settings, never in a
    // synced collection.
    const raw = await store.get<{ id: string }>('settings', 'fx-rates');
    expect(raw?.id).toBe('fx-rates');
    expect(await store.all('trips')).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Converted totals: beside the originals, labeled, never estimated.
// ---------------------------------------------------------------------------

const STAY_EUR = hotelStay(
  { title: 'Hotel Euro', costAmount: 200, costCurrency: 'EUR' },
  { checkInDate: '2027-03-12', balanceDueAmount: 50, balanceDueCurrency: 'EUR' },
);
const STAY_THB = hotelStay(
  { title: 'Hotel Baht', dayId: DAY2.id, costAmount: 3000, costCurrency: 'THB' },
  { checkInDate: '2027-03-13' },
);

describe('converted totals for the money view', () => {
  const view = buildMoneyView({ trip: TRIP, days: [DAY1, DAY2], items: [STAY_EUR, STAY_THB] });
  const settings = withRate({ homeCurrency: null, rates: {} }, EUR_USD);
  // The Money view's spend rows carry bookings/other splits; the
  // conversion path takes plain per currency totals, as app.ts maps.
  const spendTotals = view.spendByCurrency.map((sp) => ({
    currency: sp.currency,
    amount: sp.total,
    itemCount: 0,
  }));

  it('lists every currency the money data carries', () => {
    expect(currenciesInMoneyView(view)).toEqual(['EUR', 'THB']);
  });

  it('converts only currencies with a rate, labeled with its set date', () => {
    const converted = convertedTotals(spendTotals, settings);
    expect(converted).toHaveLength(1);
    expect(converted[0].currency).toBe('EUR');
    expect(converted[0].convertedAmount).toBe(216);
    expect(converted[0].label).toBe('Converted at your rate set on 2026-11-20');
    expect(convertedLine(converted[0])).toBe(
      '≈ 216.00 USD · Converted at your rate set on 2026-11-20',
    );
    // Still due totals convert by the same path.
    const due = convertedTotals(view.stillDueByCurrency, settings);
    expect(due).toHaveLength(1);
    expect(due[0].convertedAmount).toBe(54);
  });

  it('shows nothing where no rate exists', () => {
    const none: FxSettings = { homeCurrency: 'USD', rates: {} };
    expect(convertedTotals(spendTotals, none)).toEqual([]);
    expect(convertedTotals(view.stillDueByCurrency, none)).toEqual([]);
  });

  it('never lets a converted amount into a share or edition payload', () => {
    const converted = convertedTotals(spendTotals, settings);
    const convertedText = String(converted[0].convertedAmount);
    const input: EditionsInput = {
      trip: TRIP,
      days: [DAY1, DAY2],
      items: [STAY_EUR, STAY_THB],
      checks: [],
    };
    const buddy: BuddyEditionsInput = { ...input, emergencyContacts: [] };
    const payloads = [
      JSON.stringify(sanitizeTripForShare(TRIP, [DAY1, DAY2], [STAY_EUR, STAY_THB])),
      JSON.stringify(buildFamilyEdition(input)),
      JSON.stringify(buildSafetyBuddyEdition(buddy)),
      JSON.stringify(buildPrintEssentials(buddy)),
    ];
    for (const payload of payloads) {
      expect(payload).not.toContain(convertedText);
      expect(payload).not.toContain('homePerUnit');
      expect(payload).not.toContain('fx-rates');
    }
  });

  // Finding 6: the payloads above are built by functions that never
  // receive fx settings, so that test cannot fail for fx reasons on
  // its own. These two paths are the ones probed by hand in review:
  // the configurable share with every selection on (costs and
  // balances due included, so the payload legitimately carries the
  // ORIGINAL money), and the family edition live link. The conversion
  // is first proven live in the Money view for this exact data; only
  // then do the payload assertions mean anything.
  it('keeps fx out of the everything share and the family live link while conversion is live', async () => {
    // Precondition: this money data converts, live, in the Money view.
    const spend = convertedTotals(spendTotals, settings);
    const due = convertedTotals(view.stillDueByCurrency, settings);
    expect(spend.map((c) => c.convertedAmount)).toEqual([216]);
    expect(due.map((c) => c.convertedAmount)).toEqual([54]);
    const overview = (await makeMoneyRenderers()).moneyOverviewHtml(view, settings);
    expect(overview).toContain(convertedLine(spend[0]));
    expect(overview).toContain(convertedLine(due[0]));

    const buddy: BuddyEditionsInput = {
      trip: TRIP,
      days: [DAY1, DAY2],
      items: [STAY_EUR, STAY_THB],
      checks: [],
      emergencyContacts: [],
    };
    const everything = buildShareItinerary(buddy, sharePresetSelection('everything'));
    // The everything share DOES carry the original money by design:
    // the cost and the balance due, in EUR, unconverted.
    const everythingJson = JSON.stringify(everything);
    expect(everythingJson).toContain('200 EUR');
    expect(everythingJson).toContain('50 EUR');

    const familyPayload = buildEditionSharePayload(buddy, 'family');
    const familyLink = createEditionShareLink(buddy, 'family', {
      id: 'link_family_fx',
      token: 'tok_family_fx',
      createdAtISO: '2026-11-01T00:00:00Z',
      createdBy: 'tester',
    });

    const forbidden = [
      // The converted amounts, spend and still due alike, as the full
      // converted lines the Money view renders (not a bare substring).
      convertedLine(spend[0]),
      convertedLine(due[0]),
      // The converted label text, on its own.
      convertedLabel(EUR_USD),
      'Converted at your rate',
      // The rate value itself.
      String(EUR_USD.homePerUnit),
      // The fx internals: the stored field name and the settings id.
      'homePerUnit',
      'fx-rates',
    ];
    for (const payload of [
      everythingJson,
      JSON.stringify(familyPayload),
      JSON.stringify(familyLink),
    ]) {
      for (const needle of forbidden) {
        expect(payload).not.toContain(needle);
      }
      // No converted amount rides as a number either.
      expect(payload).not.toContain('216');
      expect(payload).not.toContain('"convertedAmount"');
    }
  });
});

// ---------------------------------------------------------------------------
// The bottom line: total spend as one home currency figure, and the
// openable per currency breakdown that itemises the Other lump.
// ---------------------------------------------------------------------------

describe('money bottom line', () => {
  const snack = makeItem({
    kind: 'anchor',
    title: 'Street food tour',
    dayId: DAY2.id,
    costAmount: 500,
    costCurrency: 'THB',
  });
  const view = buildMoneyView({
    trip: TRIP,
    days: [DAY1, DAY2],
    items: [STAY_EUR, STAY_THB, snack],
  });
  const settings = withRate({ homeCurrency: null, rates: {} }, EUR_USD);

  it('totals spend in the home currency, converting each total once', () => {
    const line = homeBottomLine(view, settings);
    expect(line?.homeCurrency).toBe('USD');
    // 200 EUR at the traveler's 1.08 rate, converted as one total.
    expect(line?.totalCents).toBe(21600);
    expect(line?.convertedCurrencies).toEqual(['EUR']);
  });

  it('names the totals no rate could convert instead of estimating them', () => {
    const line = homeBottomLine(view, settings);
    expect(line?.unconverted).toEqual([{ currency: 'THB', amount: 3500, itemCount: 0 }]);
  });

  it('counts home currency spend as itself', () => {
    const homeView = buildMoneyView({
      trip: TRIP,
      days: [DAY1, DAY2],
      items: [
        hotelStay({ title: 'Home hotel', costAmount: 100, costCurrency: 'USD' }),
        STAY_EUR,
      ],
    });
    expect(homeBottomLine(homeView, settings)?.totalCents).toBe(31600);
  });

  it('has no bottom line without a home currency or without spend', () => {
    expect(homeBottomLine(view, { homeCurrency: null, rates: {} })).toBeNull();
    const empty = buildMoneyView({ trip: TRIP, days: [DAY1, DAY2], items: [] });
    expect(homeBottomLine(empty, settings)).toBeNull();
  });

  it('does not convert at a rate recorded against an earlier home currency', () => {
    const moved = withHomeCurrency(settings, 'GBP');
    const line = homeBottomLine(view, moved);
    expect(line?.totalCents).toBe(0);
    expect(line?.convertedCurrencies).toEqual([]);
    expect(line?.unconverted.map((u) => u.currency)).toEqual(['EUR', 'THB']);
  });

  it('renders as the headline above the per currency totals', async () => {
    const html = (await makeMoneyRenderers()).moneyOverviewHtml(view, settings);
    expect(html).toContain('money__bottomline-amount">216.00</span>');
    expect(html).toContain('Total spend in your home currency');
    expect(html).toContain('3500.00 THB has no rate set and is not included');
    expect(html.indexOf('money__bottomline')).toBeLessThan(html.indexOf('money__total-amount'));
  });

  it('opens each currency total to its items, Other itemised by name', async () => {
    const html = (await makeMoneyRenderers()).moneyOverviewHtml(view, settings);
    expect(html).toContain('What this adds up from');
    expect(html).toContain('money__breakdown-group">Bookings</p>');
    expect(html).toContain('money__breakdown-group">Other</p>');
    expect(html).toContain('Hotel Euro');
    expect(html).toContain('Hotel Baht');
    // The THB Other lump (500 of the 3500) is an item with a name and
    // an amount, not a bare figure.
    expect(html).toContain('Street food tour');
    expect(html).toContain('500.00 THB');
  });
});

// ---------------------------------------------------------------------------
// Money view rendering: converted totals beside the originals, labeled
// with the rate's set date; the rate editor offers every currency.
// ---------------------------------------------------------------------------

type MoneyRenderers = {
  moneyOverviewHtml(view: MoneyView, fx?: FxSettings): string;
  moneyFxSectionHtml(view: MoneyView, fx: FxSettings): string;
};

async function makeMoneyRenderers(): Promise<MoneyRenderers> {
  const store = new MemoryStore();
  await store.init();
  return new App(
    {} as HTMLElement,
    new Repo(store),
    {} as unknown as ParseService,
    {} as unknown as LocateService,
    {} as unknown as NotifyService,
    {} as unknown as VaultService,
  ) as unknown as MoneyRenderers;
}

describe('money view conversion rendering', () => {
  const view = buildMoneyView({ trip: TRIP, days: [DAY1, DAY2], items: [STAY_EUR, STAY_THB] });
  const settings = withRate({ homeCurrency: null, rates: {} }, EUR_USD);

  it('places the converted total beside the original, labeled with the set date', async () => {
    const html = (await makeMoneyRenderers()).moneyOverviewHtml(view, settings);
    // Original totals stay exactly as they were.
    expect(html).toContain('Bookings EUR 200.00 · Other EUR 0.00');
    expect(html).toContain('money__due-amount">50.00 EUR</span>');
    // Converted totals ride beside them, in hero and still due alike.
    expect(html).toContain('≈ 216.00 USD · Converted at your rate set on 2026-11-20');
    expect(html).toContain('≈ 54.00 USD · Converted at your rate set on 2026-11-20');
    // THB has no rate: no conversion is shown for it, nothing estimated.
    expect(html).not.toContain('≈ 90.00 USD');
  });

  it('shows no conversion anywhere when no rates are set', async () => {
    const html = (await makeMoneyRenderers()).moneyOverviewHtml(view, {
      homeCurrency: 'USD',
      rates: {},
    });
    expect(html).not.toContain('Converted at your rate');
    expect(html).not.toContain('≈');
  });

  it('offers a rate editor for each foreign currency in the money data', async () => {
    const renderers = await makeMoneyRenderers();
    const html = renderers.moneyFxSectionHtml(view, settings);
    expect(html).toContain('Exchange rates');
    expect(html).toContain('data-currency="EUR"');
    expect(html).toContain('data-currency="THB"');
    // The set rate shows its value and the date it was set.
    expect(html).toContain('value="1.08"');
    expect(html).toContain('set on');
    expect(html).toContain('id="fx-home"');
    // Nothing is fetched: the copy says the rates are the traveler's own.
    expect(html).toContain('nothing is fetched');
  });
});

// ---------------------------------------------------------------------------
// Cross review regression: changing only the home currency in one Save
// must not reinterpret the rates already typed against the old home.
// ---------------------------------------------------------------------------

describe('fx save through the app handler (cross review)', () => {
  type FxApp = {
    handleAction(data: Record<string, string>, el: unknown): Promise<void>;
    render(): Promise<void>;
  };

  async function makeFxApp(homeValue: string, rateValue: string) {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    await repo.saveFxSettings(withRate({ homeCurrency: null, rates: {} }, EUR_USD));
    const rateInput = { value: rateValue, dataset: { currency: 'EUR' } };
    const homeInput = { value: homeValue };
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

  it('a home currency change alone keeps old rates against the old home, unapplied', async () => {
    const { repo, app } = await makeFxApp('GBP', '1.08');
    await app.handleAction({ action: 'fx-save' }, null);
    const saved = await repo.getFxSettings();
    expect(saved.homeCurrency).toBe('GBP');
    // The EUR rate was set against USD: it stays recorded against USD
    // and must not apply to GBP, nor be restamped as a GBP rate.
    expect(saved.rates.EUR).toEqual(EUR_USD);
    expect(rateFor(saved, 'EUR')).toBeNull();
  });

  it('saving with no changes does not restamp the set on date', async () => {
    const { repo, app } = await makeFxApp('USD', '1.08');
    await app.handleAction({ action: 'fx-save' }, null);
    expect((await repo.getFxSettings()).rates.EUR).toEqual(EUR_USD);
  });
});

// ---------------------------------------------------------------------------
// Journey card: the balance due line on the stay's own stop card.
// ---------------------------------------------------------------------------

describe('journey stay card balance due', () => {
  const day: Day = { id: 'd', tripId: 't', date: '2027-03-12', title: 'Testville', note: '' };

  function renderCard(stay: Item): FakeElement {
    installFakeDocument();
    const container = new FakeElement('div');
    mountJourney(container as unknown as HTMLElement, {
      day,
      items: [stay],
      nowMin: 500,
    });
    return container;
  }

  it('shows the balance due at property line for a stay that carries one', () => {
    const stay = hotelStay(
      { dayId: 'd', tripId: 't', title: 'Hotel Card', startMin: 900, endMin: 960 },
      { balanceDueAmount: 38, balanceDueCurrency: 'eur' },
    );
    const container = renderCard(stay);
    const found: FakeElement[] = [];
    const walk = (el: FakeElement): void => {
      if (el.className.split(/\s+/).includes('journey__balance-due')) found.push(el);
      for (const child of el.children) walk(child);
    };
    walk(container);
    expect(found).toHaveLength(1);
    expect(found[0].textContent).toBe('Balance due at property: 38.00 EUR');
  });

  it('shows nothing extra for a fully paid stay', () => {
    const paid = hotelStay(
      { dayId: 'd', tripId: 't', title: 'Hotel Paid', startMin: 900, endMin: 960 },
      { checkInDate: '2027-03-12' },
    );
    const container = renderCard(paid);
    expect(container.textContent).not.toContain('Balance due');
  });

  it('shows the balance on a slim card (a very short stay)', () => {
    // Updated deliberately (Dec 1, 2026, code pass round 2 slice 1,
    // claim 13): the balance line used to hide on slim rows, as it
    // did on compact cards, so card treatment decided whether a
    // payment obligation showed. An obligation is not among the
    // elements a slim row folds away: a 15 minute stay renders as
    // the slim row (journey__stop--slim) and states its balance.
    const slim = hotelStay(
      { dayId: 'd', tripId: 't', title: 'Hotel Slim', startMin: 900, endMin: 915 },
      { balanceDueAmount: 38, balanceDueCurrency: 'EUR' },
    );
    const container = renderCard(slim);
    expect(container.textContent).toContain('Hotel Slim');
    expect(container.textContent).toContain('Balance due at property: 38.00 EUR');
  });

  it('shows nothing for a zero balance or a non stay booking', () => {
    const zero = hotelStay(
      { dayId: 'd', tripId: 't', title: 'Hotel Zero', startMin: 900, endMin: 960 },
      { balanceDueAmount: 0, balanceDueCurrency: 'EUR' },
    );
    expect(renderCard(zero).textContent).not.toContain('Balance due');
    const flight = makeItem({
      dayId: 'd',
      tripId: 't',
      kind: 'booking',
      title: 'Flight Card',
      startMin: 600,
      endMin: 660,
      booking: makeBooking({
        subtype: 'flight',
        balanceDueAmount: 20,
        balanceDueCurrency: 'EUR',
      }),
    });
    expect(renderCard(flight).textContent).not.toContain('Balance due');
  });
});

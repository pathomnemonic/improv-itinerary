import { existsSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import type { BookingDetails, Day, Item, Trip } from '../src/core/types';
import {
  BALANCE_NOT_RECORDED_LINE,
  buildMoneyView,
  largestBalancePerCurrency,
  moneySummary,
  moneySummaryCard,
} from '../src/core/money';
import {
  buildWrapped,
  wrappedLines,
  wrappedSummaryLines,
  WRAPPED_EMPTY_LINE,
  WRAPPED_MID_TRIP_LINE,
  type WrappedStats,
} from '../src/core/wrapped';
import {
  buildFamilyEdition,
  buildPrintEssentials,
  buildSafetyBuddyEdition,
  exportsSummaryLines,
  type EditionsInput,
} from '../src/core/editions';
import { recapInProgress, recapLine, type DayRecap } from '../src/core/recap';
import { buildAlbum } from '../src/core/album';
import { buildGhostTrail } from '../src/core/trails';
import { buildLinePoster } from '../src/core/line-poster';
import { mount as mountWrapped } from '../src/ui/wrapped';
import { mount as mountAlbum } from '../src/ui/album';
import { mount as mountPacking } from '../src/ui/packing';
import { mount as mountTrails } from '../src/ui/trails';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// UI phase 2, documents and honest states: summary cards on Money,
// Wrapped, and Exports; honest wording for in progress recaps, mid
// trip posters, and unrecorded stay balances; and the empty states
// for packing, album, wrapped, and trails. All fixtures fictional.

beforeAll(() => {
  installFakeDocument();
});

const TRIP: Trip = {
  id: 'trip_ui2',
  title: 'Fictional ui2 trip',
  startDate: '2027-03-12',
  endDate: '2027-03-14',
  destinations: ['Testville'],
  createdBy: 'tester',
  createdAtISO: '2027-01-01T00:00:00.000Z',
};

const DAY1: Day = { id: 'day_1', tripId: TRIP.id, date: '2027-03-12', title: 'Arrival', note: '' };
const DAY2: Day = { id: 'day_2', tripId: TRIP.id, date: '2027-03-13', title: 'Day two', note: '' };

let seq = 0;
function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
    tripId: TRIP.id,
    dayId: DAY1.id,
    kind: 'anchor',
    title: 'Item ' + seq,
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
    createdAtISO: '2027-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function hotelBooking(overrides: Partial<BookingDetails> = {}): BookingDetails {
  return {
    subtype: 'hotel',
    provider: 'Test Stays',
    reference: '',
    address: '',
    cutoffs: [],
    ...overrides,
  };
}

function moneyFixture() {
  const items = [
    makeItem({
      kind: 'booking',
      title: 'Harbor Test Hotel',
      costAmount: 300,
      costCurrency: 'EUR',
      booking: hotelBooking({ balanceDueAmount: 120, balanceDueCurrency: 'EUR', nights: 2 }),
    }),
    makeItem({
      kind: 'booking',
      title: 'Hill Test Hotel',
      dayId: DAY2.id,
      costAmount: 200,
      costCurrency: 'EUR',
      booking: hotelBooking({ balanceDueAmount: 80, balanceDueCurrency: 'EUR' }),
    }),
    makeItem({
      kind: 'booking',
      title: 'Lake Test Hotel',
      dayId: DAY2.id,
      costAmount: 500,
      costCurrency: 'USD',
      booking: hotelBooking({}),
    }),
    makeItem({ title: 'Museum entry', costAmount: 50, costCurrency: 'EUR' }),
  ];
  return buildMoneyView({ trip: TRIP, days: [DAY1, DAY2], items });
}

// ---------------------------------------------------------------------------
// Money summary card
// ---------------------------------------------------------------------------

describe('money summary card', () => {
  it('leads with totals per currency, still due, and the largest open balance', () => {
    expect(moneySummaryCard(moneyFixture())).toEqual([
      '550.00 EUR total spend',
      '500.00 USD total spend',
      '200.00 EUR still due at properties',
      'Largest balance still due: 120.00 EUR at Harbor Test Hotel',
    ]);
  });

  it('picks the largest balance per currency, never across currencies', () => {
    const largest = largestBalancePerCurrency(moneyFixture());
    expect(largest).toHaveLength(1);
    expect(largest[0].title).toBe('Harbor Test Hotel');
    expect(largest[0].balanceDue).toBe(120);
  });

  it('says no costs recorded yet for an empty view', () => {
    const view = buildMoneyView({ trip: TRIP, days: [], items: [] });
    expect(moneySummaryCard(view)).toEqual(['No costs recorded yet.']);
  });
});

describe('stay balance honest wording', () => {
  it('says the balance is not recorded instead of leaving it silent', () => {
    const lines = moneySummary(moneyFixture());
    const lake = lines.find((l) => l.includes('Lake Test Hotel')) ?? '';
    expect(lake).toContain(BALANCE_NOT_RECORDED_LINE);
    expect(BALANCE_NOT_RECORDED_LINE).toBe('Balance due not recorded for this stay');
    const harbor = lines.find((l) => l.includes('Harbor Test Hotel')) ?? '';
    expect(harbor).toContain('balance due at property 120.00 EUR');
    expect(harbor).not.toContain('not recorded');
  });
});

// ---------------------------------------------------------------------------
// Wrapped summary card, mid trip preview, zero day empty line
// ---------------------------------------------------------------------------

function wrappedStats(overrides: Partial<WrappedStats> = {}): WrappedStats {
  return {
    totalDays: 3,
    countriesCount: 2,
    countries: ['France', 'Spain'],
    dishesPicked: 4,
    dishesTried: 1,
    photosTaken: 9,
    itemsDone: 5,
    itemsPlanned: 8,
    completionRatio: 5 / 8,
    benchIdeasUnused: 0,
    swaps: 0,
    benchPromotions: 0,
    bookingsBySubtype: { flight: 0, hotel: 0, tour: 0, transport: 0, other: 0 },
    checksCompleted: 2,
    checksTotal: 3,
    busiestDay: null,
    longestDayMinutes: 0,
    longestDayHasFlight: false,
    preview: false,
    ...overrides,
  };
}

describe('wrapped summary card', () => {
  it('carries the headline counts', () => {
    expect(wrappedSummaryLines(wrappedStats())).toEqual([
      '3 days across 2 countries',
      '5 of 8 planned stops done',
      '9 photos taken',
      '1 of 4 dishes tried of the ones picked',
      '2 of 3 checks done',
    ]);
  });

  it('labels a mid trip poster a preview whose numbers are so far', () => {
    const lines = wrappedSummaryLines(wrappedStats({ preview: true }));
    expect(lines[0]).toBe(WRAPPED_MID_TRIP_LINE);
    expect(WRAPPED_MID_TRIP_LINE).toBe('Mid trip preview: these numbers are so far, not final.');
  });

  it('gives a zero day trip the empty line alone, never a list of zeros', () => {
    expect(wrappedSummaryLines(wrappedStats({ totalDays: 0 }))).toEqual([WRAPPED_EMPTY_LINE]);
  });

  it('renders the summary card, the mid trip line, and the zero day empty line', () => {
    const midTrip = buildWrapped({
      trip: TRIP,
      days: [DAY1],
      items: [],
      events: [],
      checks: [],
      nowISO: '2027-03-12',
    });
    expect(midTrip.preview).toBe(true);
    const c1 = new FakeElement('div');
    mountWrapped(c1 as unknown as HTMLElement, {
      stats: midTrip,
      lines: wrappedLines(midTrip),
      tripTitle: TRIP.title,
    });
    expect(c1.textContent).toContain(WRAPPED_MID_TRIP_LINE);

    const zeroDay = buildWrapped({ trip: TRIP, days: [], items: [], events: [], checks: [] });
    const c2 = new FakeElement('div');
    mountWrapped(c2 as unknown as HTMLElement, {
      stats: zeroDay,
      lines: wrappedLines(zeroDay),
      tripTitle: TRIP.title,
    });
    const emptyLines = findAll(c2, 'li').filter((el) =>
      (el.className ?? '').split(' ').includes('wrapped__empty-trip'),
    );
    expect(emptyLines.map((el) => el.textContent)).toEqual([WRAPPED_EMPTY_LINE]);
  });
});

// ---------------------------------------------------------------------------
// Exports summary card
// ---------------------------------------------------------------------------

describe('exports summary card', () => {
  it('names every edition as not available when none built', () => {
    expect(exportsSummaryLines({ family: null, buddy: null, print: null })).toEqual([
      'Share with family: not available.',
      'Share with a trusted contact: not available.',
      'Print essentials: not available.',
    ]);
  });

  it('reports what editions exist and their state from the built editions', () => {
    const items = [
      makeItem({
        kind: 'booking',
        title: 'Harbor Test Hotel',
        booking: hotelBooking({ reference: 'TESTREF1' }),
      }),
    ];
    const input: EditionsInput = { trip: TRIP, days: [DAY1], items, checks: [] };
    const lines = exportsSummaryLines({
      family: buildFamilyEdition(input),
      buddy: buildSafetyBuddyEdition({ ...input, emergencyContacts: [] }),
      print: buildPrintEssentials({ ...input, emergencyContacts: [] }),
      infographicReady: true,
    });
    expect(lines).toEqual([
      'Share with family: ready. 1 day, 1 stop. No money, no references, no street addresses.',
      'Share with a trusted contact: ready. 1 booking, 0 emergency contacts.',
      'Infographic edition: ready. The whole trip on one page.',
      'Print essentials: ready. 1 section, costs included.',
    ]);
  });
});

// ---------------------------------------------------------------------------
// Evening recap: in progress wording, counting unchanged
// ---------------------------------------------------------------------------

function recap(overrides: Partial<DayRecap> = {}): DayRecap {
  return {
    dayId: DAY1.id,
    date: DAY1.date,
    itemsDone: 0,
    itemsDropped: 0,
    itemsTotal: 0,
    swaps: 0,
    checksCompleted: 0,
    checksTotal: 0,
    benchPromotions: 0,
    photoPrompt: { needed: false },
    journalLine: null,
    recapPhotoId: null,
    ...overrides,
  };
}

describe('evening recap in progress wording', () => {
  it('reads as a recap that fills as the day progresses in the morning state', () => {
    const r = recap({ itemsDone: 1, itemsTotal: 3 });
    expect(recapInProgress(r)).toBe(true);
    expect(recapLine(r, { inProgress: true })).toBe(
      'The day is still under way, so these counts will grow: 1 thing done.',
    );
    // The same counts without the flag keep the final sounding line,
    // and the counts themselves are untouched either way.
    expect(recapLine(r)).toBe('1 thing done.');
  });

  it('says nothing is logged yet, and will grow, when the day is empty so far', () => {
    const r = recap({ itemsTotal: 3 });
    expect(recapLine(r, { inProgress: true })).toBe(
      'The day is still under way and nothing is logged yet; this recap will grow as the day goes.',
    );
  });

  it('keeps the final wording once every stop is done or dropped', () => {
    const r = recap({ itemsDone: 2, itemsTotal: 2 });
    expect(recapInProgress(r)).toBe(false);
    expect(recapLine(r, { inProgress: true })).toBe('2 things done.');
  });
});

// ---------------------------------------------------------------------------
// Packing empty state reachability
// ---------------------------------------------------------------------------

describe('packing empty state', () => {
  it('renders the empty state for an emptied list', () => {
    const container = new FakeElement('div');
    const handle = mountPacking(container as unknown as HTMLElement, {
      items: [
        {
          id: 'pack_1',
          tripId: TRIP.id,
          label: 'Passport and travel documents',
          done: false,
          sortOrder: 10,
          createdBy: 'tester',
          createdAtISO: '2027-01-01T00:00:00.000Z',
        },
      ],
      onRemove: () => undefined,
    });
    expect(container.textContent).not.toContain('Nothing on the list yet.');
    // The traveler removes the last item: the list re renders empty
    // and the empty state appears. The starter template is untouched;
    // it still seeds brand new trips (packing.test.ts covers that).
    handle.update({ items: [], onRemove: () => undefined });
    expect(container.textContent).toContain('Nothing on the list yet. Add the first thing below.');
    handle.destroy();
  });
});

// ---------------------------------------------------------------------------
// Album empty state on a zero day trip
// ---------------------------------------------------------------------------

describe('album empty state', () => {
  it('adds the no days line when the album is a cover with no day pages', () => {
    const album = buildAlbum(TRIP, [], [], [], []);
    expect(album.pages).toHaveLength(1);
    expect(album.pages[0].kind).toBe('cover');
    const container = new FakeElement('div');
    mountAlbum(container as unknown as HTMLElement, { album });
    // The cover is a page, so the line names what is missing (days),
    // never the no pages line.
    expect(container.textContent).toContain('No days in this album yet.');
    expect(container.textContent).not.toContain('The album has no pages yet.');
  });

  it('shows no empty line once the album has a day page', () => {
    const album = buildAlbum(TRIP, [DAY1], [makeItem({ status: 'done' })], [], []);
    const container = new FakeElement('div');
    mountAlbum(container as unknown as HTMLElement, { album });
    expect(container.textContent).not.toContain('No days in this album yet.');
    expect(container.textContent).not.toContain('The album has no pages yet.');
  });
});

// ---------------------------------------------------------------------------
// Trails: no places, real empty state
// ---------------------------------------------------------------------------

describe('trails empty state', () => {
  it('renders the empty state for a trip whose days are titled like labels', () => {
    const days = [
      { ...DAY1, title: 'Day one' },
      { ...DAY2, title: 'Day two' },
    ];
    const trail = buildGhostTrail(TRIP, days, []);
    expect(trail.stops).toEqual([]);
    const container = new FakeElement('div');
    mountTrails(container as unknown as HTMLElement, {
      trail,
      poster: buildLinePoster(TRIP, days, []),
    });
    expect(container.textContent).toContain('No places on this trail yet.');
    expect(findAll(container, 'LI')).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Favicon
// ---------------------------------------------------------------------------

describe('favicon', () => {
  it('links the existing app icon as the favicon', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    expect(html).toContain('<link rel="icon" href="/icon.svg" type="image/svg+xml" />');
    expect(existsSync(new URL('../public/icon.svg', import.meta.url))).toBe(true);
  });
});

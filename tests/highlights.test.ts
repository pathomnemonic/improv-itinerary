import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Day, Item, Trip } from '../src/core/types';
import {
  buildHighlights,
  placeForItem,
  promoteHighlight,
  promotionTargetDay,
} from '../src/core/highlights';
import { buildItinerary } from '../src/core/builder';
import { PLACE_CANDIDATES } from '../src/data/places';
import { HIGHLIGHTS_STRINGS, mount as mountHighlights } from '../src/ui/highlights';
import { FakeElement, installFakeDocument } from './fake-dom';

// Highlights core: the trip level, place scoped Ideas list. Entries
// come only from the trip's own bench and dropped items; places are
// derived from the day, the catalog, or the booking, never invented.

const trip: Trip = {
  id: 'trip_1',
  title: 'Portugal in March',
  startDate: '2027-03-12',
  endDate: '2027-03-15',
  destinations: ['Lisbon', 'Porto'],
  createdBy: 'user_1',
  createdAtISO: '2026-11-01T00:00:00.000Z',
};

function makeDay(overrides: Partial<Day> = {}): Day {
  return {
    id: 'day_1',
    tripId: 'trip_1',
    date: '2027-03-12',
    title: 'Lisbon',
    note: '',
    ...overrides,
  };
}

const days: Day[] = [
  makeDay({ id: 'day_1', date: '2027-03-12', title: 'Lisbon' }),
  makeDay({ id: 'day_2', date: '2027-03-13', title: 'Lisbon' }),
  makeDay({ id: 'day_3', date: '2027-03-14', title: 'Porto' }),
  makeDay({ id: 'day_4', date: '2027-03-15', title: '' }),
];

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'item_1',
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'bench',
    title: 'LX Factory',
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: 90,
    leaveByBufferMin: null,
    conditions: {},
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 10,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'shared',
    createdAtISO: '2026-11-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('buildHighlights', () => {
  it('groups unplaced bench items and dropped items by place', () => {
    const items = [
      makeItem({ id: 'lx', dayId: 'day_1', title: 'LX Factory' }),
      makeItem({ id: 'belem', dayId: 'day_2', title: 'Belém Tower', durationMin: 60 }),
      makeItem({
        id: 'bookshop',
        dayId: 'day_3',
        kind: 'anchor',
        title: 'Old bookshop visit',
        status: 'dropped',
        startMin: 600,
        endMin: 690,
        durationMin: null,
        conditions: null,
      }),
    ];
    const groups = buildHighlights(trip, days, items);
    expect(groups.map((g) => g.place)).toEqual(['Lisbon', 'Porto']);
    expect(groups[0].entries.map((e) => e.item.id)).toEqual(['belem', 'lx']);
    expect(groups[0].entries.every((e) => e.source === 'bench')).toBe(true);
    expect(groups[1].entries).toHaveLength(1);
    expect(groups[1].entries[0].source).toBe('dropped');
    expect(groups[1].entries[0].date).toBe('2027-03-14');
  });

  it('ranks inside a place by catalog popularity first', () => {
    const items = [
      makeItem({ id: 'lx', dayId: 'day_1', title: 'LX Factory', sortOrder: 1 }),
      makeItem({ id: 'belem', dayId: 'day_1', title: 'Belém Tower', sortOrder: 99 }),
      makeItem({ id: 'unknown', dayId: 'day_1', title: 'A nameless wander', sortOrder: 0 }),
    ];
    const [lisbon] = buildHighlights(trip, days, items);
    // Belém Tower is popularity 5, LX Factory 3, the wander is no
    // catalog candidate at all (0), whatever their bench order was.
    expect(lisbon.entries.map((e) => e.item.id)).toEqual(['belem', 'lx', 'unknown']);
    expect(lisbon.entries.map((e) => e.popularity)).toEqual([5, 3, 0]);
  });

  it('a title that is a prefix of the catalog name still earns its popularity', () => {
    // The catalog lists the 'National Tile Museum'; a bench item
    // titled with the prefix alone resolves to it through the
    // shared catalog matcher instead of scoring zero.
    const items = [makeItem({ id: 'tile', dayId: 'day_1', title: 'National Tile' })];
    const groups = buildHighlights(trip, days, items);
    const entry = groups.flatMap((g) => g.entries).find((e) => e.item.id === 'tile');
    expect(entry?.popularity).toBe(4);
  });

  it('an exact title match wins over a longer partial match', () => {
    // 'National Gallery' is itself a catalog candidate (London,
    // popularity 5); the longer 'National Gallery Singapore'
    // (popularity 4) contains the title but must not steal it.
    const items = [makeItem({ id: 'gallery', dayId: 'day_1', title: 'National Gallery' })];
    const groups = buildHighlights(trip, days, items);
    const entry = groups.flatMap((g) => g.entries).find((e) => e.item.id === 'gallery');
    expect(entry?.popularity).toBe(5);
  });

  it('excludes the plan itself: placed, done, and timed items', () => {
    const items = [
      makeItem({ id: 'anchor', kind: 'anchor', title: 'Castle visit', conditions: null, startMin: 540, endMin: 660 }),
      makeItem({ id: 'done-bench', title: 'Finished idea', status: 'done' }),
      makeItem({ id: 'done-anchor', kind: 'anchor', title: 'Finished anchor', status: 'done', conditions: null }),
      makeItem({ id: 'other-trip', tripId: 'trip_2', title: 'Not this trip' }),
    ];
    expect(buildHighlights(trip, days, items)).toEqual([]);
  });

  it('groups entries with no place in the data under the trip destinations', () => {
    const items = [makeItem({ id: 'mystery', dayId: 'day_4', title: 'Mystery stop' })];
    const groups = buildHighlights(trip, days, items);
    expect(groups).toHaveLength(1);
    expect(groups[0].place).toBeNull();
    // Honest label: the trip's destinations, not an invented place.
    expect(groups[0].label).toBe('Lisbon, Porto');
  });

  it('takes the place from a dropped flight booking cities', () => {
    const flight = makeItem({
      id: 'flight',
      dayId: 'day_4',
      kind: 'booking',
      title: 'Flight to Porto',
      status: 'dropped',
      conditions: null,
      booking: {
        subtype: 'flight',
        provider: 'Test Air',
        reference: 'TESTP1',
        address: '',
        cutoffs: [],
        fromCity: 'Lisbon',
        toCity: 'Porto',
      },
    });
    expect(placeForItem(trip, days[3], flight, [flight])).toBe('Porto');
    const groups = buildHighlights(trip, days, [flight]);
    expect(groups.map((g) => g.place)).toEqual(['Porto']);
  });

  it('includes builder overflow: picks that fit no day land here for their city', () => {
    let n = 0;
    const result = buildItinerary({
      title: 'One day in Lisbon',
      createdBy: 'user_1',
      createdAtISO: '2026-11-01T00:00:00.000Z',
      startDate: '2027-03-12',
      cities: [{ city: 'Lisbon', country: 'Portugal', nights: 1 }],
      picks: PLACE_CANDIDATES.filter((c) => c.city === 'Lisbon'),
      dishes: [],
      makeId: (prefix: string) => prefix + '_' + ++n,
    });
    const overflow = result.items.filter((i) => i.kind === 'bench' && i.status === 'planned');
    expect(overflow.length).toBeGreaterThan(0);
    const groups = buildHighlights(result.trip, result.days, result.items);
    expect(groups).toHaveLength(1);
    expect(groups[0].place).toBe('Lisbon');
    expect(groups[0].entries.map((e) => e.item.id).sort()).toEqual(
      overflow.map((i) => i.id).sort(),
    );
  });
});

describe('promotion', () => {
  const belem = makeItem({ id: 'belem', dayId: 'day_2', title: 'Belém Tower', durationMin: 60 });
  const bookshop = makeItem({
    id: 'bookshop',
    dayId: 'day_3',
    kind: 'anchor',
    title: 'Old bookshop visit',
    status: 'dropped',
    startMin: 600,
    endMin: 690,
    durationMin: null,
    conditions: null,
  });

  it('targets today when the traveler is standing in the highlight place', () => {
    const items = [belem, bookshop];
    const [lisbon] = buildHighlights(trip, days, items);
    const entry = lisbon.entries[0];
    const target = promotionTargetDay(trip, days, items, entry, 'day_1');
    expect(target?.id).toBe('day_1');
  });

  it('promotes a bench highlight onto today as a swap candidate there', () => {
    const promotion = promoteHighlight([belem], 'belem', days[0], {
      atISO: '2027-03-12T09:00:00.000Z',
      makeId: (p) => p + '_x',
    });
    expect(promotion).not.toBeNull();
    expect(promotion!.item).toMatchObject({
      id: 'belem',
      kind: 'bench',
      status: 'planned',
      dayId: 'day_1',
      branchId: null,
      branchOptionId: null,
    });
    expect(promotion!.event.type).toBe('promoted');
    expect(promotion!.event.itemId).toBe('belem');
    // The original item is never mutated.
    expect(belem.dayId).toBe('day_2');
  });

  it('has no promotion for a bench item already candidate on that day', () => {
    const items = [belem];
    const [lisbon] = buildHighlights(trip, days, items);
    expect(promotionTargetDay(trip, days, items, lisbon.entries[0], 'day_2')).toBeNull();
    expect(promoteHighlight(items, 'belem', days[1])).toBeNull();
  });

  it('restores a dropped anchor on its own day as a bench idea with its length kept', () => {
    const items = [bookshop];
    const [porto] = buildHighlights(trip, days, items);
    const target = promotionTargetDay(trip, days, items, porto.entries[0], null);
    expect(target?.id).toBe('day_3');
    const promotion = promoteHighlight(items, 'bookshop', days[2]);
    expect(promotion!.item).toMatchObject({
      kind: 'bench',
      status: 'planned',
      dayId: 'day_3',
      startMin: null,
      endMin: null,
      durationMin: 90,
    });
  });

  it('does not offer a planned bench highlight in another place for today', () => {
    const portoBench = makeItem({ id: 'porto-idea', dayId: 'day_3', title: 'River walk' });
    const items = [portoBench];
    const [porto] = buildHighlights(trip, days, items);
    expect(promotionTargetDay(trip, days, items, porto.entries[0], 'day_1')).toBeNull();
  });

  it('restores a dropped booking as itself, on its own day only', () => {
    const flight = makeItem({
      id: 'flight',
      dayId: 'day_3',
      kind: 'booking',
      title: 'Flight home',
      status: 'dropped',
      conditions: null,
      booking: {
        subtype: 'flight',
        provider: 'Test Air',
        reference: 'TESTP2',
        address: '',
        cutoffs: [],
        fromCity: 'Porto',
        toCity: 'Phoenix',
      },
    });
    const restored = promoteHighlight([flight], 'flight', days[2]);
    expect(restored!.item.kind).toBe('booking');
    expect(restored!.item.status).toBe('planned');
    expect(restored!.item.booking?.reference).toBe('TESTP2');
    expect(promoteHighlight([flight], 'flight', days[0])).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Gates W4 and W6, highlights (leg 40: teaching empty state demos,
// renderer wiring). The no ideas demo is mounted by the highlights
// view's own production render path. Negative control: at head
// 8afda049 no .empty-state--no-ideas element and no .empty-demo
// rendered, so these gates fail there.
// ---------------------------------------------------------------------------

function stubMatchMediaGate(reduced: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduced && query === '(prefers-reduced-motion: reduce)',
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));
}

function mountEmptyHighlightsGate(): FakeElement {
  installFakeDocument();
  const container = new FakeElement('div');
  mountHighlights(container as unknown as HTMLElement, {
    trip,
    days,
    items: [],
    currentDayId: null,
  });
  return container;
}

describe('W4: highlights no ideas demo mounts (leg 40)', () => {
  it('renders the wrapper, the body sentence, the demo, and the action link outside', () => {
    const container = mountEmptyHighlightsGate();
    const wrapper = container.querySelector('.empty-state--no-ideas');
    expect(wrapper).not.toBeNull();
    expect(wrapper!.classList.contains('empty-state')).toBe(true);
    const p = wrapper!.querySelector('.highlights__empty');
    expect(p).not.toBeNull();
    expect(p!.classList.contains('empty-state__body')).toBe(true);
    expect(p!.textContent).toBe(HIGHLIGHTS_STRINGS.empty);
    expect(wrapper!.querySelector('.empty-demo')).not.toBeNull();
    const action = container.querySelector('.highlights__empty-action');
    expect(action).not.toBeNull();
    expect(wrapper!.contains(action)).toBe(false);
  });

  it('clicking the first ghost idea card ends the demo swiped toward the ghost day', () => {
    const container = mountEmptyHighlightsGate();
    const card = container.querySelector('.empty-demo-ideas__card');
    expect(card).not.toBeNull();
    card!.click();
    expect(card!.classList.contains('empty-demo-ideas__card--swiped')).toBe(true);
  });
});

describe('W6: highlights reduced motion (leg 40)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the final frame at once and no Show me control', () => {
    stubMatchMediaGate(true);
    const container = mountEmptyHighlightsGate();
    expect(container.querySelector('.empty-demo')).not.toBeNull();
    expect(container.querySelector('.empty-demo__show-me')).toBeNull();
    const card = container.querySelector('.empty-demo-ideas__card');
    expect(card).not.toBeNull();
    expect(card!.classList.contains('empty-demo-ideas__card--swiped')).toBe(true);
  });

  it('negative control: with reduced motion off, a Show me control renders', () => {
    stubMatchMediaGate(false);
    const container = mountEmptyHighlightsGate();
    expect(container.querySelector('.empty-demo__show-me')).not.toBeNull();
  });
});

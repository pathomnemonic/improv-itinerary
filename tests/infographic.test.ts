import { describe, expect, it } from 'vitest';
import {
  buildInfographicEdition,
  type InfographicEdition,
} from '../src/core/editions';
import { renderInfographicSvg } from '../src/core/infographic';
import { ShareSafetyError } from '../src/core/share';
import { buildSampleLisbonPorto } from '../src/data/fixture-samples';
import type { BookingDetails, Branch, Day, Item, Trip } from '../src/core/types';

// Attack and structure tests for the infographic edition, in the style of
// tests/editions-attacks.test.ts. Every fixture is fictional. The edition
// carries the family edition's exclusions plus its own two rules: no bench
// items and no private items. The rendered page must contain none of the
// secrets either, and its layout must be deterministic.

const TRIP: Trip = {
  id: 'trip_info',
  title: 'Fictional trip',
  startDate: '2027-03-12',
  endDate: '2027-03-14',
  destinations: ['Portugal', 'Spain'],
  createdBy: 'user_1',
  createdAtISO: '2026-11-01T00:00:00Z',
};

const DAY1: Day = { id: 'day_1', tripId: TRIP.id, date: '2027-03-12', title: 'Arrival day', note: '' };
const DAY2: Day = { id: 'day_2', tripId: TRIP.id, date: '2027-03-13', title: 'Old town', note: '' };
const DAY3: Day = { id: 'day_3', tripId: TRIP.id, date: '2027-03-14', title: 'Onward', note: '' };
const DAYS = [DAY1, DAY2, DAY3];

let seq = 0;

function makeBooking(overrides: Partial<BookingDetails> = {}): BookingDetails {
  return {
    subtype: 'other',
    provider: '',
    reference: '',
    address: '',
    cutoffs: [],
    ...overrides,
  };
}

function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_i' + seq,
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
    createdBy: 'user_1',
    visibility: 'shared',
    createdAtISO: '2026-11-01T00:00:00Z',
    ...overrides,
  };
}

// The attack fixture: one day carrying a booking reference, a provider, a
// cost, and a precise street address, plus a private item and a bench item
// timed earlier than everything else (so a leak would also move the day's
// derived start). The city inside the address is a booking city too, and
// city level places are the one thing the edition is allowed to keep.
function attackItems(): Item[] {
  return [
    makeItem({
      kind: 'booking',
      title: 'Flight to Springfield',
      startMin: 540,
      endMin: 660,
      costAmount: 517.25,
      costCurrency: 'USD',
      booking: makeBooking({
        subtype: 'flight',
        provider: 'Test Air',
        reference: 'QX7TT2',
        address: '123 Main St, Springfield',
        fromCity: 'Lisbon',
        toCity: 'Springfield',
      }),
    }),
    makeItem({ kind: 'anchor', title: 'Castle tour', startMin: 780, endMin: 900 }),
    makeItem({
      kind: 'anchor',
      title: 'Private diary stop',
      startMin: 300,
      endMin: 330,
      visibility: 'private',
    }),
    makeItem({ kind: 'bench', title: 'Bench idea flea market', startMin: 360, endMin: 420 }),
  ];
}

describe('infographic edition: the attack fixture leaks nothing', () => {
  const edition = buildInfographicEdition(TRIP, DAYS, attackItems());
  const json = JSON.stringify(edition);

  it('keeps the plan: titles, times, and the city level place', () => {
    expect(json).toContain('Flight to Springfield');
    expect(json).toContain('Castle tour');
    expect(json).toContain('Springfield');
    expect(edition.days[0].place).toBe('Springfield');
    expect(edition.route).toEqual(['Springfield']);
  });

  it('contains no reference, provider, cost, or street address', () => {
    expect(json).not.toContain('QX7TT2');
    expect(json).not.toContain('Test Air');
    expect(json).not.toContain('123 Main St');
    expect(json).not.toContain('517');
  });

  it('excludes the private item and the bench item', () => {
    expect(json).not.toContain('Private diary stop');
    expect(json).not.toContain('Bench idea flea market');
    expect(edition.days[0].items.map((i) => i.title)).toEqual([
      'Flight to Springfield',
      'Castle tour',
    ]);
  });

  it('derives the day start and end from the plan items only', () => {
    // The private item (5:00 AM) and the bench item (6:00 AM) are earlier
    // than the flight; neither may set the shape of the day.
    expect(edition.days[0].startLabel).toBe('9:00 AM');
    expect(edition.days[0].endLabel).toBe('3:00 PM');
  });

  it('renders a page with none of the secrets on it', () => {
    const svg = renderInfographicSvg(edition);
    expect(svg).not.toContain('QX7TT2');
    expect(svg).not.toContain('Test Air');
    expect(svg).not.toContain('123 Main St');
    expect(svg).not.toContain('517.25');
    expect(svg).not.toContain('51725');
    expect(svg).not.toContain('Private diary stop');
    expect(svg).not.toContain('Bench idea flea market');
    expect(svg).toContain('Flight to Springfield');
    expect(svg).toContain('Castle tour');
    expect(svg).toContain('Springfield');
    expect(svg).toContain('Fictional trip');
  });
});

describe('infographic edition: fails closed like the family edition', () => {
  it('throws when a title embeds the trip own booking reference', () => {
    const items = [
      ...attackItems(),
      makeItem({ kind: 'anchor', title: 'Show code QX7TT2 at the desk' }),
    ];
    expect(() => buildInfographicEdition(TRIP, DAYS, items)).toThrow(ShareSafetyError);
  });

  it('builds when a cost folds into the year of the trip dates', () => {
    const trip: Trip = {
      ...TRIP,
      startDate: '2026-12-29',
      endDate: '2026-12-31',
    };
    const days: Day[] = [
      { id: 'day_1', tripId: TRIP.id, date: '2026-12-29', title: 'Arrival day', note: '' },
      { id: 'day_2', tripId: TRIP.id, date: '2026-12-30', title: 'Old town', note: '' },
      { id: 'day_3', tripId: TRIP.id, date: '2026-12-31', title: 'Onward', note: '' },
    ];
    const items = [
      makeItem({
        kind: 'booking',
        title: 'Local fare',
        costAmount: 20.26,
        costCurrency: 'USD',
        booking: makeBooking({ subtype: 'other', provider: 'Test Transit', reference: 'FARE26' }),
      }),
    ];
    expect(() => buildInfographicEdition(trip, days, items)).not.toThrow();
    const carrier = makeItem({ kind: 'anchor', title: 'Paid 20.26 for the visa photo' });
    expect(() => buildInfographicEdition(trip, days, [...items, carrier])).toThrow(ShareSafetyError);
  });

  it('throws when a title carries a labelled reference no booking owns', () => {
    const items = [makeItem({ kind: 'anchor', title: 'Booking reference: ZQ4K7M' })];
    expect(() => buildInfographicEdition(TRIP, DAYS, items)).toThrow(ShareSafetyError);
  });

  it('throws when the trip title embeds one of the trip cost values', () => {
    const trip: Trip = { ...TRIP, title: 'The 517.25 getaway' };
    const items = [
      makeItem({ kind: 'anchor', title: 'Castle tour', costAmount: 517.25, costCurrency: 'USD' }),
    ];
    expect(() => buildInfographicEdition(trip, DAYS, items)).toThrow(ShareSafetyError);
  });

  it('throws when a destination embeds the trip own booking reference', () => {
    const trip: Trip = { ...TRIP, destinations: ['QX7TT2 land'] };
    expect(() => buildInfographicEdition(trip, DAYS, attackItems())).toThrow(ShareSafetyError);
  });
});

describe('infographic edition: structure', () => {
  it('carries the trip title, destinations, span, and day count', () => {
    const edition = buildInfographicEdition(TRIP, DAYS, attackItems());
    expect(edition.title).toBe('Fictional trip');
    expect(edition.destinations).toEqual(['Portugal', 'Spain']);
    expect(edition.startDate).toBe('2027-03-12');
    expect(edition.endDate).toBe('2027-03-14');
    expect(edition.dayCount).toBe(3);
    expect(edition.days.map((d) => d.date)).toEqual(['2027-03-12', '2027-03-13', '2027-03-14']);
  });

  it('carries the place forward across days and builds the route in visit order', () => {
    const items = [
      makeItem({
        kind: 'booking',
        title: 'Flight to Porto',
        dayId: DAY1.id,
        booking: makeBooking({ subtype: 'flight', fromCity: 'Lisbon', toCity: 'Porto' }),
      }),
      makeItem({ kind: 'anchor', title: 'River walk', dayId: DAY2.id }),
      makeItem({
        kind: 'booking',
        title: 'Flight to Madrid',
        dayId: DAY3.id,
        booking: makeBooking({ subtype: 'flight', fromCity: 'Porto', toCity: 'Madrid' }),
      }),
    ];
    const edition = buildInfographicEdition(TRIP, DAYS, items);
    expect(edition.days.map((d) => d.place)).toEqual(['Porto', 'Porto', 'Madrid']);
    expect(edition.route).toEqual(['Porto', 'Madrid']);
  });

  it('excludes dropped items and unresolved branch members', () => {
    const items = [
      makeItem({ kind: 'anchor', title: 'Kept anchor' }),
      makeItem({ kind: 'anchor', title: 'Dropped anchor', status: 'dropped' }),
      makeItem({
        kind: 'anchor',
        title: 'Branch alternative',
        branchId: 'branch_1',
        branchOptionId: 'opt_1',
      }),
    ];
    const edition = buildInfographicEdition(TRIP, DAYS, items);
    const titles = edition.days[0].items.map((i) => i.title);
    expect(titles).toEqual(['Kept anchor']);
  });

  it('leaves an untimed day without a span', () => {
    const items = [makeItem({ kind: 'anchor', title: 'Wander', dayId: DAY2.id })];
    const edition = buildInfographicEdition(TRIP, DAYS, items);
    expect(edition.days[1].startLabel).toBeNull();
    expect(edition.days[1].endLabel).toBeNull();
    expect(edition.days[1].items[0].startLabel).toBeNull();
  });
});

describe('infographic renderer: one deterministic page', () => {
  const edition: InfographicEdition = buildInfographicEdition(TRIP, DAYS, attackItems());

  it('produces the same SVG byte for byte on every render', () => {
    expect(renderInfographicSvg(edition)).toBe(renderInfographicSvg(edition));
    const rebuilt = buildInfographicEdition(TRIP, DAYS, attackItems());
    expect(rebuilt).toEqual(edition);
    expect(renderInfographicSvg(rebuilt)).toBe(renderInfographicSvg(edition));
  });

  it('is one SVG page carrying the payload text, its height driven by the content', () => {
    const svg = renderInfographicSvg(edition);
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('width="297mm"');
    // A three day trip no longer floats in a fixed 420 mm page: the
    // canvas height is the content height, well under A3 height.
    const viewBox = /viewBox="0 0 297 ([\d.]+)"/.exec(svg);
    expect(viewBox).not.toBeNull();
    const height = Number(viewBox![1]);
    expect(height).toBeLessThan(200);
    expect(svg).toContain('height="' + viewBox![1] + 'mm"');
    expect(svg).not.toContain('translate(');
    expect(svg).toContain('3 days');
    expect(svg).toContain('Portugal · Spain');
    expect(svg.trimEnd().endsWith('</svg>')).toBe(true);
  });

  it('draws the route: a route line and a node per place, plus a node per day stop', () => {
    const items = [
      makeItem({
        kind: 'booking',
        title: 'Flight to Porto',
        dayId: DAY1.id,
        booking: makeBooking({ subtype: 'flight', fromCity: 'Lisbon', toCity: 'Porto' }),
      }),
      makeItem({ kind: 'anchor', title: 'River walk', dayId: DAY2.id }),
      makeItem({
        kind: 'booking',
        title: 'Flight to Madrid',
        dayId: DAY3.id,
        booking: makeBooking({ subtype: 'flight', fromCity: 'Porto', toCity: 'Madrid' }),
      }),
    ];
    const svg = renderInfographicSvg(buildInfographicEdition(TRIP, DAYS, items));
    // Two route lines: the place band and the day spine.
    expect((svg.match(/<path class="route-line"/g) ?? []).length).toBe(2);
    // Nodes: 2 places in the band plus 3 day stops on the spine.
    expect((svg.match(/class="route-node"/g) ?? []).length).toBe(5);
    expect(svg).toContain('Porto');
    expect(svg).toContain('Madrid');
  });

  it('draws the route on the sample Lisbon trip, whose filtered plan names no place', () => {
    const sample = buildSampleLisbonPorto();
    const edition = buildInfographicEdition(sample.trip, sample.days, sample.items);
    // The shared only infographic filter leaves this trip's route empty;
    // the renderer must still draw the route from the payload's places
    // and day stops instead of a page with no route at all.
    expect(edition.route).toEqual([]);
    const svg = renderInfographicSvg(edition);
    expect((svg.match(/<path class="route-line"/g) ?? []).length).toBe(2);
    // Nodes: 2 destination places in the band plus 4 day stops.
    expect((svg.match(/class="route-node"/g) ?? []).length).toBe(6);
    expect(svg).toContain('Lisbon');
    expect(svg).toContain('Porto');
  });

  it('grows taller as the trip gains days: layout height follows content', () => {
    const heightOf = (svg: string) => Number(/viewBox="0 0 297 ([\d.]+)"/.exec(svg)![1]);
    const oneDay = renderInfographicSvg(buildInfographicEdition(TRIP, [DAY1], attackItems()));
    const threeDays = renderInfographicSvg(buildInfographicEdition(TRIP, DAYS, attackItems()));
    const eightDays: Day[] = Array.from({ length: 8 }, (_, i) => ({
      id: 'day_x' + i,
      tripId: TRIP.id,
      date: '2027-03-' + String(12 + i).padStart(2, '0'),
      title: 'Day ' + (i + 1),
      note: '',
    }));
    const longTrip = renderInfographicSvg(buildInfographicEdition(TRIP, eightDays, attackItems()));
    expect(heightOf(oneDay)).toBeLessThan(heightOf(threeDays));
    expect(heightOf(threeDays)).toBeLessThan(heightOf(longTrip));
  });

  it('escapes payload text instead of emitting it raw', () => {
    const trip: Trip = { ...TRIP, title: 'A <b> & "quoted" trip' };
    const svg = renderInfographicSvg(buildInfographicEdition(trip, DAYS, attackItems()));
    expect(svg).toContain('A &lt;b&gt; &amp; &quot;quoted&quot; trip');
    expect(svg).not.toContain('<b>');
  });
});

describe('renderInfographicSvg well formed XML', () => {
  // A minimal structural XML check: every tag must parse as a name
  // plus name="value" attributes (no raw quote or angle bracket can
  // appear inside a value), tags must balance, and no tag shaped
  // text may be left over between tags. The pre fix output failed
  // here: the display font stack's double quotes were embedded raw
  // inside the double quoted font-family attribute, terminating it
  // early and leaving the rest of the stack as tag debris.
  function expectWellFormed(svg: string): void {
    const tagPattern = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[a-zA-Z][a-zA-Z0-9-]*="[^"]*")*)\s*(\/?)>/g;
    const stack: string[] = [];
    let leftover = '';
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = tagPattern.exec(svg)) !== null) {
      leftover += svg.slice(last, m.index);
      last = m.index + m[0].length;
      if (m[1]) {
        expect(stack.pop()).toBe(m[2]);
      } else if (!m[4]) {
        stack.push(m[2]);
      }
    }
    leftover += svg.slice(last);
    expect(stack).toEqual([]);
    expect(leftover).not.toMatch(/[<>]/);
  }

  it('emits well formed XML, display font stack included', () => {
    const edition: InfographicEdition = {
      title: 'Fictional trip',
      destinations: ['Portugal'],
      startDate: '2027-03-12',
      endDate: '2027-03-12',
      dayCount: 1,
      route: ['Lisbon'],
      days: [
        {
          date: '2027-03-12',
          title: 'Arrival day',
          place: 'Lisbon',
          startLabel: null,
          endLabel: null,
          items: [],
        },
      ],
    };
    const svg = renderInfographicSvg(edition);
    expectWellFormed(svg);
    // The attribute an XML reader decodes is exactly the intended
    // stack: quoted family names and all.
    const fontAttr = /font-family="([^"]*)"/.exec(svg);
    expect(fontAttr).not.toBeNull();
    expect(fontAttr![1].replace(/&quot;/g, '"')).toContain('"Iowan Old Style"');
  });
});

// ---------------------------------------------------------------------------
// fix/infographic-branch-input: branch resolution tests
// ---------------------------------------------------------------------------
// When the caller supplies branches, a resolved branch's selected member
// appears on the infographic exactly as in the family edition; unresolved
// members stay withheld under the fail closed rule.

describe('infographic edition: branch input (fix/infographic-branch-input)', () => {
  const BRANCH_ID = 'branch_b1';
  const OPT_A = 'opt_a';
  const OPT_B = 'opt_b';

  function branchItems(): Item[] {
    return [
      makeItem({ kind: 'anchor', title: 'Plain anchor', startMin: 600, endMin: 660 }),
      makeItem({
        kind: 'booking',
        title: 'Hotel Sunrise',
        startMin: 720,
        endMin: 780,
        branchId: BRANCH_ID,
        branchOptionId: OPT_A,
        booking: makeBooking({ subtype: 'hotel', fromCity: 'Lisbon', toCity: 'Lisbon' }),
      }),
      makeItem({
        kind: 'booking',
        title: 'Hotel Moonlight',
        startMin: 720,
        endMin: 780,
        branchId: BRANCH_ID,
        branchOptionId: OPT_B,
        booking: makeBooking({ subtype: 'hotel', fromCity: 'Lisbon', toCity: 'Lisbon' }),
      }),
    ];
  }

  function resolvedBranch(selectedOptionId: string): Branch[] {
    return [
      {
        id: BRANCH_ID,
        tripId: TRIP.id,
        dayId: DAY1.id,
        label: 'Hotel choice',
        scope: 'day',
        selectedOptionId,
        createdBy: 'u1',
        options: [
          { id: OPT_A, label: 'Sunrise' },
          { id: OPT_B, label: 'Moonlight' },
        ],
      },
    ];
  }

  function unresolvedBranch(): Branch[] {
    return [
      {
        id: BRANCH_ID,
        tripId: TRIP.id,
        dayId: DAY1.id,
        label: 'Hotel choice',
        scope: 'day',
        selectedOptionId: null,
        createdBy: 'u1',
        options: [
          { id: OPT_A, label: 'Sunrise' },
          { id: OPT_B, label: 'Moonlight' },
        ],
      },
    ];
  }

  it('without branches, every branch member is withheld (pre fix behavior)', () => {
    const edition = buildInfographicEdition(TRIP, DAYS, branchItems());
    const titles = edition.days[0].items.map((i) => i.title);
    expect(titles).toContain('Plain anchor');
    expect(titles).not.toContain('Hotel Sunrise');
    expect(titles).not.toContain('Hotel Moonlight');
  });

  it('with a resolved branch, the selected member appears', () => {
    const edition = buildInfographicEdition(
      TRIP,
      DAYS,
      branchItems(),
      resolvedBranch(OPT_A),
    );
    const titles = edition.days[0].items.map((i) => i.title);
    expect(titles).toContain('Plain anchor');
    expect(titles).toContain('Hotel Sunrise');
    expect(titles).not.toContain('Hotel Moonlight');
  });

  it('with a resolved branch selecting option B, the other member appears', () => {
    const edition = buildInfographicEdition(
      TRIP,
      DAYS,
      branchItems(),
      resolvedBranch(OPT_B),
    );
    const titles = edition.days[0].items.map((i) => i.title);
    expect(titles).toContain('Plain anchor');
    expect(titles).not.toContain('Hotel Sunrise');
    expect(titles).toContain('Hotel Moonlight');
  });

  it('with an unresolved branch, both members are withheld (fail closed)', () => {
    const edition = buildInfographicEdition(
      TRIP,
      DAYS,
      branchItems(),
      unresolvedBranch(),
    );
    const titles = edition.days[0].items.map((i) => i.title);
    expect(titles).toContain('Plain anchor');
    expect(titles).not.toContain('Hotel Sunrise');
    expect(titles).not.toContain('Hotel Moonlight');
  });

  it('the resolved member appears in the rendered SVG', () => {
    const edition = buildInfographicEdition(
      TRIP,
      DAYS,
      branchItems(),
      resolvedBranch(OPT_A),
    );
    const svg = renderInfographicSvg(edition);
    expect(svg).toContain('Hotel Sunrise');
    expect(svg).not.toContain('Hotel Moonlight');
  });

  it('the resolved member contributes to the day place and route', () => {
    const items = [
      makeItem({
        kind: 'booking',
        title: 'Flight to Porto',
        startMin: 540,
        endMin: 660,
        branchId: BRANCH_ID,
        branchOptionId: OPT_A,
        booking: makeBooking({ subtype: 'flight', fromCity: 'Lisbon', toCity: 'Porto' }),
      }),
      makeItem({
        kind: 'booking',
        title: 'Flight to Madrid',
        startMin: 540,
        endMin: 660,
        branchId: BRANCH_ID,
        branchOptionId: OPT_B,
        booking: makeBooking({ subtype: 'flight', fromCity: 'Lisbon', toCity: 'Madrid' }),
      }),
    ];
    const edition = buildInfographicEdition(
      TRIP,
      DAYS,
      items,
      resolvedBranch(OPT_A),
    );
    // Porto is the selected option's city; Madrid must not appear.
    expect(edition.days[0].place).toBe('Porto');
    expect(edition.route).toContain('Porto');
    expect(edition.route).not.toContain('Madrid');
  });

  it('passes branches through to the fail closed checks', () => {
    // A resolved branch member whose title embeds a booking reference
    // must still fail closed, proving the branch items reach the
    // secret scan.
    const items = [
      makeItem({
        kind: 'booking',
        title: 'Flight to Springfield',
        costAmount: 517.25,
        costCurrency: 'USD',
        booking: makeBooking({
          subtype: 'flight',
          provider: 'Test Air',
          reference: 'QX7TT2',
          fromCity: 'Lisbon',
          toCity: 'Springfield',
        }),
      }),
      makeItem({
        kind: 'anchor',
        title: 'Show code QX7TT2',
        branchId: BRANCH_ID,
        branchOptionId: OPT_A,
      }),
    ];
    // Without branches the branch member is withheld, so the reference
    // in its title never reaches the scan and the build succeeds.
    expect(() => buildInfographicEdition(TRIP, DAYS, items)).not.toThrow();
    // With the branch resolved, the member is included and the scan
    // catches the embedded reference.
    expect(() =>
      buildInfographicEdition(TRIP, DAYS, items, resolvedBranch(OPT_A)),
    ).toThrow(ShareSafetyError);
  });
});

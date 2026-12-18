import { describe, expect, it } from 'vitest';
import type { BookingDetails, Day, Item, Trip } from '../src/core/types';
import { buildGhostTrail } from '../src/core/trails';
import { buildLinePoster } from '../src/core/line-poster';
import { ShareSafetyError } from '../src/core/share';
import { mount as mountTrails } from '../src/ui/trails';
import { FakeElement, findAll } from './fake-dom';

let seq = 0;

function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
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
    createdBy: 'wren',
    visibility: 'shared',
    createdAtISO: '2027-03-01T00:00:00Z',
    ...overrides,
  };
}

function booking(overrides: Partial<BookingDetails> = {}): BookingDetails {
  return {
    subtype: 'other',
    provider: 'Test Provider',
    reference: 'TESTBK',
    address: '',
    cutoffs: [],
    ...overrides,
  };
}

function makeDay(overrides: Partial<Day> = {}): Day {
  return {
    id: 'day_1',
    tripId: 'trip_1',
    date: '2027-04-03',
    title: '',
    note: '',
    ...overrides,
  };
}

const iberia: Trip = {
  id: 'trip_1',
  title: 'Iberia in spring',
  startDate: '2027-04-03',
  endDate: '2027-04-07',
  destinations: ['Lisbon', 'Porto'],
  createdBy: 'wren',
  createdAtISO: '2027-03-01T00:00:00Z',
};

// Madrid flies to Lisbon (day 1), a train to Porto (day 3), a flight back
// to Madrid (day 5). Days 2 and 4 name no new place.
function iberiaFixture(): { days: Day[]; items: Item[] } {
  const days = [
    makeDay({ id: 'day_1', date: '2027-04-03' }),
    makeDay({ id: 'day_2', date: '2027-04-04' }),
    makeDay({ id: 'day_3', date: '2027-04-05' }),
    makeDay({ id: 'day_4', date: '2027-04-06' }),
    makeDay({ id: 'day_5', date: '2027-04-07' }),
  ];
  const items = [
    makeItem({
      dayId: 'day_1',
      kind: 'booking',
      title: 'Flight to Lisbon',
      startMin: 570,
      booking: booking({
        subtype: 'flight',
        fromCode: 'MAD',
        fromCity: 'Madrid',
        toCode: 'LIS',
        toCity: 'Lisbon',
      }),
    }),
    makeItem({
      dayId: 'day_1',
      kind: 'booking',
      title: 'Hotel in Lisbon',
      startMin: 900,
      booking: booking({ subtype: 'hotel', address: '88 Rua Augusta, Lisbon' }),
    }),
    makeItem({ dayId: 'day_2', title: 'Alfama walk', startMin: 600 }),
    makeItem({
      dayId: 'day_3',
      kind: 'booking',
      title: 'Train to Porto',
      startMin: 480,
      booking: booking({ subtype: 'transport', fromCity: 'Lisbon', toCity: 'Porto' }),
    }),
    makeItem({
      dayId: 'day_3',
      kind: 'booking',
      title: 'Hotel in Porto',
      startMin: 840,
      booking: booking({ subtype: 'hotel', address: '14 Rua das Flores, Porto' }),
    }),
    makeItem({ dayId: 'day_4', title: 'Ribeira wander', startMin: 600 }),
    makeItem({
      dayId: 'day_5',
      kind: 'booking',
      title: 'Flight home',
      startMin: 660,
      booking: booking({
        subtype: 'flight',
        fromCode: 'OPO',
        fromCity: 'Porto',
        toCode: 'MAD',
        toCity: 'Madrid',
      }),
    }),
  ];
  return { days, items };
}

describe('buildGhostTrail', () => {
  it('builds ordered city stops with relative day numbers', () => {
    const { days, items } = iberiaFixture();
    const trail = buildGhostTrail(iberia, days, items);
    expect(trail.live).toBe(false);
    expect(trail.dayCount).toBe(5);
    // Travel days belong to both places: Lisbon is still the traveler's
    // place on the morning of day 3, and Porto on the morning of day 5.
    expect(trail.stops).toEqual([
      { city: 'Madrid', firstDay: 1, lastDay: 1 },
      { city: 'Lisbon', firstDay: 1, lastDay: 3 },
      { city: 'Porto', firstDay: 3, lastDay: 5 },
      { city: 'Madrid', firstDay: 5, lastDay: 5 },
    ]);
  });

  it('carries no absolute dates anywhere in the payload', () => {
    const { days, items } = iberiaFixture();
    const trail = buildGhostTrail(iberia, days, items);
    expect(JSON.stringify(trail)).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it('ignores day titles: a title is a label, not a place', () => {
    // Place-like titles and generic titles alike: with no booking
    // naming a place, the trail has no stops and the view renders
    // the real empty state.
    const days = [
      makeDay({ id: 'day_1', date: '2027-04-03', title: 'Kyoto' }),
      makeDay({ id: 'day_2', date: '2027-04-04', title: 'Osaka' }),
    ];
    expect(buildGhostTrail(iberia, days, []).stops).toEqual([]);
    const generic = [
      makeDay({ id: 'day_1', date: '2027-04-03', title: 'Day one' }),
      makeDay({ id: 'day_2', date: '2027-04-04', title: 'Day two' }),
    ];
    expect(buildGhostTrail(iberia, generic, []).stops).toEqual([]);
  });

  it('ignores private, dropped, and branch items as place sources', () => {
    // Every booking here is excluded, so no place survives: the day
    // title is not a place source either, so the trail is empty.
    const days = [makeDay({ id: 'day_1', date: '2027-04-03', title: 'Base' })];
    const items = [
      makeItem({
        dayId: 'day_1',
        kind: 'booking',
        visibility: 'private',
        booking: booking({ subtype: 'flight', fromCity: 'Base', toCity: 'Hidden City' }),
      }),
      makeItem({
        dayId: 'day_1',
        kind: 'booking',
        status: 'dropped',
        booking: booking({ subtype: 'flight', fromCity: 'Base', toCity: 'Dropped City' }),
      }),
      makeItem({
        dayId: 'day_1',
        kind: 'booking',
        branchId: 'branch_1',
        booking: booking({ subtype: 'flight', fromCity: 'Base', toCity: 'Branch City' }),
      }),
    ];
    const trail = buildGhostTrail(iberia, days, items);
    expect(trail.stops).toEqual([]);
    expect(JSON.stringify(trail)).not.toContain('Hidden City');
    expect(JSON.stringify(trail)).not.toContain('Dropped City');
    expect(JSON.stringify(trail)).not.toContain('Branch City');
  });

  it('handles a trip with no days', () => {
    const trail = buildGhostTrail(iberia, [], []);
    expect(trail.dayCount).toBe(0);
    expect(trail.stops).toEqual([]);
    expect(trail.live).toBe(false);
  });
});

describe('buildGhostTrail sanitizer discipline', () => {
  const PNR = 'K7QX2P';
  const HOTEL_REF = 'HTL-88213';

  function attackFixture(): { days: Day[]; items: Item[] } {
    const days = [makeDay({ id: 'day_1', tripId: 'trip_2', date: '2027-05-10' })];
    const items = [
      makeItem({
        tripId: 'trip_2',
        dayId: 'day_1',
        kind: 'booking',
        title: 'Flight to Springfield',
        startMin: 540,
        costAmount: 420,
        costCurrency: 'USD',
        createdBy: 'Wren Alvarez',
        booking: booking({
          subtype: 'flight',
          provider: 'Test Air',
          reference: PNR,
          fromCity: 'Denver',
          toCity: 'Springfield',
        }),
      }),
      makeItem({
        tripId: 'trip_2',
        dayId: 'day_1',
        kind: 'booking',
        title: 'Springfield stay',
        startMin: 900,
        costAmount: 180,
        costCurrency: 'USD',
        createdBy: 'Wren Alvarez',
        booking: booking({
          subtype: 'hotel',
          provider: 'Test Stays',
          reference: HOTEL_REF,
          address: '123 Main St, Springfield',
        }),
      }),
    ];
    return { days, items };
  }

  it('publishes cities only: no references, costs, street addresses, names, or dates', () => {
    const trip2: Trip = { ...iberia, id: 'trip_2', title: 'Attack trip' };
    const { days, items } = attackFixture();
    const trail = buildGhostTrail(trip2, days, items);
    expect(trail.stops.map((s) => s.city)).toEqual(['Denver', 'Springfield']);
    const payload = JSON.stringify(trail);
    expect(payload).not.toContain(PNR);
    expect(payload).not.toContain(HOTEL_REF);
    expect(payload).not.toContain('123 Main');
    expect(payload).not.toContain('Main St');
    expect(payload).not.toContain('420');
    expect(payload).not.toContain('USD');
    expect(payload).not.toContain('Alvarez');
    expect(payload).not.toContain('2027-05-10');
    expect(payload).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it('fails closed when a place name itself trips the share scan', () => {
    const days = [makeDay({ id: 'day_1', date: '2027-04-03' })];
    const items = [
      makeItem({
        dayId: 'day_1',
        kind: 'booking',
        booking: booking({
          subtype: 'flight',
          fromCity: 'Madrid',
          toCity: 'Bangkok, budget $500',
        }),
      }),
    ];
    expect(() => buildGhostTrail(iberia, days, items)).toThrow(ShareSafetyError);
  });

  it('never publishes a street address it cannot reduce to a city', () => {
    const days = [makeDay({ id: 'day_1', date: '2027-04-03' })];
    const items = [
      makeItem({
        dayId: 'day_1',
        kind: 'booking',
        booking: booking({ subtype: 'hotel', address: '456 Oak Avenue' }),
      }),
    ];
    const trail = buildGhostTrail(iberia, days, items);
    expect(trail.stops).toEqual([]);
    expect(JSON.stringify(trail)).not.toContain('Oak');
    expect(JSON.stringify(trail)).not.toContain('456');
  });
});

function installFakeDom(): void {
  const doc = {
    createElement: (tag: string) => new FakeElement(tag),
    createElementNS: (_ns: string, tag: string) => new FakeElement(tag),
  };
  (globalThis as { document?: unknown }).document = doc;
}

describe('trails view', () => {
  it('renders the stop list, the inline poster, and a poster download link', () => {
    installFakeDom();
    const { days, items } = iberiaFixture();
    const trail = buildGhostTrail(iberia, days, items);
    const poster = buildLinePoster(iberia, days, items);
    const container = new FakeElement('div');
    const handle = mountTrails(container as unknown as HTMLElement, { trail, poster });

    expect(container.textContent).toContain('Your route');
    expect(container.textContent).toContain('Your travel route');

    const stops = findAll(container, 'LI');
    expect(stops.length).toBe(4);
    expect(stops[0].textContent).toContain('Day 1');
    expect(stops[0].textContent).toContain('Madrid');
    expect(stops[1].textContent).toContain('Days 1 to 3');
    expect(stops[1].textContent).toContain('Lisbon');

    expect(findAll(container, 'SVG').length).toBe(1);
    // Three places, one node each, plus a filled dot on the two endpoints.
    expect(findAll(container, 'CIRCLE').length).toBe(5);
    const texts = findAll(container, 'TEXT').map((t) => t.textContent);
    expect(texts).toContain('Iberia in spring');
    expect(texts).toContain('5 days');
    expect(texts).toContain('Porto');

    // Defect 12 remainder: the poster download is a button wired to
    // the platform download helper, not a blob/data anchor (the
    // anchor form is silent in the WebView).
    expect(findAll(container, 'A').length).toBe(0);
    const buttons = findAll(container, 'BUTTON').filter((b) => b.className === 'trails__download');
    expect(buttons.length).toBe(1);
    expect(buttons[0].textContent).toContain('Download your travel route');

    handle.destroy();
    expect(container.children.length).toBe(0);
  });

  it('update swaps the rendered trail', () => {
    installFakeDom();
    const { days, items } = iberiaFixture();
    const container = new FakeElement('div');
    const handle = mountTrails(container as unknown as HTMLElement, {
      trail: buildGhostTrail(iberia, days, items),
      poster: buildLinePoster(iberia, days, items),
    });
    const kyotoDays = [makeDay({ id: 'day_9', date: '2027-06-01' })];
    const kyotoItems = [
      makeItem({
        dayId: 'day_9',
        kind: 'booking',
        title: 'Hotel in Kyoto',
        booking: booking({ subtype: 'hotel', address: '12 Sakura Lane, Kyoto' }),
      }),
    ];
    handle.update({
      trail: buildGhostTrail(iberia, kyotoDays, kyotoItems),
      poster: buildLinePoster(iberia, kyotoDays, kyotoItems),
    });
    const stops = findAll(container, 'LI');
    expect(stops.length).toBe(1);
    expect(stops[0].textContent).toContain('Kyoto');
    handle.destroy();
  });

  it('each mounted poster gets a unique gradient id', () => {
    installFakeDom();
    const { days, items } = iberiaFixture();
    const trail = buildGhostTrail(iberia, days, items);
    const poster = buildLinePoster(iberia, days, items);

    const container1 = new FakeElement('div');
    const container2 = new FakeElement('div');

    const handle1 = mountTrails(container1 as unknown as HTMLElement, { trail, poster });
    const handle2 = mountTrails(container2 as unknown as HTMLElement, { trail, poster });

    // Find the linearGradient elements in each container.
    const gradients1 = findAll(container1, 'LINEARGRADIENT');
    const gradients2 = findAll(container2, 'LINEARGRADIENT');
    expect(gradients1.length).toBe(1);
    expect(gradients2.length).toBe(1);

    const id1 = gradients1[0].getAttribute('id') ?? '';
    const id2 = gradients2[0].getAttribute('id') ?? '';

    // Both ids should start with the prefix.
    expect(id1).toMatch(/^trails-line-gradient-/);
    expect(id2).toMatch(/^trails-line-gradient-/);

    // The two ids must be different.
    expect(id1).not.toBe(id2);

    // Each poster's path stroke must reference its own gradient id.
    const paths1 = findAll(container1, 'PATH');
    const paths2 = findAll(container2, 'PATH');
    expect(paths1.length).toBeGreaterThanOrEqual(1);
    expect(paths2.length).toBeGreaterThanOrEqual(1);
    expect(paths1[0].getAttribute('stroke')).toBe('url(#' + id1 + ')');
    expect(paths2[0].getAttribute('stroke')).toBe('url(#' + id2 + ')');

    handle1.destroy();
    handle2.destroy();
  });

  it('gradient id stays the same across update re-renders for one mount', () => {
    installFakeDom();
    const { days, items } = iberiaFixture();
    const trail = buildGhostTrail(iberia, days, items);
    const poster = buildLinePoster(iberia, days, items);

    const container = new FakeElement('div');
    const handle = mountTrails(container as unknown as HTMLElement, { trail, poster });

    const gradientsBefore = findAll(container, 'LINEARGRADIENT');
    expect(gradientsBefore.length).toBe(1);
    const idBefore = gradientsBefore[0].getAttribute('id') ?? '';

    // Update with the same data to trigger a re-render.
    handle.update({ trail, poster });

    const gradientsAfter = findAll(container, 'LINEARGRADIENT');
    expect(gradientsAfter.length).toBe(1);
    const idAfter = gradientsAfter[0].getAttribute('id') ?? '';

    // The gradient id must remain stable within one mount instance.
    expect(idAfter).toBe(idBefore);

    // The path must reference the same id.
    const paths = findAll(container, 'PATH');
    expect(paths.length).toBeGreaterThanOrEqual(1);
    expect(paths[0].getAttribute('stroke')).toBe('url(#' + idAfter + ')');

    handle.destroy();
  });
});

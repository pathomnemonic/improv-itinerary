import { describe, expect, it } from 'vitest';
import type { BookingDetails, Check, Day, Item } from '../src/core/types';
import {
  buildPlanB,
  PLAN_B_NO_ALTERNATIVE_LINE,
  planBNoTransportLine,
} from '../src/core/plan-b';
import { dateLabel } from '../src/core/time';
import { mount } from '../src/ui/expansion';
import { FakeElement, findAll } from './fake-dom';

function installFakeDom(): void {
  const doc = {
    createElement: (tag: string) => new FakeElement(tag),
    createElementNS: (_ns: string, tag: string) => new FakeElement(tag),
    activeElement: null,
  };
  (globalThis as { document?: unknown }).document = doc;
  const g = globalThis as { HTMLButtonElement?: unknown; HTMLAnchorElement?: unknown };
  g.HTMLButtonElement = FakeElement;
  g.HTMLAnchorElement = FakeElement;
}

let seq = 0;

function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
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
    createdAtISO: '2027-03-01T00:00:00Z',
    ...overrides,
  };
}

function makeBooking(overrides: Partial<BookingDetails> = {}): BookingDetails {
  return { subtype: 'other', provider: '', reference: '', address: '', cutoffs: [], ...overrides };
}

const days: Day[] = [
  { id: 'day_1', tripId: 'trip_1', date: '2027-03-13', title: 'Lisbon', note: '' },
  { id: 'day_2', tripId: 'trip_1', date: '2027-03-14', title: 'Lisbon', note: '' },
];

function flightBooking(): Item {
  return makeItem({
    id: 'flight_1',
    kind: 'booking',
    title: 'Flight to Porto',
    startMin: 780,
    endMin: 900,
    booking: makeBooking({
      subtype: 'flight',
      provider: 'Sample Air',
      reference: 'SAMPLE-LIS-001',
      fromCity: 'Lisbon',
      toCity: 'Porto',
      cutoffs: [
        { label: 'Check in closes', atISO: '2027-03-13T12:00:00Z' },
        { label: 'Free cancellation until', atISO: '2027-03-10' },
      ],
    }),
  });
}

function check(overrides: Partial<Check> = {}): Check {
  seq += 1;
  return {
    id: 'check_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
    itemId: null,
    title: 'A check',
    deadline: '2027-03-12',
    done: false,
    createdBy: 'user_1',
    createdAtISO: '2027-03-01T00:00:00Z',
    ...overrides,
  };
}

describe('buildPlanB', () => {
  it('returns null for anything that is not a booking with details', () => {
    expect(buildPlanB({ booking: makeItem({ kind: 'anchor' }), days, items: [], checks: [] })).toBeNull();
    expect(buildPlanB({ booking: makeItem({ kind: 'booking', booking: null }), days, items: [], checks: [] })).toBeNull();
  });

  // Product rule changed by panel decision, Nov 29, 2026 (GenAI
  // pair, Claude Opus 4.6 and GPT 6.1 Sol, unanimous): a transport
  // booking's Plan B is other transport only. The old contract this
  // suite pinned, bench sightseeing as a flight's fallback, is
  // replaced by the tests below; sightseeing picks now ride as
  // delay ideas under their own heading.
  it('a flight’s Plan B is the trip’s other transport, never its sightseeing picks', () => {
    const booking = flightBooking(); // departs 1:00 PM, afternoon, to Porto
    const items = [
      booking,
      makeItem({
        id: 'later-flight',
        kind: 'booking',
        title: 'Later flight to Porto',
        startMin: 960,
        endMin: 1080,
        sortOrder: 30,
        booking: makeBooking({ subtype: 'flight', provider: 'Sample Air', toCity: 'Porto' }),
      }),
      makeItem({
        id: 'coach',
        kind: 'bench',
        title: 'Coach to Porto',
        startMin: 840,
        endMin: 900,
        sortOrder: 20,
        booking: makeBooking({ subtype: 'transport', toCity: 'Porto' }),
      }),
      makeItem({ id: 'nap', kind: 'bench', title: 'Nap at the hotel', durationMin: 60, sortOrder: 10 }),
      makeItem({ id: 'castle', kind: 'bench', title: 'Castle visit', startMin: 800, endMin: 920, sortOrder: 5 }),
      makeItem({ id: 'sunrise', kind: 'bench', title: 'Sunrise viewpoint', startMin: 360, endMin: 420 }),
    ];
    const plan = buildPlanB({ booking, days, items, checks: [] });
    expect(plan?.intro).toBe('If this flight is missed or cancelled:');
    // Timed transport first in time order of the pool sort (own day,
    // timed before untimed, then bench order): the coach, then the
    // later flight. The sightseeing picks are not alternatives.
    expect(plan?.alternatives.map((a) => a.itemId)).toEqual(['coach', 'later-flight']);
    expect(plan?.alternatives[0].when).toContain('Afternoon');
    expect(plan?.noAlternativeLine).toBeNull();
    expect(plan?.lines).toContain('Instead: Coach to Porto (Afternoon · 2:00 PM to 3:00 PM).');
    expect(plan?.lines.some((l) => l.includes('Castle visit'))).toBe(false);
    // The sightseeing picks are kept, as things to do while delayed:
    // same place, same daypart pool, bench order (castle before nap).
    expect(plan?.delayIdeas.map((a) => a.itemId)).toEqual(['castle', 'nap']);
  });

  it('a transport subtype booking is restricted the same way', () => {
    const train = makeItem({
      id: 'train_1',
      kind: 'booking',
      title: 'Train to Porto',
      startMin: 600,
      endMin: 780,
      booking: makeBooking({ subtype: 'transport', provider: 'Sample Rail', toCity: 'Porto' }),
    });
    const items = [
      train,
      makeItem({ id: 'museum', kind: 'bench', title: 'Museum', startMin: 660, durationMin: 90 }),
    ];
    const plan = buildPlanB({ booking: train, days, items, checks: [] });
    expect(plan?.alternatives).toEqual([]);
    expect(plan?.noAlternativeLine).toBe(planBNoTransportLine('Sample Rail'));
    expect(plan?.delayIdeas.map((a) => a.itemId)).toEqual(['museum']);
  });

  it('says plainly there is no transport fallback and points at the carrier', () => {
    const booking = flightBooking();
    const plan = buildPlanB({ booking, days, items: [booking], checks: [] });
    expect(plan?.alternatives).toEqual([]);
    expect(plan?.noAlternativeLine).toBe(planBNoTransportLine('Sample Air'));
    expect(plan?.lines).toContain(planBNoTransportLine('Sample Air'));
    expect(planBNoTransportLine('Sample Air')).toContain('rebook with Sample Air');
    expect(planBNoTransportLine('')).toContain('rebook with the carrier');
  });

  it('a tour booking keeps the bench alternatives it always had', () => {
    const tour = makeItem({
      id: 'tour_1',
      kind: 'booking',
      title: 'Old town walking tour',
      startMin: 780,
      endMin: 900,
      booking: makeBooking({ subtype: 'tour', provider: 'Sample Tours', address: 'Rua A, Lisbon' }),
    });
    const items = [
      tour,
      makeItem({ id: 'garden', kind: 'bench', title: 'Botanical garden', startMin: 800, durationMin: 60 }),
    ];
    const plan = buildPlanB({ booking: tour, days, items, checks: [] });
    expect(plan?.alternatives.map((a) => a.itemId)).toEqual(['garden']);
    expect(plan?.delayIdeas).toEqual([]);
  });

  it('excludes a bench item that names a different place', () => {
    const booking = flightBooking();
    const elsewhere = makeItem({
      id: 'elsewhere',
      kind: 'bench',
      title: 'Coach to Madrid',
      startMin: 800,
      booking: makeBooking({ subtype: 'transport', toCity: 'Madrid' }),
    });
    const plan = buildPlanB({ booking, days, items: [booking, elsewhere], checks: [] });
    expect(plan?.alternatives).toEqual([]);
    expect(plan?.delayIdeas).toEqual([]);
    expect(plan?.noAlternativeLine).toBe(planBNoTransportLine('Sample Air'));
  });

  it('says honestly that there is no fallback when the bench is empty', () => {
    const stay = makeItem({
      id: 'stay_x',
      kind: 'booking',
      title: 'Hotel Nowhere',
      booking: makeBooking({ subtype: 'hotel', provider: 'Sample Stays' }),
    });
    const plan = buildPlanB({ booking: stay, days, items: [stay], checks: [] });
    expect(plan?.alternatives).toEqual([]);
    expect(plan?.lines).toContain(PLAN_B_NO_ALTERNATIVE_LINE);
  });

  it('ignores dropped bench items as alternatives', () => {
    const booking = flightBooking();
    const dropped = makeItem({ id: 'gone', kind: 'bench', title: 'Gone', startMin: 800, status: 'dropped' });
    const plan = buildPlanB({ booking, days, items: [booking, dropped], checks: [] });
    expect(plan?.alternatives).toEqual([]);
  });

  it('renders the booking cutoffs from BookingDetails, earliest first, plainly', () => {
    const booking = flightBooking();
    const plan = buildPlanB({ booking, days, items: [booking], checks: [] });
    expect(plan?.cutoffs).toEqual([
      { label: 'Free cancellation until', when: dateLabel('2027-03-10') },
      { label: 'Check in closes', when: 'Mar 13, 2027, 12:00 PM UTC' },
    ]);
    expect(plan?.lines).toContain('Free cancellation until: ' + dateLabel('2027-03-10') + '.');
    expect(plan?.lines).toContain('Check in closes: Mar 13, 2027, 12:00 PM UTC.');
  });

  it('names the checks tied to the booking by item and by generator source', () => {
    const booking = flightBooking();
    const checks = [
      check({ id: 'c1', itemId: 'flight_1', title: 'Check in online', deadline: '2027-03-12' }),
      check({ id: 'c2', sourceRef: 'flight_1', title: 'Print the boarding pass', deadline: '2027-03-13', done: true }),
      check({ id: 'c3', itemId: 'other_item', title: 'Unrelated', deadline: '2027-03-11' }),
    ];
    const plan = buildPlanB({ booking, days, items: [booking], checks });
    expect(plan?.checks.map((c) => c.checkId)).toEqual(['c1', 'c2']);
    expect(plan?.lines).toContain('To do: Check in online, by ' + dateLabel('2027-03-12') + '.');
    expect(plan?.lines).toContain(
      'To do: Print the boarding pass, by ' + dateLabel('2027-03-13') + ' (done).',
    );
  });

  it('names the provider and reference as the operator line', () => {
    const plan = buildPlanB({ booking: flightBooking(), days, items: [], checks: [] });
    expect(plan?.providerLine).toBe('Booked with Sample Air, reference SAMPLE-LIS-001.');
  });

  it('a stay also looks at the following day for alternatives', () => {
    const stay = makeItem({
      id: 'stay_1',
      kind: 'booking',
      title: 'Hotel Alfama',
      startMin: 900,
      booking: makeBooking({ subtype: 'hotel', provider: 'Sample Stays', address: 'Rua A, Lisbon' }),
    });
    const nextDayBench = makeItem({
      id: 'hostel',
      kind: 'bench',
      dayId: 'day_2',
      title: 'Hostel bunk nearby',
      startMin: 960,
    });
    const plan = buildPlanB({ booking: stay, days, items: [stay, nextDayBench], checks: [] });
    expect(plan?.intro).toBe('If this stay falls through:');
    expect(plan?.alternatives.map((a) => a.itemId)).toEqual(['hostel']);
    expect(plan?.alternatives[0].when).toContain(dateLabel('2027-03-14'));
  });

  it('a stay pool spans every night of the stay, read off the check out date', () => {
    const fourDays: Day[] = [
      ...days,
      { id: 'day_3', tripId: 'trip_1', date: '2027-03-15', title: 'Lisbon', note: '' },
      { id: 'day_4', tripId: 'trip_1', date: '2027-03-16', title: 'Lisbon', note: '' },
    ];
    const stay = makeItem({
      id: 'stay_long',
      kind: 'booking',
      title: 'Hotel Alfama',
      startMin: 900,
      booking: makeBooking({
        subtype: 'hotel',
        provider: 'Sample Stays',
        address: 'Rua A, Lisbon',
        checkOutDate: '2027-03-16',
        nights: 3,
      }),
    });
    const items = [
      stay,
      makeItem({
        id: 'last-night',
        kind: 'bench',
        dayId: 'day_3',
        title: 'Hostel for the last night',
        startMin: 960,
      }),
      makeItem({
        id: 'checkout-day',
        kind: 'bench',
        dayId: 'day_4',
        title: 'Hostel on check out day',
        startMin: 960,
      }),
    ];
    const plan = buildPlanB({ booking: stay, days: fourDays, items, checks: [] });
    // The third night is inside the pool; check out day is not a
    // night of the stay and stays out.
    expect(plan?.alternatives.map((a) => a.itemId)).toEqual(['last-night']);
  });

  it('a stay pool spans its nights when only the night count is carried', () => {
    const threeDays: Day[] = [
      ...days,
      { id: 'day_3', tripId: 'trip_1', date: '2027-03-15', title: 'Lisbon', note: '' },
    ];
    const stay = makeItem({
      id: 'stay_nights',
      kind: 'booking',
      title: 'Hotel Alfama',
      startMin: 900,
      booking: makeBooking({
        subtype: 'hotel',
        provider: 'Sample Stays',
        address: 'Rua A, Lisbon',
        nights: 3,
      }),
    });
    const thirdNight = makeItem({
      id: 'third-night',
      kind: 'bench',
      dayId: 'day_3',
      title: 'Hostel for the third night',
      startMin: 960,
    });
    const plan = buildPlanB({ booking: stay, days: threeDays, items: [stay, thirdNight], checks: [] });
    expect(plan?.alternatives.map((a) => a.itemId)).toEqual(['third-night']);
  });

  it('a transport fallback can leave in any part of day, and the next day, but no later', () => {
    const threeDays: Day[] = [
      ...days,
      { id: 'day_3', tripId: 'trip_1', date: '2027-03-15', title: 'Lisbon', note: '' },
    ];
    const booking = flightBooking(); // day_1, afternoon departure
    const items = [
      booking,
      makeItem({
        id: 'early-coach',
        kind: 'bench',
        title: 'Early coach to Porto',
        startMin: 400,
        endMin: 540,
        booking: makeBooking({ subtype: 'transport', toCity: 'Porto' }),
      }),
      makeItem({
        id: 'next-train',
        kind: 'booking',
        dayId: 'day_2',
        title: 'Next morning train to Porto',
        startMin: 430,
        endMin: 600,
        booking: makeBooking({ subtype: 'transport', provider: 'Sample Rail', toCity: 'Porto' }),
      }),
      makeItem({
        id: 'day3-bus',
        kind: 'booking',
        dayId: 'day_3',
        title: 'Bus two days later',
        startMin: 500,
        endMin: 640,
        booking: makeBooking({ subtype: 'transport', toCity: 'Porto' }),
      }),
    ];
    const plan = buildPlanB({ booking, days: threeDays, items, checks: [] });
    // The morning coach was silently dropped by the bench pool's
    // daypart filter before this pool existed; the next morning
    // train was outside the booking's own day. Both are fallbacks.
    // Two days later is beyond the pool and stays out.
    expect(plan?.alternatives.map((a) => a.itemId)).toEqual(['early-coach', 'next-train']);
    expect(plan?.alternatives[1].when).toContain(dateLabel('2027-03-14'));
  });
});

describe('expansion Plan B block', () => {
  it('renders the block with its lines for a booking', () => {
    installFakeDom();
    const booking = flightBooking();
    const plan = buildPlanB({ booking, days, items: [booking], checks: [] });
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, { item: booking, planB: plan });
    const blocks = findAll(container, 'div').filter((d) => d.className === 'expansion__plan-b');
    expect(blocks).toHaveLength(1);
    expect(blocks[0].textContent).toContain('If it goes wrong');
    expect(blocks[0].textContent).toContain('If this flight is missed or cancelled:');
    expect(blocks[0].textContent).toContain(planBNoTransportLine('Sample Air'));
    expect(blocks[0].textContent).toContain('Check in closes: Mar 13, 2027, 12:00 PM UTC.');
    handle.destroy();
  });

  it('renders the delay ideas under their own heading for a flight', () => {
    installFakeDom();
    const booking = flightBooking();
    const items = [
      booking,
      makeItem({ id: 'castle', kind: 'bench', title: 'Castle visit', startMin: 800, endMin: 920 }),
    ];
    const plan = buildPlanB({ booking, days, items, checks: [] });
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, { item: booking, planB: plan });
    const blocks = findAll(container, 'div').filter((d) => d.className === 'expansion__plan-b');
    expect(blocks).toHaveLength(1);
    expect(blocks[0].textContent).toContain('Things to do while delayed');
    expect(blocks[0].textContent).toContain('Castle visit');
    // The castle is not dressed up as the fallback: no Instead line.
    expect(blocks[0].textContent).not.toContain('Instead: Castle visit');
    handle.destroy();
  });

  it('renders no block when no Plan B is supplied', () => {
    installFakeDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, { item: flightBooking() });
    const blocks = findAll(container, 'div').filter((d) => d.className === 'expansion__plan-b');
    expect(blocks).toHaveLength(0);
    handle.destroy();
  });
});

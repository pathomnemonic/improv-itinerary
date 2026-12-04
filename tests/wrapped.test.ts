// tests/wrapped.test.ts
import { describe, it, expect } from 'vitest';
import { buildWrapped, wrappedLines } from '../src/core/wrapped';
import { buildSampleLisbonPorto } from '../src/data/fixture-samples';
import { dateLabel, dateLabelWithYear } from '../src/core/time';
import type { WrappedStats } from '../src/core/wrapped';
import type {
  BookingDetails,
  BookingSubtype,
  Check,
  Day,
  Item,
  ItemEvent,
  ItemEventType,
  Trip,
} from '../src/core/types';

const TRIP_ID = 'trip_1';
const NOW = '2025-04-01T00:00:00Z';

function makeTrip(destinations: string[]): Trip {
  return {
    id: TRIP_ID,
    title: 'Spring trip',
    startDate: '2025-04-01',
    endDate: '2025-04-03',
    destinations,
    createdBy: 'user_1',
    createdAtISO: NOW,
  };
}

function makeDay(id: string, date: string): Day {
  return { id, tripId: TRIP_ID, date, title: id, note: '' };
}

function makeBooking(subtype: BookingSubtype): BookingDetails {
  return { subtype, provider: 'P', reference: 'R', address: 'A', cutoffs: [] };
}

function makeItem(
  overrides: Partial<Item> & Pick<Item, 'id' | 'dayId' | 'kind'>,
): Item {
  return {
    tripId: TRIP_ID,
    title: overrides.id,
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
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'shared',
    createdAtISO: NOW,
    ...overrides,
  };
}

function makeEvent(id: string, itemId: string, type: ItemEventType): ItemEvent {
  return { id, tripId: TRIP_ID, itemId, type, atISO: NOW, detail: '' };
}

function makeCheck(id: string, done: boolean): Check {
  return {
    id,
    tripId: TRIP_ID,
    dayId: null,
    itemId: null,
    title: id,
    deadline: '2025-03-30',
    done,
    createdBy: 'user_1',
    createdAtISO: NOW,
  };
}

function numbersInStats(stats: WrappedStats): Set<number> {
  const values: number[] = [
    stats.totalDays,
    stats.countriesCount,
    stats.dishesPicked,
    stats.dishesTried,
    stats.photosTaken,
    stats.itemsDone,
    stats.itemsPlanned,
    ...(stats.completionRatio === null ? [] : [stats.completionRatio]),
    stats.swaps,
    stats.benchPromotions,
    stats.benchIdeasUnused,
    stats.checksCompleted,
    stats.checksTotal,
    stats.longestDayMinutes,
    // The longest day line writes the duration the human way (hours and
    // minutes, as the Wrapped tile does), so its two components are
    // legitimate numbers derived from longestDayMinutes.
    ...(stats.longestDayMinutes > 0
      ? [Math.floor(stats.longestDayMinutes / 60), stats.longestDayMinutes % 60]
      : []),
    ...Object.values(stats.bookingsBySubtype),
  ];
  return new Set(values);
}

function numbersInLines(lines: string[]): number[] {
  const found: number[] = [];
  for (const line of lines) {
    const matches = line.match(/\d+(\.\d+)?/g) ?? [];
    for (const m of matches) found.push(Number(m));
  }
  return found;
}

function smallTripInput() {
  const trip = makeTrip(['Japan', 'japan ', ' South Korea', '']);
  const days = [
    makeDay('d3', '2025-04-03'),
    makeDay('d1', '2025-04-01'),
    makeDay('d2', '2025-04-02'),
  ];
  const items: Item[] = [
    // Day 1: span 540 to 1020 = 480 minutes, 2 done.
    makeItem({ id: 'a1', dayId: 'd1', kind: 'anchor', startMin: 540, endMin: 660, status: 'done' }),
    makeItem({ id: 'a2', dayId: 'd1', kind: 'anchor', startMin: 720, endMin: 1020, status: 'done' }),
    makeItem({ id: 'b1', dayId: 'd1', kind: 'bench', durationMin: 90, startMin: 300, endMin: 1400 }),
    // Day 2: span 480 to 900 = 420 minutes, 1 done. The dropped anchor is ignored.
    makeItem({
      id: 'k1', dayId: 'd2', kind: 'booking', startMin: 480, endMin: 600, status: 'done',
      booking: makeBooking('flight'),
    }),
    makeItem({ id: 'k2', dayId: 'd2', kind: 'booking', startMin: 900, booking: makeBooking('hotel') }),
    makeItem({ id: 'x1', dayId: 'd2', kind: 'anchor', startMin: 0, endMin: 1500, status: 'dropped' }),
    makeItem({
      id: 'k3', dayId: 'd2', kind: 'booking', status: 'dropped', booking: makeBooking('tour'),
    }),
    // Day 3: branch options, span 1080 to 1530 = 450 minutes.
    makeItem({
      id: 'br1', dayId: 'd3', kind: 'anchor', startMin: 1200, endMin: 1530,
      branchId: 'br_1', branchOptionId: 'opt_a',
    }),
    makeItem({
      id: 'br2', dayId: 'd3', kind: 'anchor', startMin: 1080, endMin: 1140,
      branchId: 'br_1', branchOptionId: 'opt_b',
    }),
    // Another trip: must be ignored.
    makeItem({ id: 'other', tripId: 'trip_2', dayId: 'd1', kind: 'anchor', startMin: 0, endMin: 1439, status: 'done' }),
  ];
  const events: ItemEvent[] = [
    makeEvent('e1', 'a1', 'created'),
    makeEvent('e2', 'a2', 'promoted'),
    makeEvent('e3', 'br1', 'moved'),
    makeEvent('e4', 'br2', 'moved'),
    makeEvent('e5', 'a1', 'moved'),
    makeEvent('e6', 'a1', 'demoted'),
    makeEvent('e7', 'a1', 'done'),
  ];
  const checks: Check[] = [makeCheck('c1', true), makeCheck('c2', true), makeCheck('c3', false)];
  return { trip, days, items, events, checks };
}

describe('buildWrapped', () => {
  it('computes a small trip end to end', () => {
    const stats = buildWrapped(smallTripInput());
    expect(stats.totalDays).toBe(3);
    // Countries come from the trip's items and stays through the
    // catalog, never from destination strings: this trip's items name
    // no catalog place (addresses are 'A', flights name no cities), so
    // the count is 0 even though the trip lists two destinations.
    expect(stats.countriesCount).toBe(0);
    expect(stats.countries).toEqual([]);
    expect(stats.dishesPicked).toBe(0);
    expect(stats.dishesTried).toBe(0);
    expect(stats.photosTaken).toBe(0);
    expect(stats.itemsDone).toBe(3);
    // Panel 24: the bench idea on day 1 is not part of the plan, so the
    // denominator is 6, not 7, and the unused idea is reported apart.
    expect(stats.itemsPlanned).toBe(6);
    expect(stats.completionRatio).toBeCloseTo(3 / 6);
    expect(stats.benchIdeasUnused).toBe(1);
    expect(stats.longestDayHasFlight).toBe(false);
    expect(stats.swaps).toBe(2);
    expect(stats.benchPromotions).toBe(1);
    expect(stats.bookingsBySubtype).toEqual({ flight: 1, hotel: 1, tour: 0, transport: 0, other: 0 });
    expect(stats.checksCompleted).toBe(2);
    expect(stats.checksTotal).toBe(3);
    expect(stats.busiestDay).toBe('d1');
    expect(stats.longestDayMinutes).toBe(480);
  });

  it('handles an empty trip with no days', () => {
    const stats = buildWrapped({ trip: makeTrip([]), days: [], items: [], events: [], checks: [] });
    expect(stats.totalDays).toBe(0);
    expect(stats.countriesCount).toBe(0);
    expect(stats.itemsDone).toBe(0);
    expect(stats.itemsPlanned).toBe(0);
    expect(stats.completionRatio).toBeNull();
    expect(stats.swaps).toBe(0);
    expect(stats.benchPromotions).toBe(0);
    expect(stats.bookingsBySubtype).toEqual({ flight: 0, hotel: 0, tour: 0, transport: 0, other: 0 });
    expect(stats.checksCompleted).toBe(0);
    expect(stats.checksTotal).toBe(0);
    expect(stats.busiestDay).toBeNull();
    expect(stats.longestDayMinutes).toBe(0);

    const lines = wrappedLines(stats);
    expect(lines.length).toBeGreaterThanOrEqual(1);
    expect(lines.length).toBeLessThanOrEqual(5);
    expect(numbersInLines(lines)).toEqual([]);
  });

  it('guards against zero division', () => {
    const stats = buildWrapped({
      trip: makeTrip(['Peru']),
      days: [makeDay('d1', '2025-04-01')],
      items: [
        makeItem({ id: 'x1', dayId: 'd1', kind: 'anchor', startMin: 600, endMin: 700, status: 'dropped' }),
        makeItem({ id: 'b1', dayId: 'd1', kind: 'bench', status: 'dropped' }),
      ],
      events: [],
      checks: [],
    });
    expect(stats.itemsPlanned).toBe(0);
    // Panel 24: no plan means no ratio, not a zero the traveler failed.
    expect(stats.completionRatio).toBeNull();
    expect(stats.checksTotal).toBe(0);
    expect(stats.busiestDay).toBeNull();
    expect(stats.longestDayMinutes).toBe(0);

    const lines = wrappedLines(stats);
    expect(lines.join(' ')).not.toMatch(/of 0/);
  });
});

describe('wrappedLines', () => {
  it('flags a flight day as the longest day honestly (panel 24)', () => {
    const stats = buildWrapped({
      trip: makeTrip(['Japan']),
      days: [makeDay('d1', '2025-04-01'), makeDay('d2', '2025-04-02')],
      items: [
        makeItem({
          id: 'f1', dayId: 'd1', kind: 'booking', startMin: 300, endMin: 1300,
          booking: makeBooking('flight'),
        }),
        makeItem({ id: 'a1', dayId: 'd2', kind: 'anchor', startMin: 600, endMin: 900 }),
      ],
      events: [],
      checks: [],
    });
    expect(stats.longestDayMinutes).toBe(1000);
    expect(stats.longestDayHasFlight).toBe(true);
    const lines = wrappedLines(stats);
    expect(lines.some((l) => l.includes('Longest planned day: 16 hours 40 minutes'))).toBe(true);
    expect(lines.some((l) => l.includes('travel day'))).toBe(true);
  });

  it('writes the longest day as hours and minutes, never a raw minute count', () => {
    const stats = buildWrapped({
      trip: makeTrip(['Portugal']),
      days: [makeDay('d1', '2025-04-01')],
      items: [makeItem({ id: 'a1', dayId: 'd1', kind: 'anchor', startMin: 540, endMin: 1310 })],
      events: [],
      checks: [],
    });
    expect(stats.longestDayMinutes).toBe(770);
    const lines = wrappedLines(stats);
    expect(lines.some((l) => l.includes('Longest planned day: 12 hours 50 minutes on the clock.'))).toBe(true);
    expect(lines.join(' ')).not.toContain('770');
    expect(lines.join(' ')).not.toContain('770 minutes');
  });

  it('keeps sub hour and exact hour longest days in the same human form', () => {
    const short = buildWrapped({
      trip: makeTrip(['Portugal']),
      days: [makeDay('d1', '2025-04-01')],
      items: [makeItem({ id: 'a1', dayId: 'd1', kind: 'anchor', startMin: 600, endMin: 645 })],
      events: [],
      checks: [],
    });
    expect(wrappedLines(short).some((l) => l.includes('Longest planned day: 45 minutes'))).toBe(true);
    const exact = buildWrapped({
      trip: makeTrip(['Portugal']),
      days: [makeDay('d1', '2025-04-01')],
      items: [makeItem({ id: 'a1', dayId: 'd1', kind: 'anchor', startMin: 540, endMin: 1020 })],
      events: [],
      checks: [],
    });
    expect(wrappedLines(exact).some((l) => l.includes('Longest planned day: 8 hours on the clock.'))).toBe(true);
  });

  it('does not count events whose item no longer exists (panel 24)', () => {
    const stats = buildWrapped({
      trip: makeTrip(['Japan']),
      days: [makeDay('d1', '2025-04-01')],
      items: [makeItem({ id: 'a1', dayId: 'd1', kind: 'anchor' })],
      events: [
        makeEvent('e1', 'ghost', 'promoted'),
        makeEvent('e2', 'ghost', 'moved'),
        makeEvent('e2', 'ghost', 'moved'),
      ],
      checks: [],
    });
    expect(stats.benchPromotions).toBe(0);
    expect(stats.swaps).toBe(0);
  });
});

describe('buildWrapped: dishes, photos, and countries from the trip itself', () => {
  // A fictional two country trip. Its destinations are deliberately
  // useless ('Atlantis' is invented, 'Lisbon' is a city): every count
  // below must come from the items, stays, dish picks, and photos.
  function fixtureInput() {
    const trip = makeTrip(['Atlantis', 'Lisbon']);
    const days = [makeDay('d1', '2025-04-01'), makeDay('d2', '2025-04-02')];
    const hotel: BookingDetails = {
      subtype: 'hotel',
      provider: 'Fictional Stays',
      reference: 'FIC-1',
      address: '12 Rua Ficticia, Lisbon',
      cutoffs: [],
    };
    const flight: BookingDetails = {
      subtype: 'flight',
      provider: 'Fictional Air',
      reference: 'FIC-2',
      address: '',
      cutoffs: [],
      fromCity: 'Lisbon',
      toCity: 'Kyoto',
    };
    const items: Item[] = [
      makeItem({ id: 'stay', dayId: 'd1', kind: 'booking', booking: hotel, status: 'done' }),
      makeItem({ id: 'fly', dayId: 'd2', kind: 'booking', booking: flight, status: 'done' }),
      // A builder meal item: title is the dish's venue archetype, the
      // notes name the dish the builder way. Done, so tried.
      makeItem({
        id: 'meal1',
        dayId: 'd1',
        kind: 'anchor',
        title: 'A century old custard tart bakery in Belém',
        notes:
          'Dish: Custard tarts (Pastéis de nata). Order: Two warm tarts. Local test: Eaten warm.',
        status: 'done',
      }),
      // Traveler written items whose whole title is the dish name.
      makeItem({ id: 'meal2', dayId: 'd1', kind: 'anchor', title: 'Pad Thai', status: 'done' }),
      makeItem({ id: 'meal3', dayId: 'd2', kind: 'anchor', title: 'Ramen', status: 'planned' }),
      makeItem({ id: 'meal4', dayId: 'd2', kind: 'anchor', title: 'Sushi', status: 'done' }),
      makeItem({ id: 'plain', dayId: 'd2', kind: 'anchor', title: 'Hill viewpoint', status: 'done' }),
    ];
    const photos = [
      { id: 'p1', tripId: TRIP_ID },
      { id: 'p2', tripId: TRIP_ID },
      { id: 'p2', tripId: TRIP_ID },
      { id: 'p3', tripId: 'trip_2' },
    ];
    const dishPicks = [
      {
        country: 'Thailand',
        city: 'Bangkok',
        dish: 'Green papaya salad',
        dishLocalName: 'Som tam',
        venueArchetype: 'An Isan restaurant near Chatuchak market',
        orderThis: 'Som tam Thai',
        priceBand: 'low' as const,
        localTest: 'Pounded in a big mortar',
      },
      {
        country: 'Japan',
        city: 'Tokyo',
        dish: 'Sushi',
        dishLocalName: 'sushi',
        venueArchetype: 'Standing sushi bar',
        orderThis: 'Nigiri set',
        priceBand: 'mid' as const,
        localTest: 'Rice near body temperature',
      },
    ];
    return { trip, days, items, events: [], checks: [], photos, dishPicks };
  }

  it('counts countries from items and stays through the catalog, not destinations', () => {
    const stats = buildWrapped(fixtureInput());
    expect(stats.countries).toEqual(['Japan', 'Portugal']);
    expect(stats.countriesCount).toBe(2);
    // The same items under different destination strings: same answer.
    const renamed = buildWrapped({
      ...fixtureInput(),
      trip: makeTrip(['Somewhere', 'Elsewhere']),
    });
    expect(renamed.countries).toEqual(['Japan', 'Portugal']);
  });

  it('counts dishes tried of the ones picked', () => {
    const stats = buildWrapped(fixtureInput());
    // Picked: custard tarts (builder item), pad thai, ramen, sushi
    // (items), plus green papaya salad and sushi from the pick list.
    expect(stats.dishesPicked).toBe(5);
    // Tried: custard tarts, pad thai, and sushi were done; ramen was
    // only planned and the papaya salad never became an item.
    expect(stats.dishesTried).toBe(3);
    expect(wrappedLines(stats)).toContain('3 of 5 dishes tried of the ones picked, 2 photos taken.');
  });

  it('counts photos from the trip photo collection, distinct and trip scoped', () => {
    const stats = buildWrapped(fixtureInput());
    expect(stats.photosTaken).toBe(2);
  });

  it('reports zeros when the trip has no catalog places, no dishes, and no photos', () => {
    const stats = buildWrapped({
      trip: makeTrip(['Japan', 'France']),
      days: [makeDay('d1', '2025-04-01')],
      items: [
        makeItem({
          id: 'mystery',
          dayId: 'd1',
          kind: 'booking',
          status: 'done',
          booking: {
            subtype: 'hotel',
            provider: 'Fictional Stays',
            reference: 'FIC-9',
            address: '1 Nowhere Lane, Atlantis City',
            cutoffs: [],
          },
        }),
      ],
      events: [],
      checks: [],
    });
    expect(stats.countries).toEqual([]);
    expect(stats.countriesCount).toBe(0);
    expect(stats.dishesPicked).toBe(0);
    expect(stats.dishesTried).toBe(0);
    expect(stats.photosTaken).toBe(0);
  });

  it('does not count a dish merely mentioned inside a longer title', () => {
    const stats = buildWrapped({
      trip: makeTrip(['Lisbon']),
      days: [makeDay('d1', '2025-04-01')],
      items: [
        makeItem({
          id: 'museum',
          dayId: 'd1',
          kind: 'anchor',
          title: 'Read about pizza history at the museum',
          status: 'done',
        }),
        // The venue archetype alone, with no Dish: notes line, is not
        // a dish reference either.
        makeItem({
          id: 'passby',
          dayId: 'd1',
          kind: 'anchor',
          title: 'Standing sushi bar',
          status: 'done',
        }),
      ],
      events: [],
      checks: [],
    });
    expect(stats.dishesPicked).toBe(0);
    expect(stats.dishesTried).toBe(0);
  });

  it('counts only photos positively scoped to this trip', () => {
    const stats = buildWrapped({
      ...fixtureInput(),
      photos: [
        { id: 'scoped', tripId: TRIP_ID },
        { id: 'unscoped' },
        { id: 'nullscoped', tripId: null },
        { id: 'other', tripId: 'trip_2' },
      ],
    });
    expect(stats.photosTaken).toBe(1);
  });

  it('counts a picked dish as not tried until a done item references it', () => {
    const input = fixtureInput();
    const stats = buildWrapped({
      ...input,
      items: input.items.map((i) => (i.id === 'meal2' ? { ...i, status: 'planned' as const } : i)),
    });
    expect(stats.dishesPicked).toBe(5);
    expect(stats.dishesTried).toBe(2);
  });
});

describe('dateLabelWithYear', () => {
  it('adds the year the plain label omits', () => {
    expect(dateLabel('2025-04-01')).toBe('Tue, Apr 1');
    expect(dateLabelWithYear('2025-04-01')).toBe('Tue, Apr 1, 2025');
    expect(dateLabelWithYear('2027-05-14')).toBe('Fri, May 14, 2027');
  });
});

describe('wrapped preview state', () => {
  it('flags a trip whose end date is still ahead of now as a preview', () => {
    const stats = buildWrapped({ ...smallTripInput(), nowISO: '2025-04-02' });
    expect(stats.preview).toBe(true);
  });

  it('is not a preview on or after the end date, or with no now supplied', () => {
    expect(buildWrapped({ ...smallTripInput(), nowISO: '2025-04-03' }).preview).toBe(false);
    expect(buildWrapped({ ...smallTripInput(), nowISO: '2025-04-10' }).preview).toBe(false);
    expect(buildWrapped(smallTripInput()).preview).toBe(false);
  });

  it('accepts a full datetime as now and compares by its date', () => {
    expect(buildWrapped({ ...smallTripInput(), nowISO: '2025-04-02T23:59:00Z' }).preview).toBe(true);
  });

  it('frames preview lines as so far, with no celebration', () => {
    const stats = buildWrapped({ ...smallTripInput(), nowISO: '2025-04-01' });
    const lines = wrappedLines(stats);
    expect(lines[0]).toBe('3 days of adventure so far.');
    expect(lines.join(' ')).not.toContain('What a ride!');
  });

  it('keeps the celebration once the trip has ended', () => {
    const stats = buildWrapped({ ...smallTripInput(), nowISO: '2025-04-04' });
    expect(wrappedLines(stats)[0]).toBe('3 days of adventure. What a ride!');
  });
});

describe('wrappedLines story wording', () => {
  it('narrates completion in planned stops language, never the hero shape', () => {
    const stats = buildWrapped(smallTripInput());
    const lines = wrappedLines(stats);
    // 3 done of 6 planned in the small trip.
    expect(lines).toContain('Of the 6 planned stops, 3 made it into the trip.');
    expect(lines.join(' ')).not.toContain('things on the plan');
    expect(lines.join(' ')).not.toContain('of 6 on the plan');
  });

  it('says every planned stop happened when the plan completed in full', () => {
    const stats = buildWrapped({
      trip: makeTrip(['Japan']),
      days: [makeDay('d1', '2025-04-01')],
      items: [makeItem({ id: 'a1', dayId: 'd1', kind: 'anchor', status: 'done' })],
      events: [],
      checks: [],
    });
    expect(wrappedLines(stats)).toContain('Every planned stop happened, just as written.');
  });

  it('standardizes on Checks done', () => {
    const stats = buildWrapped(smallTripInput());
    const lines = wrappedLines(stats);
    expect(lines).toContain('2 of 3 checks done.');
    expect(lines.join(' ')).not.toContain('ticked off');
  });
});

describe('wrappedLines', () => {
  it('uses only numbers present in the stats', () => {
    const stats = buildWrapped(smallTripInput());
    const lines = wrappedLines(stats);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.length).toBeLessThanOrEqual(5);
    const allowed = numbersInStats(stats);
    const used = numbersInLines(lines);
    expect(used.length).toBeGreaterThan(0);
    for (const n of used) {
      expect(allowed.has(n)).toBe(true);
    }
    for (const line of lines) {
      expect(line.length).toBeLessThanOrEqual(80);
    }
  });

  it('is pure and returns the same lines for the same stats', () => {
    const stats = buildWrapped(smallTripInput());
    const snapshot = JSON.stringify(stats);
    expect(wrappedLines(stats)).toEqual(wrappedLines(stats));
    expect(JSON.stringify(stats)).toBe(snapshot);
  });
});

describe('buildWrapped: departures are not countries visited', () => {
  it('does not count a flight departure city or a departure station address', () => {
    // Phase 1 capture defect: "4 days · 2 countries" for a Lisbon
    // and Porto trip, because the inbound flight's departure city
    // (London) was counted as a country visited.
    const flight: BookingDetails = {
      subtype: 'flight',
      provider: 'Fictional Air',
      reference: 'FIC-7',
      address: 'Heathrow, London',
      cutoffs: [],
      fromCity: 'London',
      toCity: 'Lisbon',
    };
    const train: BookingDetails = {
      subtype: 'transport',
      provider: 'Fictional Rail',
      reference: 'FIC-8',
      address: 'Kings Cross station, London',
      cutoffs: [],
      fromCity: 'London',
      toCity: 'Lisbon',
    };
    const stats = buildWrapped({
      trip: makeTrip(['Lisbon']),
      days: [makeDay('d1', '2025-04-01')],
      items: [
        makeItem({ id: 'fly', dayId: 'd1', kind: 'booking', booking: flight, status: 'done' }),
        makeItem({ id: 'rail', dayId: 'd1', kind: 'booking', booking: train, status: 'done' }),
      ],
      events: [],
      checks: [],
    });
    expect(stats.countries).toEqual(['Portugal']);
    expect(stats.countriesCount).toBe(1);
  });

  it('counts the sample Lisbon and Porto trip as one country', () => {
    const sample = buildSampleLisbonPorto();
    const stats = buildWrapped({
      trip: sample.trip,
      days: sample.days,
      items: sample.items,
      events: [],
      checks: sample.checks,
    });
    expect(stats.totalDays).toBe(4);
    expect(stats.countries).toEqual(['Portugal']);
    expect(stats.countriesCount).toBe(1);
  });
});

describe('buildWrapped: title scan discipline (pass 3, slice 08)', () => {
  it('does not title scan flight or transport bookings: a departure side name in the title counts nothing', () => {
    // "Borough Market" is a London catalog place. A transport booking
    // titled with it names the departure side of the leg, and
    // departures never count; the arrival (Lisbon) counts via toCity.
    const rail: BookingDetails = {
      subtype: 'transport',
      provider: 'Fictional Rail',
      reference: 'FIC-9',
      address: '',
      cutoffs: [],
      fromCity: 'London',
      toCity: 'Lisbon',
    };
    const stats = buildWrapped({
      trip: makeTrip(['Lisbon']),
      days: [makeDay('d1', '2025-04-01')],
      items: [
        makeItem({
          id: 'rail',
          dayId: 'd1',
          kind: 'booking',
          title: 'Borough Market Express',
          booking: rail,
          status: 'done',
        }),
      ],
      events: [],
      checks: [],
    });
    expect(stats.countries).toEqual(['Portugal']);
  });

  it('still title scans a sight: the same catalog name on an anchor counts its country', () => {
    const stats = buildWrapped({
      trip: makeTrip(['London']),
      days: [makeDay('d1', '2025-04-01')],
      items: [
        makeItem({ id: 'sight', dayId: 'd1', kind: 'anchor', title: 'Borough Market', status: 'done' }),
      ],
      events: [],
      checks: [],
    });
    expect(stats.countries).toEqual(['United Kingdom']);
  });

  it('requires word boundaries: a place name inside another word counts nothing', () => {
    // "Hyde Park" is a London catalog place; "Hyde Parking" merely
    // contains it as a substring.
    const stats = buildWrapped({
      trip: makeTrip(['Lisbon']),
      days: [makeDay('d1', '2025-04-01')],
      items: [
        makeItem({ id: 'garage', dayId: 'd1', kind: 'anchor', title: 'Hyde Parking Garage', status: 'done' }),
      ],
      events: [],
      checks: [],
    });
    expect(stats.countries).toEqual([]);
    expect(stats.countriesCount).toBe(0);
  });

  it('still counts a place named on word boundaries in a longer title', () => {
    const stats = buildWrapped({
      trip: makeTrip(['London']),
      days: [makeDay('d1', '2025-04-01')],
      items: [
        makeItem({ id: 'park', dayId: 'd1', kind: 'anchor', title: 'Morning in Hyde Park', status: 'done' }),
      ],
      events: [],
      checks: [],
    });
    expect(stats.countries).toEqual(['United Kingdom']);
  });
});

describe('buildWrapped: busiest day counts the plan, not the bench (pass 3, slice 08)', () => {
  it('ignores done bench items when picking the busiest day', () => {
    const stats = buildWrapped({
      trip: makeTrip(['Lisbon']),
      days: [makeDay('d1', '2025-04-01'), makeDay('d2', '2025-04-02')],
      items: [
        makeItem({ id: 'a1', dayId: 'd1', kind: 'anchor', status: 'done' }),
        makeItem({ id: 'a2', dayId: 'd1', kind: 'anchor', status: 'done' }),
        makeItem({ id: 'b1', dayId: 'd2', kind: 'bench', status: 'done' }),
        makeItem({ id: 'b2', dayId: 'd2', kind: 'bench', status: 'done' }),
        makeItem({ id: 'b3', dayId: 'd2', kind: 'bench', status: 'done' }),
      ],
      events: [],
      checks: [],
    });
    expect(stats.busiestDay).toBe('d1');
  });
});

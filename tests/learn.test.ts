import { beforeEach, describe, expect, it } from 'vitest';
import type { BookingDetails, Day, Item, Trip } from '../src/core/types';
import {
  bookingPhraseFor,
  buildLearnPlan,
  dishRecordForItem,
  splitLocalName,
  type Lesson,
} from '../src/core/learn';
import { COUNTRY_PHRASES, phrasesFor } from '../src/data/phrases';
import { DISH_RECORDS } from '../src/data/dishes';
import { mount } from '../src/ui/learn';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

let seq = 0;

function makeTrip(over: Partial<Trip> = {}): Trip {
  return {
    id: 'trip_1',
    title: 'Test trip',
    startDate: '2027-01-01',
    endDate: '2027-01-03',
    destinations: ['Thailand', 'Japan'],
    createdBy: 'user_1',
    createdAtISO: '2026-11-01T00:00:00.000Z',
    ...over,
  };
}

function makeDay(id: string, date: string, title: string): Day {
  return { id, tripId: 'trip_1', date, title, note: '' };
}

function makeItem(over: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'itm_' + seq,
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
    createdBy: 'user_1',
    visibility: 'shared',
    createdAtISO: '2026-11-01T00:00:00.000Z',
    ...over,
  };
}

function booking(subtype: BookingDetails['subtype'], over: Partial<BookingDetails> = {}): BookingDetails {
  return {
    subtype,
    provider: 'Test Provider',
    reference: 'TESTB1',
    address: '',
    cutoffs: [],
    ...over,
  };
}

function flight(dayId: string, fromCity: string, fromCode: string, toCity: string, toCode: string): Item {
  return makeItem({
    dayId,
    kind: 'booking',
    title: 'Flight to ' + toCity,
    booking: booking('flight', { fromCity, fromCode, toCity, toCode, carrier: 'TA', flightNumber: '100' }),
  });
}

/** Thailand day 1, Japan day 2: flights, a hotel, a taxi, a tour, two dishes. */
function twoCountryTrip(): { trip: Trip; days: Day[]; items: Item[] } {
  const trip = makeTrip();
  const days = [makeDay('day_1', '2027-01-01', 'Bangkok'), makeDay('day_2', '2027-01-02', 'Tokyo')];
  const items: Item[] = [
    flight('day_1', 'Phoenix', 'PHX', 'Bangkok', 'BKK'),
    makeItem({
      dayId: 'day_1',
      kind: 'booking',
      title: 'Llama House Hostel',
      booking: booking('hotel', { address: 'Bangkok, Thailand' }),
    }),
    makeItem({
      dayId: 'day_1',
      kind: 'booking',
      title: 'Taxi to the hotel',
      booking: booking('transport'),
    }),
    makeItem({
      dayId: 'day_1',
      title: 'Single-dish wok shop',
      notes:
        'Dish: Pad Thai (ผัดไทย phat thai). Order: Pad thai goong (prawn). Local test: Tamarind-forward.',
    }),
    flight('day_2', 'Bangkok', 'BKK', 'Tokyo', 'NRT'),
    makeItem({
      dayId: 'day_2',
      kind: 'booking',
      title: 'Market walking tour',
      booking: booking('tour'),
    }),
    makeItem({
      dayId: 'day_2',
      title: 'Ticket-machine ramen counter',
      notes: 'Dish: Ramen (ラーメン ramen). Order: Shoyu ramen. Local test: Local queue.',
    }),
  ];
  return { trip, days, items };
}

function allLessons(trip: Trip, days: Day[], items: Item[]): Lesson[] {
  return buildLearnPlan(trip, days, items).days.flatMap((d) => d.lessons);
}

describe('source discipline: no invented phrases', () => {
  it('every lesson phrase appears verbatim in the packs or the dish data', () => {
    const { trip, days, items } = twoCountryTrip();
    const lessons = allLessons(trip, days, items);
    expect(lessons.length).toBeGreaterThan(0);
    for (const lesson of lessons) {
      if (lesson.kind === 'dish') {
        const record = DISH_RECORDS.find(
          (d) => d.country === lesson.country && d.dish === lesson.meaning,
        );
        expect(record, 'dish record for ' + lesson.meaning).toBeDefined();
        const recombined = lesson.romanized
          ? lesson.phrase + ' ' + lesson.romanized
          : lesson.phrase;
        expect(record!.dishLocalName).toBe(recombined);
        expect(lesson.gloss).toBe(record!.orderThis);
      } else {
        const pack = phrasesFor(lesson.country);
        expect(pack, 'pack for ' + lesson.country).not.toBeNull();
        const hit = Object.values(pack!.categories)
          .flat()
          .find((p) => p.local === lesson.phrase && p.en === lesson.meaning);
        expect(hit, 'pack phrase for "' + lesson.meaning + '"').toBeDefined();
        expect(lesson.romanized).toBe(hit!.romanized);
      }
    }
  });

  it('splitLocalName only splits a Latin tail off a non Latin head', () => {
    expect(splitLocalName('寿司 sushi')).toEqual({ phrase: '寿司', romanized: 'sushi' });
    expect(splitLocalName('ต้มยำกุ้ง tom yam kung')).toEqual({
      phrase: 'ต้มยำกุ้ง',
      romanized: 'tom yam kung',
    });
    expect(splitLocalName('phở bò')).toEqual({ phrase: 'phở bò' });
    expect(splitLocalName('croissant au beurre')).toEqual({ phrase: 'croissant au beurre' });
    expect(splitLocalName('bacalhau')).toEqual({ phrase: 'bacalhau' });
  });
});

describe('per country coverage', () => {
  it('teaches the greetings and essentials of each country on its first day there', () => {
    const { trip, days, items } = twoCountryTrip();
    const plan = buildLearnPlan(trip, days, items);
    expect(plan.coveredCountries).toEqual(['Thailand', 'Japan']);
    expect(plan.omittedCountries).toEqual([]);

    const thai = phrasesFor('Thailand')!;
    const day1 = plan.days.find((d) => d.dayId === 'day_1')!;
    const greetings = day1.lessons.filter((l) => l.kind === 'greeting');
    expect(greetings.map((l) => l.meaning)).toEqual(thai.categories.greetings.map((p) => p.en));
    expect(greetings.map((l) => l.phrase)).toEqual(thai.categories.greetings.map((p) => p.local));
    expect(greetings[0].when).toBe('For your first day in Thailand');
    const essentials = day1.lessons.filter((l) => l.kind === 'essential').map((l) => l.meaning);
    expect(essentials).toContain('Thank you');
    expect(essentials).toContain('Help!');

    const day2 = plan.days.find((d) => d.dayId === 'day_2')!;
    expect(day2.lessons.some((l) => l.kind === 'greeting' && l.country === 'Japan')).toBe(true);
    // Greetings are taught once per country, not repeated on later days.
    const japanGreetingDays = plan.days.filter((d) =>
      d.lessons.some((l) => l.kind === 'greeting' && l.country === 'Japan'),
    );
    expect(japanGreetingDays).toHaveLength(1);
  });

  it('numbers the days as the traveler counts them', () => {
    const { trip, days, items } = twoCountryTrip();
    const plan = buildLearnPlan(trip, days, items);
    expect(plan.days.map((d) => d.dayNumber)).toEqual([1, 2]);
  });
});

describe('booking subtype mapping', () => {
  it('picks the context phrase for each subtype from the pack', () => {
    const thai = phrasesFor('Thailand')!;
    const directions = thai.categories.directions;
    const byEn = (en: string) =>
      Object.values(thai.categories).flat().find((p) => p.en === en)!;

    expect(bookingPhraseFor(thai, 'transport')).toBe(
      directions.find((p) => /stop here/i.test(p.en)),
    );
    expect(bookingPhraseFor(thai, 'flight')).toBe(directions.find((p) => /^where is/i.test(p.en)));
    expect(bookingPhraseFor(thai, 'hotel')).toBe(byEn('Hello'));
    expect(bookingPhraseFor(thai, 'tour')).toBe(byEn('How much?'));
    expect(bookingPhraseFor(thai, 'other')).toBe(byEn('Hello'));
  });

  it('ties booking lessons to the booking and its day in the plan', () => {
    const { trip, days, items } = twoCountryTrip();
    const lessons = allLessons(trip, days, items);
    const taxi = lessons.find((l) => l.kind === 'booking' && l.meaning === 'Stop here, please')!;
    expect(taxi).toBeDefined();
    expect(taxi.when).toBe('For your ride: Taxi to the hotel on Day 1');
    const flightLesson = lessons.find(
      (l) => l.kind === 'booking' && l.meaning === 'Where is ...?' && l.dayId === 'day_1',
    )!;
    expect(flightLesson.when).toBe('For your flight to Bangkok on Day 1');
    // The hotel's Hello is the greeting already taught that morning, so
    // it is not taught twice.
    const hotelItem = items.find((i) => i.title === 'Llama House Hostel')!;
    expect(lessons.some((l) => l.itemId === hotelItem.id)).toBe(false);
  });
});

describe('dish lessons', () => {
  it('teaches the placed dish in the local language with its order gloss', () => {
    const { trip, days, items } = twoCountryTrip();
    const lessons = allLessons(trip, days, items);
    const padThai = lessons.find((l) => l.kind === 'dish' && l.meaning === 'Pad Thai')!;
    expect(padThai).toBeDefined();
    expect(padThai.phrase).toBe('ผัดไทย');
    expect(padThai.romanized).toBe('phat thai');
    expect(padThai.gloss).toBe('Pad thai goong (prawn)');
    expect(padThai.when).toBe('When you order Pad Thai on Day 1');
    const ramen = lessons.find((l) => l.kind === 'dish' && l.meaning === 'Ramen')!;
    expect(ramen.phrase).toBe('ラーメン');
    expect(ramen.romanized).toBe('ramen');
    expect(ramen.when).toBe('When you order Ramen on Day 2');
  });

  it('matches a dish named in an item title, and ignores other items', () => {
    const item = makeItem({ title: 'Chilaquiles for breakfast' });
    expect(dishRecordForItem(item, 'Mexico')?.dish).toBe('Chilaquiles');
    expect(dishRecordForItem(makeItem({ title: 'Museum visit' }), 'Mexico')).toBeNull();
    expect(dishRecordForItem(makeItem({ title: 'Chilaquiles', status: 'dropped' }), 'Mexico')).toBeNull();
    expect(dishRecordForItem(makeItem({ title: 'Chilaquiles', kind: 'bench' }), 'Mexico')).toBeNull();
  });
});

describe('honest omission', () => {
  it('a country with no pack gets no lessons and is reported as omitted', () => {
    const trip = makeTrip({ destinations: ['Mexico City'] });
    const days = [makeDay('day_1', '2027-01-01', 'Mexico City')];
    const items: Item[] = [
      makeItem({
        dayId: 'day_1',
        kind: 'booking',
        title: 'Hotel Reforma',
        booking: booking('hotel', { address: 'Mexico City, Mexico' }),
      }),
    ];
    const plan = buildLearnPlan(trip, days, items);
    expect(plan.days).toEqual([]);
    expect(plan.coveredCountries).toEqual([]);
    expect(plan.omittedCountries).toEqual(['Mexico']);
    for (const pack of COUNTRY_PHRASES) {
      expect(pack.country).not.toBe('Mexico');
    }
  });

  it('a mixed trip covers the packed country and omits the unpacked one', () => {
    const trip = makeTrip({ destinations: ['Thailand', 'Singapore'] });
    const days = [makeDay('day_1', '2027-01-01', 'Bangkok'), makeDay('day_2', '2027-01-02', 'Singapore')];
    const items: Item[] = [
      flight('day_1', 'Phoenix', 'PHX', 'Bangkok', 'BKK'),
      flight('day_2', 'Bangkok', 'BKK', 'Singapore', 'SIN'),
    ];
    const plan = buildLearnPlan(trip, days, items);
    expect(plan.coveredCountries).toEqual(['Thailand']);
    expect(plan.omittedCountries).toEqual(['Singapore']);
    expect(plan.days.map((d) => d.dayId)).toEqual(['day_1']);
  });
});

describe('learn view', () => {
  beforeEach(() => {
    installFakeDocument();
  });

  it('renders lesson cards grouped by day, then updates and destroys', () => {
    const { trip, days, items } = twoCountryTrip();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, { trip, days, items });

    const headings = findAll(container, 'h3').map((h) => h.textContent);
    expect(headings).toEqual(['Day 1 · 2027-01-01', 'Day 2 · 2027-01-02']);
    const cards = findAll(container, 'li');
    const plan = buildLearnPlan(trip, days, items);
    expect(cards).toHaveLength(plan.days.flatMap((d) => d.lessons).length);
    expect(container.textContent).toContain('ผัดไทย');
    expect(container.textContent).toContain('For your ride: Taxi to the hotel on Day 1');

    handle.update({ trip, days: [days[0]], items });
    expect(findAll(container, 'h3').map((h) => h.textContent)).toEqual(['Day 1 · 2027-01-01']);

    handle.destroy();
    expect(container.children).toHaveLength(0);
  });

  it('says plainly when a country has no pack', () => {
    const trip = makeTrip({ destinations: ['Mexico City'] });
    const days = [makeDay('day_1', '2027-01-01', 'Mexico City')];
    const items: Item[] = [
      makeItem({
        dayId: 'day_1',
        kind: 'booking',
        title: 'Hotel Reforma',
        booking: booking('hotel', { address: 'Mexico City, Mexico' }),
      }),
    ];
    const container = new FakeElement('div');
    mount(container as unknown as HTMLElement, { trip, days, items });
    expect(container.textContent).toContain('Phrase lessons for Mexico are not available yet');
    expect(container.textContent).not.toContain('No lessons yet');
  });
});

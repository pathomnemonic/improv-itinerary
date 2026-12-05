import { describe, expect, it } from 'vitest';
import type { BookingDetails, Branch, Check, Day, Item, Trip } from '../src/core/types';
import {
  CUTOFF_WINDOW_MIN,
  cityForDay,
  evaluateJit,
  isEntryCheck,
  type JitInput,
} from '../src/core/jit';

let seq = 0;

function makeTrip(): Trip {
  return {
    id: 'trip_1',
    title: 'Andes and Altiplano',
    startDate: '2027-01-04',
    endDate: '2027-01-07',
    destinations: ['Lima', 'Cusco'],
    createdBy: 'user_1',
    createdAtISO: '2026-12-01T00:00:00.000Z',
  };
}
function makeDay(over: Partial<Day> = {}): Day {
  seq += 1;
  return {
    id: 'day_' + seq,
    tripId: 'trip_1',
    date: '2027-01-04',
    title: 'Day ' + seq,
    note: '',
    ...over,
  };
}
function booking(over: Partial<BookingDetails> = {}): BookingDetails {
  return {
    subtype: 'other',
    provider: 'TESTAIR',
    reference: 'TESTA1',
    address: '',
    cutoffs: [],
    ...over,
  };
}
function item(over: Partial<Item> = {}): Item {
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
    visibility: 'private',
    createdAtISO: '2026-12-01T00:00:00.000Z',
    ...over,
  };
}
function check(over: Partial<Check> = {}): Check {
  seq += 1;
  return {
    id: 'chk_' + seq,
    tripId: 'trip_1',
    dayId: null,
    itemId: null,
    title: 'Check ' + seq,
    deadline: '2027-01-06',
    done: false,
    createdBy: 'user_1',
    createdAtISO: new Date(Date.UTC(2026, 11, 1) + seq * 1000).toISOString(),
    ...over,
  };
}

// A four day trip: two days in Lima, then a flight to Cusco.
function scenario() {
  const day1 = makeDay({ id: 'day_1', date: '2027-01-04', title: 'Lima' });
  const day2 = makeDay({ id: 'day_2', date: '2027-01-05', title: 'Lima' });
  const day3 = makeDay({ id: 'day_3', date: '2027-01-06', title: 'Cusco' });
  const day4 = makeDay({ id: 'day_4', date: '2027-01-07', title: 'Cusco' });
  const hotelBkk = item({
    id: 'itm_hotel_bkk',
    dayId: 'day_1',
    kind: 'booking',
    title: 'Llama House Hostel',
    booking: booking({ subtype: 'hotel', address: '12 Avenida Sol, Lima' }),
  });
  const flight = item({
    id: 'itm_flight',
    dayId: 'day_3',
    kind: 'booking',
    title: 'Flight to Cusco',
    startMin: 600,
    endMin: 690,
    booking: booking({
      subtype: 'flight',
      fromCity: 'Lima',
      toCity: 'Cusco',
      cutoffs: [{ label: 'Online check in closes', atISO: '2027-01-06T08:00' }],
    }),
  });
  const hotelSr = item({
    id: 'itm_hotel_sr',
    dayId: 'day_3',
    kind: 'booking',
    title: 'Wild Rooster Hostel',
    booking: booking({ subtype: 'hotel', address: 'San Blas square 8, Cusco' }),
  });
  const base: JitInput = {
    trip: makeTrip(),
    days: [day1, day2, day3, day4],
    items: [hotelBkk, flight, hotelSr],
    checks: [],
    currentDayId: 'day_3',
    nowMin: 390, // 6:30 AM on the Cusco travel day; the flight cutoff is 90 minutes away.
    cityNotes: {
      'Cusco': {
        title: 'Cusco essentials',
        body: 'US dollars are accepted everywhere. Mototaxis are the way around town.',
      },
      Lima: {
        title: 'Lima essentials',
        body: 'Carry small soles notes. The BTS beats traffic.',
      },
    },
  };
  return { base, day1, day2, day3, day4, flight };
}

const kinds = (input: JitInput) => evaluateJit(input).map((c) => c.kind);

describe('border trigger', () => {
  it('surfaces an entry check inside its window, with its why', () => {
    const { base } = scenario();
    const entry = check({
      id: 'chk_entry',
      title: 'Complete Peru entry form',
      deadline: '2027-01-06',
      country: 'Peru',
    });
    const cards = evaluateJit({ ...base, currentDayId: 'day_2', nowMin: 600, checks: [entry] });
    const card = cards.find((c) => c.kind === 'border');
    expect(card).toBeDefined();
    expect(card?.refCheckId).toBe('chk_entry');
    expect(card?.dedupeKey).toBe('border:chk_entry');
    expect(card?.why).toContain('Peru');
    expect(card?.why).toContain('tomorrow');
    expect(card?.body).toContain('window');
  });

  it('recognizes a generated entry check by sourceRef even with a plain title', () => {
    const gen = check({ generated: true, sourceRef: 'entry:vn-evisa', title: 'Print the result' });
    expect(isEntryCheck(gen)).toBe(true);
    const { base } = scenario();
    const cards = evaluateJit({ ...base, currentDayId: 'day_2', nowMin: 600, checks: [gen] });
    expect(cards.some((c) => c.kind === 'border')).toBe(true);
  });

  it('does not surface non entry checks, done checks, or checks outside the window', () => {
    const { base } = scenario();
    const plain = check({ title: 'Buy Machu Picchu pass online', deadline: '2027-01-06' });
    const done = check({ title: 'Peru TDAC', deadline: '2027-01-06', done: true });
    const far = check({ title: 'Bolivia visa check', deadline: '2027-01-09' });
    const past = check({ title: 'Peru entry form', deadline: '2027-01-04' });
    const cards = evaluateJit({
      ...base,
      currentDayId: 'day_2',
      nowMin: 600,
      checks: [plain, done, far, past],
    });
    expect(cards.filter((c) => c.kind === 'border')).toEqual([]);
  });

  it('honors a per check window override', () => {
    const { base } = scenario();
    const far = check({ id: 'chk_far', title: 'Bolivia visa check', deadline: '2027-01-09' });
    const at = { ...base, currentDayId: 'day_2', nowMin: 600, checks: [far] };
    expect(evaluateJit(at).some((c) => c.kind === 'border')).toBe(false);
    expect(
      evaluateJit({ ...at, entryWindowDays: { chk_far: 7 } }).some((c) => c.kind === 'border'),
    ).toBe(true);
  });
});

describe('place trigger', () => {
  it('surfaces the note on the first day in a new city only', () => {
    const { base } = scenario();
    const day3 = evaluateJit({ ...base, currentDayId: 'day_3', nowMin: 300 });
    const place = day3.find((c) => c.kind === 'place');
    expect(place?.title).toBe('Cusco essentials');
    expect(place?.why).toBe('Today is your first day in Cusco.');
    expect(place?.dedupeKey).toBe('place:cusco');
    const day4 = evaluateJit({ ...base, currentDayId: 'day_4', nowMin: 600 });
    expect(day4.some((c) => c.kind === 'place')).toBe(false);
  });

  it('surfaces on the first day of the trip, and not when no note exists', () => {
    const { base } = scenario();
    const day1 = evaluateJit({ ...base, currentDayId: 'day_1', nowMin: 600 });
    expect(day1.some((c) => c.kind === 'place' && c.title === 'Lima essentials')).toBe(true);
    const noNotes = evaluateJit({ ...base, currentDayId: 'day_3', nowMin: 300, cityNotes: {} });
    expect(noNotes.some((c) => c.kind === 'place')).toBe(false);
  });

  it('respects a currentCity override', () => {
    const { base } = scenario();
    const cards = evaluateJit({ ...base, currentDayId: 'day_2', nowMin: 600, currentCity: 'Cusco' });
    expect(cards.some((c) => c.kind === 'place')).toBe(true);
    const same = evaluateJit({ ...base, currentDayId: 'day_2', nowMin: 600, currentCity: 'Lima' });
    expect(same.some((c) => c.kind === 'place')).toBe(false);
  });
});

describe('cityForDay', () => {
  it('prefers the hotel address, then the flight arrival city, then the day title', () => {
    const { base, day1, day3 } = scenario();
    expect(cityForDay(day3, base.items)?.city).toBe('Cusco');
    expect(cityForDay(day1, base.items)?.city).toBe('Lima');
    const bare = makeDay({ id: 'day_x', date: '2027-01-08', title: 'Chiang Mai' });
    expect(cityForDay(bare, [])?.city).toBe('Chiang Mai');
  });
});

describe('time trigger', () => {
  it('surfaces a cutoff inside the window with the minutes in its why', () => {
    const { base } = scenario();
    const cards = evaluateJit(base);
    const card = cards.find((c) => c.kind === 'time');
    expect(card?.refItemId).toBe('itm_flight');
    expect(card?.title).toBe('Online check in closes');
    expect(card?.why).toContain('in 90 minutes');
    expect(card?.dedupeKey).toBe('time:itm_flight:Online check in closes:2027-01-06T08:00');
  });

  it('stays silent for cutoffs beyond the window, passed cutoffs, and dropped items', () => {
    const { base } = scenario();
    expect(CUTOFF_WINDOW_MIN).toBe(120);
    // 8:00 AM cutoff seen from 5:30 AM is 150 minutes away.
    expect(evaluateJit({ ...base, nowMin: 330 }).some((c) => c.kind === 'time')).toBe(false);
    // Seen from 8:30 AM it has passed.
    expect(evaluateJit({ ...base, nowMin: 510 }).some((c) => c.kind === 'time')).toBe(false);
    const dropped = {
      ...base,
      items: base.items.map((i) => (i.id === 'itm_flight' ? { ...i, status: 'dropped' as const } : i)),
    };
    expect(evaluateJit(dropped).some((c) => c.kind === 'time')).toBe(false);
  });
});

describe('branch visibility', () => {
  // A weather fork: the dry option was picked, the wet option was not.
  function weatherBranch(over: Partial<Branch> = {}): Branch {
    return {
      id: 'branch_1',
      tripId: 'trip_1',
      dayId: 'day_3',
      label: 'Weather fork',
      scope: 'day',
      options: [
        { id: 'dry', label: 'Dry day' },
        { id: 'wet', label: 'Wet day' },
      ],
      selectedOptionId: 'dry',
      createdBy: 'user_1',
      ...over,
    };
  }

  it('a booking on the unchosen option does not suppress cards as in progress', () => {
    const { base } = scenario();
    const wetFlight = item({
      id: 'itm_wet_flight',
      dayId: 'day_3',
      kind: 'booking',
      title: 'Wet day flight',
      startMin: 300,
      endMin: 660,
      branchId: 'branch_1',
      branchOptionId: 'wet',
      booking: booking({ subtype: 'flight', fromCity: 'Lima', toCity: 'Cusco' }),
    });
    const entry = check({ title: 'Complete Peru entry form', deadline: '2027-01-07' });
    const at = { ...base, items: [...base.items, wetFlight], checks: [entry] };
    // 6:30 AM is inside the wet flight's span (5:00 to 11:00 AM):
    // unfiltered it counts as in progress and only the time card may
    // interrupt it.
    expect(kinds(at)).toEqual(['time']);
    // With the branch known, the unchosen option's booking is not the
    // plan: the border and place cards surface again.
    expect(kinds({ ...at, branches: [weatherBranch()] })).toEqual(['border', 'place']);
  });

  it('a booking on the unchosen option does not decide the day’s city', () => {
    const dayA = makeDay({ id: 'day_a', date: '2027-01-04', title: 'Lima' });
    const wetHotel = item({
      id: 'itm_wet_hotel',
      dayId: 'day_a',
      kind: 'booking',
      title: 'Wet day hotel',
      branchId: 'branch_1',
      branchOptionId: 'wet',
      booking: booking({ subtype: 'hotel', address: 'San Blas square 8, Cusco' }),
    });
    const notes = {
      'Cusco': { title: 'Cusco essentials', body: 'US dollars are accepted everywhere.' },
      Lima: { title: 'Lima essentials', body: 'Carry small soles notes.' },
    };
    const at: JitInput = {
      trip: makeTrip(),
      days: [dayA],
      items: [wetHotel],
      checks: [],
      currentDayId: 'day_a',
      nowMin: 600,
      cityNotes: notes,
    };
    // Unfiltered, the hotel's address names the day: Cusco.
    expect(cityForDay(dayA, [wetHotel])?.city).toBe('Cusco');
    expect(evaluateJit(at).find((c) => c.kind === 'place')?.title).toBe('Cusco essentials');
    // With the branch known, the hidden hotel decides nothing and
    // the day falls back to its title.
    const selections = new Map<string, string | null>([['branch_1', 'dry']]);
    expect(cityForDay(dayA, [wetHotel], selections)?.city).toBe('Lima');
    const withBranch = evaluateJit({ ...at, branches: [weatherBranch({ dayId: 'day_a' })] });
    expect(withBranch.find((c) => c.kind === 'place')?.title).toBe('Lima essentials');
  });
});

describe('discipline', () => {
  it('orders border before place before time and caps at two', () => {
    const { base } = scenario();
    const entry = check({ title: 'Complete Peru entry form', deadline: '2027-01-07', country: 'Peru' });
    const cards = evaluateJit({ ...base, checks: [entry] });
    expect(cards).toHaveLength(2);
    expect(cards.map((c) => c.kind)).toEqual(['border', 'place']);
  });

  it('keeps two border cards in deadline order when they fill the cap', () => {
    const { base } = scenario();
    const later = check({ title: 'Bolivia visa check', deadline: '2027-01-07' });
    const sooner = check({ title: 'Complete Peru entry form', deadline: '2027-01-06' });
    const cards = evaluateJit({ ...base, currentDayId: 'day_2', nowMin: 600, checks: [later, sooner] });
    expect(cards.map((c) => c.refCheckId)).toEqual([sooner.id, later.id]);
  });

  it('never resurfaces a dismissed card, and dismissal frees its slot', () => {
    const { base } = scenario();
    const entry = check({ id: 'chk_entry', title: 'Complete Peru entry form', deadline: '2027-01-07' });
    const at = { ...base, checks: [entry] };
    expect(kinds(at)).toEqual(['border', 'place']);
    const dismissed = evaluateJit({ ...at, dismissed: ['border:chk_entry'] });
    expect(dismissed.map((c) => c.kind)).toEqual(['place', 'time']);
    // The Set form behaves the same.
    expect(evaluateJit({ ...at, dismissed: new Set(['border:chk_entry']) })).toEqual(dismissed);
  });

  it('only the time trigger may interrupt a timed item in progress', () => {
    const { base } = scenario();
    const tour = item({
      id: 'itm_tour',
      dayId: 'day_3',
      kind: 'anchor',
      title: 'Machu Picchu sunrise tour',
      startMin: 300,
      endMin: 660,
    });
    const entry = check({ title: 'Complete Peru entry form', deadline: '2027-01-07' });
    const at = { ...base, items: [...base.items, tour], checks: [entry] };
    // 6:30 AM is inside the tour (5:00 AM to 11:00 AM): only the cutoff card.
    expect(kinds(at)).toEqual(['time']);
    // After the tour ends, the border and place cards may surface again.
    expect(kinds({ ...at, nowMin: 700 })).toEqual(['border', 'place']);
  });

  it('is pure and deterministic', () => {
    const { base } = scenario();
    const entry = check({ title: 'Complete Peru entry form', deadline: '2027-01-07' });
    const at = { ...base, checks: [entry] };
    const snapshot = JSON.stringify(at);
    const first = evaluateJit(at);
    const second = evaluateJit(at);
    expect(second).toEqual(first);
    expect(JSON.stringify(at)).toBe(snapshot);
  });

  it('returns nothing for an unknown current day', () => {
    const { base } = scenario();
    expect(evaluateJit({ ...base, currentDayId: 'day_nope' })).toEqual([]);
  });
});

describe('border trigger measures from the real date, not the viewed day', () => {
  it('shows nothing weeks before the deadline even when the deadline day is the one on screen', () => {
    const { base } = scenario();
    const entry = check({ id: 'chk_entry', title: 'Peru TDAC', deadline: '2027-01-06', country: 'Peru' });
    // Viewing the deadline day (day_3) from three weeks out: it is not today.
    const cards = evaluateJit({ ...base, currentDayId: 'day_3', nowMin: 600, checks: [entry], todayDate: '2026-12-16' });
    expect(cards.filter((c) => c.kind === 'border')).toEqual([]);
  });
  it('says how many days are left once the window is open', () => {
    const { base } = scenario();
    const entry = check({ id: 'chk_entry', title: 'Peru TDAC', deadline: '2027-01-06', country: 'Peru' });
    const cards = evaluateJit({ ...base, currentDayId: 'day_3', nowMin: 600, checks: [entry], todayDate: '2027-01-04' });
    const card = cards.find((c) => c.kind === 'border');
    expect(card?.why).toContain('in 2 days');
    expect(card?.why).not.toContain('today');
  });
  it('says today only on the deadline day itself', () => {
    const { base } = scenario();
    const entry = check({ id: 'chk_entry', title: 'Peru TDAC', deadline: '2027-01-06', country: 'Peru' });
    const cards = evaluateJit({ ...base, currentDayId: 'day_3', nowMin: 300, checks: [entry], todayDate: '2027-01-06' });
    expect(cards.find((c) => c.kind === 'border')?.why).toContain('today');
  });
});

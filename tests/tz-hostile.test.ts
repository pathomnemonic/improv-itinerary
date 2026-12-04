import { describe, expect, it } from 'vitest';
import {
  localToUtc,
  offsetMinutesAt,
  utcToLocal,
  zoneFor,
} from '../src/core/tz';
import { deriveDayTimes } from '../src/core/derive';
import { addDays } from '../src/core/time';
import {
  parseTier1,
  parseTier1Extended,
  type ParsedFlight,
  type ParsedTrain,
} from '../src/parse/tier1';
import { applyParsedBookings } from '../src/parse/apply';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import type { Item, Trip } from '../src/core/types';
import { flightTimeLabel, passFields } from '../src/ui/ticket';

// The hostile time zone matrix (ideal form round 1, proposals 10 and
// 11). Every flight, train, carrier, and reference below is fictional.
// Every expected instant and label is hard coded from the IANA rules
// for the zone named in the case (checked against an independent tz
// database), never computed with the code under test: the point of the
// matrix is that a wrong conversion cannot agree with itself here.
//
// The cases: an overnight flight landing after midnight local; a date
// line crossing whose arrival local date is EARLIER than its departure
// local date (and a same date variant); multi leg journeys spanning
// the US spring forward and fall back transitions; a train crossing a
// time zone border mid journey; and an arrival exactly one local day
// after departure, checked through derive and the booking's day
// assignment.

function flights(text: string): ParsedFlight[] {
  return parseTier1(text).bookings.filter((b): b is ParsedFlight => b.kind === 'flight');
}

const TRIP: Trip = {
  id: 'trip_tz_hostile',
  title: 'Fictional hostile tz trip',
  startDate: '2027-01-01',
  endDate: '2027-12-31',
  destinations: [],
  createdBy: 'tester',
  createdAtISO: '2027-01-01T00:00:00.000Z',
};

async function applied(text: string): Promise<{ items: Item[]; repo: Repo }> {
  const store = new MemoryStore();
  await store.init();
  const repo = new Repo(store);
  const result = await applyParsedBookings(repo, TRIP, parseTier1(text).bookings, 'tester');
  return { items: result.items, repo };
}

function fieldMap(item: Item): Map<string, string> {
  return new Map(passFields(item).map((f) => [f.label, f.value]));
}

// ---------------------------------------------------------------------------
// Overnight: departs late evening, arrives after midnight local.
// Phoenix (UTC-7, no DST) to Denver (MDT, UTC-6) on Fri Jun 11, 2027:
// 10:55 PM MST is Jun 12 05:55 UTC; 1:40 AM MDT Jun 12 is 07:40 UTC.
// ---------------------------------------------------------------------------

const OVERNIGHT = [
  'ZZ Airways booking confirmation',
  'Booking reference: NITE27',
  'ZZ310 Phoenix (PHX) to Denver (DEN)',
  'Fri, Jun 11, 2027 10:55 PM - 1:40 AM, Terminal 1',
].join('\n');

describe('overnight flight arriving after midnight local', () => {
  it('converts both ends through the tz core to the exact instants', () => {
    expect(localToUtc('PHX', '2027-06-11', '10:55 PM')).toBe('2027-06-12T05:55:00.000Z');
    expect(localToUtc('DEN', '2027-06-12', '1:40 AM')).toBe('2027-06-12T07:40:00.000Z');
    const back = utcToLocal('DEN', '2027-06-12T07:40:00.000Z');
    expect(back?.dateIso).toBe('2027-06-12');
    expect(back?.label).toBe('1:40 AM');
  });

  it('tier 1 derives the next day arrival date from the instants, not the clock', () => {
    const found = flights(OVERNIGHT);
    expect(found).toHaveLength(1);
    expect(found[0].dateIso).toBe('2027-06-11');
    expect(found[0].arriveDateIso).toBe('2027-06-12');
    expect(found[0].departureUtc).toBe('2027-06-12T05:55:00.000Z');
    expect(found[0].arrivalUtc).toBe('2027-06-12T07:40:00.000Z');
  });

  it('the ticket label states the day change on the arrival', async () => {
    const { items } = await applied(OVERNIGHT);
    const fields = fieldMap(items[0]);
    expect(fields.get('Departs')).toBe('Fri, Jun 11 · 10:55 PM');
    expect(fields.get('Arrives')).toBe('Sat, Jun 12 · 1:40 AM · +1 day');
  });
});

// ---------------------------------------------------------------------------
// Date line: Auckland (NZDT, UTC+13) to Los Angeles (PST, UTC-8).
// Departing Sat Jan 16, 2027 at 12:30 AM NZDT is Jan 15 11:30 UTC;
// 12 hours later is Jan 15 23:30 UTC, which is Fri Jan 15 3:30 PM in
// Los Angeles: the arrival local date is one day EARLIER than the
// departure local date. The same date variant departs Thu Jan 14 at
// 7:30 PM NZDT (06:30 UTC) and lands Thu Jan 14 at 10:15 AM PST
// (18:15 UTC).
// ---------------------------------------------------------------------------

const DATE_LINE = [
  'ZZ Airways booking confirmation',
  'Booking reference: DTELN1',
  'ZZ720 Auckland (AKL) to Los Angeles (LAX)',
  'Sat, Jan 16, 2027 12:30 AM - 3:30 PM, Terminal 1',
].join('\n');

describe('date line crossing, arrival date earlier than departure date', () => {
  it('maps Auckland to its IANA zone', () => {
    expect(zoneFor('AKL')).toBe('Pacific/Auckland');
  });

  it('converts both ends through the tz core to the exact instants', () => {
    expect(localToUtc('AKL', '2027-01-16', '12:30 AM')).toBe('2027-01-15T11:30:00.000Z');
    expect(localToUtc('LAX', '2027-01-15', '3:30 PM')).toBe('2027-01-15T23:30:00.000Z');
    const back = utcToLocal('LAX', '2027-01-15T23:30:00.000Z');
    expect(back?.dateIso).toBe('2027-01-15');
    expect(back?.label).toBe('3:30 PM');
  });

  it('tier 1 derives the arrival date one day BEFORE the departure date', () => {
    const found = flights(DATE_LINE);
    expect(found).toHaveLength(1);
    expect(found[0].dateIso).toBe('2027-01-16');
    expect(found[0].arriveDateIso).toBe('2027-01-15');
    expect(found[0].departureUtc).toBe('2027-01-15T11:30:00.000Z');
    expect(found[0].arrivalUtc).toBe('2027-01-15T23:30:00.000Z');
  });

  it('the booking stays on the departure day and the label marks -1 day', async () => {
    const { items, repo } = await applied(DATE_LINE);
    const days = await repo.listDays(TRIP.id);
    const day = days.find((d) => d.id === items[0].dayId);
    expect(day?.date).toBe('2027-01-16');
    const fields = fieldMap(items[0]);
    expect(fields.get('Departs')).toBe('Sat, Jan 16 · 12:30 AM');
    expect(fields.get('Arrives')).toBe('Fri, Jan 15 · 3:30 PM · -1 day');
  });

  it('the same date variant carries no day change marker', () => {
    expect(localToUtc('AKL', '2027-01-14', '7:30 PM')).toBe('2027-01-14T06:30:00.000Z');
    expect(localToUtc('LAX', '2027-01-14', '10:15 AM')).toBe('2027-01-14T18:15:00.000Z');
    const departs = flightTimeLabel('2027-01-14T06:30:00.000Z', 'AKL', 'Auckland');
    const arrives = flightTimeLabel('2027-01-14T18:15:00.000Z', 'LAX', 'Los Angeles', {
      iso: '2027-01-14T06:30:00.000Z',
      airportCode: 'AKL',
      city: 'Auckland',
    });
    expect(departs).toBe('Thu, Jan 14 · 7:30 PM');
    expect(arrives).toBe('Thu, Jan 14 · 10:15 AM');
  });
});

// ---------------------------------------------------------------------------
// Spring forward: US DST starts Sun Mar 14, 2027. A two leg journey
// New York to Chicago to Los Angeles spanning the transition. Leg 1 is
// entirely in standard time (EST UTC-5, CST UTC-6); leg 2 departs
// after the jump (CDT UTC-5) and lands in PDT (UTC-7).
// ---------------------------------------------------------------------------

const SPRING_FORWARD = [
  'ZZ Airways booking confirmation',
  'Booking reference: SPRG27',
  'ZZ101 New York (JFK) to Chicago (ORD)',
  'Sat, Mar 13, 2027 6:00 PM - 8:30 PM, Terminal 4',
  'ZZ202 Chicago (ORD) to Los Angeles (LAX)',
  'Sun, Mar 14, 2027 9:00 AM - 11:30 AM, Terminal 1',
].join('\n');

describe('multi leg journey spanning the spring forward transition', () => {
  it('converts each leg with the offset in force on its own date', () => {
    const found = flights(SPRING_FORWARD);
    expect(found).toHaveLength(2);
    // Leg 1: 6:00 PM EST is 23:00 UTC; 8:30 PM CST is Mar 14 02:30 UTC.
    expect(found[0].departureUtc).toBe('2027-03-13T23:00:00.000Z');
    expect(found[0].arrivalUtc).toBe('2027-03-14T02:30:00.000Z');
    expect(found[0].arriveDateIso).toBe('2027-03-13');
    // Leg 2: 9:00 AM CDT is 14:00 UTC; 11:30 AM PDT is 18:30 UTC.
    expect(found[1].departureUtc).toBe('2027-03-14T14:00:00.000Z');
    expect(found[1].arrivalUtc).toBe('2027-03-14T18:30:00.000Z');
    expect(found[1].arriveDateIso).toBe('2027-03-14');
  });

  it('the Chicago offset moves from -360 to -300 across the transition', () => {
    expect(offsetMinutesAt('ORD', '2027-03-13T12:00:00Z')).toBe(-360);
    expect(offsetMinutesAt('ORD', '2027-03-14T12:00:00Z')).toBe(-300);
  });

  it('a departure inside the spring forward gap moves forward by the gap', () => {
    // 2:30 AM CST on Mar 14 never happens; the compatible rule lands
    // on 3:30 AM CDT, which is 08:30 UTC.
    const t = localToUtc('ORD', '2027-03-14', '2:30 AM');
    expect(t).toBe('2027-03-14T08:30:00.000Z');
    expect(utcToLocal('ORD', t!)?.label).toBe('3:30 AM');
  });
});

// ---------------------------------------------------------------------------
// Fall back: US DST ends Sun Nov 7, 2027. A two leg journey Los
// Angeles to Denver to New York spanning the transition. Leg 1 is in
// daylight time (PDT UTC-7, MDT UTC-6); leg 2 departs after the fall
// back (MST UTC-7) and lands in EST (UTC-5).
// ---------------------------------------------------------------------------

const FALL_BACK = [
  'ZZ Airways booking confirmation',
  'Booking reference: FALL27',
  'ZZ303 Los Angeles (LAX) to Denver (DEN)',
  'Sat, Nov 6, 2027 4:00 PM - 7:30 PM, Terminal 1',
  'ZZ404 Denver (DEN) to New York (JFK)',
  'Sun, Nov 7, 2027 8:00 AM - 4:05 PM, Terminal 4',
].join('\n');

describe('multi leg journey spanning the fall back transition', () => {
  it('converts each leg with the offset in force on its own date', () => {
    const found = flights(FALL_BACK);
    expect(found).toHaveLength(2);
    // Leg 1: 4:00 PM PDT is 23:00 UTC; 7:30 PM MDT is Nov 7 01:30 UTC.
    expect(found[0].departureUtc).toBe('2027-11-06T23:00:00.000Z');
    expect(found[0].arrivalUtc).toBe('2027-11-07T01:30:00.000Z');
    expect(found[0].arriveDateIso).toBe('2027-11-06');
    // Leg 2: 8:00 AM MST is 15:00 UTC; 4:05 PM EST is 21:05 UTC.
    expect(found[1].departureUtc).toBe('2027-11-07T15:00:00.000Z');
    expect(found[1].arrivalUtc).toBe('2027-11-07T21:05:00.000Z');
    expect(found[1].arriveDateIso).toBe('2027-11-07');
  });

  it('the Denver offset moves from -360 to -420 across the transition', () => {
    expect(offsetMinutesAt('DEN', '2027-11-06T12:00:00Z')).toBe(-360);
    expect(offsetMinutesAt('DEN', '2027-11-07T12:00:00Z')).toBe(-420);
  });

  it('a time in the repeated fall back hour resolves to the earlier instant', () => {
    // 1:30 AM happens twice on Nov 7 in Denver; the earlier reading
    // is MDT (UTC-6), 07:30 UTC.
    expect(localToUtc('DEN', '2027-11-07', '1:30 AM')).toBe('2027-11-07T07:30:00.000Z');
  });
});

// ---------------------------------------------------------------------------
// Train crossing a time zone border mid journey: Amtrak, New York
// (Eastern) to Chicago (Central). Departs Fri Mar 12, 2027 at 3:40 PM
// EST (20:40 UTC), arrives Sat Mar 13 at 9:50 AM CST (15:50 UTC): a
// 19 hour 10 minute ride. The parsed train carries local minutes per
// station; the instants come from the tz core keyed by each end's
// zone (JFK and ORD stand in for the two cities' zones).
// ---------------------------------------------------------------------------

const TRAIN = [
  'Amtrak booking confirmation',
  'Booking reference: RAIL27',
  'Train number: 49',
  'Date: Fri, Mar 12, 2027',
  'Departs: New York Penn Station 3:40 PM',
  'Arrives: Chicago Union Station Mar 13, 2027 9:50 AM',
  'Coach: 2',
  'Seat: 18A',
].join('\n');

describe('train crossing a time zone border mid journey', () => {
  it('parses the leg with its local times and the next day arrival date', () => {
    const trains = parseTier1Extended(TRAIN).bookings.filter(
      (b): b is ParsedTrain => b.kind === 'train',
    );
    expect(trains).toHaveLength(1);
    expect(trains[0].fromStation).toBe('New York Penn Station');
    expect(trains[0].toStation).toBe('Chicago Union Station');
    expect(trains[0].dateIso).toBe('2027-03-12');
    expect(trains[0].departMin).toBe(940);
    expect(trains[0].arriveDateIso).toBe('2027-03-13');
    expect(trains[0].arriveMin).toBe(590);
  });

  it('each end converts in its own zone and the elapsed time is exact', () => {
    const dep = localToUtc('JFK', '2027-03-12', 940);
    const arr = localToUtc('ORD', '2027-03-13', 590);
    expect(dep).toBe('2027-03-12T20:40:00.000Z');
    expect(arr).toBe('2027-03-13T15:50:00.000Z');
    expect((Date.parse(arr!) - Date.parse(dep!)) / 60000).toBe(1150);
    // The border is real: Eastern is UTC-5 at departure, Central is
    // UTC-6 at arrival.
    expect(offsetMinutesAt('JFK', dep!)).toBe(-300);
    expect(offsetMinutesAt('ORD', arr!)).toBe(-360);
  });
});

// ---------------------------------------------------------------------------
// Exactly one day after departure, in local terms: Los Angeles to
// New York, departing Fri May 14, 2027 at 11:40 PM PDT (May 15 06:40
// UTC) and arriving Sat May 15 at 7:55 AM EDT (11:55 UTC). The booking
// is assigned to the departure day; derive carries its end past 1440
// minutes, onto the next day.
// ---------------------------------------------------------------------------

const PLUS_ONE = [
  'ZZ Airways booking confirmation',
  'Booking reference: PLUS27',
  'ZZ840 Los Angeles (LAX) to New York (JFK)',
  'Fri, May 14, 2027 11:40 PM - 7:55 AM, Terminal 4',
].join('\n');

describe('arrival exactly one day after departure in local terms', () => {
  it('tier 1 derives the arrival date and the exact instants', () => {
    const found = flights(PLUS_ONE);
    expect(found).toHaveLength(1);
    expect(found[0].dateIso).toBe('2027-05-14');
    expect(found[0].arriveDateIso).toBe('2027-05-15');
    expect(found[0].departureUtc).toBe('2027-05-15T06:40:00.000Z');
    expect(found[0].arrivalUtc).toBe('2027-05-15T11:55:00.000Z');
  });

  it('the booking is assigned to the departure day and derive lands its end on the next day', async () => {
    const { items, repo } = await applied(PLUS_ONE);
    expect(items).toHaveLength(1);
    const days = await repo.listDays(TRIP.id);
    const day = days.find((d) => d.id === items[0].dayId);
    expect(day?.date).toBe('2027-05-14');
    expect(items[0].startMin).toBe(1420);
    expect(items[0].endMin).toBe(1915);
    const times = deriveDayTimes(items);
    expect(times).toEqual({ startMin: 1420, endMin: 1915 });
    // 1915 minutes is 475 minutes into the day after the booking's
    // day, and that day is the arrival's own local date in New York.
    expect(Math.floor((times.endMin ?? 0) / 1440)).toBe(1);
    expect(addDays(day!.date, 1)).toBe('2027-05-15');
    expect(utcToLocal('JFK', items[0].booking!.arrivalUtc!)?.dateIso).toBe('2027-05-15');
  });

  it('the ticket label states the arrival weekday and the +1 day marker', async () => {
    const { items } = await applied(PLUS_ONE);
    const fields = fieldMap(items[0]);
    expect(fields.get('Departs')).toBe('Fri, May 14 · 11:40 PM');
    expect(fields.get('Arrives')).toBe('Sat, May 15 · 7:55 AM · +1 day');
  });
});

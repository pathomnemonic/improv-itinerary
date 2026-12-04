import { describe, expect, it } from 'vitest';
import {
  localToUtc,
  offsetMinutesAt,
  utcToLocal,
  zoneFor,
} from '../src/core/tz';
import { parseTier1, type ParsedFlight } from '../src/parse/tier1';
import { applyParsedBookings } from '../src/parse/apply';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import type { Item, Trip } from '../src/core/types';
import { flightTimeLabel, passFields } from '../src/ui/ticket';

// Airport zones for the rest of Oceania and the Pacific (ideal form
// round 1 follow up). The tz-suite cross review proved a pre existing
// defect class: AIRPORT_ZONES had no Oceania or Pacific code except
// AKL, and for an airport with no CITY_ZONES mitigation tier 1
// silently derived arrival instants a full day wrong. Every flight,
// carrier, and reference below is fictional. Every expected instant
// and label is hard coded from the IANA rules for the zone named in
// the case (checked against an independent tz database), never
// computed with the code under test.

function flights(text: string): ParsedFlight[] {
  return parseTier1(text).bookings.filter((b): b is ParsedFlight => b.kind === 'flight');
}

const TRIP: Trip = {
  id: 'trip_airport_zones',
  title: 'Fictional airport zones trip',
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
// Zone resolution for every code added in this leg, plus a local noon
// conversion for each one on Sat Jan 16, 2027, hard coded from the
// zone's offset on that date: Sydney, Melbourne and Canberra are on
// AEDT (UTC+11); Brisbane stays on AEST (UTC+10) with no daylight
// saving; Perth is AWST (UTC+8); Adelaide is ACDT (UTC+10:30);
// Wellington and Christchurch are on NZDT (UTC+13); Nadi is UTC+12;
// Papeete and Honolulu are UTC-10; Apia is UTC+13; Noumea is UTC+11;
// Guam is UTC+10.
// ---------------------------------------------------------------------------

const ADDED: ReadonlyArray<{ code: string; zone: string; noonUtc: string }> = [
  { code: 'SYD', zone: 'Australia/Sydney', noonUtc: '2027-01-16T01:00:00.000Z' },
  { code: 'MEL', zone: 'Australia/Sydney', noonUtc: '2027-01-16T01:00:00.000Z' },
  { code: 'CBR', zone: 'Australia/Sydney', noonUtc: '2027-01-16T01:00:00.000Z' },
  { code: 'BNE', zone: 'Australia/Brisbane', noonUtc: '2027-01-16T02:00:00.000Z' },
  { code: 'PER', zone: 'Australia/Perth', noonUtc: '2027-01-16T04:00:00.000Z' },
  { code: 'ADL', zone: 'Australia/Adelaide', noonUtc: '2027-01-16T01:30:00.000Z' },
  { code: 'WLG', zone: 'Pacific/Auckland', noonUtc: '2027-01-15T23:00:00.000Z' },
  { code: 'CHC', zone: 'Pacific/Auckland', noonUtc: '2027-01-15T23:00:00.000Z' },
  { code: 'NAN', zone: 'Pacific/Fiji', noonUtc: '2027-01-16T00:00:00.000Z' },
  { code: 'PPT', zone: 'Pacific/Tahiti', noonUtc: '2027-01-16T22:00:00.000Z' },
  { code: 'APW', zone: 'Pacific/Apia', noonUtc: '2027-01-15T23:00:00.000Z' },
  { code: 'HNL', zone: 'Pacific/Honolulu', noonUtc: '2027-01-16T22:00:00.000Z' },
  { code: 'NOU', zone: 'Pacific/Noumea', noonUtc: '2027-01-16T01:00:00.000Z' },
  { code: 'GUM', zone: 'Pacific/Guam', noonUtc: '2027-01-16T02:00:00.000Z' },
];

describe('every added Oceania and Pacific airport code resolves to its IANA zone', () => {
  for (const { code, zone, noonUtc } of ADDED) {
    it(`${code} maps to ${zone} and converts local noon exactly`, () => {
      expect(zoneFor(code)).toBe(zone);
      expect(localToUtc(code, '2027-01-16', '12:00 PM')).toBe(noonUtc);
      const back = utcToLocal(code, noonUtc);
      expect(back?.zone).toBe(zone);
      expect(back?.dateIso).toBe('2027-01-16');
      expect(back?.label).toBe('12:00 PM');
    });
  }

  it('Sydney observes daylight saving and Brisbane does not', () => {
    // January: SYD is AEDT (UTC+11), BNE is AEST (UTC+10). In July
    // both are on UTC+10, so the January gap closes.
    expect(offsetMinutesAt('SYD', '2027-01-16T12:00:00Z')).toBe(660);
    expect(offsetMinutesAt('BNE', '2027-01-16T12:00:00Z')).toBe(600);
    expect(offsetMinutesAt('SYD', '2027-07-16T12:00:00Z')).toBe(600);
    expect(offsetMinutesAt('BNE', '2027-07-16T12:00:00Z')).toBe(600);
    expect(localToUtc('SYD', '2027-07-16', '12:00 PM')).toBe('2027-07-16T02:00:00.000Z');
    expect(localToUtc('BNE', '2027-07-16', '12:00 PM')).toBe('2027-07-16T02:00:00.000Z');
  });

  it('Adelaide keeps its half hour offset in both seasons', () => {
    // ACDT is UTC+10:30 in January, ACST is UTC+9:30 in July.
    expect(localToUtc('ADL', '2027-07-16', '12:00 PM')).toBe('2027-07-16T02:30:00.000Z');
    expect(offsetMinutesAt('ADL', '2027-01-16T12:00:00Z')).toBe(630);
    expect(offsetMinutesAt('ADL', '2027-07-16T12:00:00Z')).toBe(570);
  });

  it('Wellington follows Auckland daylight saving', () => {
    // NZDT (UTC+13) in January, NZST (UTC+12) in July.
    expect(localToUtc('WLG', '2027-07-16', '12:00 PM')).toBe('2027-07-16T00:00:00.000Z');
    expect(offsetMinutesAt('CHC', '2027-01-16T12:00:00Z')).toBe(780);
    expect(offsetMinutesAt('CHC', '2027-07-16T12:00:00Z')).toBe(720);
  });
});

// ---------------------------------------------------------------------------
// Proven defect shape 1: Melbourne (AEDT, UTC+11) to Los Angeles
// (PST, UTC-8). Departing Sat Jan 16, 2027 at 11:00 AM in Melbourne
// is 2027-01-16T00:00:00Z; 14 hours 30 minutes later is
// 2027-01-16T14:30:00Z, which is Sat Jan 16 6:30 AM in Los Angeles:
// the arrival local date is the SAME as the departure local date.
// Before MEL was mapped, Melbourne had no CITY_ZONES entry either,
// so tier 1 lost the departure instant, fell back to the clock
// heuristic (arrival clock earlier than departure clock means next
// day), and derived an arrival a full day late.
// ---------------------------------------------------------------------------

const MEL_LAX = [
  'ZZ Airways booking confirmation',
  'Booking reference: MELAX1',
  'ZZ415 Melbourne (MEL) to Los Angeles (LAX)',
  'Sat, Jan 16, 2027 11:00 AM - 6:30 AM, Terminal 2',
].join('\n');

describe('Melbourne to Los Angeles, the day late defect shape', () => {
  it('converts both ends through the tz core to the exact instants', () => {
    expect(localToUtc('MEL', '2027-01-16', '11:00 AM')).toBe('2027-01-16T00:00:00.000Z');
    expect(localToUtc('LAX', '2027-01-16', '6:30 AM')).toBe('2027-01-16T14:30:00.000Z');
    const back = utcToLocal('LAX', '2027-01-16T14:30:00.000Z');
    expect(back?.dateIso).toBe('2027-01-16');
    expect(back?.label).toBe('6:30 AM');
  });

  it('tier 1 derives the same day arrival, not a day late', () => {
    const found = flights(MEL_LAX);
    expect(found).toHaveLength(1);
    expect(found[0].dateIso).toBe('2027-01-16');
    expect(found[0].arriveDateIso).toBe('2027-01-16');
    expect(found[0].departureUtc).toBe('2027-01-16T00:00:00.000Z');
    expect(found[0].arrivalUtc).toBe('2027-01-16T14:30:00.000Z');
  });

  it('the booking stays on the departure day and the label carries no day marker', async () => {
    const { items, repo } = await applied(MEL_LAX);
    const days = await repo.listDays(TRIP.id);
    const day = days.find((d) => d.id === items[0].dayId);
    expect(day?.date).toBe('2027-01-16');
    const fields = fieldMap(items[0]);
    expect(fields.get('Departs')).toBe('Sat, Jan 16 · 11:00 AM');
    expect(fields.get('Arrives')).toBe('Sat, Jan 16 · 6:30 AM');
  });
});

// ---------------------------------------------------------------------------
// Proven defect shape 2: Honolulu (HST, UTC-10, no daylight saving)
// to Tokyo Narita (JST, UTC+9). Departing Sat Jan 16, 2027 at
// 11:55 AM in Honolulu is 2027-01-16T21:55:00Z; 8 hours 30 minutes
// later is 2027-01-17T06:25:00Z, which is Sun Jan 17 3:25 PM in
// Tokyo: the arrival local date is one day AFTER the departure local
// date. Before HNL was mapped, Honolulu had no CITY_ZONES entry
// either, so tier 1 lost the departure instant, the clock heuristic
// read the later arrival clock as the same day, and the derived
// arrival landed a full day early.
// ---------------------------------------------------------------------------

const HNL_NRT = [
  'ZZ Airways booking confirmation',
  'Booking reference: HNNRT1',
  'ZZ622 Honolulu (HNL) to Tokyo (NRT)',
  'Sat, Jan 16, 2027 11:55 AM - 3:25 PM, Terminal 1',
].join('\n');

describe('Honolulu to Tokyo, the day early defect shape', () => {
  it('converts both ends through the tz core to the exact instants', () => {
    expect(localToUtc('HNL', '2027-01-16', '11:55 AM')).toBe('2027-01-16T21:55:00.000Z');
    expect(localToUtc('NRT', '2027-01-17', '3:25 PM')).toBe('2027-01-17T06:25:00.000Z');
    const back = utcToLocal('NRT', '2027-01-17T06:25:00.000Z');
    expect(back?.dateIso).toBe('2027-01-17');
    expect(back?.label).toBe('3:25 PM');
  });

  it('tier 1 derives the next day arrival, not a day early', () => {
    const found = flights(HNL_NRT);
    expect(found).toHaveLength(1);
    expect(found[0].dateIso).toBe('2027-01-16');
    expect(found[0].arriveDateIso).toBe('2027-01-17');
    expect(found[0].departureUtc).toBe('2027-01-16T21:55:00.000Z');
    expect(found[0].arrivalUtc).toBe('2027-01-17T06:25:00.000Z');
  });

  it('the booking stays on the departure day and the label marks +1 day', async () => {
    const { items, repo } = await applied(HNL_NRT);
    const days = await repo.listDays(TRIP.id);
    const day = days.find((d) => d.id === items[0].dayId);
    expect(day?.date).toBe('2027-01-16');
    const fields = fieldMap(items[0]);
    expect(fields.get('Departs')).toBe('Sat, Jan 16 · 11:55 AM');
    expect(fields.get('Arrives')).toBe('Sun, Jan 17 · 3:25 PM · +1 day');
  });
});

// ---------------------------------------------------------------------------
// The Sydney rendering defect the review found: flightTimeLabel
// resolves by airport code only, so while SYD was unmapped a Sydney
// flight's Departs row rendered the bare city string ("Sydney")
// instead of a local time, even though CITY_ZONES let tier 1 compute
// the instant. With SYD mapped the row renders the actual local
// time. Sydney (AEDT, UTC+11) to Los Angeles (PST, UTC-8) on Mon
// Jan 18, 2027: 9:30 AM in Sydney is Jan 17 22:30 UTC; 7:05 AM in
// Los Angeles is Jan 18 15:05 UTC, the same local date.
// ---------------------------------------------------------------------------

const SYD_LAX = [
  'ZZ Airways booking confirmation',
  'Booking reference: SYLAX1',
  'ZZ207 Sydney (SYD) to Los Angeles (LAX)',
  'Mon, Jan 18, 2027 9:30 AM - 7:05 AM, Terminal 1',
].join('\n');

describe('Sydney flight renders a local time on the ticket, not the bare city', () => {
  it('tier 1 derives the exact instants and the same day arrival', () => {
    const found = flights(SYD_LAX);
    expect(found).toHaveLength(1);
    expect(found[0].dateIso).toBe('2027-01-18');
    expect(found[0].arriveDateIso).toBe('2027-01-18');
    expect(found[0].departureUtc).toBe('2027-01-17T22:30:00.000Z');
    expect(found[0].arrivalUtc).toBe('2027-01-18T15:05:00.000Z');
  });

  it('flightTimeLabel renders the Sydney local time instead of the city string', () => {
    const label = flightTimeLabel('2027-01-17T22:30:00.000Z', 'SYD', 'Sydney');
    expect(label).toBe('Mon, Jan 18 · 9:30 AM');
    expect(label).not.toBe('Sydney');
  });

  it('the ticket Departs row renders the local time through passFields', async () => {
    const { items } = await applied(SYD_LAX);
    const fields = fieldMap(items[0]);
    expect(fields.get('Departs')).toBe('Mon, Jan 18 · 9:30 AM');
    expect(fields.get('Arrives')).toBe('Mon, Jan 18 · 7:05 AM');
  });
});

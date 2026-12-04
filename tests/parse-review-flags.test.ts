import { describe, expect, it } from 'vitest';
import { parseTier1, parseTier1Extended } from '../src/parse/tier1';
import type { ParsedFlight } from '../src/parse/tier1';
import { reviewFlagsFor } from '../src/parse/review-flags';
import type { ReviewFlag } from '../src/parse/review-flags';
import { applyParsedBookings } from '../src/parse/apply';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import type { Trip } from '../src/core/types';

// All samples fictional.

const TRIP: Trip = {
  id: 'trip_flags',
  title: 'Lisbon long weekend',
  startDate: '2027-06-01',
  endDate: '2027-06-30',
  destinations: ['Lisbon'],
  createdBy: 'tester',
  createdAtISO: '2027-01-01T00:00:00.000Z',
};

const DAY_FLIGHT = [
  'ZZ Airways booking confirmation',
  'Booking reference: FLAG01',
  'ZZ100 Lisbon (LIS) to London Heathrow (LHR)',
  'Friday 11 June 2027 10:35 AM - 1:05 PM, Terminal 3',
].join('\n');

const OVERNIGHT_DERIVED = [
  'ZZ Airways booking confirmation',
  'Booking reference: FLAG02',
  'ZZ101 London Heathrow (LHR) to Lisbon (LIS)',
  'Friday 11 June 2027 10:35 PM - 1:05 AM, Terminal 5',
].join('\n');

const OVERNIGHT_PLUS = OVERNIGHT_DERIVED.replace('1:05 AM', '1:05 AM +1');

const STATED_ARRIVAL = [
  'ZZ Airways booking confirmation',
  'Booking reference: FLAG03',
  'ZZ102 Phoenix (PHX) to Taipei (TPE)',
  'Sun, Dec 27, 2026 11:10 PM - Tue, Dec 29, 2026 5:30 AM, Terminal 4',
].join('\n');

const UNMAPPED = [
  'ZZ Airways booking confirmation',
  'Booking reference: FLAG04',
  'ZZ103 London Heathrow (LHR) to Nowhereville (NOW)',
  'Friday 11 June 2027 7:40 AM - 10:35 AM',
].join('\n');

const CITY_FALLBACK = [
  'ZZ Airways booking confirmation',
  'Booking reference: FLAG05',
  'ZZ104 Tokyo (HND) to Kyoto (UKB)',
  'Friday 11 June 2027 9:00 AM - 10:15 AM',
].join('\n');

const WITH_CUTOFF = DAY_FLIGHT + '\nCheck-in closes 8:35 AM';

const STAY = [
  'Hostelworld booking confirmation',
  'Booking reference: 11111-222222222',
  'Probe House Lisbon',
  'Check-in: Fri, Jun 11, 2027',
  'Check-out: Mon, Jun 14, 2027',
  '3 nights',
  'Double Room',
].join('\n');

const EVENT = [
  'Ticketmaster order confirmation',
  'Event: The Fictional Quartet Live',
  'Venue: Riverside Hall',
  'Date: Sat, Jun 19, 2027',
  'Start time: 7:30 PM',
  'Section: GA',
  'Row: 4',
].join('\n');

function flagsFor(text: string): ReviewFlag[] {
  return reviewFlagsFor(parseTier1(text).bookings, text);
}

function kinds(flags: ReviewFlag[]): string[] {
  return flags.map((f) => f.kind);
}

describe('review flags: time zone', () => {
  it('flags a genuinely unmapped code whose times were not converted', () => {
    const parsed = parseTier1(UNMAPPED).bookings;
    const flight = parsed[0] as ParsedFlight;
    expect(flight.arrivalUtc).toBeNull();
    const flags = reviewFlagsFor(parsed, UNMAPPED).filter((f) => f.kind === 'unknown-time-zone');
    expect(flags).toHaveLength(1);
    expect(flags[0].message).toBe(
      'Time zone for NOW is not in the app, so its times were not converted.',
    );
    expect(flags[0].booking).toBe(flight);
  });

  it('does not flag an unmapped code the catalog city fallback converted', () => {
    const parsed = parseTier1(CITY_FALLBACK).bookings;
    expect((parsed[0] as ParsedFlight).arrivalUtc).not.toBeNull();
    expect(kinds(reviewFlagsFor(parsed, CITY_FALLBACK))).not.toContain('unknown-time-zone');
  });

  it('does not flag a fully mapped flight', () => {
    expect(kinds(flagsFor(DAY_FLIGHT))).not.toContain('unknown-time-zone');
  });
});

describe('review flags: check in cutoff', () => {
  it('flags a flight with no check in cutoff read', () => {
    const flags = flagsFor(DAY_FLIGHT).filter((f) => f.kind === 'missing-check-in-cutoff');
    expect(flags).toHaveLength(1);
    expect(flags[0].message).toBe('No check in cutoff was read from the confirmation.');
  });

  it('does not flag a flight whose confirmation prints a check in cutoff', () => {
    const parsed = parseTier1(WITH_CUTOFF).bookings;
    expect((parsed[0] as ParsedFlight).cutoffs?.length).toBeGreaterThan(0);
    expect(kinds(reviewFlagsFor(parsed, WITH_CUTOFF))).not.toContain('missing-check-in-cutoff');
  });
});

describe('review flags: arrival day', () => {
  it('flags an arrival day worked out from the times', () => {
    const parsed = parseTier1(OVERNIGHT_DERIVED).bookings;
    expect((parsed[0] as ParsedFlight).arriveDateIso).toBe('2027-06-12');
    const flags = reviewFlagsFor(parsed, OVERNIGHT_DERIVED).filter(
      (f) => f.kind === 'arrival-day-derived',
    );
    expect(flags).toHaveLength(1);
    expect(flags[0].message).toBe(
      'Arrival day was worked out from the times; the confirmation does not state it.',
    );
  });

  it('does not flag an arrival the text marks +1', () => {
    expect(kinds(flagsFor(OVERNIGHT_PLUS))).not.toContain('arrival-day-derived');
  });

  it('does not flag an arrival date the text states', () => {
    expect(kinds(flagsFor(STATED_ARRIVAL))).not.toContain('arrival-day-derived');
  });

  it('does not flag a same day arrival', () => {
    expect(kinds(flagsFor(DAY_FLIGHT))).not.toContain('arrival-day-derived');
  });
});

describe('review flags: stays and events', () => {
  it('flags every parsed stay for the missing check in time', () => {
    const flags = flagsFor(STAY);
    expect(kinds(flags)).toEqual(['missing-check-in-time']);
    // Wording changed deliberately (cross review finding 8): parsed
    // stays carry no check in time field, so the flag claims only
    // what was read, not what the confirmation prints.
    expect(flags[0].message).toBe('No check in time was read from the confirmation.');
  });

  it('flags an event only for its missing seat (events are saved as tours)', () => {
    // Behavior changed Nov 30, 2026 (simulated traveler fixes):
    // events are applicable bookings, so the read but not saveable
    // flag is gone; the missing seat flag remains.
    const parsed = parseTier1Extended(EVENT).bookings;
    expect(parsed).toHaveLength(1);
    expect(parsed[0].kind).toBe('event');
    const flags = reviewFlagsFor(parsed, EVENT);
    expect(kinds(flags)).toEqual(['missing-seat']);
  });
});

// ---------------------------------------------------------------------------
// Durable corrections: a reimport never silently overwrites hand edits.
// ---------------------------------------------------------------------------

async function setup() {
  const store = new MemoryStore();
  await store.init();
  return new Repo(store);
}

async function contextFor(repo: Repo) {
  const days = await repo.listDays(TRIP.id);
  return {
    existingItems: await repo.listTripItems(TRIP.id),
    dateByDayId: new Map(days.map((d) => [d.id, d.date])),
  };
}

describe('durable corrections at apply', () => {
  it('(a) an identical reimport after hand edits is skipped and the edits stand', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(DAY_FLIGHT).bookings, 'tester');
    expect(first.items).toHaveLength(1);
    await repo.saveItem({ ...first.items[0], title: 'My edited flight', startMin: 999 });
    const second = await applyParsedBookings(repo, TRIP, parseTier1(DAY_FLIGHT).bookings, 'tester');
    expect(second.items).toHaveLength(0);
    expect(second.skippedDuplicates).toHaveLength(1);
    expect(second.skippedChanged).toHaveLength(0);
    const stored = await repo.listTripItems(TRIP.id);
    expect(stored).toHaveLength(1);
    expect(stored[0].title).toBe('My edited flight');
    expect(stored[0].startMin).toBe(999);
  });

  it('(b) a same day time change under the same reference is skipped, edits kept', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(DAY_FLIGHT).bookings, 'tester');
    await repo.saveItem({ ...first.items[0], title: 'My edited flight' });
    const changed = DAY_FLIGHT.replace('10:35 AM - 1:05 PM', '11:35 AM - 2:05 PM');
    const second = await applyParsedBookings(repo, TRIP, parseTier1(changed).bookings, 'tester');
    expect(second.items).toHaveLength(0);
    expect(second.skippedDuplicates).toHaveLength(1);
    const stored = await repo.listTripItems(TRIP.id);
    expect(stored).toHaveLength(1);
    expect(stored[0].title).toBe('My edited flight');
    expect(stored[0].startMin).toBe(635);
  });

  it('(b) a new date under the same flight reference is a changed reimport, not a duplicate', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(DAY_FLIGHT).bookings, 'tester');
    await repo.saveItem({ ...first.items[0], title: 'My edited flight' });
    const changed = DAY_FLIGHT.replace('Friday 11 June 2027', 'Saturday 12 June 2027');
    const second = await applyParsedBookings(repo, TRIP, parseTier1(changed).bookings, 'tester');
    expect(second.items).toHaveLength(0);
    expect(second.skippedDuplicates).toHaveLength(0);
    expect(second.skippedChanged).toHaveLength(1);
    const stored = await repo.listTripItems(TRIP.id);
    expect(stored).toHaveLength(1);
    expect(stored[0].title).toBe('My edited flight');
  });

  it('(b) a changed stay under the same reference is a changed reimport, edits kept', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(STAY).bookings, 'tester');
    expect(first.items).toHaveLength(1);
    // The edit here is deliberately NOT the title: cross review
    // finding 2 dropped the stay title comparison, because a
    // provider reforward that reads the property name differently
    // (a location suffix) is indistinguishable from a title edit,
    // and the panel31 rule (a swallowed legitimate booking is
    // worse) wins. Title edits on stays are unprotected by design;
    // notes are a field apply never writes, so they still diverge.
    await repo.saveItem({ ...first.items[0], notes: 'Ask for a quiet room' });
    const changed = STAY.replace('Jun 11, 2027', 'Jun 12, 2027').replace('3 nights', '2 nights');
    const second = await applyParsedBookings(repo, TRIP, parseTier1(changed).bookings, 'tester');
    expect(second.items).toHaveLength(0);
    expect(second.skippedChanged).toHaveLength(1);
    const stored = await repo.listTripItems(TRIP.id);
    expect(stored).toHaveLength(1);
    expect(stored[0].notes).toBe('Ask for a quiet room');
    expect(stored[0].booking?.checkInDate).toBe('2027-06-11');
  });

  it('(b) a changed date with only a hand edited time is still a changed reimport', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(DAY_FLIGHT).bookings, 'tester');
    await repo.saveItem({ ...first.items[0], startMin: 700 });
    const changed = DAY_FLIGHT.replace('Friday 11 June 2027', 'Saturday 12 June 2027');
    const second = await applyParsedBookings(repo, TRIP, parseTier1(changed).bookings, 'tester');
    expect(second.items).toHaveLength(0);
    expect(second.skippedChanged).toHaveLength(1);
    const stored = await repo.listTripItems(TRIP.id);
    expect(stored).toHaveLength(1);
    expect(stored[0].startMin).toBe(700);
  });

  it('an unedited same reference booking on a new date is a separate instance and still applies', async () => {
    // The standing duplicate behavior (tests/parse-panel31.test.ts):
    // without hand edits, the same booking taken again on another
    // date is a new instance, not a changed reimport.
    const repo = await setup();
    await applyParsedBookings(repo, TRIP, parseTier1(STAY).bookings, 'tester');
    const changed = STAY.replace('Jun 11, 2027', 'Jun 12, 2027').replace('3 nights', '2 nights');
    const second = await applyParsedBookings(repo, TRIP, parseTier1(changed).bookings, 'tester');
    expect(second.items).toHaveLength(1);
    expect(second.skippedChanged).toHaveLength(0);
    expect(await repo.listTripItems(TRIP.id)).toHaveLength(2);
  });

  it('an unedited flight departing in a daylight saving gap still applies on a new date', async () => {
    // Cross review regression: 2:30 AM on the US spring forward day
    // (Mar 14, 2027) does not exist at LAX; the tz core shifts it
    // forward when writing the instant, so back converting the stored
    // instant never matches the printed start minute. A pristine copy
    // judged that way read as hand edited and its new date reimport
    // was swallowed as a changed reimport.
    const repo = await setup();
    const gap = [
      'ZZ Airways booking confirmation',
      'Booking reference: DST001',
      'ZZ105 Los Angeles (LAX) to Phoenix (PHX)',
      'Sunday 14 March 2027 2:30 AM - 5:30 AM, Terminal 1',
    ].join('\n');
    const first = await applyParsedBookings(repo, TRIP, parseTier1(gap).bookings, 'tester');
    expect(first.items).toHaveLength(1);
    const changed = gap.replace('14 March 2027', '15 March 2027');
    const second = await applyParsedBookings(repo, TRIP, parseTier1(changed).bookings, 'tester');
    expect(second.items).toHaveLength(1);
    expect(second.skippedChanged).toHaveLength(0);
    expect(await repo.listTripItems(TRIP.id)).toHaveLength(2);
  });

  it('a different booking under a different reference still applies', async () => {
    const repo = await setup();
    await applyParsedBookings(repo, TRIP, parseTier1(DAY_FLIGHT).bookings, 'tester');
    const other = DAY_FLIGHT.replace('FLAG01', 'FLAG99').replace(
      'Friday 11 June 2027',
      'Saturday 12 June 2027',
    );
    const second = await applyParsedBookings(repo, TRIP, parseTier1(other).bookings, 'tester');
    expect(second.items).toHaveLength(1);
    expect(second.skippedChanged).toHaveLength(0);
    expect(await repo.listTripItems(TRIP.id)).toHaveLength(2);
  });

  it('a dropped booking can be applied again, changed or not', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(DAY_FLIGHT).bookings, 'tester');
    await repo.saveItem({ ...first.items[0], status: 'dropped' });
    const changed = DAY_FLIGHT.replace('Friday 11 June 2027', 'Saturday 12 June 2027');
    const second = await applyParsedBookings(repo, TRIP, parseTier1(changed).bookings, 'tester');
    expect(second.items).toHaveLength(1);
    expect(second.skippedChanged).toHaveLength(0);
  });
});

describe('durable corrections at review', () => {
  it('flags an identical reimport as already on the trip', async () => {
    const repo = await setup();
    await applyParsedBookings(repo, TRIP, parseTier1(DAY_FLIGHT).bookings, 'tester');
    const flags = reviewFlagsFor(
      parseTier1(DAY_FLIGHT).bookings,
      DAY_FLIGHT,
      await contextFor(repo),
    ).filter((f) => f.kind.startsWith('already-on-trip'));
    expect(flags).toHaveLength(1);
    expect(flags[0].kind).toBe('already-on-trip');
  });

  it('flags a changed reimport as already on the trip with edits kept', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(DAY_FLIGHT).bookings, 'tester');
    await repo.saveItem({ ...first.items[0], title: 'My edited flight' });
    const changed = DAY_FLIGHT.replace('Friday 11 June 2027', 'Saturday 12 June 2027');
    const flags = reviewFlagsFor(
      parseTier1(changed).bookings,
      changed,
      await contextFor(repo),
    ).filter((f) => f.kind.startsWith('already-on-trip'));
    expect(flags).toHaveLength(1);
    expect(flags[0].kind).toBe('already-on-trip-changed');
    expect(flags[0].message).toContain('your edits to it will be kept');
  });

  it('flags nothing as on the trip without existing items in context', () => {
    expect(kinds(flagsFor(DAY_FLIGHT)).filter((k) => k.startsWith('already-on-trip'))).toEqual([]);
  });
});

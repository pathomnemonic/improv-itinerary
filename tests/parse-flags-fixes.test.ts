import { describe, expect, it } from 'vitest';
import { parseTier1, parseTier1Extended } from '../src/parse/tier1';
import { reviewFlagsFor } from '../src/parse/review-flags';
import { applyParsedBookings } from '../src/parse/apply';
import { TieredParseService } from '../src/services/parse';
import { applyStartupPaste, startupPasteNote } from '../src/services/startup-flow';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import type { Trip } from '../src/core/types';

// All samples fictional. Regression tests for the parse-flags cross
// review findings 2 to 9 (Nov 29, 2026): the merged leg carried only
// the reviewer's finding 1 fix; these close the rest.

const TRIP: Trip = {
  id: 'trip_flags_fix',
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

const FLIGHT_PAID = DAY_FLIGHT + '\nTotal paid: USD 240.00';

const OVERNIGHT_DERIVED = [
  'ZZ Airways booking confirmation',
  'Booking reference: FLAG02',
  'ZZ101 London Heathrow (LHR) to Lisbon (LIS)',
  'Friday 11 June 2027 10:35 PM - 1:05 AM, Terminal 5',
].join('\n');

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

const TRAIN_OVERNIGHT = [
  'Amtrak booking confirmation',
  'Booking reference: RAIL27',
  'Train number: 49',
  'Date: Fri, Jun 11, 2027',
  'Departs: New York Penn Station 3:40 PM',
  'Arrives: Chicago Union Station 9:50 AM',
  'Coach: 2',
  'Seat: 18A',
].join('\n');

async function setup() {
  const store = new MemoryStore();
  await store.init();
  return new Repo(store);
}

const newDateFlight = (text: string) =>
  text.replace('Friday 11 June 2027', 'Saturday 12 June 2027');
const newDateStay = (text: string) =>
  text.replace('Jun 11, 2027', 'Jun 12, 2027').replace('3 nights', '2 nights');

describe('finding 2: a renamed stay reading is not a hand edit', () => {
  it('an unedited stay reimported under a name with a location suffix applies as a separate instance', async () => {
    const repo = await setup();
    await applyParsedBookings(repo, TRIP, parseTier1(STAY).bookings, 'tester');
    const renamed = newDateStay(STAY).replace(
      'Probe House Lisbon',
      'Probe House Lisbon, Portugal',
    );
    const parsed = parseTier1(renamed).bookings;
    expect(parsed[0].kind).toBe('hotel');
    const second = await applyParsedBookings(repo, TRIP, parsed, 'tester');
    expect(second.skippedChanged).toHaveLength(0);
    expect(second.items).toHaveLength(1);
    expect(await repo.listTripItems(TRIP.id)).toHaveLength(2);
  });

  it('a stay whose stored copy carries notes is still protected on a changed reimport', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(STAY).bookings, 'tester');
    await repo.saveItem({ ...first.items[0], notes: 'Ask for a quiet room' });
    const second = await applyParsedBookings(repo, TRIP, parseTier1(newDateStay(STAY)).bookings, 'tester');
    expect(second.items).toHaveLength(0);
    expect(second.skippedChanged).toHaveLength(1);
  });
});

describe('finding 5: money, place, day, and schedule edits count as divergence', () => {
  it('a hand edited flight cost makes a changed reimport skip', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(FLIGHT_PAID).bookings, 'tester');
    expect(first.items[0].costAmount).toBe(240);
    await repo.saveItem({ ...first.items[0], costAmount: 999 });
    const second = await applyParsedBookings(
      repo, TRIP, parseTier1(newDateFlight(FLIGHT_PAID)).bookings, 'tester',
    );
    expect(second.items).toHaveLength(0);
    expect(second.skippedChanged).toHaveLength(1);
    const stored = await repo.listTripItems(TRIP.id);
    expect(stored).toHaveLength(1);
    expect(stored[0].costAmount).toBe(999);
  });

  it('a hand edited flight end time makes a changed reimport skip', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(DAY_FLIGHT).bookings, 'tester');
    await repo.saveItem({ ...first.items[0], endMin: 999 });
    const second = await applyParsedBookings(
      repo, TRIP, parseTier1(newDateFlight(DAY_FLIGHT)).bookings, 'tester',
    );
    expect(second.items).toHaveLength(0);
    expect(second.skippedChanged).toHaveLength(1);
  });

  it('a hand edited stay address makes a changed reimport skip', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(STAY).bookings, 'tester');
    const item = first.items[0];
    await repo.saveItem({ ...item, booking: { ...item.booking!, address: '1 Edited Street' } });
    const second = await applyParsedBookings(repo, TRIP, parseTier1(newDateStay(STAY)).bookings, 'tester');
    expect(second.items).toHaveLength(0);
    expect(second.skippedChanged).toHaveLength(1);
  });

  it('a stay moved to another day by hand makes a changed reimport skip', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(STAY).bookings, 'tester');
    await repo.saveDay({
      id: 'day_moved', tripId: TRIP.id, date: '2027-06-13', title: '', note: '',
    });
    await repo.saveItem({ ...first.items[0], dayId: 'day_moved' });
    const second = await applyParsedBookings(repo, TRIP, parseTier1(newDateStay(STAY)).bookings, 'tester');
    expect(second.items).toHaveLength(0);
    expect(second.skippedChanged).toHaveLength(1);
  });

  it('an unedited paid flight still applies on a new date', async () => {
    const repo = await setup();
    await applyParsedBookings(repo, TRIP, parseTier1(FLIGHT_PAID).bookings, 'tester');
    const second = await applyParsedBookings(
      repo, TRIP, parseTier1(newDateFlight(FLIGHT_PAID)).bookings, 'tester',
    );
    expect(second.skippedChanged).toHaveLength(0);
    expect(second.items).toHaveLength(1);
  });
});

describe('finding 6: an arrival day the text states is not flagged as derived', () => {
  it('an arrival date in a header line before the flight number counts as stated', () => {
    const text = 'Itinerary: depart Friday 11 June 2027, arrive Saturday 12 June 2027\n' + OVERNIGHT_DERIVED;
    const flags = reviewFlagsFor(parseTier1(text).bookings, text);
    expect(flags.map((f) => f.kind)).not.toContain('arrival-day-derived');
  });

  it('the words "the following day" count as stated', () => {
    const text = OVERNIGHT_DERIVED + '\nYou land the following day.';
    const flags = reviewFlagsFor(parseTier1(text).bookings, text);
    expect(flags.map((f) => f.kind)).not.toContain('arrival-day-derived');
  });
});

describe('finding 7: the train arrival flag reads the train’s own text, not the whole paste', () => {
  it('an unrelated hotel date line in the same paste does not suppress the flag', () => {
    const parsed = parseTier1Extended(TRAIN_OVERNIGHT).bookings;
    expect(parsed).toHaveLength(1);
    expect(parsed[0].kind).toBe('train');
    const alone = reviewFlagsFor(parsed, TRAIN_OVERNIGHT).filter(
      (f) => f.kind === 'arrival-day-derived',
    );
    expect(alone).toHaveLength(1);
    const combined = TRAIN_OVERNIGHT + '\nYour hotel: night of 12 June 2027 at the Probe House.';
    const withHotel = reviewFlagsFor(parseTier1Extended(combined).bookings, combined).filter(
      (f) => f.kind === 'arrival-day-derived',
    );
    expect(withHotel).toHaveLength(1);
  });
});

describe('finding 3: trains and events reach the review through the parse service', () => {
  const service = new TieredParseService({ cloudFunctions: null });

  // Behavior changed Nov 30, 2026 (simulated traveler fixes):
  // trains and events are applicable bookings now, stored as
  // transport and tour items. They return as bookings, the extras
  // list is empty, and no not saved flag exists for them.
  it('a train only paste returns the train as an applicable booking, tier 1', async () => {
    const out = await service.parse(TRAIN_OVERNIGHT);
    expect(out.tierUsed).toBe(1);
    expect(out.bookings.map((b) => b.kind)).toEqual(['train']);
    expect(out.extras).toEqual([]);
    const flags = reviewFlagsFor(out.bookings, TRAIN_OVERNIGHT);
    expect(flags.map((f) => f.kind)).not.toContain('train-not-saved');
  });

  it('an event only paste returns the event as an applicable booking', async () => {
    const out = await service.parse(EVENT);
    expect(out.tierUsed).toBe(1);
    expect(out.bookings.map((b) => b.kind)).toEqual(['event']);
    expect(out.extras).toEqual([]);
    const flags = reviewFlagsFor(out.bookings, EVENT);
    expect(flags.map((f) => f.kind)).not.toContain('event-not-saved');
  });

  it('a flight paste still returns bookings and no extras', async () => {
    const out = await service.parse(DAY_FLIGHT);
    expect(out.bookings).toHaveLength(1);
    expect(out.extras).toEqual([]);
  });
});

describe('finding 4: the startup note tells the truth about a changed reimport', () => {
  it('a paste whose only booking was kept back as changed does not say "no bookings found"', async () => {
    const repo = await setup();
    const parser = new TieredParseService({ cloudFunctions: null });
    const first = await applyStartupPaste(repo, parser, DAY_FLIGHT, 'tester', '2027-06-01');
    expect(first.applied.items).toHaveLength(1);
    const item = first.applied.items[0];
    await repo.saveItem({ ...item, title: 'My edited flight' });
    const second = await applyStartupPaste(
      repo, parser, newDateFlight(DAY_FLIGHT), 'tester', '2027-06-01',
    );
    expect(second.applied.items).toHaveLength(0);
    expect(second.applied.skippedChanged).toHaveLength(1);
    const note = startupPasteNote(second.applied);
    expect(note).not.toContain('No bookings found');
    expect(note).toContain('edits');
    expect(note).toContain('not added');
  });

  it('the ordinary branches of the note are unchanged', () => {
    const base = { items: [], checks: [], skippedDuplicates: [], skippedChanged: [] };
    expect(startupPasteNote({ ...base, items: [{}] } as never)).toContain('Found 1 booking.');
    expect(startupPasteNote({ ...base, items: [{}] } as never)).toContain(
      'Added from your booking confirmation.',
    );
    expect(startupPasteNote({ ...base, items: [{}] } as never)).toContain(
      'They are your Booked plans on the next screen.',
    );
    expect(
      startupPasteNote({ ...base, skippedDuplicates: [{}] } as never),
    ).toContain('already on your trip');
    expect(startupPasteNote(base as never)).toContain('No bookings found in that text.');
  });
});

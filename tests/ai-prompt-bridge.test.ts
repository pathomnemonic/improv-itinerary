import { describe, expect, it } from 'vitest';
import { AI_IMPORT_MARKER, parseTier1, splitAiImportBlocks } from '../src/parse/tier1';
import { AI_PROMPT_EXAMPLE, aiPromptText } from '../src/parse/ai-prompt';
import { applyParsedBookings } from '../src/parse/apply';
import { linkifySegments } from '../src/ui/expansion';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import type { Trip } from '../src/core/types';

// The AI prompt bridge: the prompt in parse/ai-prompt.ts teaches the
// traveler's own AI an import document format, and these tests parse
// the prompt's own worked example through tier 1 and apply, so the
// prompt can never drift from what the parser accepts. Every trip
// and booking below is invented (fictional carrier ZZ, TEST
// references, example.com links); no real itinerary data is used.

const TRIP: Trip = {
  id: 'trip_ai_bridge',
  title: 'Reykjavik and Lisbon sample',
  startDate: '2027-06-12',
  endDate: '2027-06-15',
  destinations: ['Reykjavik', 'Lisbon'],
  createdBy: 'tester',
  createdAtISO: '2027-01-01T00:00:00.000Z',
};

async function makeRepo(): Promise<Repo> {
  const repo = new Repo(new MemoryStore());
  await repo.saveTrip(TRIP);
  return repo;
}

describe('splitAiImportBlocks', () => {
  it('returns null for an ordinary confirmation paste', () => {
    expect(splitAiImportBlocks('Booking reference: TESTF9\nZZ200 Porto (OPO) to Lisbon (LIS)')).toBeNull();
  });

  it('splits the example into four blocks and lifts each Notes section out', () => {
    const blocks = splitAiImportBlocks(AI_PROMPT_EXAMPLE);
    expect(blocks).not.toBeNull();
    expect(blocks!).toHaveLength(4);
    for (const block of blocks!) {
      expect(block.notes).not.toBe('');
      expect(block.text).not.toMatch(/^\s*notes?\s*:/im);
    }
    expect(blocks![0].notes).toContain('https://example.com/bookings/TESTF1');
  });
});

describe('the prompt example parses end to end', () => {
  const result = parseTier1(AI_PROMPT_EXAMPLE, TRIP.destinations);

  it('yields one booking of each kind, in document order', () => {
    expect(result.bookings.map((b) => b.kind)).toEqual(['flight', 'hotel', 'event', 'train']);
  });

  it('reads the flight with its own reference and total', () => {
    const flight = result.bookings[0];
    if (flight.kind !== 'flight') throw new Error('expected flight');
    expect(flight.flightNumber).toBe('ZZ204');
    expect(flight.fromCode).toBe('KEF');
    expect(flight.toCode).toBe('LIS');
    expect(flight.dateIso).toBe('2027-06-12');
    expect(flight.departMin).toBe(520);
    expect(flight.arriveMin).toBe(725);
    expect(flight.reference).toBe('TESTF1');
    expect(flight.totalPaidAmount).toBe(210);
    expect(flight.totalPaidCurrency).toBe('EUR');
  });

  it('reads the stay under its own name and reference, not the flight\'s', () => {
    const stay = result.bookings[1];
    if (stay.kind !== 'hotel') throw new Error('expected hotel');
    expect(stay.propertyName).toBe('Sample Harbour Hotel');
    expect(stay.reference).toBe('TESTH2');
    expect(stay.checkInDate).toBe('2027-06-12');
    expect(stay.checkOutDate).toBe('2027-06-15');
    expect(stay.nights).toBe(3);
    expect(stay.roomType).toBe('Double room, sea view');
    expect(stay.totalPaidAmount).toBe(340);
  });

  it('reads the event with its provider, venue, and times', () => {
    const event = result.bookings[2];
    if (event.kind !== 'event') throw new Error('expected event');
    expect(event.title).toBe('Northern Lights Evening Tour');
    expect(event.provider).toBe('Sample Tours');
    expect(event.venue).toBe('Reykjavik Old Harbour');
    expect(event.dateIso).toBe('2027-06-13');
    expect(event.startMin).toBe(1260);
    expect(event.endMin).toBe(1410);
    expect(event.reference).toBe('TESTE5');
  });

  it('reads the train with its number, stations, and times', () => {
    const train = result.bookings[3];
    if (train.kind !== 'train') throw new Error('expected train');
    expect(train.trainNumber).toBe('412');
    expect(train.fromStation).toBe('Lisbon Santa Apolonia');
    expect(train.toStation).toBe('Porto Campanha');
    expect(train.dateIso).toBe('2027-06-15');
    expect(train.departMin).toBe(570);
    expect(train.arriveMin).toBe(765);
    expect(train.reference).toBe('TESTT3');
  });

  it('stamps each block\'s notes, link included, on its own booking only', () => {
    const [flight, stay, event, train] = result.bookings;
    expect(flight.notes).toContain('https://example.com/bookings/TESTF1');
    expect(flight.notes).toContain('ZZ 208');
    expect(stay.notes).toContain('https://example.com/stays/TESTH2');
    expect(stay.notes).not.toContain('TESTF1');
    expect(event.notes).toContain('https://example.com/tours/TESTE5');
    expect(train.notes).toContain('https://example.com/rail/TESTT3');
  });
});

describe('apply stores the notes on the items', () => {
  it('items carry their notes, and the flight note linkifies in the expansion', async () => {
    const repo = await makeRepo();
    const { bookings } = parseTier1(AI_PROMPT_EXAMPLE, TRIP.destinations);
    const applied = await applyParsedBookings(repo, TRIP, bookings, 'tester');
    expect(applied.items).toHaveLength(4);
    const flight = applied.items.find((i) => i.booking?.subtype === 'flight');
    expect(flight?.notes).toContain('https://example.com/bookings/TESTF1');
    const segments = linkifySegments(flight!.notes);
    expect(segments.some((sg) => sg.kind === 'link' && sg.url === 'https://example.com/bookings/TESTF1')).toBe(true);
    const stay = applied.items.find((i) => i.booking?.subtype === 'hotel');
    expect(stay?.title).toBe('Sample Harbour Hotel');
    expect(stay?.notes).toContain('Sample Central Hotel');
    expect(stay?.costAmount).toBe(340);
  });

  it('reimporting the same document is a duplicate skip, not a change', async () => {
    const repo = await makeRepo();
    const first = parseTier1(AI_PROMPT_EXAMPLE, TRIP.destinations);
    await applyParsedBookings(repo, TRIP, first.bookings, 'tester');
    const second = parseTier1(AI_PROMPT_EXAMPLE, TRIP.destinations);
    const again = await applyParsedBookings(repo, TRIP, second.bookings, 'tester');
    expect(again.items).toHaveLength(0);
    expect(again.skippedDuplicates).toHaveLength(4);
    expect(again.skippedChanged).toHaveLength(0);
  });

  it('a hand edited note still protects the stored copy against a changed reimport', async () => {
    const repo = await makeRepo();
    const first = parseTier1(AI_PROMPT_EXAMPLE, TRIP.destinations);
    const applied = await applyParsedBookings(repo, TRIP, first.bookings, 'tester');
    const flight = applied.items.find((i) => i.booking?.subtype === 'flight')!;
    await repo.saveItem({ ...flight, notes: 'My own note' });
    // The changed reading moves the flight a day later (a date is
    // part of a flight's duplicate identity, so a time only change
    // would identity match and skip as a plain duplicate instead).
    const changed = parseTier1(
      AI_PROMPT_EXAMPLE.replace('Date: 12 June 2027', 'Date: 13 June 2027'),
      TRIP.destinations,
    );
    const again = await applyParsedBookings(repo, TRIP, changed.bookings, 'tester');
    expect(again.skippedChanged.map((b) => b.kind)).toEqual(['flight']);
    const stored = (await repo.listTripItems(TRIP.id)).find((i) => i.id === flight.id);
    expect(stored?.notes).toBe('My own note');
    expect(stored?.startMin).toBe(520);
  });
});

describe('notes cannot corrupt the booking they ride on', () => {
  it('a date written inside a flight note does not move the arrival date', () => {
    const text = [
      AI_IMPORT_MARKER,
      'Flight',
      'Flight number: ZZ 204',
      'From: Reykjavik (KEF)',
      'To: Lisbon (LIS)',
      'Date: 12 June 2027',
      'Departure: 08:40',
      'Arrival: 12:05',
      'Booking reference: TESTF1',
      'Notes: The return on 20 June 2027 is a separate booking. See https://example.com/bookings/TESTF1',
    ].join('\n');
    const { bookings } = parseTier1(text);
    expect(bookings).toHaveLength(1);
    const flight = bookings[0];
    if (flight.kind !== 'flight') throw new Error('expected flight');
    expect(flight.arriveDateIso).toBe('2027-06-12');
    expect(flight.notes).toContain('20 June 2027');
  });

  it('a block that yields no booking contributes nothing, notes included', () => {
    const text = [
      AI_IMPORT_MARKER,
      'Just a paragraph the AI wrote, with no booking lines at all.',
      'Notes: This should vanish.',
      '---',
      'Flight',
      'Flight number: ZZ 204',
      'From: Reykjavik (KEF)',
      'To: Lisbon (LIS)',
      'Date: 12 June 2027',
      'Departure: 08:40',
      'Arrival: 12:05',
      'Booking reference: TESTF1',
    ].join('\n');
    const { bookings } = parseTier1(text);
    expect(bookings).toHaveLength(1);
    expect(bookings[0].notes).toBeUndefined();
  });
});

describe('the other formats the prompt teaches', () => {
  it('a ferry block parses as a transport booking with its notes', () => {
    const text = [
      AI_IMPORT_MARKER,
      'Ferry: Sample Ferries',
      'Route: North Harbour -> South Isle',
      'Date: 16 June 2027',
      'Departure: 10:15',
      'Arrival: 12:45',
      'Booking reference: TESTB4',
      'Notes: The morning sailing leaves the afternoon free. Booking page: https://example.com/ferries/TESTB4',
    ].join('\n');
    const { bookings } = parseTier1(text);
    expect(bookings).toHaveLength(1);
    const ferry = bookings[0];
    if (ferry.kind !== 'transport') throw new Error('expected transport');
    expect(ferry.mode).toBe('ferry');
    expect(ferry.fromName).toBe('North Harbour');
    expect(ferry.toName).toBe('South Isle');
    expect(ferry.dateIso).toBe('2027-06-16');
    expect(ferry.departMin).toBe(615);
    expect(ferry.arriveMin).toBe(765);
    expect(ferry.reference).toBe('TESTB4');
    expect(ferry.notes).toContain('https://example.com/ferries/TESTB4');
  });

  it('an overnight flight written with (+1 day) lands the next day', () => {
    const text = [
      AI_IMPORT_MARKER,
      'Flight',
      'Flight number: ZZ 310',
      'From: Lisbon (LIS)',
      'To: Reykjavik (KEF)',
      'Date: 15 June 2027',
      'Departure: 22:30',
      'Arrival: 01:25 (+1 day)',
      'Booking reference: TESTF7',
      'Notes: The only direct flight that day. Booking page: https://example.com/bookings/TESTF7',
    ].join('\n');
    const { bookings } = parseTier1(text);
    expect(bookings).toHaveLength(1);
    const flight = bookings[0];
    if (flight.kind !== 'flight') throw new Error('expected flight');
    expect(flight.arriveDateIso).toBe('2027-06-16');
    expect(flight.arriveMin).toBe(85);
  });

  it('a stay block with a balance due line reads the amount owed', () => {
    const text = [
      AI_IMPORT_MARKER,
      'Stay',
      'Sample Harbour Hotel',
      'Check in: 12 June 2027',
      'Check out: 15 June 2027',
      'Double room, sea view',
      'Balance due: 96.00 EUR',
      'Booking reference: TESTH2',
      'Notes: Pay the rest at the desk. Manage at https://example.com/stays/TESTH2',
    ].join('\n');
    const { bookings } = parseTier1(text);
    expect(bookings).toHaveLength(1);
    const stay = bookings[0];
    if (stay.kind !== 'hotel') throw new Error('expected hotel');
    expect(stay.balanceDueAmount).toBe(96);
    expect(stay.balanceDueCurrency).toBe('EUR');
  });
});

describe('ordinary pastes are untouched by the block path', () => {
  it('a confirmation without the marker parses whole, with no notes stamped', () => {
    const text = [
      'ZZ Airways booking confirmation',
      'Booking reference: TESTF9',
      'Passenger: Alex Rivera',
      'ZZ200 Porto (OPO) to Lisbon (LIS)',
      'Sat, May 15, 2027 8:00 AM - 9:40 AM',
    ].join('\n');
    const { bookings } = parseTier1(text);
    expect(bookings).toHaveLength(1);
    expect(bookings[0].notes).toBeUndefined();
  });
});

describe('the prompt text', () => {
  it('teaches the marker, the block rule, and the notes and link rules', () => {
    const prompt = aiPromptText(TRIP);
    expect(prompt).toContain('Reykjavik and Lisbon sample');
    expect(prompt).toContain('2027-06-12');
    expect(prompt).toContain(AI_IMPORT_MARKER);
    expect(prompt).toContain('one block per booking');
    expect(prompt).toContain('Notes:');
    expect(prompt).toContain('the link must live in the Notes');
    expect(prompt).toContain(AI_PROMPT_EXAMPLE);
  });

  it('works without a trip', () => {
    const prompt = aiPromptText(null);
    expect(prompt).toContain(AI_IMPORT_MARKER);
    expect(prompt).toContain(AI_PROMPT_EXAMPLE);
  });
});

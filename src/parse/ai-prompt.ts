// The AI prompt bridge: the traveler plans the trip with their own
// AI (ChatGPT, Claude, Gemini, whichever they already use), and this
// prompt is what they paste into that chat. It teaches the AI the
// app's import document format (see splitAiImportBlocks in
// parse/tier1.ts): a marker first line, one block per booking, blocks
// separated by a dash line, and a Notes section closing each block.
//
// The format below is derived from what tier 1 actually reads, and
// the worked example is parsed by the test suite end to end, so the
// prompt can never drift away from the parser: every labeled line in
// the spec is a line a tier 1 rule consumes (flight numbers anchor
// flight chunks, "City (CODE)" pairs give the route, check in and
// check out labels give a stay, the activity labels give an event),
// and every field the parser cannot read is left out.
//
// Bookings carry no link field, so the booking link travels inside
// the block's Notes, where apply stores it as the item's notes and
// the expansion renders and linkifies it. The Notes also carry the
// AI's reasoning and the alternatives it weighed, which is the part
// of a chat plan that a bare confirmation paste always lost.

import { AI_IMPORT_MARKER } from './tier1';
import type { Trip } from '../core/types';

// The worked example, an invented trip (fictional carrier ZZ "Sample
// Air", TEST references, example.com links). It is part of the
// prompt the traveler copies, and the tests parse it through tier 1
// and apply to prove the prompt teaches a format the app accepts.
export const AI_PROMPT_EXAMPLE = [
  AI_IMPORT_MARKER,
  'Flight',
  'Flight number: ZZ 204',
  'From: Reykjavik (KEF)',
  'To: Lisbon (LIS)',
  'Date: 12 June 2027',
  'Departure: 08:40',
  'Arrival: 12:05',
  'Total paid: 210.00 EUR',
  'Booking reference: TESTF1',
  'Notes: Chosen over the evening departure so the first afternoon in Lisbon stays free. The alternative was ZZ 208 landing at 23:40, cheaper but it wastes the evening. Booking page: https://example.com/bookings/TESTF1',
  '---',
  'Stay',
  'Sample Harbour Hotel',
  'Check in: 12 June 2027',
  'Check out: 15 June 2027',
  'Double room, sea view',
  'Total paid: 340.00 EUR',
  'Booking reference: TESTH2',
  'Notes: Picked for the harbour view and a five minute walk from the old town. The cheaper Sample Central Hotel was the alternative, but its rooms face a busy road. Manage the booking at https://example.com/stays/TESTH2',
  '---',
  'Sample Tours',
  'Event: Northern Lights Evening Tour',
  'Venue: Reykjavik Old Harbour',
  'Date: 13 June 2027',
  'Start: 21:00',
  'Finish: 23:30',
  'Booking reference: TESTE5',
  'Notes: Booked for the clearest forecast night. Dress warmly and bring the booking page: https://example.com/tours/TESTE5',
  '---',
  'Train',
  'Sample Rail',
  'Train number: 412',
  'From: Lisbon Santa Apolonia',
  'To: Porto Campanha',
  'Date: 15 June 2027',
  'Depart: 09:30',
  'Arrive: 12:45',
  'Booking reference: TESTT3',
  'Notes: Window seat requested. The later train would have meant missing the afternoon in Porto. Tickets at https://example.com/rail/TESTT3',
].join('\n');

const FORMAT_SPEC = [
  'THE FORMAT',
  'The document\'s first line is exactly:',
  AI_IMPORT_MARKER,
  'Then one block per booking. Blocks are separated by a line containing only ---',
  'Write dates in full, like 12 June 2027. Write times in 24 hour clock, local time where the booking happens. Write each booking reference exactly as issued, in upper case, on its own "Booking reference:" line; if a booking has no reference, leave that line out. Put nothing after the last block.',
  '',
  'A flight block is exactly these lines:',
  'Flight',
  'Flight number: ZZ 204',
  'From: Reykjavik (KEF)',
  'To: Lisbon (LIS)',
  'Date: 12 June 2027',
  'Departure: 08:40',
  'Arrival: 12:05',
  'Total paid: 210.00 EUR',
  'Booking reference: TESTF1',
  'Notes: (see NOTES below)',
  'The airport codes in parentheses are required. One block per flight segment: a round trip is two blocks. If a flight lands the day after it leaves, write the arrival line as "Arrival: 01:25 (+1 day)".',
  '',
  'A stay block is exactly these lines:',
  'Stay',
  'Sample Harbour Hotel',
  'Check in: 12 June 2027',
  'Check out: 15 June 2027',
  'Double room, sea view',
  'Total paid: 340.00 EUR',
  'Booking reference: TESTH2',
  'Notes: (see NOTES below)',
  'The property name stands on its own line. The room description stands on its own line too; leave it out if unknown. If money is still owed at the property, add a line "Balance due: 96.00 EUR" with the amount owed.',
  '',
  'A train block is exactly these lines:',
  'Train',
  'Sample Rail',
  'Train number: 412',
  'From: Lisbon Santa Apolonia',
  'To: Porto Campanha',
  'Date: 15 June 2027',
  'Depart: 09:30',
  'Arrive: 12:45',
  'Booking reference: TESTT3',
  'Notes: (see NOTES below)',
  'The operator name stands on its own line above the train number. The train number is digits only.',
  '',
  'An event or tour block is exactly these lines:',
  'Sample Tours',
  'Event: Northern Lights Evening Tour',
  'Venue: Reykjavik Old Harbour',
  'Date: 13 June 2027',
  'Start: 21:00',
  'Finish: 23:30',
  'Booking reference: TESTE5',
  'Notes: (see NOTES below)',
  'The provider name is the block\'s first line. The Finish line is optional.',
  '',
  'A ferry block is exactly these lines:',
  'Ferry: Sample Ferries',
  'Route: North Harbour -> South Isle',
  'Date: 16 June 2027',
  'Departure: 10:15',
  'Arrival: 12:45',
  'Booking reference: TESTB4',
  'Notes: (see NOTES below)',
  '',
  'NOTES',
  'Every block ends with a Notes section: a line starting "Notes:" followed by, in plain sentences, why this booking was chosen, the alternatives you weighed and why they lost, anything the traveler should double check, and the booking link as a full https:// address. Bookings have no separate link field in the app, so the link must live in the Notes. Keep each block about its own booking only: never mention another booking\'s reference, flight number, or dates inside a block.',
  'Only bookings with a provider (flights, stays, trains, tours, ferries the traveler has booked or will book) get a block. Ideas that are not bookings, like a restaurant to try or a viewpoint to visit, get no block: mention them inside the Notes of that day\'s nearest booking so they are not lost.',
].join('\n');

export type AiPromptTripContext = Pick<Trip, 'title' | 'destinations' | 'startDate' | 'endDate'>;

/**
 * The full prompt the traveler pastes into their own AI chat. With a
 * trip, the prompt names the trip so the AI plans for the right
 * dates and destinations; without one it stays general.
 */
export function aiPromptText(trip?: AiPromptTripContext | null, readinessBlock?: string): string {
  const context = trip
    ? 'I am planning a trip in the Improv Itinerary app: "' +
      trip.title +
      '"' +
      (trip.destinations.length > 0 ? ', destinations ' + trip.destinations.join(', ') : '') +
      ', from ' +
      trip.startDate +
      ' to ' +
      trip.endDate +
      '.'
    : 'I am planning a trip in the Improv Itinerary app.';
  return [
    context +
      ' Help me plan it: ask what you need, suggest an itinerary, and discuss options with me. When the plan is settled, and whenever I ask you to update it, output the bookings as one import document in the format below, inside a single code block, with nothing after it. I will paste that document into the app, so follow the format exactly: the app reads it line by line, and a booking whose lines drift from the format may be skipped.',
    '',
    ...(readinessBlock ? [readinessBlock, ''] : []),
    FORMAT_SPEC,
    '',
    'A complete example document for a different, invented trip:',
    '',
    AI_PROMPT_EXAMPLE,
  ].join('\n');
}

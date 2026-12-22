import type { BookingDetails, Check, Item } from '../src/core/types';

// Shared factories for the checks suites (tests/checks.test.ts and
// tests/checks-loop.test.ts), extracted under audit spot fix S76-2.
// The two suites carried their own copies of check, bookingDetails,
// bookingItem and cancelCheckFor, and the copies had already drifted
// in the defaults the cancellation behavior does not read: the
// check deadline default ('2027-04-01' against '2024-05-01'), the
// booking item's visibility ('private' against 'shared') and
// createdAtISO (2027 dates against 2024 dates). One copy lives here
// now, on the 2027 defaults both suites' cancellation decision
// tests are set in. Every field the decision path reads (the
// booking details, the keep cost figures, and the deadline
// cancelCheckFor sets) is unchanged from both copies, and every
// deadline sensitive call in either suite passes its deadline
// explicitly. All data fictional.

let seq = 0;

export function check(over: Partial<Check> = {}): Check {
  seq += 1;
  return {
    id: 'chk_' + seq,
    tripId: 'trip_1',
    dayId: null,
    itemId: null,
    title: 'Check ' + seq,
    deadline: '2027-04-01',
    done: false,
    createdBy: 'user_1',
    createdAtISO: new Date(Date.UTC(2027, 2, 1) + seq * 1000).toISOString(),
    ...over,
  };
}

export function bookingDetails(over: Partial<BookingDetails> = {}): BookingDetails {
  return {
    subtype: 'hotel',
    provider: 'Fictional Stays',
    reference: 'FICT-123',
    address: '1 Invented Street',
    cutoffs: [],
    checkInDate: '2027-04-10',
    checkOutDate: '2027-04-12',
    nights: 2,
    cancellationDeadlineISO: '2027-04-01',
    cancellationPolicy: 'FICTIONAL POLICY SNIPPET never rendered',
    ...over,
  };
}

export function bookingItem(over: Partial<Item> = {}, details: Partial<BookingDetails> = {}): Item {
  seq += 1;
  return {
    id: 'itm_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'booking',
    title: 'Hotel Fictional',
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: bookingDetails(details),
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 0,
    costAmount: 240,
    costCurrency: 'EUR',
    createdBy: 'user_1',
    visibility: 'private',
    createdAtISO: '2027-03-01T00:00:00.000Z',
    ...over,
  };
}

export function cancelCheckFor(item: Item, over: Partial<Check> = {}): Check {
  return check({
    dayId: item.dayId,
    itemId: item.id,
    title: 'Cancellation deadline: ' + item.title,
    deadline: '2027-04-01',
    generated: true,
    sourceRef: item.id,
    ...over,
  });
}

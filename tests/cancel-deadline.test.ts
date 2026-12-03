import { describe, expect, it } from 'vitest';
import {
  extractCancellationDeadline,
  parseTier1,
  type ParsedFlight,
  type ParsedStay,
} from '../src/parse/tier1';
import { applyParsedBookings } from '../src/parse/apply';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { buildPlanB } from '../src/core/plan-b';
import { dateLabel } from '../src/core/time';
import { sanitizeTripForShare } from '../src/core/share';
import {
  buildFamilyEdition,
  buildInfographicEdition,
  buildPrintEssentials,
  buildSafetyBuddyEdition,
  buildShareItinerary,
  sharePresetSelection,
  type BuddyEditionsInput,
  type EditionsInput,
} from '../src/core/editions';
import type { BookingDetails, Check, Day, Item, Trip } from '../src/core/types';

// Cancellation deadline, end to end: tier 1 extraction from the
// confirmation's own policy wording, the apply step storing it on
// the booking and raising exactly one generated check, the Plan B
// money line, and the share and edition boundaries. Every fixture
// below is fictional: invented properties, carriers, and references.

function stays(text: string): ParsedStay[] {
  return parseTier1(text).bookings.filter((b): b is ParsedStay => b.kind === 'hotel');
}

function flights(text: string): ParsedFlight[] {
  return parseTier1(text).bookings.filter((b): b is ParsedFlight => b.kind === 'flight');
}

function stayText(extraLines: string[]): string {
  return [
    'Harbor Lights Hotel',
    'Check-in: Fri, Mar 12, 2027',
    'Check-out: Sun, Mar 14, 2027',
    '2 nights',
    'Double Room, Sea View',
    ...extraLines,
  ].join('\n');
}

const FLIGHT_TEXT = [
  'ZZ Airways booking confirmation',
  'Booking reference: TESTF9',
  'Passenger: Alex Rivera',
  'ZZ200 Porto (OPO) to Lisbon (LIS)',
  'Sat, May 15, 2027 8:00 AM - 9:40 AM, Terminal 1',
  'Free cancellation until May 10, 2027',
].join('\n');

// ---------------------------------------------------------------------------
// Tier 1 extraction: a cancellation phrase plus a printed date, or nothing.
// ---------------------------------------------------------------------------

describe('cancellation deadline extraction', () => {
  it('reads "Free cancellation until <date>" with a printed time', () => {
    const found = stays(stayText(['Free cancellation until 11:59 PM on Mar 9, 2027']));
    expect(found).toHaveLength(1);
    expect(found[0].cancellationDeadlineISO).toBe('2027-03-09T23:59:00');
    expect(found[0].cancellationPolicy).toBe('Free cancellation until 11:59 PM on Mar 9, 2027');
  });

  it('reads "Free cancellation before <date>" as a date only deadline', () => {
    const found = stays(stayText(['Free cancellation before Mar 9, 2027']));
    expect(found).toHaveLength(1);
    expect(found[0].cancellationDeadlineISO).toBe('2027-03-09');
    expect(found[0].cancellationPolicy).toBe('Free cancellation before Mar 9, 2027');
  });

  it('reads "Cancel before <date>"', () => {
    const found = stays(stayText(['Cancel before Mar 9, 2027 to avoid a charge']));
    expect(found).toHaveLength(1);
    expect(found[0].cancellationDeadlineISO).toBe('2027-03-09');
    expect(found[0].cancellationPolicy).toContain('Cancel before Mar 9, 2027');
  });

  it('reads "Cancellation deadline: <date>"', () => {
    const found = stays(stayText(['Cancellation deadline: Mar 9, 2027']));
    expect(found).toHaveLength(1);
    expect(found[0].cancellationDeadlineISO).toBe('2027-03-09');
    expect(found[0].cancellationPolicy).toBe('Cancellation deadline: Mar 9, 2027');
  });

  it('reads the date on the line after a bare "Cancellation deadline:" label', () => {
    expect(extractCancellationDeadline('Cancellation deadline:\nMar 9, 2027')).toEqual({
      deadlineISO: '2027-03-09',
      policy: 'Cancellation deadline: Mar 9, 2027',
    });
  });

  it('reads a flight confirmation deadline, on the first segment only shape', () => {
    const found = flights(FLIGHT_TEXT);
    expect(found).toHaveLength(1);
    expect(found[0].cancellationDeadlineISO).toBe('2027-05-10');
    expect(found[0].cancellationPolicy).toBe('Free cancellation until May 10, 2027');
  });

  it('sets nothing when the confirmation has no cancellation wording', () => {
    const found = stays(stayText(['Total paid: USD 240.00']));
    expect(found).toHaveLength(1);
    expect(found[0].cancellationDeadlineISO).toBeUndefined();
    expect(found[0].cancellationPolicy).toBeUndefined();
    expect(extractCancellationDeadline('Total paid: USD 240.00')).toBeNull();
  });

  it('sets nothing for relative wording with no calendar date', () => {
    // A duration is never turned into a deadline: there is no printed
    // date to anchor it to, and guessing one would invent a deadline.
    expect(
      extractCancellationDeadline('You can cancel within 48 hours of booking.'),
    ).toBeNull();
    expect(
      extractCancellationDeadline('Free cancellation within 48 hours of booking'),
    ).toBeNull();
    const found = stays(stayText(['Free cancellation within 48 hours of booking']));
    expect(found[0].cancellationDeadlineISO).toBeUndefined();
    expect(found[0].cancellationPolicy).toBeUndefined();
  });

  it('sets nothing when two printed deadlines disagree', () => {
    const found = stays(
      stayText(['Free cancellation until Mar 9, 2027', 'Cancel before Mar 8, 2027']),
    );
    expect(found[0].cancellationDeadlineISO).toBeUndefined();
  });

  // Cross review finding 1: a time counts only when it attaches to
  // the deadline wording. An unrelated time elsewhere on the phrase
  // line (a check in time after the date) is ignored and the deadline
  // stays date only, rather than borrowing that time.
  it('ignores an unrelated time printed after the date on the phrase line', () => {
    expect(
      extractCancellationDeadline('Free cancellation until Mar 9, 2027, check-in from 3:00 PM'),
    ).toEqual({
      deadlineISO: '2027-03-09',
      policy: 'Free cancellation until Mar 9, 2027, check-in from 3:00 PM',
    });
    const found = stays(
      stayText(['Free cancellation until Mar 9, 2027, check-in from 3:00 PM']),
    );
    expect(found[0].cancellationDeadlineISO).toBe('2027-03-09');
  });

  it('keeps a time printed immediately after the date', () => {
    expect(
      extractCancellationDeadline('Free cancellation until Mar 9, 2027 at 11:59 PM')?.deadlineISO,
    ).toBe('2027-03-09T23:59:00');
    expect(
      extractCancellationDeadline('Free cancellation before Mar 9, 2027, 11:59 PM')?.deadlineISO,
    ).toBe('2027-03-09T23:59:00');
  });

  it('keeps a time stated directly after the until phrase, ahead of the date', () => {
    expect(
      extractCancellationDeadline(
        'Free cancellation until 11:59 PM on the evening of Mar 9, 2027',
      )?.deadlineISO,
    ).toBe('2027-03-09T23:59:00');
  });

  // Cross review finding 2: the date must belong to the cancellation
  // phrase's own segment. A date governed by another label, or in a
  // later segment of the same line, never counts.
  it('sets nothing when the only date belongs to another labeled field', () => {
    expect(
      extractCancellationDeadline(
        'Free cancellation until further notice; guest date of birth: Mar 9, 1990',
      ),
    ).toBeNull();
    expect(
      extractCancellationDeadline(
        'Free cancellation until further notice, departure: Mar 9, 2027',
      ),
    ).toBeNull();
    const found = stays(
      stayText(['Free cancellation until further notice; guest date of birth: Mar 9, 1990']),
    );
    expect(found[0].cancellationDeadlineISO).toBeUndefined();
  });

  it('sets nothing when the only date sits in a later sentence on the line', () => {
    expect(
      extractCancellationDeadline('Free cancellation until further notice. Rooms face Mar 9, 2027'),
    ).toBeNull();
  });

  it('reads the date in the phrase segment ahead of a later labeled field', () => {
    expect(
      extractCancellationDeadline('Free cancellation until Mar 9, 2027; after that a fee applies'),
    ).toEqual({
      deadlineISO: '2027-03-09',
      policy: 'Free cancellation until Mar 9, 2027',
    });
  });

  // Cross review finding 4: the snippet is built around the phrase
  // plus date segment, not sliced from the start of the raw line, so
  // a long preamble cannot cut the date out of the quoted policy.
  it('quotes the phrase segment even when the line starts far before it', () => {
    const preamble =
      'Thank you for booking with us and we hope you enjoy a wonderful stay at our ' +
      'property near the harbor and the old town markets and the ferry landing and ' +
      'the lighthouse point and the morning fish market and the gardens beyond it ';
    const line = preamble + 'Free cancellation before Mar 9, 2027';
    expect(line.length).toBeGreaterThan(200);
    expect(extractCancellationDeadline(line)).toEqual({
      deadlineISO: '2027-03-09',
      policy: 'Free cancellation before Mar 9, 2027',
    });
  });

  it('drops the snippet rather than quote a fragment when the segment exceeds the cap', () => {
    const line =
      'Free cancellation before Mar 9, 2027 and the rest of this policy sentence ' +
      'keeps going with more words about charges and fees and conditions '.repeat(4);
    const found = extractCancellationDeadline(line);
    expect(found?.deadlineISO).toBe('2027-03-09');
    expect(found?.policy).toBe('');
  });

  // Cross review finding 8: agreement between candidate lines is
  // judged at date level. The same date stated timed on one line and
  // untimed on another is one deadline, and it keeps its time.
  it('accepts one date stated timed on one line and untimed on another', () => {
    const found = stays(
      stayText([
        'Free cancellation until 11:59 PM on Mar 9, 2027',
        'Free cancellation before Mar 9, 2027',
      ]),
    );
    expect(found[0].cancellationDeadlineISO).toBe('2027-03-09T23:59:00');
    expect(found[0].cancellationPolicy).toBe(
      'Free cancellation until 11:59 PM on Mar 9, 2027',
    );
  });

  it('keeps the date only when the same date carries two different times', () => {
    const found = stays(
      stayText([
        'Free cancellation until 11:59 PM on Mar 9, 2027',
        'Cancel by 3:00 PM on Mar 9, 2027',
      ]),
    );
    expect(found[0].cancellationDeadlineISO).toBe('2027-03-09');
  });

  // -----------------------------------------------------------------------
  // fix/cancellation-segment-time-spans (GPT 9): a dot inside a time
  // span (18.30, 6.30 pm) must not cut the segment, exactly as a dot
  // inside a date span already does not.
  // -----------------------------------------------------------------------
  it('spares the dot inside a dot time span so the deadline keeps its time', () => {
    // "Free cancellation until 9 March 2027 at 18.30" — the dot in
    // 18.30 is a time separator, not a sentence boundary.
    const result = extractCancellationDeadline(
      'Free cancellation until 9 March 2027 at 18.30',
    );
    expect(result).not.toBeNull();
    expect(result!.deadlineISO).toBe('2027-03-09T18:30:00');
    expect(result!.policy).toBe('Free cancellation until 9 March 2027 at 18.30');
  });

  it('spares the dot inside a dot time span with AM/PM suffix', () => {
    const result = extractCancellationDeadline(
      'Free cancellation until 9 March 2027 at 6.30 pm',
    );
    // 6.30 pm = 18:30
    expect(result).not.toBeNull();
    // The dot time "6.30" should be kept; the segment should not be
    // cut at the dot.  The time may or may not attach (depending on
    // whether the scanner reads dot+pm), but the date must survive.
    expect(result!.deadlineISO).toMatch(/^2027-03-09/);
    expect(result!.policy).toContain('6.30');
  });

  it('keeps the time before date variant with a dot time', () => {
    // "Free cancellation until 18.30 on 9 March 2027" — without the
    // fix, the segment ended at the dot inside 18.30, losing the
    // candidate entirely (no date in the truncated segment).
    const result = extractCancellationDeadline(
      'Free cancellation until 18.30 on 9 March 2027',
    );
    expect(result).not.toBeNull();
    expect(result!.deadlineISO).toBe('2027-03-09T18:30:00');
    expect(result!.policy).toContain('18.30');
    expect(result!.policy).toContain('9 March 2027');
  });

  it('keeps a dot time on a stay confirmation end to end', () => {
    const found = stays(
      stayText(['Free cancellation until 9 March 2027 at 18.30']),
    );
    expect(found).toHaveLength(1);
    expect(found[0].cancellationDeadlineISO).toBe('2027-03-09T18:30:00');
    expect(found[0].cancellationPolicy).toContain('18.30');
  });
});

// ---------------------------------------------------------------------------
// Combined pastes: each booking kind reads its own section (cross
// review finding 5). Two different deadlines, one per section, both
// land; the global extractor's disagreement rule applies inside one
// booking's own section only.
// ---------------------------------------------------------------------------

function combinedText(flightPolicy: string[], stayPolicy: string[], stayFirst = false): string {
  const flightSection = [
    'ZZ Airways booking confirmation',
    'Booking reference: TESTF9',
    'Passenger: Alex Rivera',
    'ZZ200 Porto (OPO) to Lisbon (LIS)',
    'Sat, May 15, 2027 8:00 AM - 9:40 AM, Terminal 1',
    ...flightPolicy,
  ];
  const staySection = [
    'Harbor Lights Hotel',
    'Check-in: Fri, Mar 12, 2027',
    'Check-out: Sun, Mar 14, 2027',
    '2 nights',
    'Double Room, Sea View',
    ...stayPolicy,
  ];
  return (stayFirst ? [...staySection, '', ...flightSection] : [...flightSection, '', ...staySection]).join('\n');
}

describe('cancellation deadline in a combined flight and stay paste', () => {
  it('gives each booking the deadline printed in its own section', () => {
    const text = combinedText(
      ['Free cancellation until May 10, 2027'],
      ['Free cancellation before May 12, 2027'],
    );
    expect(flights(text)[0].cancellationDeadlineISO).toBe('2027-05-10');
    expect(flights(text)[0].cancellationPolicy).toBe('Free cancellation until May 10, 2027');
    expect(stays(text)[0].cancellationDeadlineISO).toBe('2027-05-12');
    expect(stays(text)[0].cancellationPolicy).toBe('Free cancellation before May 12, 2027');
  });

  it('gives each booking its own section deadline when the stay section comes first', () => {
    const text = combinedText(
      ['Free cancellation until May 10, 2027'],
      ['Free cancellation before May 12, 2027'],
      true,
    );
    expect(flights(text)[0].cancellationDeadlineISO).toBe('2027-05-10');
    expect(stays(text)[0].cancellationDeadlineISO).toBe('2027-05-12');
  });

  it('yields nothing for a booking whose own section states two deadlines', () => {
    const text = combinedText(
      ['Free cancellation until May 10, 2027', 'Cancel before May 11, 2027'],
      ['Free cancellation before May 12, 2027'],
    );
    expect(flights(text)[0].cancellationDeadlineISO).toBeUndefined();
    expect(stays(text)[0].cancellationDeadlineISO).toBe('2027-05-12');
  });
});

// ---------------------------------------------------------------------------
// Apply: stored on the booking, and exactly one generated check.
// ---------------------------------------------------------------------------

const TRIP: Trip = {
  id: 'trip_cancel',
  title: 'Fictional cancellation trip',
  startDate: '2027-03-12',
  endDate: '2027-03-14',
  destinations: [],
  createdBy: 'tester',
  createdAtISO: '2027-01-01T00:00:00.000Z',
};

async function newRepo(): Promise<Repo> {
  const store = new MemoryStore();
  await store.init();
  return new Repo(store);
}

describe('applyParsedBookings cancellation deadline', () => {
  it('stores the deadline and policy on the booking and creates one linked check', async () => {
    const repo = await newRepo();
    const parsed = stays(stayText(['Free cancellation before Mar 9, 2027']));
    const result = await applyParsedBookings(repo, TRIP, parsed, 'tester');
    expect(result.items).toHaveLength(1);
    const item = result.items[0];
    expect(item.booking?.cancellationDeadlineISO).toBe('2027-03-09');
    expect(item.booking?.cancellationPolicy).toBe('Free cancellation before Mar 9, 2027');

    expect(result.checks).toHaveLength(1);
    const check = result.checks[0];
    expect(check.title).toBe('Cancellation deadline: Harbor Lights Hotel');
    expect(check.deadline).toBe('2027-03-09');
    expect(check.itemId).toBe(item.id);
    expect(check.dayId).toBe(item.dayId);
    expect(check.generated).toBe(true);
    expect(check.sourceRef).toBe(item.id);
    expect(check.done).toBe(false);
  });

  it('creates exactly one check across a double apply of the same confirmation', async () => {
    const repo = await newRepo();
    const text = stayText(['Cancellation deadline: Mar 9, 2027']);
    const first = await applyParsedBookings(repo, TRIP, parseTier1(text).bookings, 'tester');
    expect(first.checks).toHaveLength(1);
    const second = await applyParsedBookings(repo, TRIP, parseTier1(text).bookings, 'tester');
    // The second apply is a duplicate booking: skipped, no new item,
    // and no second cancellation check.
    expect(second.items).toHaveLength(0);
    expect(second.skippedDuplicates).toHaveLength(1);
    const stored = await repo.listChecks(TRIP.id);
    const cancelChecks = stored.filter((c) => c.title.startsWith('Cancellation deadline:'));
    expect(cancelChecks).toHaveLength(1);
    expect(cancelChecks[0].id).toBe(first.checks[0].id);
  });

  it('lands a timed deadline on the check as its calendar date', async () => {
    const repo = await newRepo();
    const parsed = stays(stayText(['Free cancellation until 11:59 PM on Mar 9, 2027']));
    const result = await applyParsedBookings(repo, TRIP, parsed, 'tester');
    expect(result.items[0].booking?.cancellationDeadlineISO).toBe('2027-03-09T23:59:00');
    expect(result.checks).toHaveLength(1);
    expect(result.checks[0].deadline).toBe('2027-03-09');
  });

  it('mints no check for a deadline that matches the digit shape but is not a real date', async () => {
    const repo = await newRepo();
    const parsed = stays(stayText(['Free cancellation before Mar 9, 2027']));
    // A malformed reading carrying an impossible date: the booking
    // still applies, but no check can be raised on a day that does
    // not exist.
    const broken = [{ ...parsed[0], cancellationDeadlineISO: '2027-13-40' }];
    const result = await applyParsedBookings(repo, TRIP, broken, 'tester');
    expect(result.items).toHaveLength(1);
    expect(result.checks).toHaveLength(0);
    const stored = (await repo.listChecks(TRIP.id)).filter((c) =>
      c.title.startsWith('Cancellation deadline:'),
    );
    expect(stored).toHaveLength(0);
  });

  // Cross review finding 6: the dedupe guard must survive a drop
  // and reapply. A reapply mints a new item id, so keying the guard
  // on the old item id can never match; dedupe is on booking
  // identity plus deadline, whatever state the old check is in.
  it('creates no second check when a dropped booking is reapplied past a done check', async () => {
    const repo = await newRepo();
    const text = stayText(['Free cancellation before Mar 9, 2027']);
    const first = await applyParsedBookings(repo, TRIP, parseTier1(text).bookings, 'tester');
    expect(first.checks).toHaveLength(1);
    await repo.saveCheck({ ...first.checks[0], done: true });
    await repo.saveItem({ ...first.items[0], status: 'dropped' });

    const second = await applyParsedBookings(repo, TRIP, parseTier1(text).bookings, 'tester');
    // The dropped booking is not a duplicate, so it is applied again
    // under a new item id, but its cancellation check is not minted
    // a second time.
    expect(second.items).toHaveLength(1);
    expect(second.items[0].id).not.toBe(first.items[0].id);
    expect(second.checks).toHaveLength(0);
    const stored = (await repo.listChecks(TRIP.id)).filter((c) =>
      c.title.startsWith('Cancellation deadline:'),
    );
    expect(stored).toHaveLength(1);
    expect(stored[0].id).toBe(first.checks[0].id);
    expect(stored[0].done).toBe(true);
  });

  it('creates no second check when a dropped booking is reapplied past an open check', async () => {
    const repo = await newRepo();
    const text = stayText(['Free cancellation before Mar 9, 2027']);
    const first = await applyParsedBookings(repo, TRIP, parseTier1(text).bookings, 'tester');
    await repo.saveItem({ ...first.items[0], status: 'dropped' });
    const second = await applyParsedBookings(repo, TRIP, parseTier1(text).bookings, 'tester');
    expect(second.items).toHaveLength(1);
    expect(second.checks).toHaveLength(0);
    const stored = (await repo.listChecks(TRIP.id)).filter((c) =>
      c.title.startsWith('Cancellation deadline:'),
    );
    expect(stored).toHaveLength(1);
  });

  it('creates its own check for a genuinely different deadline on the same booking', async () => {
    const repo = await newRepo();
    const first = await applyParsedBookings(
      repo, TRIP, parseTier1(stayText(['Free cancellation before Mar 9, 2027'])).bookings, 'tester',
    );
    await repo.saveItem({ ...first.items[0], status: 'dropped' });
    const second = await applyParsedBookings(
      repo, TRIP, parseTier1(stayText(['Free cancellation before Mar 8, 2027'])).bookings, 'tester',
    );
    expect(second.items).toHaveLength(1);
    expect(second.checks).toHaveLength(1);
    expect(second.checks[0].deadline).toBe('2027-03-08');
    const stored = (await repo.listChecks(TRIP.id)).filter((c) =>
      c.title.startsWith('Cancellation deadline:'),
    );
    expect(stored).toHaveLength(2);
  });

  it('creates no cancellation check when the booking carries no deadline', async () => {
    const repo = await newRepo();
    const parsed = stays(stayText(['Total paid: USD 240.00']));
    const result = await applyParsedBookings(repo, TRIP, parsed, 'tester');
    expect(result.items[0].booking?.cancellationDeadlineISO).toBeUndefined();
    expect(result.checks).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Plan B: the money line states the deadline and the snippet as written.
// ---------------------------------------------------------------------------

const DAY1: Day = { id: 'day_1', tripId: TRIP.id, date: '2027-03-12', title: 'Arrival', note: '' };

function makeBooking(overrides: Partial<BookingDetails> = {}): BookingDetails {
  return { subtype: 'hotel', provider: 'TestStays', reference: '', address: '', cutoffs: [], ...overrides };
}

function hotelItem(booking: Partial<BookingDetails>): Item {
  return {
    id: 'item_stay',
    tripId: TRIP.id,
    dayId: DAY1.id,
    kind: 'booking',
    title: 'Harbor Lights Hotel',
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: makeBooking(booking),
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 10,
    costAmount: null,
    costCurrency: null,
    createdBy: 'tester',
    visibility: 'private',
    createdAtISO: '2027-01-01T00:00:00.000Z',
  };
}

describe('Plan B cancellation money line', () => {
  it('states the deadline and the policy snippet as written', () => {
    const booking = hotelItem({
      cancellationDeadlineISO: '2027-03-09',
      cancellationPolicy: 'Free cancellation before Mar 9, 2027',
    });
    const plan = buildPlanB({ booking, days: [DAY1], items: [booking], checks: [] });
    const expected =
      'Cancellation deadline: ' + dateLabel('2027-03-09') +
      '. Policy as written: Free cancellation before Mar 9, 2027.';
    expect(plan?.moneyLine).toBe(expected);
    expect(plan?.lines).toContain(expected);
    // No refund eligibility verdict is ever stated.
    expect(plan?.moneyLine?.toLowerCase()).not.toContain('refund');
    expect(plan?.moneyLine?.toLowerCase()).not.toContain('eligible');
  });

  it('renders a timed deadline as the printed local date and time, never shifted or zoned', () => {
    // Cross review probe (Q3): the stored ISO carries no zone, it is
    // the confirmation's local wall time. Rendering it through a
    // Date/UTC conversion shifted 11:59 PM Mar 9 to "Mar 10, 2027,
    // 6:59 AM UTC" under America/Phoenix, contradicting the policy
    // snippet quoted in the same line.
    const booking = hotelItem({
      cancellationDeadlineISO: '2027-03-09T23:59:00',
      cancellationPolicy: 'Free cancellation until 11:59 PM on Mar 9, 2027',
    });
    const plan = buildPlanB({ booking, days: [DAY1], items: [booking], checks: [] });
    expect(plan?.moneyLine).toContain(dateLabel('2027-03-09'));
    expect(plan?.moneyLine).toContain('11:59 PM');
    expect(plan?.moneyLine).not.toContain('UTC');
    expect(plan?.moneyLine).not.toContain(dateLabel('2027-03-10'));
  });

  it('states a policy only booking from its snippet, and nothing when neither is carried', () => {
    const policyOnly = hotelItem({ cancellationPolicy: 'Cancellation deadline: Mar 9, 2027' });
    const plan = buildPlanB({ booking: policyOnly, days: [DAY1], items: [policyOnly], checks: [] });
    expect(plan?.moneyLine).toBe('Policy as written: Cancellation deadline: Mar 9, 2027.');

    const bare = hotelItem({});
    const barePlan = buildPlanB({ booking: bare, days: [DAY1], items: [bare], checks: [] });
    expect(barePlan?.moneyLine).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Share and editions: the BookingDetails fields are in no allowlist,
// and neither is the policy snippet, in any payload. The generated
// check is a Check record, not a booking field: it stays out of
// every shared payload too, and appears only in print essentials,
// the traveler's own complete paper backup, which by design already
// carries booking references, costs, and open checks (cross review
// finding 7: print carrying the check title and deadline date is
// correct and intended). These tests build the real post apply
// state (booking plus its generated check), not an empty check list.
// ---------------------------------------------------------------------------

describe('cancellation deadline shares and editions boundary', () => {
  const POLICY = 'Free cancellation before Mar 9, 2027';
  const CHECK_TITLE = 'Cancellation deadline: Harbor Lights Inn';
  // The applied stay's property is an inn, not a hotel: the legacy
  // stay parser records the provider as "Hotel", and the family
  // edition's needle scan fails closed when a title embeds the
  // provider word, which would mask the boundary under test here.
  const APPLIED_TEXT = [
    'Harbor Lights Inn',
    'Check-in: Fri, Mar 12, 2027',
    'Check-out: Sun, Mar 14, 2027',
    '2 nights',
    'Double Room, Sea View',
    POLICY,
  ].join('\n');

  async function appliedState(): Promise<{ days: Day[]; item: Item; checks: Check[]; checkTitle: string }> {
    const repo = await newRepo();
    const result = await applyParsedBookings(
      repo, TRIP, parseTier1(APPLIED_TEXT).bookings, 'tester',
    );
    const days = await repo.listDays(TRIP.id);
    const checks = await repo.listChecks(TRIP.id);
    expect(result.items).toHaveLength(1);
    expect(checks).toHaveLength(1);
    expect(checks[0].title).toBe(CHECK_TITLE);
    return { days, item: result.items[0], checks, checkTitle: checks[0].title };
  }

  it('never reaches the sanitized share', async () => {
    const { days, item, checkTitle } = await appliedState();
    // The shared share view only publishes shared items.
    const sharedItem: Item = { ...item, visibility: 'shared' };
    const share = sanitizeTripForShare(TRIP, days, [sharedItem]);
    const json = JSON.stringify(share);
    expect(json).not.toContain('cancellation');
    expect(json).not.toContain(checkTitle);
    expect(json).not.toContain(POLICY);
    expect(json).not.toContain('2027-03-09');
  });

  it('never reaches the family, buddy, infographic, or configurable share payloads', async () => {
    const { days, item, checks, checkTitle } = await appliedState();
    const input: EditionsInput = { trip: TRIP, days, items: [item], checks };
    const buddy: BuddyEditionsInput = { ...input, emergencyContacts: [] };
    const payloads = [
      JSON.stringify(buildFamilyEdition(input)),
      JSON.stringify(buildSafetyBuddyEdition(buddy)),
      JSON.stringify(buildShareItinerary(buddy, sharePresetSelection('everything'))),
      JSON.stringify(buildShareItinerary(buddy, sharePresetSelection('buddy'))),
      JSON.stringify(buildShareItinerary(buddy, sharePresetSelection('family'))),
      JSON.stringify(buildInfographicEdition(TRIP, days, [{ ...item, visibility: 'shared' }])),
    ];
    for (const json of payloads) {
      expect(json).not.toContain(checkTitle);
      expect(json).not.toContain('cancellationDeadline');
      expect(json).not.toContain('cancellationPolicy');
      expect(json).not.toContain(POLICY);
      expect(json).not.toContain('2027-03-09');
    }
  });

  it('appears in print essentials as the generated check, without the snippet or field names', async () => {
    const repo = await newRepo();
    const result = await applyParsedBookings(
      repo, TRIP, parseTier1(APPLIED_TEXT).bookings, 'tester',
    );
    const days = await repo.listDays(TRIP.id);
    const checks = await repo.listChecks(TRIP.id);
    const buddy: BuddyEditionsInput = {
      trip: TRIP, days, items: result.items, checks, emergencyContacts: [],
    };
    const json = JSON.stringify(buildPrintEssentials(buddy));
    // By design: print is the traveler's own complete paper backup
    // and carries open checks, this one included.
    expect(json).toContain(CHECK_TITLE);
    expect(json).toContain('2027-03-09');
    // Never, in any payload including print: the policy snippet and
    // the internal field names.
    expect(json).not.toContain(POLICY);
    expect(json).not.toContain('cancellationDeadline');
    expect(json).not.toContain('cancellationPolicy');
  });
});

import { describe, expect, it } from 'vitest';
import type { BookingCutoff, BookingDetails, Day, Item } from '../src/core/types';
import { checkInCutoffFor, legCardFor } from '../src/ui/leg-card';

let seq = 0;

function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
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
    createdAtISO: '2026-11-01T00:00:00Z',
    ...overrides,
  };
}

function flightBooking(overrides: Partial<BookingDetails> = {}): BookingDetails {
  return {
    subtype: 'flight',
    provider: 'Test Air',
    reference: 'TESTF1',
    address: '',
    cutoffs: [],
    carrierName: 'Test Air',
    flightNumber: 'TA100',
    fromCode: 'BKK',
    fromCity: 'Bangkok',
    toCode: 'HAN',
    toCity: 'Hanoi',
    terminal: '1',
    departureUtc: '2027-01-10T04:00:00Z',
    arrivalUtc: '2027-01-10T06:30:00Z',
    ...overrides,
  };
}

function makeFlight(overrides: Partial<Item> = {}): Item {
  return makeItem({
    kind: 'booking',
    title: 'TA100 to Hanoi',
    startMin: 660,
    endMin: 810,
    booking: flightBooking(),
    ...overrides,
  });
}

describe('checkInCutoffFor', () => {
  it('selects the cutoff whose label says check in, among others', () => {
    const cutoffs: BookingCutoff[] = [
      { label: 'Seat', atISO: '14A' },
      { label: 'Online check-in opens', atISO: '2027-01-09T04:00:00Z' },
      { label: 'Boarding', atISO: '2027-01-10T03:20:00Z' },
    ];
    expect(checkInCutoffFor(cutoffs)?.label).toBe('Online check-in opens');
  });

  it('matches hyphenated and closed spellings', () => {
    expect(checkInCutoffFor([{ label: 'Check-in closes', atISO: 'x' }])?.label).toBe(
      'Check-in closes',
    );
    expect(checkInCutoffFor([{ label: 'Checkin deadline', atISO: 'x' }])?.label).toBe(
      'Checkin deadline',
    );
  });

  it('returns null when no cutoff is a check in cutoff, never a guess', () => {
    expect(
      checkInCutoffFor([
        { label: 'Seat', atISO: '14A' },
        { label: 'Boarding', atISO: '2027-01-10T03:20:00Z' },
      ]),
    ).toBeNull();
    expect(checkInCutoffFor([])).toBeNull();
  });
});

describe('legCardFor', () => {
  it('carries route, cities, and terminal from the booking', () => {
    const flight = makeFlight();
    const card = legCardFor(flight, [flight]);
    expect(card.fromCode).toBe('BKK');
    expect(card.toCity).toBe('Hanoi');
    expect(card.routeLine).toBe('Bangkok (BKK) → Hanoi (HAN)');
    expect(card.terminal).toBe('1');
  });

  it('names the previous and onward items on the same day', () => {
    const before = makeItem({ title: 'Breakfast at the hostel', startMin: 480, endMin: 540 });
    const flight = makeFlight();
    const after = makeItem({ title: 'Check in at the hotel', startMin: 900, endMin: 930 });
    const dropped = makeItem({
      title: 'Dropped idea',
      startMin: 700,
      status: 'dropped',
    });
    const card = legCardFor(flight, [before, flight, after, dropped]);
    expect(card.previous?.title).toBe('Breakfast at the hostel');
    expect(card.onward?.title).toBe('Check in at the hotel');
  });

  it('finds the onward item on the next day only when days are supplied', () => {
    const flight = makeFlight();
    const nextDayItem = makeItem({
      dayId: 'day_2',
      title: 'Old Quarter walk',
      startMin: 540,
      endMin: 660,
    });
    const days: Day[] = [
      { id: 'day_1', tripId: 'trip_1', date: '2027-01-10', title: '', note: '' },
      { id: 'day_2', tripId: 'trip_1', date: '2027-01-11', title: '', note: '' },
    ];
    expect(legCardFor(flight, [flight, nextDayItem]).onward).toBeNull();
    expect(legCardFor(flight, [flight, nextDayItem], { days }).onward?.title).toBe(
      'Old Quarter walk',
    );
  });

  it('leave by is the honest word unknown when travel time is not supplied', () => {
    const flight = makeFlight();
    const card = legCardFor(flight, [flight]);
    expect(card.leaveBy?.status).toBe('unknown');
    if (card.leaveBy?.status === 'unknown') {
      expect(card.leaveBy.reason).toBe('travel-time-unknown');
    }
    expect(card.leaveByLine).toBe('unknown');
  });

  it('leave by is computed from leaveby.ts when travel minutes are supplied', () => {
    const flight = makeFlight();
    // Departure 04:00 UTC, travel 30 min, international flight buffer
    // 180 min: leave by 00:30 UTC.
    const card = legCardFor(flight, [flight], { travelMin: 30, nowUtcMs: 0 });
    expect(card.leaveBy?.status).toBe('on-time');
    if (card.leaveBy?.status === 'on-time' || card.leaveBy?.status === 'late') {
      expect(card.leaveBy.leaveByUtc).toBe('2027-01-10T00:30:00.000Z');
    }
    expect(card.leaveByLine).toBe('Leave by 12:30 AM UTC');
  });

  it('surfaces the check in cutoff from the booking', () => {
    const flight = makeFlight({
      booking: flightBooking({
        cutoffs: [
          { label: 'Seat', atISO: '14A' },
          { label: 'Check-in closes', atISO: '2027-01-10T03:00:00Z' },
        ],
      }),
    });
    const card = legCardFor(flight, [flight]);
    expect(card.checkInCutoff?.atISO).toBe('2027-01-10T03:00:00Z');
  });
});

describe('legCardFor: leave by day qualifier (slice 12, claim 1)', () => {
  it('names the day before when the all in lead pushes the leave by past midnight', () => {
    // 01:00 departure, 180 minute all in lead: leave by is 22:00 on
    // the previous day, and must not read as 22:00 today.
    const flight = makeFlight({ startMin: 60, endMin: 210, leaveByBufferMin: 180 });
    const card = legCardFor(flight, [flight], { nowMin: 0 });
    expect(card.leaveByLine).toBe('Leave by 10:00 PM, the day before');
  });

  it('names the day before on the UTC path when the instant falls on the previous UTC day', () => {
    // Departure 04:00 UTC, travel 30, buffer scaled by plenty pacing
    // to 270: leave by 23:00 UTC the day before departure.
    const flight = makeFlight();
    const card = legCardFor(flight, [flight], { travelMin: 30, nowUtcMs: 0, pacing: 'plenty' });
    expect(card.leaveByLine).toBe('Leave by 11:00 PM UTC, the day before');
  });

  it('leaves an in day leave by exactly as before', () => {
    const flight = makeFlight({ startMin: 520, endMin: 680, leaveByBufferMin: 150 });
    const card = legCardFor(flight, [flight], { nowMin: 0 });
    expect(card.leaveByLine).toBe('Leave by 6:10 AM');
  });
});

describe('legCardFor: unknown now omits the judgment (slice 12, claim 7)', () => {
  it('does not claim a passed leave by is still ahead when nowMin is not supplied', () => {
    // Leave by 6:10 AM. With no now supplied the old code fabricated
    // midnight and reported the traveler on time with 370 minutes to
    // spare, whatever the real time was.
    const flight = makeFlight({ startMin: 520, endMin: 680, leaveByBufferMin: 150 });
    const card = legCardFor(flight, [flight]);
    expect(card.leaveByLine).toBe('Leave by 6:10 AM');
    expect(card.leaveBy?.status).toBe('now-unknown');
    if (card.leaveBy?.status === 'now-unknown') {
      expect(card.leaveBy.leaveByMin).toBe(370);
      expect(card.leaveBy.minutesUntilLeave).toBeNull();
      expect(card.leaveBy.overrunMin).toBeNull();
    }
  });

  it('keeps the engine judgment when nowMin is supplied', () => {
    const flight = makeFlight({ startMin: 520, endMin: 680, leaveByBufferMin: 150 });
    const ahead = legCardFor(flight, [flight], { nowMin: 300 });
    expect(ahead.leaveBy?.status).toBe('on-time');
    const passed = legCardFor(flight, [flight], { nowMin: 400 });
    expect(passed.leaveBy?.status).toBe('late');
  });

  it('does not claim a passed UTC leave by is still ahead when nowUtcMs is not supplied', () => {
    const flight = makeFlight();
    const card = legCardFor(flight, [flight], { travelMin: 30 });
    expect(card.leaveByLine).toBe('Leave by 12:30 AM UTC');
    expect(card.leaveBy?.status).toBe('now-unknown');
  });

  it('keeps the engine judgment when nowUtcMs is supplied, including a real 0', () => {
    const flight = makeFlight();
    const card = legCardFor(flight, [flight], { travelMin: 30, nowUtcMs: 0 });
    expect(card.leaveBy?.status).toBe('on-time');
  });
});

describe('legCardFor: leave by agrees with the Next card', () => {
  it('reads the all in lead when travel time is not supplied, never unknown', () => {
    // The phase 1 capture flight: start 8:40 AM, all in lead 150,
    // so the Next card reads "Leave by 6:10 AM". The leg card must
    // read the same minute from the same derivation.
    const flight = makeFlight({ startMin: 520, endMin: 680, leaveByBufferMin: 150 });
    const card = legCardFor(flight, [flight]);
    expect(card.leaveBy?.status).not.toBe('unknown');
    expect(card.leaveByLine).toBe('Leave by 6:10 AM');
    expect(card.leaveByWhyLine).toBe(
      'Leave by 6:10 AM: travel time unknown + 2 hours 30 minutes standard buffer (buffer set for this stop, scaled by Balanced pacing)',
    );
  });
});

// Departure readiness: the checklist is generated from the trip's
// own data. Entries the data proves read done with their evidence,
// entries the data proves undone read open, and the one thing the
// data cannot prove (flight check in, on the airline's side) is
// manual and only a hand tick moves it. A hand tick never moves a
// data entry: the data outranks the hand.

import { describe, expect, it } from 'vitest';
import {
  buildDepartureReadiness,
  isReadinessWindow,
  readinessSummary,
  resolveDepartureReadiness,
} from '../src/core/departure-readiness';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import type { Day, Item, Trip } from '../src/core/types';

const trip: Trip = {
  id: 'trip_r',
  title: 'New York weekend',
  startDate: '2027-05-14',
  endDate: '2027-05-16',
  destinations: ['New York City'],
  createdBy: 'local',
  createdAtISO: '2026-12-01T00:00:00Z',
};

const days: Day[] = [
  { id: 'day_1', tripId: trip.id, date: '2027-05-14', title: '', note: '' },
  { id: 'day_2', tripId: trip.id, date: '2027-05-15', title: '', note: '' },
  { id: 'day_3', tripId: trip.id, date: '2027-05-16', title: '', note: '' },
];

function booking(
  id: string,
  title: string,
  subtype: 'flight' | 'hotel',
  reference: string,
  extra: Partial<NonNullable<Item['booking']>> = {},
): Item {
  return {
    id,
    tripId: trip.id,
    dayId: 'day_1',
    kind: 'booking',
    title,
    notes: '',
    startMin: 600,
    endMin: 700,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: { subtype, provider: 'Test', reference, address: '', cutoffs: [], ...extra },
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 1,
    costAmount: null,
    costCurrency: null,
    createdBy: 'local',
    visibility: 'private',
    createdAtISO: '2026-12-01T00:00:00Z',
  };
}

const flight = booking('bk_f', 'Flight to New York', 'flight', 'ABC123');
const hotel = booking('bk_h', 'Hotel in Manhattan', 'hotel', 'HTL9', {
  checkInDate: '2027-05-14',
  checkOutDate: '2027-05-16',
});

describe('departure readiness hardening', () => {
  it('a booking marked done still counts, stay coverage included', () => {
    const doneHotel = { ...hotel, status: 'done' as const };
    const entries = buildDepartureReadiness({ trip, days, items: [flight, doneHotel], documents: [] });
    expect(entries.find((e) => e.id === 'stays')?.state).toBe('done');
    expect(entries.find((e) => e.id === 'booking-bk_h')?.state).toBe('done');
    const dropped = { ...hotel, status: 'dropped' as const };
    const without = buildDepartureReadiness({ trip, days, items: [flight, dropped], documents: [] });
    expect(without.find((e) => e.id === 'booking-bk_h')).toBeUndefined();
  });

  it('asks about the way home when the last day has no transport booking', () => {
    const none = buildDepartureReadiness({ trip, days, items: [flight, hotel], documents: [] });
    expect(none.find((e) => e.id === 'return-travel')?.state).toBe('manual');
    const back = { ...booking('bk_r', 'Flight home', 'flight', 'RET456'), dayId: 'day_3' };
    const withBack = buildDepartureReadiness({ trip, days, items: [flight, hotel, back], documents: [] });
    const entry = withBack.find((e) => e.id === 'return-travel');
    expect(entry?.state).toBe('done');
    expect(entry?.evidence).toContain('Flight home');
    // A one day trip has no separate way home to ask about.
    const oneDay = buildDepartureReadiness({ trip, days: [days[0]], items: [], documents: [] });
    expect(oneDay.find((e) => e.id === 'return-travel')).toBeUndefined();
  });
});

describe('departure readiness', () => {
  it('data proven entries read done with evidence; the flight check in stays manual', () => {
    const entries = buildDepartureReadiness({
      trip,
      days,
      items: [flight, hotel],
      documents: [{ id: 'doc_1', name: 'Passport.pdf' }],
    });
    const byId = new Map(entries.map((e) => [e.id, e]));
    expect(byId.get('documents')?.state).toBe('done');
    expect(byId.get('documents')?.evidence).toContain('Passport.pdf');
    expect(byId.get('booking-bk_f')?.state).toBe('done');
    expect(byId.get('booking-bk_f')?.evidence).toContain('ABC123');
    expect(byId.get('stays')?.state).toBe('done');
    expect(byId.get('first-day')?.state).toBe('done');
    expect(byId.get('flight-check-in')?.state).toBe('manual');
    expect(byId.get('flight-check-in')?.evidence).toBeNull();
    expect(readinessSummary(entries)).toContain('of');
  });

  it('missing data reads open, never done: no documents, no reference, uncovered nights', () => {
    const bare = booking('bk_b', 'Unconfirmed stay', 'hotel', '', {
      checkInDate: '2027-05-14',
      checkOutDate: '2027-05-15',
    });
    const entries = buildDepartureReadiness({
      trip,
      days,
      items: [bare],
      documents: [],
    });
    const byId = new Map(entries.map((e) => [e.id, e]));
    expect(byId.get('documents')?.state).toBe('open');
    expect(byId.get('booking-bk_b')?.state).toBe('open');
    // One of two nights covered.
    expect(byId.get('stays')?.state).toBe('open');
    expect(byId.get('stays')?.evidence).toContain('1 of 2 nights');
    // No flight on the trip, so no check in entry at all.
    expect(byId.get('flight-check-in')).toBeUndefined();
  });

  it('a hand tick moves only manual entries', () => {
    const entries = buildDepartureReadiness({
      trip,
      days,
      items: [flight],
      documents: [],
    });
    const resolved = resolveDepartureReadiness(
      entries,
      new Set(['flight-check-in', 'documents']),
    );
    const byId = new Map(resolved.map((e) => [e.id, e]));
    expect(byId.get('flight-check-in')?.state).toBe('done');
    // The tick named a data entry too; the data still outranks it.
    expect(byId.get('documents')?.state).toBe('open');
  });

  it('the window opens fourteen days out and closes after the trip', () => {
    expect(isReadinessWindow(trip, '2027-04-29')).toBe(false);
    expect(isReadinessWindow(trip, '2027-04-30')).toBe(true);
    expect(isReadinessWindow(trip, '2027-05-14')).toBe(true);
    // Once the trip is under way the pre-departure list is over.
    expect(isReadinessWindow(trip, '2027-05-15')).toBe(false);
    expect(isReadinessWindow(trip, '2027-05-17')).toBe(false);
  });

  it('manual ticks persist through the repo, per trip', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    expect(await repo.readinessManualDone(trip.id)).toEqual(new Set());
    await repo.setReadinessManualDone(trip.id, 'flight-check-in', true);
    expect(await repo.readinessManualDone(trip.id)).toEqual(
      new Set(['flight-check-in']),
    );
    await repo.setReadinessManualDone(trip.id, 'flight-check-in', false);
    expect(await repo.readinessManualDone(trip.id)).toEqual(new Set());
  });
});

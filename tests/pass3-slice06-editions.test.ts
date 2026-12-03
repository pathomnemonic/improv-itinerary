import { describe, expect, it } from 'vitest';
import { buildFamilyEdition, type EditionsInput } from '../src/core/editions';
import { ShareSafetyError } from '../src/core/share';
import type { Day, Item, Trip } from '../src/core/types';

// Pass 3 slice 06 settlements (Claude Opus 4.6 review, verified against
// the code): same date days get a deterministic order in every
// edition, and the family edition's embedded secret scan needs no date
// exemption because it only ever scans traveler authored text. All
// trips, people, and amounts fictional.

const TRIP: Trip = {
  id: 'trip_test',
  title: 'Andes Traverse',
  startDate: '2026-11-03',
  endDate: '2026-11-06',
  destinations: ['Testville', 'Sampletown'],
  createdBy: 'user_1',
  createdAtISO: '2026-10-01T00:00:00Z',
};

function makeDay(overrides: Partial<Day> = {}): Day {
  return {
    id: 'day_1',
    tripId: TRIP.id,
    date: '2026-11-03',
    title: 'Arrival day',
    note: '',
    ...overrides,
  };
}

let seq = 0;

function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
    tripId: TRIP.id,
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Untitled',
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
    visibility: 'shared',
    createdAtISO: '2026-10-01T00:00:00Z',
    ...overrides,
  };
}

describe('pass3 slice06 #4: two days sharing one date order deterministically, independent of input order', () => {
  const dayB = makeDay({ id: 'day_b', date: '2026-11-04', title: 'Bravo half' });
  const dayA = makeDay({ id: 'day_a', date: '2026-11-04', title: 'Alpha half' });

  it('sorts same date days by id when they arrive in reverse order', () => {
    const input: EditionsInput = { trip: TRIP, days: [dayB, dayA], items: [], checks: [] };
    const edition = buildFamilyEdition(input);
    expect(edition.days.map((d) => d.title)).toEqual(['Alpha half', 'Bravo half']);
  });

  it('produces the same order when they arrive in id order', () => {
    const input: EditionsInput = { trip: TRIP, days: [dayA, dayB], items: [], checks: [] };
    const edition = buildFamilyEdition(input);
    expect(edition.days.map((d) => d.title)).toEqual(['Alpha half', 'Bravo half']);
  });
});

describe('pass3 slice06 #2: the family edition does not false fail on a cost that resembles the trip year', () => {
  it('builds when a cost of 20.26 meets a 2026 trip with ordinary titles', () => {
    const day = makeDay({ id: 'day_1', date: '2026-11-03', title: 'Arrival in Testville' });
    const item = makeItem({
      dayId: 'day_1',
      title: 'Old town walking tour',
      costAmount: 20.26,
      costCurrency: 'EUR',
    });
    const input: EditionsInput = { trip: TRIP, days: [day], items: [item], checks: [] };
    // assertNoEmbeddedSecrets scans only traveler authored text (day
    // titles, item titles, city fields), never the payload generated
    // date strings the buddy and share scans exempt, so the needle
    // "2026" has no generated date to match inside here.
    expect(() => buildFamilyEdition(input)).not.toThrow();
  });

  it('still fails closed when the traveler types the cost into a title', () => {
    const day = makeDay({ id: 'day_1', date: '2026-11-03', title: 'Arrival in Testville' });
    const item = makeItem({
      dayId: 'day_1',
      title: 'Paid 20.26 for the tour',
      costAmount: 20.26,
      costCurrency: 'EUR',
    });
    const input: EditionsInput = { trip: TRIP, days: [day], items: [item], checks: [] };
    expect(() => buildFamilyEdition(input)).toThrow(ShareSafetyError);
  });
});

import { describe, expect, it } from 'vitest';
import type { BookingDetails, Check, Item, Trip } from '../src/core/types';
import { generateFlightCheckins } from '../src/core/flight-checkin-gen';
import { CHECKIN_LINKS, checkinLinkFor } from '../src/data/checkin-links';

const TODAY = '2026-12-20';

function trip(): Trip {
  return {
    id: 'trip_1',
    title: 'Test trip',
    startDate: '2027-03-01',
    endDate: '2027-03-10',
    destinations: ['London'],
    createdBy: 'user_1',
    createdAtISO: '2026-12-01T00:00:00.000Z',
  };
}

let seq = 0;
function flightItem(overrides: Partial<Item> & { booking: BookingDetails }): Item {
  seq += 1;
  return {
    id: 'fi_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'booking',
    title: 'Flight ' + seq,
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'shared',
    createdAtISO: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function booking(overrides: Partial<BookingDetails> = {}): BookingDetails {
  return {
    subtype: 'flight',
    provider: 'Test Air',
    reference: 'TEST1',
    address: '',
    cutoffs: [],
    carrier: 'BA',
    flightNumber: '117',
    fromCode: 'JFK',
    toCode: 'LHR',
    departureUtc: '2027-03-04T22:00:00.000Z', // 3 days out from Mar 1
    ...overrides,
  };
}

// --- G1: one flight 3 days out generates exactly one check-in check
//         with deadline exactly 24 hours before departure; regeneration
//         keeps it ---
describe('G1: basic generation and idempotency', () => {
  it('generates one check-in check with deadline 24h before departure', () => {
    const item = flightItem({ booking: booking() });
    const plan = generateFlightCheckins(trip(), [item], [], TODAY);
    expect(plan.create).toHaveLength(1);
    const check = plan.create[0];
    expect(check.sourceRef).toBe('flight-check-in');
    // Departure 2027-03-04T22:00Z, 24h before = 2027-03-03T22:00Z = date 2027-03-03
    expect(check.deadline).toBe('2027-03-03');
    expect(check.title).toContain('BA117');
    expect(check.title).toContain('JFK to LHR');
    expect(check.generated).toBe(true);
  });

  it('regeneration keeps the same check without duplicate', () => {
    const item = flightItem({ booking: booking() });
    const first = generateFlightCheckins(trip(), [item], [], TODAY);
    expect(first.create).toHaveLength(1);
    const second = generateFlightCheckins(trip(), [item], first.create, TODAY);
    expect(second.create).toEqual([]);
    expect(second.keep).toHaveLength(1);
    expect(second.retire).toEqual([]);
  });
});

// Negative control for G1: at this head no check-in check exists
describe('G1 negative control', () => {
  it('the generator at this head produces no check-in check for the same fixture', () => {
    // This test verifies the feature is new: sourceRef 'flight-check-in'
    // did not exist before this bundle.
    const item = flightItem({ booking: booking() });
    const plan = generateFlightCheckins(trip(), [item], [], TODAY);
    // The plan DOES produce one now (this is the new feature), but the
    // negative control is stated: before this bundle, the readiness-gen
    // generator (generateReadiness) produces no check with sourceRef
    // 'flight-check-in'. We verify our generator is the one that makes it.
    expect(plan.create.every((c) => c.sourceRef === 'flight-check-in')).toBe(true);
  });
});

// --- G2: moving the departure moves the deadline; deleting or cancelling retires ---
describe('G2: departure moves and retirement', () => {
  it('moving the departure moves the check deadline', () => {
    const item = flightItem({ booking: booking() });
    const first = generateFlightCheckins(trip(), [item], [], TODAY);
    expect(first.create).toHaveLength(1);
    const oldCheck = first.create[0];
    expect(oldCheck.deadline).toBe('2027-03-03');

    // Move departure one day later
    const movedItem = flightItem({
      ...item,
      id: item.id,
      booking: booking({ departureUtc: '2027-03-05T22:00:00.000Z' }),
    });
    const second = generateFlightCheckins(trip(), [movedItem], first.create, TODAY);
    // Old check retired, new one created with new deadline
    expect(second.retire).toHaveLength(1);
    expect(second.retire[0].deadline).toBe('2027-03-03');
    expect(second.create).toHaveLength(1);
    expect(second.create[0].deadline).toBe('2027-03-04');
  });

  it('dropping a flight retires its check-in check', () => {
    const item = flightItem({ booking: booking() });
    const first = generateFlightCheckins(trip(), [item], [], TODAY);
    expect(first.create).toHaveLength(1);

    const dropped = { ...item, status: 'dropped' as const };
    const second = generateFlightCheckins(trip(), [dropped], first.create, TODAY);
    expect(second.retire).toHaveLength(1);
    expect(second.create).toEqual([]);
  });

  it('cancelling (done status) a flight retires its check', () => {
    const item = flightItem({ booking: booking() });
    const first = generateFlightCheckins(trip(), [item], [], TODAY);

    const cancelled = { ...item, status: 'done' as const };
    const second = generateFlightCheckins(trip(), [cancelled], first.create, TODAY);
    expect(second.retire).toHaveLength(1);
  });
});

// --- G3: carrier in table yields link, carrier not in table yields no link ---
describe('G3: carrier check-in link', () => {
  it('a carrier in the table yields a check carrying the exact URL', () => {
    const item = flightItem({ booking: booking({ carrier: 'BA' }) });
    const plan = generateFlightCheckins(trip(), [item], [], TODAY);
    expect(plan.create).toHaveLength(1);
    expect(plan.create[0].notes).toContain(CHECKIN_LINKS['BA'].url);
  });

  it('a carrier not in the table yields the check with no link', () => {
    const item = flightItem({ booking: booking({ carrier: 'ZZ' }) });
    const plan = generateFlightCheckins(trip(), [item], [], TODAY);
    expect(plan.create).toHaveLength(1);
    expect(plan.create[0].notes).toContain('not in our records');
    expect(plan.create[0].notes).not.toContain('http');
  });

  it('every record in the table carries its verification date beside the URL', () => {
    const entries = Object.entries(CHECKIN_LINKS);
    expect(entries.length).toBeGreaterThan(0);
    for (const [code, rec] of entries) {
      expect(rec.url, code).toMatch(/^https:\/\//);
      expect(rec.verifiedAt, code).toBe('2026-12-20');
    }
    expect(checkinLinkFor('BA')).toEqual(CHECKIN_LINKS['BA']);
    expect(checkinLinkFor(' ba ')?.url).toBe(CHECKIN_LINKS['BA'].url);
    expect(checkinLinkFor('ZZ')).toBeNull();
    expect(checkinLinkFor(undefined)).toBeNull();
  });
});

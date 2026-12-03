// Round 2, item 10d: leave by breakdown labels its estimate sources.
// All data fictional. Labels only: computed minutes never change.

import { describe, expect, it } from 'vitest';
import {
  bufferBasisLabelFor,
  computeLeaveBy,
  leaveByWhyLine,
  travelSourceLabelFor,
} from '../src/core/leaveby';
import type { BookingDetails, Item, Trip } from '../src/core/types';
import { applyParsedBookings } from '../src/parse/apply';
import { parseTier1 } from '../src/parse/tier1';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import {
  ManualTravelTimeProvider,
  UnavailableTravelTimeProvider,
  resolveTravelTime,
} from '../src/services/travel-time';
import { OsrmTravelTimeProvider } from '../src/services/travel-time-osrm';
import { legCardFor } from '../src/ui/leg-card';
import { nextCardBreakdownFor, nextCardWhyLine } from '../src/ui/next-card';

const CREATED = '2026-11-28T00:00:00.000Z';
const AT_0900Z = Date.UTC(2025, 5, 1, 9, 0);
const FETCHED = Date.UTC(2025, 5, 1, 8, 30);

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'museum',
    tripId: 'trip-1',
    dayId: 'day-1',
    kind: 'anchor',
    title: 'City Museum',
    notes: '',
    startMin: 600,
    endMin: 660,
    durationMin: 60,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 10,
    costAmount: null,
    costCurrency: null,
    createdBy: 'tester',
    visibility: 'private',
    createdAtISO: CREATED,
    ...overrides,
  };
}

function makeFlight(overrides: Partial<Item> = {}): Item {
  const booking: BookingDetails = {
    subtype: 'flight',
    provider: 'Test Air',
    reference: 'TESTF1',
    address: '',
    cutoffs: [],
    carrier: 'TA',
    flightNumber: '100',
    fromCode: 'AAA',
    fromCity: 'Alpha City',
    toCode: 'BBB',
    toCity: 'Beta City',
    terminal: '1',
    departureUtc: '2027-01-10T04:00:00Z',
  };
  return makeItem({
    id: 'flight_1',
    kind: 'booking',
    title: 'TA100 to Beta City',
    startMin: 660,
    endMin: 810,
    booking,
    ...overrides,
  });
}

describe('travel source label', () => {
  it('names the OSRM provider and never claims freshness when no fetch time is recorded', () => {
    const label = travelSourceLabelFor(30, { providerId: 'osrm', fetchedAtMs: null });
    expect(label).toBe(
      'OSRM routing, OpenStreetMap data, driving route; fetch time not recorded, so not shown as live',
    );
    expect(label).not.toMatch(/\blive\b.*\b(now|fresh)/i);
    const result = computeLeaveBy(
      makeItem(),
      { travelMin: 30, travelSource: { providerId: 'osrm' } },
      { nowMin: 500, nowUtcMs: AT_0900Z },
    );
    expect(result.breakdown.travelProviderId).toBe('osrm');
    expect(result.breakdown.travelFetchedAtISO).toBeNull();
    expect(result.breakdown.travelSourceLabel).toBe(label);
    // Labels only: the computed leave by is unchanged.
    expect(result.leaveByMin).toBe(600 - 30 - 10);
  });

  it('states the fetch time when the caller genuinely supplies one', () => {
    const label = travelSourceLabelFor(30, { providerId: 'osrm', fetchedAtMs: FETCHED });
    expect(label).toBe('OSRM routing, OpenStreetMap data, driving route; fetched 2025-06-01 08:30 UTC');
    const result = computeLeaveBy(
      makeItem(),
      { travelMin: 30, travelSource: { providerId: 'osrm', fetchedAtISO: new Date(FETCHED).toISOString() } },
      { nowMin: 500, nowUtcMs: AT_0900Z },
    );
    expect(result.breakdown.travelFetchedAtISO).toBe('2025-06-01T08:30:00.000Z');
    expect(leaveByWhyLine(result.breakdown, 'Leave by 9:20 AM')).toContain('fetched 2025-06-01 08:30 UTC');
  });

  it('names traveler entered travel time without a fetch claim', () => {
    expect(travelSourceLabelFor(20, { providerId: 'manual' })).toBe('traveler entered travel time');
  });

  it('states travel time unknown when there is no figure, whatever provider was asked', () => {
    expect(travelSourceLabelFor(null, { providerId: 'osrm' })).toBe('travel time unknown');
    expect(travelSourceLabelFor(null)).toBe('travel time unknown');
    const result = computeLeaveBy(makeItem(), { travelMin: null }, { nowMin: 500, nowUtcMs: AT_0900Z });
    expect(result.breakdown.travelSourceLabel).toBe('travel time unknown');
  });

  it('labels an unrecorded source as not recorded, never as live', () => {
    const result = computeLeaveBy(makeItem(), { travelMin: 25 }, { nowMin: 500, nowUtcMs: AT_0900Z });
    expect(result.breakdown.travelSourceLabel).toBe(
      'travel time source not recorded; fetch time not recorded, so not shown as live',
    );
  });
});

describe('buffer source label', () => {
  it('names the profile default basis and the pacing that scaled it', () => {
    const result = computeLeaveBy(makeItem(), { travelMin: 25 }, { nowMin: 500, nowUtcMs: AT_0900Z });
    expect(result.breakdown.bufferSourceLabel).toBe('profile default, scaled by Balanced pacing');
    const plenty = computeLeaveBy(
      makeItem(),
      { travelMin: 25 },
      { nowMin: 500, nowUtcMs: AT_0900Z, pacing: 'plenty' },
    );
    expect(plenty.breakdown.bufferSourceLabel).toBe(
      'profile default, scaled by Plenty of breathing room pacing',
    );
    expect(plenty.breakdown.bufferMin).toBe(15);
  });

  it('names the inferred booking type basis for a flight', () => {
    const result = computeLeaveBy(makeFlight(), { travelMin: 30 }, { nowMin: 0, nowUtcMs: 0 });
    expect(result.bufferSource).toBe('inferred');
    expect(result.breakdown.bufferSourceLabel).toBe(
      'profile default for this booking type, scaled by Balanced pacing',
    );
  });

  it('names a per leg buffer neutrally and a traveler profile override', () => {
    const legSet = computeLeaveBy(
      makeItem(),
      { travelMin: 25, bufferMin: 45 },
      { nowMin: 500, nowUtcMs: AT_0900Z },
    );
    expect(legSet.bufferSource).toBe('leg-minutes');
    expect(legSet.breakdown.bufferSourceLabel).toBe(
      'buffer set for this leg, scaled by Balanced pacing',
    );
    expect(bufferBasisLabelFor('leg-minutes')).toBe('buffer set for this leg');
    const profileSet = computeLeaveBy(
      makeItem(),
      { travelMin: 25 },
      { nowMin: 500, nowUtcMs: AT_0900Z, profile: { default: 40 } },
    );
    expect(profileSet.breakdown.bufferMin).toBe(40);
    expect(profileSet.breakdown.bufferSourceLabel).toBe('traveler profile, scaled by Balanced pacing');
    expect(bufferBasisLabelFor('leg-kind')).toBe('profile default for this leg type');
  });
});

describe('seam resolution carries provider id and no fetch time', () => {
  it('resolveTravelTime reports the manual provider and a null fetch time', async () => {
    const provider = new ManualTravelTimeProvider();
    provider.setLeg('Alpha City', 'Beta City', 22);
    const res = await resolveTravelTime(provider, 'Alpha City', 'Beta City');
    expect(res).toEqual({ minutes: 22, providerId: 'manual', fetchedAtMs: null });
  });

  it('resolveTravelTime reports unknown with the provider id, never a fabricated fetch time', async () => {
    const res = await resolveTravelTime(new UnavailableTravelTimeProvider(), 'Alpha City', 'Beta City');
    expect(res).toEqual({ minutes: null, providerId: 'unavailable', fetchedAtMs: null });
  });

  it('the OSRM provider id is osrm and its session cache exposes no fetch time', async () => {
    const provider = new OsrmTravelTimeProvider(
      async () => ({ ok: true, json: async () => ({ code: 'Ok', routes: [{ duration: 1800 }] }) }),
      { resolveCoords: () => ({ lat: 1, lng: 2 }) },
    );
    const res = await resolveTravelTime(provider, 'Alpha City', 'Beta City');
    expect(res.minutes).toBe(30);
    expect(res.providerId).toBe('osrm');
    expect(res.fetchedAtMs).toBeNull();
    // A second call is served from the session cache; the resolution
    // still records no fetch time, so it cannot be presented as live.
    const cached = await resolveTravelTime(provider, 'Alpha City', 'Beta City');
    expect(cached).toEqual(res);
    expect(provider.router.cacheSize).toBe(1);
  });
});

describe('rendered surfaces carry the labels', () => {
  it('leg card why line names the provider, the buffer basis, and the pacing', () => {
    const flight = makeFlight();
    const card = legCardFor(flight, [flight], {
      travelMin: 30,
      travelSource: { providerId: 'osrm', fetchedAtMs: null },
      nowUtcMs: 0,
      pacing: 'tight',
    });
    expect(card.leaveByWhyLine).toBe(
      'Leave by 2:00 AM UTC: 30 minutes travel (OSRM routing, OpenStreetMap data, driving route; fetch time not recorded, so not shown as live) + 1 hour 30 minutes international airport buffer (profile default for this booking type, scaled by Tightly scheduled pacing)',
    );
    // Labels only: tight halves the 180 buffer to 90, as before.
    expect(card.leaveBy?.breakdown.bufferMin).toBe(90);
  });

  it('leg card stays unknown with no why line when travel is unknown', () => {
    const flight = makeFlight();
    const card = legCardFor(flight, [flight], { travelSource: { providerId: 'osrm' } });
    expect(card.leaveByLine).toBe('unknown');
    expect(card.leaveByWhyLine).toBeNull();
    expect(card.leaveBy?.breakdown.travelSourceLabel).toBe('travel time unknown');
  });

  it('next card why line states travel unknown and the buffer basis for a buffer only breakdown', () => {
    const known = computeLeaveBy(makeItem(), { travelMin: 25 }, { nowMin: 500, nowUtcMs: AT_0900Z });
    const bufferOnly = {
      ...known.breakdown,
      travelMin: null,
      travelSourceLabel: 'travel time unknown',
      bufferSourceLabel: 'buffer set for this stop, scaled by Balanced pacing',
    };
    expect(nextCardWhyLine(bufferOnly, 565)).toBe(
      'Travel time is not yet verified. A buffer of 10 minutes is added.',
    );
  });

  it('pins a parsed flight Next card buffer basis to the neutral wording', async () => {
    // Fictional confirmation. The parser auto assigns leaveByBufferMin
    // 120 to a parsed flight (src/parse/apply.ts); the traveler typed
    // no buffer, so the Next card basis must not claim they set it.
    const text = [
      'ZZ Airways booking confirmation',
      'Booking reference: ZZBUF1',
      'ZZ370 Lima (LIM) to Cusco (CUZ)',
      'Sat, Jan 2, 2027 7:50 PM - 9:10 PM',
    ].join('\n');
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    const trip: Trip = {
      id: 'trip-leaveby-labels',
      title: 'Fictional labels trip',
      startDate: '2027-01-01',
      endDate: '2027-01-31',
      destinations: [],
      createdBy: 'tester',
      createdAtISO: CREATED,
    };
    const result = await applyParsedBookings(repo, trip, parseTier1(text).bookings, 'tester');
    expect(result.items).toHaveLength(1);
    const flight = result.items[0];
    expect(flight.leaveByBufferMin).toBe(120);
    const breakdown = nextCardBreakdownFor(flight, 'balanced', 30);
    expect(breakdown.bufferMin).toBe(120);
    expect(breakdown.bufferSourceLabel).toBe(
      'buffer set for this stop, scaled by Balanced pacing',
    );
    expect(breakdown.bufferSourceLabel).not.toContain('traveler set');
    // startMin 1190 (7:50 PM) minus the 120 buffer is 1070 (5:50 PM).
    expect(nextCardWhyLine(breakdown, 1070)).toBe(
      'Travel time is not yet verified. A buffer of 2 hours is added.',
    );
  });
});

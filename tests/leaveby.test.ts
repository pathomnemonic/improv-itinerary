import { describe, it, expect } from 'vitest';
import { ManualTravelTimeProvider, UnavailableTravelTimeProvider, resolveTravelMin } from '../src/services/travel-time';
import {
  DEFAULT_BUFFER_PROFILE,
  allInLeaveByMin,
  bufferBasisLabelFor,
  computeLeaveBy,
  inferBuffer,
  inferBufferKind,
  leaveByContextAt,
  leaveByForItem,
  leaveByForNext,
  nextDeparture,
  parseUtcInstant,
  resolveBufferProfile,
} from '../src/core/leaveby';
import { leaveByMin } from '../src/core/derive';
import type { Item, BookingDetails } from '../src/core/types';

const CREATED = '2026-11-28T00:00:00.000Z';

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'museum',
    tripId: 'trip-1',
    dayId: 'day-1',
    kind: 'anchor',
    title: "Musée d'Orsay",
    notes: '',
    startMin: 600,
    endMin: 660,
    durationMin: 60,
    leaveByBufferMin: 15,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 10,
    costAmount: null,
    costCurrency: null,
    createdBy: 'maya',
    visibility: 'private',
    createdAtISO: CREATED,
    ...overrides,
  };
}

function makeFlight(departureUtc: string, overrides: Partial<Item> = {}): Item {
  const booking: BookingDetails = {
    subtype: 'flight',
    provider: 'Air France',
    reference: 'ABC123',
    address: '',
    cutoffs: [],
    carrier: 'AF',
    flightNumber: '22',
    fromCode: 'CDG',
    toCode: 'JFK',
    departureUtc,
  };
  return makeItem({ id: 'flight_1', kind: 'booking', title: 'AF22', startMin: 30, endMin: 500, booking, ...overrides });
}

const AT_0900Z = Date.UTC(2025, 5, 1, 9, 0);

describe('known leg', () => {
  it('computes the exact leave by for a known leg', async () => {
    const provider = new ManualTravelTimeProvider();
    provider.setLeg("Musée d'Orsay", "Musée d'Orsay", 25);
    const travelMin = await resolveTravelMin(provider, "musée d'orsay", "  MUSÉE   D'ORSAY ");
    expect(travelMin).toBe(25);
    const result = computeLeaveBy(makeItem(), { travelMin }, { nowMin: 500, nowUtcMs: AT_0900Z });
    if (result.status === 'unknown') throw new Error('expected known');
    expect(result.status).toBe('on-time');
    expect(result.frame).toBe('local');
    expect(result.bufferKind).toBe('default');
    expect(result.bufferMin).toBe(DEFAULT_BUFFER_PROFILE.default);
    expect(result.leaveByMin).toBe(600 - 25 - 10);
    expect(result.minutesUntilLeave).toBe(65);
    expect(result.overrunMin).toBe(0);
  });

  it('honors a per leg buffer override of zero', () => {
    const result = computeLeaveBy(makeItem(), { travelMin: 25, bufferMin: 0 }, { nowMin: 500, nowUtcMs: AT_0900Z });
    if (result.status === 'unknown') throw new Error('expected known');
    expect(result.bufferSource).toBe('leg-minutes');
    expect(result.leaveByMin).toBe(575);
  });

  it('treats legs as directional', () => {
    const provider = new ManualTravelTimeProvider();
    provider.setLeg('A', 'B', 15);
    expect(provider.getLeg('B', 'A')).toBeNull();
  });
});

describe('airport international buffer', () => {
  it('applies the international buffer to a flight departure', () => {
    const flight = makeFlight('2025-06-01T14:00:00Z');
    const result = computeLeaveBy(flight, { travelMin: 40, bufferKind: 'airportInternational' }, { nowMin: 0, nowUtcMs: AT_0900Z });
    if (result.status === 'unknown') throw new Error('expected known');
    expect(result.frame).toBe('utc');
    expect(result.bufferMin).toBe(180);
    expect(result.leadMin).toBe(220);
    expect(result.leaveByUtc).toBe('2025-06-01T10:20:00.000Z');
    expect(result.leaveByMin).toBeNull();
    expect(result.status).toBe('on-time');
    expect(result.minutesUntilLeave).toBe(80);
  });

  it('infers international for flights, and domestic is an override', () => {
    const flight = makeFlight('2025-06-01T14:00:00Z');
    const inferred = computeLeaveBy(flight, { travelMin: 40 }, { nowMin: 0, nowUtcMs: AT_0900Z });
    if (inferred.status === 'unknown') throw new Error('expected known');
    expect(inferred.bufferKind).toBe('airportInternational');
    expect(inferred.bufferSource).toBe('inferred');
    const domestic = computeLeaveBy(flight, { travelMin: 40, bufferKind: 'airportDomestic' }, { nowMin: 0, nowUtcMs: AT_0900Z });
    if (domestic.status === 'unknown') throw new Error('expected known');
    expect(domestic.bufferMin).toBe(120);
    expect(domestic.leaveByUtc).toBe('2025-06-01T11:20:00.000Z');
  });

  it('uses a traveler profile override for the international buffer', () => {
    const flight = makeFlight('2025-06-01T14:00:00Z');
    const profile = resolveBufferProfile({ airportInternational: 150 });
    const result = computeLeaveBy(flight, { travelMin: 40 }, { nowMin: 0, nowUtcMs: AT_0900Z, profile });
    if (result.status === 'unknown') throw new Error('expected known');
    expect(result.leaveByUtc).toBe('2025-06-01T10:50:00.000Z');
  });

  it('rejects a zone-less departureUtc instead of repairing it to UTC', () => {
    // The strict instant contract (slice 2 record, Claude 30): an
    // offsetless string used to be read as UTC silently, so a
    // departureUtc stored in local time by mistake became a
    // confident UTC anchor. It now reads as unparseable.
    expect(parseUtcInstant('2025-06-01T14:00:00')).toBeNull();
    expect(parseUtcInstant('2025-06-01T14:00')).toBeNull();
    expect(parseUtcInstant('2025-06-01')).toBeNull();
    const result = computeLeaveBy(
      makeFlight('2025-06-01T14:00:00'),
      { travelMin: 40 },
      { nowMin: 0, nowUtcMs: AT_0900Z },
    );
    if (result.status !== 'unknown') throw new Error('expected unknown');
    expect(result.reason).toBe('departure-unparseable');
  });
});

describe('unknown leg', () => {
  it('returns unknown, never a fabricated time, for an unavailable provider', async () => {
    const travelMin = await resolveTravelMin(new UnavailableTravelTimeProvider(), 'Hotel', 'Louvre');
    expect(travelMin).toBeNull();
    const result = computeLeaveBy(makeItem(), { travelMin }, { nowMin: 500, nowUtcMs: AT_0900Z });
    expect(result.status).toBe('unknown');
    if (result.status !== 'unknown') throw new Error('expected unknown');
    expect(result.reason).toBe('travel-time-unknown');
    expect(result.leaveByMin).toBeNull();
    expect(result.leaveByUtc).toBeNull();
    expect(result.travelMin).toBeNull();
    expect(result).not.toHaveProperty('minutesUntilLeave');
    expect(result).not.toHaveProperty('overrunMin');
  });

  it('returns unknown for a missing manual leg, and for invalid minutes', async () => {
    const provider = new ManualTravelTimeProvider({}, undefined);
    expect(await resolveTravelMin(provider, 'Hotel', 'Louvre')).toBeNull();
    expect(computeLeaveBy(makeItem(), { travelMin: Number.NaN }, { nowMin: 0, nowUtcMs: AT_0900Z }).status).toBe('unknown');
    expect(computeLeaveBy(makeItem(), { travelMin: -5 }, { nowMin: 0, nowUtcMs: AT_0900Z }).status).toBe('unknown');
  });

  it('returns unknown for a flight with no travel time', () => {
    const result = computeLeaveBy(makeFlight('2025-06-01T14:00:00Z'), { travelMin: null }, { nowMin: 0, nowUtcMs: AT_0900Z });
    expect(result.status).toBe('unknown');
    expect(result.leaveByUtc).toBeNull();
  });

  it('returns unknown for an unparseable departure', () => {
    const result = computeLeaveBy(makeFlight('tomorrow morning'), { travelMin: 40 }, { nowMin: 0, nowUtcMs: AT_0900Z });
    if (result.status !== 'unknown') throw new Error('expected unknown');
    expect(result.reason).toBe('departure-unparseable');
  });

  it('flags lateness on buffer alone without inventing a time', () => {
    const result = computeLeaveBy(makeItem(), { travelMin: null }, { nowMin: 595, nowUtcMs: AT_0900Z });
    if (result.status !== 'unknown') throw new Error('expected unknown');
    expect(result.lateOnBufferAlone).toBe(true);
    expect(result.leaveByMin).toBeNull();
  });
});

describe('passed leave by', () => {
  it('flags a local anchor late with the overrun', () => {
    const result = computeLeaveBy(makeItem(), { travelMin: 30 }, { nowMin: 575, nowUtcMs: AT_0900Z });
    if (result.status === 'unknown') throw new Error('expected known');
    expect(result.leaveByMin).toBe(560);
    expect(result.status).toBe('late');
    expect(result.overrunMin).toBe(15);
    expect(result.minutesUntilLeave).toBe(0);
  });

  it('flags a UTC flight late with the overrun', () => {
    const now = Date.UTC(2025, 5, 1, 10, 45);
    const result = computeLeaveBy(
      makeFlight('2025-06-01T14:00:00Z'),
      { travelMin: 40, bufferKind: 'airportInternational' },
      { nowMin: 0, nowUtcMs: now },
    );
    if (result.status === 'unknown') throw new Error('expected known');
    expect(result.status).toBe('late');
    expect(result.overrunMin).toBe(25);
  });

  it('reads leave now exactly at the leave by minute, not on time', () => {
    const result = computeLeaveBy(makeItem(), { travelMin: 30 }, { nowMin: 560, nowUtcMs: AT_0900Z });
    expect(result.status).toBe('leave-now');
  });
});

describe('leave now state', () => {
  // Slice 2 record, GPT 23: late was diff > 0, so at the threshold
  // the status read 'on-time' with zero minutes left, and fractional
  // minutes floored to zero shortly before it. Zero remaining is
  // now its own state on every path that builds a known result.
  it('local frame: at the leave by minute, and only on time before it', () => {
    const at = computeLeaveBy(makeItem(), { travelMin: 30 }, { nowMin: 560, nowUtcMs: AT_0900Z });
    if (at.status === 'unknown') throw new Error('expected known');
    expect(at.leaveByMin).toBe(560);
    expect(at.status).toBe('leave-now');
    expect(at.minutesUntilLeave).toBe(0);
    expect(at.overrunMin).toBe(0);
    const before = computeLeaveBy(makeItem(), { travelMin: 30 }, { nowMin: 559, nowUtcMs: AT_0900Z });
    if (before.status === 'unknown') throw new Error('expected known');
    expect(before.status).toBe('on-time');
    expect(before.minutesUntilLeave).toBe(1);
  });

  it('utc frame: the final minute floors to zero remaining and reads leave now', () => {
    const flight = makeFlight('2025-06-01T14:00:00Z');
    const leg = { travelMin: 40, bufferKind: 'airportInternational' as const };
    // Leave by 10:20:00Z (lead 220 over the 14:00 departure).
    const at = computeLeaveBy(flight, leg, { nowMin: 0, nowUtcMs: Date.UTC(2025, 5, 1, 10, 20) });
    if (at.status === 'unknown') throw new Error('expected known');
    expect(at.status).toBe('leave-now');
    expect(at.minutesUntilLeave).toBe(0);
    // Thirty seconds before the leave by: the fractional remainder
    // floors to zero whole minutes, so this is leave now too, not
    // an on time reading with nothing left.
    const inside = computeLeaveBy(flight, leg, { nowMin: 0, nowUtcMs: Date.UTC(2025, 5, 1, 10, 19, 30) });
    if (inside.status === 'unknown') throw new Error('expected known');
    expect(inside.status).toBe('leave-now');
    expect(inside.minutesUntilLeave).toBe(0);
    const before = computeLeaveBy(flight, leg, { nowMin: 0, nowUtcMs: Date.UTC(2025, 5, 1, 10, 18, 30) });
    if (before.status === 'unknown') throw new Error('expected known');
    expect(before.status).toBe('on-time');
    expect(before.minutesUntilLeave).toBe(1);
  });

  it('all in path: leaveByForItem reads leave now at its leave by minute', () => {
    const flight = makeFlight('2027-05-14T07:40:00.000Z', {
      startMin: 520,
      endMin: 680,
      leaveByBufferMin: 150,
    });
    const at = leaveByForItem(flight, { travelMin: null }, { nowMin: 370, nowUtcMs: 0 });
    if (at.status === 'unknown') throw new Error('expected known');
    expect(at.leaveByMin).toBe(370);
    expect(at.status).toBe('leave-now');
    expect(at.minutesUntilLeave).toBe(0);
    const before = leaveByForItem(flight, { travelMin: null }, { nowMin: 369, nowUtcMs: 0 });
    if (before.status === 'unknown') throw new Error('expected known');
    expect(before.status).toBe('on-time');
    expect(before.minutesUntilLeave).toBe(1);
    const past = leaveByForItem(flight, { travelMin: null }, { nowMin: 371, nowUtcMs: 0 });
    if (past.status === 'unknown') throw new Error('expected known');
    expect(past.status).toBe('late');
  });
});

describe('next departure selection', () => {
  it('skips bench, done, and started items', () => {
    const items = [
      makeItem({ id: 'started', startMin: 480, endMin: 700 }),
      makeItem({ id: 'done', startMin: 560, status: 'done' }),
      makeItem({ id: 'bench', kind: 'bench', startMin: 540 }),
      makeItem({ id: 'next', startMin: 600 }),
      makeItem({ id: 'later', startMin: 900 }),
    ];
    expect(nextDeparture(items, 500)?.id).toBe('next');
    const result = leaveByForNext(items, () => ({ travelMin: 20 }), { nowMin: 500, nowUtcMs: AT_0900Z });
    expect(result?.itemId).toBe('next');
    // The 'next' item carries the makeItem all in lead of 15, and the
    // lead wins through leaveByForItem: 600 - 15, not the leg's
    // 600 - 20 travel - 10 buffer the old direct computeLeaveBy call
    // produced.
    expect(result?.leaveByMin).toBe(585);
  });
});

describe('panel 21 leave by guards', () => {
  it('frames a flight with no departureUtc as local, from its local anchor', () => {
    const booking: BookingDetails = {
      subtype: 'flight',
      provider: 'Air France',
      reference: 'ABC123',
      address: '',
      cutoffs: [],
      carrier: 'AF',
      flightNumber: '22',
      fromCode: 'CDG',
      toCode: 'JFK',
    };
    const flight = makeItem({ kind: 'booking', title: 'AF22', startMin: 600, booking });
    const result = computeLeaveBy(flight, { travelMin: 30 }, { nowMin: 500, nowUtcMs: AT_0900Z });
    if (result.status === 'unknown') throw new Error('expected known');
    // The anchor actually used is the local startMin, so the result is a
    // local leave by minute, not a UTC instant wearing a utc label.
    expect(result.frame).toBe('local');
    expect(result.leaveByMin).toBe(600 - 30 - DEFAULT_BUFFER_PROFILE.airportInternational);
    expect(result.leaveByUtc).toBeNull();
  });

  it('ignores an unknown buffer kind instead of reading undefined minutes', () => {
    const leg = { travelMin: 20, bufferKind: 'helicopter' } as unknown as Parameters<
      typeof computeLeaveBy
    >[1];
    const result = computeLeaveBy(makeItem(), leg, { nowMin: 500, nowUtcMs: AT_0900Z });
    if (result.status === 'unknown') throw new Error('expected known');
    expect(result.bufferKind).toBe('default');
    expect(result.bufferMin).toBe(DEFAULT_BUFFER_PROFILE.default);
    expect(Number.isFinite(result.leaveByMin ?? Number.NaN)).toBe(true);
  });

  it('reports a null travel time on the missing anchor path too', () => {
    const timeless = makeItem({ startMin: null, endMin: null });
    const result = computeLeaveBy(
      timeless,
      { travelMin: Number.NaN },
      { nowMin: 500, nowUtcMs: AT_0900Z },
    );
    expect(result.status).toBe('unknown');
    expect(result.travelMin).toBeNull();
  });
});

describe('leaveByForItem: the one derivation every surface shares', () => {
  it('uses the item all in lead even when travel time is unknown, matching derive.leaveByMin', () => {
    // Phase 1 capture defect: the sample flight (start 8:40 AM, all
    // in lead 150) read "Leave by: unknown" on its leg card, which
    // ran computeLeaveBy with no travel minutes, while the Next card
    // read "Leave by 6:10 AM" from the lead. One derivation now
    // serves both.
    const flight = makeFlight('2027-05-14T07:40:00.000Z', {
      startMin: 520,
      endMin: 680,
      leaveByBufferMin: 150,
    });
    const result = leaveByForItem(flight, { travelMin: null }, { nowMin: 0, nowUtcMs: 0 });
    if (result.status === 'unknown') throw new Error('expected known');
    expect(result.frame).toBe('local');
    expect(result.leaveByMin).toBe(370);
    expect(result.leaveByMin).toBe(leaveByMin(flight, 30));
    expect(result.leaveByMin).toBe(allInLeaveByMin(flight, 30));
    expect(result.breakdown.travelMin).toBeNull();
    expect(result.breakdown.bufferMin).toBe(150);
  });

  it('scales the all in lead by pacing, exactly as the Next card does', () => {
    const flight = makeFlight('2027-05-14T07:40:00.000Z', {
      startMin: 520,
      leaveByBufferMin: 150,
    });
    const result = leaveByForItem(
      flight,
      { travelMin: null },
      { nowMin: 0, nowUtcMs: 0, pacing: 'plenty' },
    );
    if (result.status === 'unknown') throw new Error('expected known');
    expect(result.leaveByMin).toBe(520 - 225);
    expect(result.leaveByMin).toBe(leaveByMin(flight, 30, 'plenty'));
  });

  it('falls through to computeLeaveBy for an item with no lead of its own', () => {
    const plain = makeItem({ leaveByBufferMin: null });
    const result = leaveByForItem(plain, { travelMin: null }, { nowMin: 500, nowUtcMs: AT_0900Z });
    expect(result.status).toBe('unknown');
    if (result.status === 'unknown') expect(result.reason).toBe('travel-time-unknown');
  });
});

describe('buffer inference provenance (fix/leaveby-provenance)', () => {
  function makeRouteFlight(fromCode: string, toCode: string, overrides: Partial<Item> = {}): Item {
    const booking: BookingDetails = {
      subtype: 'flight',
      provider: 'Test Air',
      reference: 'TEST1',
      address: '',
      cutoffs: [],
      carrier: 'TA',
      flightNumber: '1',
      fromCode,
      toCode,
      departureUtc: '2027-05-14T07:40:00.000Z',
    };
    return makeItem({
      id: 'flight_' + fromCode + '_' + toCode,
      kind: 'booking',
      title: 'TA1 ' + fromCode + ' to ' + toCode,
      startMin: 460,
      endMin: 700,
      leaveByBufferMin: null,
      booking,
      ...overrides,
    });
  }

  it('marks a both endpoints resolved same country flight known-domestic', () => {
    const hop = makeRouteFlight('PHX', 'DEN');
    expect(inferBuffer(hop)).toEqual({ kind: 'airportDomestic', provenance: 'known-domestic' });
    expect(inferBufferKind(hop)).toBe('airportDomestic');
    const result = computeLeaveBy(hop, { travelMin: 40 }, { nowMin: 0, nowUtcMs: AT_0900Z });
    expect(result.bufferKind).toBe('airportDomestic');
    expect(result.bufferSource).toBe('inferred');
    expect(result.bufferProvenance).toBe('known-domestic');
  });

  it('marks a both endpoints resolved cross country flight known-international', () => {
    const flight = makeRouteFlight('CDG', 'JFK');
    expect(inferBuffer(flight)).toEqual({
      kind: 'airportInternational',
      provenance: 'known-international',
    });
    const result = computeLeaveBy(flight, { travelMin: 40 }, { nowMin: 0, nowUtcMs: AT_0900Z });
    expect(result.bufferProvenance).toBe('known-international');
  });

  it('marks an unresolved route unknown-route, on the same international buffer', () => {
    const flight = makeRouteFlight('XXX', 'YYY');
    expect(inferBuffer(flight)).toEqual({
      kind: 'airportInternational',
      provenance: 'unknown-route',
    });
    const result = computeLeaveBy(flight, { travelMin: 40 }, { nowMin: 0, nowUtcMs: AT_0900Z });
    expect(result.bufferKind).toBe('airportInternational');
    expect(result.bufferSource).toBe('inferred');
    expect(result.bufferProvenance).toBe('unknown-route');
  });

  it('resolves the zones the tz tables name: Nuuk to Kulusuk is known domestic', () => {
    // GOH and KUS resolve only through their IANA zone
    // (America/Nuuk); ZONE_COUNTRY had no entry for it, so this hop
    // read unknown-route before the table was completed.
    const hop = makeRouteFlight('GOH', 'KUS');
    expect(inferBuffer(hop)).toEqual({ kind: 'airportDomestic', provenance: 'known-domestic' });
  });

  it('resolves the zones the tz tables name: Almaty to Aktau and Tashkent to Nukus are known domestic', () => {
    expect(inferBuffer(makeRouteFlight('ALA', 'SCO'))).toEqual({
      kind: 'airportDomestic',
      provenance: 'known-domestic',
    });
    expect(inferBuffer(makeRouteFlight('TAS', 'NCU'))).toEqual({
      kind: 'airportDomestic',
      provenance: 'known-domestic',
    });
  });

  it('resolves the zones the tz tables name: Accra to São Tomé and Vágar to Keflavík are known international', () => {
    expect(inferBuffer(makeRouteFlight('ACC', 'TMS'))).toEqual({
      kind: 'airportInternational',
      provenance: 'known-international',
    });
    expect(inferBuffer(makeRouteFlight('FAE', 'KEF'))).toEqual({
      kind: 'airportInternational',
      provenance: 'known-international',
    });
  });

  it('carries no provenance for non flight inference or an explicit leg kind', () => {
    expect(inferBuffer(makeItem({ booking: null })).provenance).toBeNull();
    const flight = makeRouteFlight('CDG', 'JFK');
    const result = computeLeaveBy(
      flight,
      { travelMin: 40, bufferKind: 'airportDomestic' },
      { nowMin: 0, nowUtcMs: AT_0900Z },
    );
    expect(result.bufferSource).toBe('leg-kind');
    expect(result.bufferProvenance).toBeNull();
  });

  it('keeps the inferred provenance when a leg supplies minutes but no kind', () => {
    const flight = makeRouteFlight('CDG', 'JFK');
    const result = computeLeaveBy(
      flight,
      { travelMin: 25, bufferMin: 30 },
      { nowMin: 0, nowUtcMs: AT_0900Z },
    );
    expect(result.bufferSource).toBe('leg-minutes');
    expect(result.bufferKind).toBe('airportInternational');
    expect(result.bufferProvenance).toBe('known-international');
  });

  it('names the all in lead path item-lead, never leg-minutes, with no provenance', () => {
    const flight = makeRouteFlight('CDG', 'JFK', { leaveByBufferMin: 150, startMin: 520 });
    const result = leaveByForItem(flight, { travelMin: null }, { nowMin: 0, nowUtcMs: 0 });
    if (result.status === 'unknown') throw new Error('expected known');
    expect(result.bufferSource).toBe('item-lead');
    expect(result.bufferProvenance).toBeNull();
    expect(bufferBasisLabelFor(result.bufferSource)).toBe('buffer set for this stop');
    expect(result.breakdown.bufferSourceLabel).toContain('buffer set for this stop');
  });
});

describe('leaveByForNext: the same entry point as every other surface', () => {
  it('agrees with derive.leaveByMin for a next item carrying an all in lead, even with no travel time', () => {
    // Regression pin for the slice 2 finding: leaveByForNext used to
    // call computeLeaveBy directly, which never reads the all in
    // lead, so this flight read unknown here while the Next card,
    // reading derive.leaveByMin, showed 6:10 AM for the same item.
    const flight = makeFlight('2027-05-14T07:40:00.000Z', {
      startMin: 520,
      endMin: 680,
      leaveByBufferMin: 150,
    });
    const ctx = { nowMin: 0, nowUtcMs: 0 };
    const result = leaveByForNext([flight], () => ({ travelMin: null }), ctx);
    expect(result?.itemId).toBe(flight.id);
    if (!result || result.status === 'unknown') throw new Error('expected known');
    expect(result.leaveByMin).toBe(370);
    expect(result.leaveByMin).toBe(leaveByMin(flight, 30));
    expect(result.leaveByMin).toBe(allInLeaveByMin(flight, 30));
    expect(result.leaveByMin).toBe(leaveByForItem(flight, { travelMin: null }, ctx).leaveByMin);
  });

  it('agrees with the derive path under pacing for an all in lead item', () => {
    const flight = makeFlight('2027-05-14T07:40:00.000Z', {
      startMin: 520,
      endMin: 680,
      leaveByBufferMin: 150,
    });
    const ctx = { nowMin: 0, nowUtcMs: 0, pacing: 'plenty' as const };
    const result = leaveByForNext([flight], () => ({ travelMin: null }), ctx);
    if (!result || result.status === 'unknown') throw new Error('expected known');
    expect(result.leaveByMin).toBe(520 - 225);
    expect(result.leaveByMin).toBe(leaveByMin(flight, 30, 'plenty'));
  });

  it('still uses the leg computation when the next item carries no lead of its own', () => {
    const plain = makeItem({ leaveByBufferMin: null, startMin: 600 });
    const result = leaveByForNext([plain], () => ({ travelMin: 20 }), {
      nowMin: 500,
      nowUtcMs: AT_0900Z,
    });
    expect(result?.itemId).toBe(plain.id);
    expect(result?.leaveByMin).toBe(600 - 20 - DEFAULT_BUFFER_PROFILE.default);
  });
});

describe('parseUtcInstant: the strict instant contract', () => {
  it('accepts explicit offsets and fractions, converting to the epoch', () => {
    expect(parseUtcInstant('2025-06-01T14:00:00Z')).toBe(Date.UTC(2025, 5, 1, 14, 0));
    expect(parseUtcInstant('2025-06-01T16:05:00+02:00')).toBe(Date.UTC(2025, 5, 1, 14, 5));
    expect(parseUtcInstant('2025-06-01T09:00:00-05:00')).toBe(Date.UTC(2025, 5, 1, 14, 0));
    expect(parseUtcInstant('2025-06-01T14:00:00.500Z')).toBe(Date.UTC(2025, 5, 1, 14, 0, 0, 500));
    expect(parseUtcInstant('2025-06-01T14:00Z')).toBe(Date.UTC(2025, 5, 1, 14, 0));
    expect(parseUtcInstant('2024-02-29T12:00:00Z')).toBe(Date.UTC(2024, 1, 29, 12, 0));
  });

  it('rejects impossible calendar values instead of normalizing them', () => {
    // Date.parse / Date.UTC roll these into neighbouring real
    // instants; the round trip validation refuses them all.
    expect(parseUtcInstant('2025-02-30T14:00:00Z')).toBeNull();
    expect(parseUtcInstant('2025-02-29T14:00:00Z')).toBeNull();
    expect(parseUtcInstant('2025-13-01T14:00:00Z')).toBeNull();
    expect(parseUtcInstant('2025-06-01T25:00:00Z')).toBeNull();
    expect(parseUtcInstant('2025-06-01T24:00:00Z')).toBeNull();
    expect(parseUtcInstant('2025-06-01T14:60:00Z')).toBeNull();
    expect(parseUtcInstant('2025-06-01T14:00:60Z')).toBeNull();
    expect(parseUtcInstant('2025-06-01T14:00:00+25:00')).toBeNull();
    expect(parseUtcInstant('2025-06-01T14:00:00+02:60')).toBeNull();
  });
});

describe('leaveByContextAt: one instant, two clocks that agree', () => {
  const INSTANT = Date.UTC(2025, 5, 1, 14, 30); // 2025-06-01 14:30 UTC

  it('derives both clocks from the instant in the named zone', () => {
    // June in New York is EDT (UTC-4): 14:30 UTC is 10:30 local.
    const ctx = leaveByContextAt(INSTANT, 'America/New_York');
    expect(ctx).not.toBeNull();
    expect(ctx?.nowUtcMs).toBe(INSTANT);
    expect(ctx?.nowMin).toBe(10 * 60 + 30);
    const utc = leaveByContextAt(new Date(INSTANT), 'UTC');
    expect(utc?.nowMin).toBe(14 * 60 + 30);
    expect(utc?.nowUtcMs).toBe(INSTANT);
  });

  it('accepts a strict ISO string instant', () => {
    const ctx = leaveByContextAt('2025-06-01T14:30:00Z', 'UTC');
    expect(ctx?.nowUtcMs).toBe(INSTANT);
    expect(ctx?.nowMin).toBe(14 * 60 + 30);
  });

  it('without a zone, reads the instant in device local minutes', () => {
    const ctx = leaveByContextAt(INSTANT);
    const d = new Date(INSTANT);
    expect(ctx?.nowUtcMs).toBe(INSTANT);
    expect(ctx?.nowMin).toBe(d.getHours() * 60 + d.getMinutes());
  });

  it('rejects non finite and unparseable instants instead of building a clock', () => {
    // The GPT 22 defect shape: a literal context carrying NaN made
    // every UTC comparison false and the result read on time. The
    // constructor refuses to build such a context at all.
    expect(leaveByContextAt(Number.NaN)).toBeNull();
    expect(leaveByContextAt(Number.POSITIVE_INFINITY)).toBeNull();
    expect(leaveByContextAt(new Date(Number.NaN))).toBeNull();
    expect(leaveByContextAt('not a date')).toBeNull();
    expect(leaveByContextAt('2025-06-01T14:30:00')).toBeNull();
  });

  it('rejects a named zone that does not resolve, never degrading frames', () => {
    expect(leaveByContextAt(INSTANT, 'Not/AZone')).toBeNull();
  });

  it('carries profile and pacing extras through', () => {
    const ctx = leaveByContextAt(INSTANT, 'UTC', { pacing: 'tight' });
    expect(ctx?.pacing).toBe('tight');
  });

  it('agrees with the literal two clock context on both anchor frames', () => {
    const built = leaveByContextAt(AT_0900Z, 'UTC');
    if (!built) throw new Error('expected a context');
    const literal = { nowMin: 540, nowUtcMs: AT_0900Z };
    expect(built.nowMin).toBe(literal.nowMin);
    // Local anchor.
    expect(computeLeaveBy(makeItem(), { travelMin: 30 }, built)).toEqual(
      computeLeaveBy(makeItem(), { travelMin: 30 }, literal),
    );
    // UTC anchor.
    const flight = makeFlight('2025-06-01T14:00:00Z');
    expect(computeLeaveBy(flight, { travelMin: 40 }, built)).toEqual(
      computeLeaveBy(flight, { travelMin: 40 }, literal),
    );
  });

  it('crosses the late boundary on both frames at the same instant', () => {
    // Flight leave by is 10:20 UTC (14:00 departure, 40 travel,
    // 180 international buffer). One minute before, the built
    // context reads on time; one minute after, late, with the
    // overrun read off the UTC clock the same context carries.
    const flight = makeFlight('2025-06-01T14:00:00Z');
    const leg = { travelMin: 40, bufferKind: 'airportInternational' as const };
    const before = leaveByContextAt(Date.UTC(2025, 5, 1, 10, 19), 'UTC');
    const after = leaveByContextAt(Date.UTC(2025, 5, 1, 10, 21), 'UTC');
    if (!before || !after) throw new Error('expected contexts');
    const onTime = computeLeaveBy(flight, leg, before);
    const late = computeLeaveBy(flight, leg, after);
    expect(onTime.status).toBe('on-time');
    if (late.status === 'unknown') throw new Error('expected known');
    expect(late.status).toBe('late');
    expect(late.overrunMin).toBe(1);
  });
});

// Proposal 28: leave by breakdown, why lines, and the pacing
// preference. All data fictional.

import { beforeEach, describe, expect, it } from 'vitest';
import {
  computeLeaveBy,
  leaveByWhyLine,
  scaleBufferMinutes,
} from '../src/core/leaveby';
import { leaveByMin } from '../src/core/derive';
import type { BookingDetails, Item } from '../src/core/types';
import { legCardFor } from '../src/ui/leg-card';
import { mount as mountNextCard, nextCardWhyLine } from '../src/ui/next-card';
import { PACING_SETTINGS_KEY, readPacing, setPacing } from '../src/ui/pacing-settings';
import { FakeElement, installFakeDocument } from './fake-dom';

const CREATED = '2026-11-28T00:00:00.000Z';
const AT_0900Z = Date.UTC(2025, 5, 1, 9, 0);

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
    fromCode: 'BKK',
    fromCity: 'Bangkok',
    toCode: 'HAN',
    toCity: 'Hanoi',
    terminal: '1',
    departureUtc: '2027-01-10T04:00:00Z',
  };
  return makeItem({
    id: 'flight_1',
    kind: 'booking',
    title: 'TA100 to Hanoi',
    startMin: 660,
    endMin: 810,
    booking,
    ...overrides,
  });
}

describe('breakdown', () => {
  it('exposes travel, buffer, and profile name for a known leg', () => {
    const result = computeLeaveBy(makeItem(), { travelMin: 25 }, { nowMin: 500, nowUtcMs: AT_0900Z });
    if (result.status === 'unknown') throw new Error('expected known');
    expect(result.breakdown).toEqual({
      travelMin: 25,
      bufferMin: 10,
      bufferKind: 'default',
      profileName: 'standard buffer',
      pacing: 'balanced',
      travelSourceLabel: 'travel time source not recorded; fetch time not recorded, so not shown as live',
      bufferSourceLabel: 'profile default, scaled by Balanced pacing',
      travelProviderId: null,
      travelFetchedAtISO: null,
    });
    expect(result.leaveByMin).toBe(565);
    expect(
      leaveByWhyLine(result.breakdown, 'Leave by 9:25 AM'),
    ).toBe('Leave by 9:25 AM: 25 minutes travel (travel time source not recorded; fetch time not recorded, so not shown as live) + 10 minutes standard buffer (profile default, scaled by Balanced pacing)');
  });

  it('names the international airport profile for a flight', () => {
    const result = computeLeaveBy(makeFlight(), { travelMin: 30 }, { nowMin: 0, nowUtcMs: 0 });
    expect(result.breakdown.profileName).toBe('international airport buffer');
    expect(result.breakdown.bufferMin).toBe(180);
  });

  it('never fabricates a travel figure when travel time is unknown', () => {
    const result = computeLeaveBy(makeItem(), { travelMin: null }, { nowMin: 500, nowUtcMs: AT_0900Z });
    expect(result.status).toBe('unknown');
    expect(result.breakdown.travelMin).toBeNull();
    expect(result.breakdown.bufferMin).toBe(10);
    expect(result.breakdown.profileName).toBe('standard buffer');
    // The buffer only form of the why line states only what is known.
    expect(leaveByWhyLine(result.breakdown, 'Leave by 9:50 AM')).toBe(
      'Leave by 9:50 AM: travel time unknown + 10 minutes standard buffer (profile default, scaled by Balanced pacing)',
    );
  });
});

describe('unknown breakdown carries no travel figure (fix 1)', () => {
  it('the review probe: unparseable departure with travelMin 40 yields a buffer only breakdown', () => {
    const flight = makeFlight({
      booking: {
        subtype: 'flight',
        provider: 'Test Air',
        reference: 'TESTF1',
        address: '',
        cutoffs: [],
        carrier: 'TA',
        flightNumber: '100',
        fromCode: 'BKK',
        fromCity: 'Bangkok',
        toCode: 'HAN',
        toCity: 'Hanoi',
        terminal: '1',
        departureUtc: 'not a date',
      },
    });
    const result = computeLeaveBy(flight, { travelMin: 40 }, { nowMin: 0, nowUtcMs: AT_0900Z });
    if (result.status !== 'unknown') throw new Error('expected unknown');
    expect(result.reason).toBe('departure-unparseable');
    // The result's own travelMin keeps the supplied input semantics.
    expect(result.travelMin).toBe(40);
    // The breakdown, which exists to be printed, carries no travel figure.
    expect(result.breakdown.travelMin).toBeNull();
    expect(leaveByWhyLine(result.breakdown, 'Leave by 9:50 AM')).toBe(
      'Leave by 9:50 AM: travel time unknown + 3 hours international airport buffer (profile default for this booking type, scaled by Balanced pacing)',
    );
  });

  it('no start time with a supplied travel figure also yields a buffer only breakdown', () => {
    const result = computeLeaveBy(
      makeItem({ startMin: null, endMin: null }),
      { travelMin: 40 },
      { nowMin: 500, nowUtcMs: AT_0900Z },
    );
    if (result.status !== 'unknown') throw new Error('expected unknown');
    expect(result.reason).toBe('no-start-time');
    expect(result.travelMin).toBe(40);
    expect(result.breakdown.travelMin).toBeNull();
    expect(leaveByWhyLine(result.breakdown, 'Leave by 9:50 AM')).toBe(
      'Leave by 9:50 AM: travel time unknown + 10 minutes standard buffer (profile default, scaled by Balanced pacing)',
    );
  });

  it('a known result breakdown is unchanged', () => {
    const result = computeLeaveBy(makeItem(), { travelMin: 25 }, { nowMin: 500, nowUtcMs: AT_0900Z });
    if (result.status === 'unknown') throw new Error('expected known');
    expect(result.breakdown.travelMin).toBe(25);
    expect(leaveByWhyLine(result.breakdown, 'Leave by 9:25 AM')).toBe(
      'Leave by 9:25 AM: 25 minutes travel (travel time source not recorded; fetch time not recorded, so not shown as live) + 10 minutes standard buffer (profile default, scaled by Balanced pacing)',
    );
  });
});

describe('pacing scaling', () => {
  it('scales buffers at all three values, half minutes rounding up', () => {
    expect(scaleBufferMinutes(20, 'plenty')).toBe(30);
    expect(scaleBufferMinutes(20, 'balanced')).toBe(20);
    expect(scaleBufferMinutes(20, 'tight')).toBe(10);
    // Rounding rule: Math.round, so 22.5 rounds to 23 and 7.5 to 8.
    expect(scaleBufferMinutes(15, 'plenty')).toBe(23);
    expect(scaleBufferMinutes(15, 'tight')).toBe(8);
  });

  it('moves the leave by minute by the scaled buffer only', () => {
    const plenty = computeLeaveBy(
      makeItem(),
      { travelMin: 25 },
      { nowMin: 500, nowUtcMs: AT_0900Z, pacing: 'plenty' },
    );
    if (plenty.status === 'unknown') throw new Error('expected known');
    expect(plenty.breakdown.bufferMin).toBe(15);
    expect(plenty.breakdown.pacing).toBe('plenty');
    expect(plenty.leaveByMin).toBe(600 - 25 - 15);
    const tight = computeLeaveBy(
      makeItem(),
      { travelMin: 25 },
      { nowMin: 500, nowUtcMs: AT_0900Z, pacing: 'tight' },
    );
    if (tight.status === 'unknown') throw new Error('expected known');
    expect(tight.breakdown.bufferMin).toBe(5);
    expect(tight.leaveByMin).toBe(600 - 25 - 5);
  });

  it('balanced reproduces the pre change leave by minute on the existing fixtures', () => {
    const implicit = computeLeaveBy(makeItem(), { travelMin: 25 }, { nowMin: 500, nowUtcMs: AT_0900Z });
    const balanced = computeLeaveBy(
      makeItem(),
      { travelMin: 25 },
      { nowMin: 500, nowUtcMs: AT_0900Z, pacing: 'balanced' },
    );
    expect(balanced.leaveByMin).toBe(implicit.leaveByMin);
    expect(balanced.leaveByMin).toBe(565);
    // The Today derivation agrees: start 600, default buffer 30.
    const item = makeItem();
    expect(leaveByMin(item, 30)).toBe(570);
    expect(leaveByMin(item, 30, 'balanced')).toBe(570);
    expect(leaveByMin(item, 30, 'plenty')).toBe(555);
    expect(leaveByMin(item, 30, 'tight')).toBe(585);
  });

  it('scales the buffer on the unknown path too, without inventing a leave by', () => {
    const result = computeLeaveBy(
      makeItem(),
      { travelMin: null },
      { nowMin: 500, nowUtcMs: AT_0900Z, pacing: 'plenty' },
    );
    expect(result.status).toBe('unknown');
    expect(result.leaveByMin).toBeNull();
    expect(result.breakdown.bufferMin).toBe(15);
  });
});

describe('leg card why line', () => {
  it('states travel and buffer when travel is known', () => {
    const flight = makeFlight();
    const card = legCardFor(flight, [flight], { travelMin: 30, nowUtcMs: 0 });
    expect(card.leaveByWhyLine).toBe(
      'Leave by 12:30 AM UTC: 30 minutes travel (travel time source not recorded; fetch time not recorded, so not shown as live) + 3 hours international airport buffer (profile default for this booking type, scaled by Balanced pacing)',
    );
  });

  it('is absent when travel is unknown, following the card unknown handling', () => {
    const flight = makeFlight();
    const card = legCardFor(flight, [flight]);
    expect(card.leaveByLine).toBe('unknown');
    expect(card.leaveByWhyLine).toBeNull();
  });

  it('reflects pacing in both the time and the stated buffer', () => {
    const flight = makeFlight();
    const card = legCardFor(flight, [flight], { travelMin: 30, nowUtcMs: 0, pacing: 'plenty' });
    expect(card.leaveByWhyLine).toBe(
      'Leave by 11:00 PM UTC, the day before: 30 minutes travel (travel time source not recorded; fetch time not recorded, so not shown as live) + 4 hours 30 minutes international airport buffer (profile default for this booking type, scaled by Plenty of breathing room pacing)',
    );
  });
});

describe('next card why line', () => {
  it('formats the full breakdown, and the buffer only form when travel is unknown', () => {
    const known = computeLeaveBy(makeItem(), { travelMin: 25 }, { nowMin: 500, nowUtcMs: AT_0900Z });
    // UI phase 3: the Next card face speaks plain travel words; the
    // full sourced formula above stays on the leg card.
    expect(nextCardWhyLine(known.breakdown, 565)).toBe(
      '25 minutes to get there, plus 10 minutes of cushion.',
    );
    expect(nextCardWhyLine({ ...known.breakdown, travelMin: null }, 565)).toBe(
      'Travel time is not yet verified. A buffer of 10 minutes is added.',
    );
    expect(nextCardWhyLine(null, 565)).toBeNull();
    expect(nextCardWhyLine(known.breakdown, null)).toBeNull();
  });

  function byClass(root: FakeElement, cls: string): FakeElement | undefined {
    if (root.className.split(' ').includes(cls)) return root;
    for (const child of root.children) {
      const found = byClass(child, cls);
      if (found) return found;
    }
    return undefined;
  }

  it('renders the why line under the leave by time, and nothing without a breakdown', () => {
    installFakeDocument();
    const item = makeItem({ title: 'City Museum', startMin: 600 });
    const known = computeLeaveBy(item, { travelMin: 25 }, { nowMin: 500, nowUtcMs: AT_0900Z });
    const withWhy = new FakeElement('div');
    mountNextCard(withWhy as unknown as HTMLElement, {
      next: item,
      leaveByMin: 565,
      leaveByBreakdown: known.breakdown,
      nowMin: 500,
    });
    expect(byClass(withWhy, 'next-card__why')?.textContent).toBe(
      '25 minutes to get there, plus 10 minutes of cushion.',
    );
    const without = new FakeElement('div');
    mountNextCard(without as unknown as HTMLElement, {
      next: item,
      leaveByMin: 565,
      nowMin: 500,
    });
    expect(byClass(without, 'next-card__why')?.textContent).toBe('');
  });
});

describe('pacing persistence (device local, now mode pattern)', () => {
  function memoryStorage(): Storage {
    const map = new Map<string, string>();
    return {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
      removeItem: (k: string) => void map.delete(k),
      clear: () => map.clear(),
      key: () => null,
      length: 0,
    } as Storage;
  }

  beforeEach(() => {
    (globalThis as { localStorage?: Storage }).localStorage = memoryStorage();
  });

  it('defaults to balanced and round trips each value', () => {
    expect(readPacing()).toBe('balanced');
    setPacing('plenty');
    expect(readPacing()).toBe('plenty');
    const raw = (globalThis as { localStorage: Storage }).localStorage.getItem(PACING_SETTINGS_KEY);
    expect(raw).toContain('"plenty"');
    setPacing('tight');
    expect(readPacing()).toBe('tight');
    setPacing('balanced');
    expect(readPacing()).toBe('balanced');
  });

  it('falls back to balanced on an unreadable stored value', () => {
    const store = (globalThis as { localStorage: Storage }).localStorage;
    store.setItem(PACING_SETTINGS_KEY, JSON.stringify({ pacing: 'whenever' }));
    expect(readPacing()).toBe('balanced');
    store.setItem(PACING_SETTINGS_KEY, 'not json');
    expect(readPacing()).toBe('balanced');
  });
});

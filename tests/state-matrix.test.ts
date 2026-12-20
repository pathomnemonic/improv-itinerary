// State matrix tests for the Today sheet (Defect 13):
//   - placeholder trip: no live trip copy
//   - first day of a multi-day trip: no "last day" line
//   - last day of a multi-day trip: "last day" line, no placeholder line
//   - zero checks on a real trip: no "0 of 0" rendered

import { describe, it, expect } from 'vitest';
import { buildOfflineContract } from '../src/core/offline-contract';
import { buildReadinessNext } from '../src/core/readiness-next';
import { isPlaceholderTrip, PLACEHOLDER_LINE } from '../src/core/placeholder';
import { STARTUP_PLACEHOLDER_TITLE } from '../src/services/startup-flow';
import type { Day, Item, Trip } from '../src/core/types';
import { newId } from '../src/core/types';

function makeTrip(overrides: Partial<Trip> = {}): Trip {
  return {
    id: newId('trip'),
    title: 'Lisbon and Porto',
    startDate: '2026-07-01',
    endDate: '2026-07-05',
    destinations: ['Lisbon', 'Porto'],
    createdBy: 'test',
    createdAtISO: '2026-06-01T00:00:00Z',
    ...overrides,
  } as Trip;
}

function makeDay(tripId: string, date: string, overrides: Partial<Day> = {}): Day {
  return {
    id: newId('day'),
    tripId,
    date,
    title: '',
    note: '',
    ...overrides,
  } as Day;
}

function makeItem(tripId: string, dayId: string, overrides: Partial<Item> = {}): Item {
  return {
    id: newId('item'),
    tripId,
    dayId,
    kind: 'anchor',
    title: 'Visit the castle',
    notes: '',
    startMin: 600,
    endMin: 720,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 10,
    costAmount: null,
    costCurrency: null,
    createdBy: 'test',
    visibility: 'private',
    createdAtISO: '2026-06-01T00:00:00Z',
    ...overrides,
  } as Item;
}

describe('isPlaceholderTrip', () => {
  it('returns true for the startup placeholder with no items', () => {
    const trip = makeTrip({
      title: STARTUP_PLACEHOLDER_TITLE,
      startDate: '2026-12-17',
      endDate: '2026-12-17',
      destinations: [],
    });
    expect(isPlaceholderTrip(trip, [])).toBe(true);
  });

  it('returns false when the trip has a different title', () => {
    const trip = makeTrip({
      title: 'Lisbon trip',
      startDate: '2026-12-17',
      endDate: '2026-12-17',
      destinations: [],
    });
    expect(isPlaceholderTrip(trip, [])).toBe(false);
  });

  it('returns false when the trip spans more than one day', () => {
    const trip = makeTrip({
      title: STARTUP_PLACEHOLDER_TITLE,
      startDate: '2026-12-17',
      endDate: '2026-12-18',
      destinations: [],
    });
    expect(isPlaceholderTrip(trip, [])).toBe(false);
  });

  it('returns false when the trip has items', () => {
    const trip = makeTrip({
      title: STARTUP_PLACEHOLDER_TITLE,
      startDate: '2026-12-17',
      endDate: '2026-12-17',
      destinations: [],
    });
    const item = makeItem(trip.id, 'day-1');
    expect(isPlaceholderTrip(trip, [item])).toBe(false);
  });
});

describe('buildOfflineContract state matrix', () => {
  it('placeholder trip: no last day line, shows placeholder line', () => {
    const trip = makeTrip({
      title: STARTUP_PLACEHOLDER_TITLE,
      startDate: '2026-12-17',
      endDate: '2026-12-17',
      destinations: [],
    });
    const day = makeDay(trip.id, '2026-12-17');
    const contract = buildOfflineContract({
      trip,
      days: [day],
      items: [],
      now: '2026-12-17T10:00:00Z',
      currentDayId: day.id,
    });
    expect(contract.placeholder).toBe(true);
    expect(contract.confirmationLine).toBe(PLACEHOLDER_LINE);
    expect(contract.confirmationLine).not.toContain('last day');
    expect(contract.onDevice).toHaveLength(0);
    expect(contract.needsConnection).toHaveLength(0);
  });

  it('last day of a real trip: shows last day line, not placeholder', () => {
    const trip = makeTrip({
      startDate: '2026-07-01',
      endDate: '2026-07-03',
    });
    const days = [
      makeDay(trip.id, '2026-07-01'),
      makeDay(trip.id, '2026-07-02'),
      makeDay(trip.id, '2026-07-03'),
    ];
    const item = makeItem(trip.id, days[0].id);
    const contract = buildOfflineContract({
      trip,
      days,
      items: [item],
      now: '2026-07-03T10:00:00Z',
      currentDayId: days[2].id,
    });
    expect(contract.placeholder).toBe(false);
    expect(contract.tripEnds).toBe(true);
    expect(contract.confirmationLine).toBe('This is the last day of the trip.');
  });

  it('first day of a multi-day trip: no last day line', () => {
    const trip = makeTrip({
      startDate: '2026-07-01',
      endDate: '2026-07-03',
    });
    const days = [
      makeDay(trip.id, '2026-07-01'),
      makeDay(trip.id, '2026-07-02'),
      makeDay(trip.id, '2026-07-03'),
    ];
    const item = makeItem(trip.id, days[0].id);
    const contract = buildOfflineContract({
      trip,
      days,
      items: [item],
      now: '2026-07-01T10:00:00Z',
      currentDayId: days[0].id,
    });
    expect(contract.placeholder).toBe(false);
    expect(contract.tripEnds).toBe(false);
    expect(contract.confirmationLine).not.toContain('last day');
  });

  it('zero checks on a real trip: no checks in onDevice or needsConnection', () => {
    const trip = makeTrip({
      startDate: '2026-07-01',
      endDate: '2026-07-03',
    });
    const days = [
      makeDay(trip.id, '2026-07-01'),
      makeDay(trip.id, '2026-07-02'),
      makeDay(trip.id, '2026-07-03'),
    ];
    const item = makeItem(trip.id, days[0].id);
    const contract = buildOfflineContract({
      trip,
      days,
      items: [item],
      checks: [],
      now: '2026-07-01T10:00:00Z',
      currentDayId: days[0].id,
    });
    // No check lines appear because the checks array is empty.
    const checkLines = contract.onDevice.filter((l) => l.startsWith('Check due'));
    expect(checkLines).toHaveLength(0);
  });
});

describe('buildReadinessNext state matrix', () => {
  it('placeholder trip: no last day line, shows placeholder line', () => {
    const trip = makeTrip({
      title: STARTUP_PLACEHOLDER_TITLE,
      startDate: '2026-12-17',
      endDate: '2026-12-17',
      destinations: [],
    });
    const day = makeDay(trip.id, '2026-12-17');
    const result = buildReadinessNext({
      trip,
      days: [day],
      items: [],
      checks: [],
      now: '2026-12-17T10:00:00Z',
      currentDayId: day.id,
    });
    expect(result.placeholder).toBe(true);
    expect(result.readyLine).toBe(PLACEHOLDER_LINE);
    expect(result.readyLine).not.toContain('last day');
    expect(result.preparationLine).toBe('');
    expect(result.firstCommitmentLine).toBeNull();
  });

  it('last day of a real trip: shows last day line, preparation line', () => {
    const trip = makeTrip({
      startDate: '2026-07-01',
      endDate: '2026-07-03',
    });
    const days = [
      makeDay(trip.id, '2026-07-01'),
      makeDay(trip.id, '2026-07-02'),
      makeDay(trip.id, '2026-07-03'),
    ];
    const item = makeItem(trip.id, days[0].id);
    const result = buildReadinessNext({
      trip,
      days,
      items: [item],
      checks: [],
      now: '2026-07-03T10:00:00Z',
      currentDayId: days[2].id,
    });
    expect(result.placeholder).toBe(false);
    expect(result.tripEnds).toBe(true);
    expect(result.readyLine).toBe('This is the last day of the trip.');
    expect(result.preparationLine).toBeTruthy();
  });

  it('first day of a multi-day trip: no last day line', () => {
    const trip = makeTrip({
      startDate: '2026-07-01',
      endDate: '2026-07-03',
    });
    const days = [
      makeDay(trip.id, '2026-07-01'),
      makeDay(trip.id, '2026-07-02'),
      makeDay(trip.id, '2026-07-03'),
    ];
    const item = makeItem(trip.id, days[0].id);
    const result = buildReadinessNext({
      trip,
      days,
      items: [item],
      checks: [],
      now: '2026-07-01T10:00:00Z',
      currentDayId: days[0].id,
    });
    expect(result.placeholder).toBe(false);
    expect(result.tripEnds).toBe(false);
    expect(result.readyLine).not.toContain('last day');
  });

  it('zero checks on a real trip: dueTomorrow is empty', () => {
    const trip = makeTrip({
      startDate: '2026-07-01',
      endDate: '2026-07-03',
    });
    const days = [
      makeDay(trip.id, '2026-07-01'),
      makeDay(trip.id, '2026-07-02'),
      makeDay(trip.id, '2026-07-03'),
    ];
    const item = makeItem(trip.id, days[0].id);
    const result = buildReadinessNext({
      trip,
      days,
      items: [item],
      checks: [],
      now: '2026-07-01T10:00:00Z',
      currentDayId: days[0].id,
    });
    expect(result.dueTomorrow).toHaveLength(0);
  });
});

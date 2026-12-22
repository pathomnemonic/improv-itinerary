// Audit spot fixes (whole tree audit settlements, slices 47, 49, 50,
// 51, Dec 21, 2026): the trivially easy confirmed fixes, pinned.
// Slice 47 findings 4 and 5 follow the leg 39 silent catch pattern
// (a swallowed failure keeps its reason in the on device error log);
// findings 6, 7, and 9 and the slice 51 word and dead code fixes live
// in files whose established test pattern is a source pin; the slice
// 49 and 50 core fixes are pinned by behavior.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dueScheduledArrival, scheduledArrivals } from '../src/core/arrival';
import { planDisruption } from '../src/core/disruption';
import type { Day, Item, Trip } from '../src/core/types';

const appSrc = readFileSync(join(process.cwd(), 'src/ui/app.ts'), 'utf8');
const flySrc = readFileSync(join(process.cwd(), 'src/core/flythrough.ts'), 'utf8');
const highlightsSrc = readFileSync(join(process.cwd(), 'src/core/highlights.ts'), 'utf8');

function segment(src: string, startMarker: string, length: number): string {
  const at = src.indexOf(startMarker);
  expect(at, 'marker found: ' + startMarker).toBeGreaterThanOrEqual(0);
  return src.slice(at, at + length);
}

describe('slice 47: app.ts swallowed failures and session state', () => {
  it('Finding 4: a checkArrival failure is recorded in the error log', () => {
    const body = segment(appSrc, 'private async checkArrival', 1400);
    expect(body).toContain("getErrorLog().record('error', err, 'checkArrival')");
  });

  it('Finding 5: a prefetchDayLegs failure is recorded in the error log', () => {
    const body = segment(appSrc, 'private async prefetchDayLegs', 900);
    expect(body).toContain("getErrorLog().record('error', err, 'prefetchDayLegs')");
  });

  it('Finding 6: the email forwarding import sits inside the try, so a failed import renders the failure message', () => {
    const body = segment(appSrc, '// Email forwarding settings: load state', 1200);
    const tryAt = body.indexOf('try {');
    const importAt = body.indexOf("await import('./email-forwarding-settings')");
    expect(tryAt).toBeGreaterThanOrEqual(0);
    expect(importAt).toBeGreaterThan(tryAt);
    expect(body).toContain('Could not load email forwarding settings.');
  });

  it('Findings 7 and 9: sign out clears the six session maps and stops the arrival watch', () => {
    const body = segment(appSrc, 'querySelector(\'[data-action="sign-out"]\')', 2600);
    for (const map of ['dayShareLinks', 'batteryTypedLevels', 'branchResolutionUndo', 'pivotStates', 'pivotSnapshots', 'pivotFlagged']) {
      expect(body).toContain('this.' + map + '.clear()');
    }
    expect(body).toContain('clearInterval(this.arrivalWatch)');
    expect(body).toContain('this.arrivalWatch = null');
  });
});

describe('slice 49, S49-1: a corrupt day.date cannot poison the arrival schedule with NaN', () => {
  const trip = { id: 't', title: 'x', startDate: '2027-05-15', endDate: '2027-05-20', destinations: ['Lisbon', 'Porto'] } as Trip;
  const mkDay = (id: string, date: string): Day => ({ id, tripId: 't', date, title: '', note: '' }) as Day;
  let n = 0;
  const flight = (dayId: string, toCity: string): Item =>
    ({
      id: 'f' + ++n, tripId: 't', dayId, kind: 'booking', title: 'Flight to ' + toCity, notes: '', startMin: 480, endMin: 600, durationMin: null,
      leaveByBufferMin: null, conditions: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: n, costAmount: null, costCurrency: null,
      createdBy: 'x', visibility: 'private', createdAtISO: '2027-01-01T00:00:00Z',
      booking: { subtype: 'flight', provider: '', reference: '', address: '', cutoffs: [], toCity },
    }) as unknown as Item;

  it('an unparseable date yields an arrival that never comes due, not NaN', () => {
    const a = scheduledArrivals(trip, [mkDay('dx', 'not-a-date')], [flight('dx', 'Porto')]);
    expect(a).toHaveLength(1);
    expect(Number.isNaN(a[0].atMs)).toBe(false);
    expect(a[0].atMs).toBe(Number.POSITIVE_INFINITY);
    expect(dueScheduledArrival(a, Date.parse('2027-05-17T12:00:00Z'), new Set())).toBeNull();
  });

  it('a date that parses in another shape still lands on a finite day start', () => {
    const a = scheduledArrivals(trip, [mkDay('dy', '2027/05/17')], [flight('dy', 'Porto')]);
    expect(a).toHaveLength(1);
    expect(Number.isFinite(a[0].atMs)).toBe(true);
  });

  it('a well formed date is unchanged', () => {
    const a = scheduledArrivals(trip, [mkDay('dz', '2027-05-17')], [flight('dz', 'Porto')]);
    expect(a).toHaveLength(1);
    expect(Number.isFinite(a[0].atMs)).toBe(true);
  });
});

describe('slice 50, S50-1: the missed branch defaults its clock like its siblings', () => {
  const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2025-05-10', title: 'Lisbon', note: '' };
  let counter = 0;
  const makeId = (p: string) => p + '_' + ++counter;
  function item(over: Partial<Item> & Pick<Item, 'id' | 'kind' | 'title'>): Item {
    return {
      tripId: 'trip_1', dayId: 'day_1', notes: '', startMin: null, endMin: null, durationMin: null,
      leaveByBufferMin: null, conditions: null, booking: null, branchId: null, branchOptionId: null,
      status: 'planned', sortOrder: 0, costAmount: null, costCurrency: null, createdBy: 'user_1',
      visibility: 'private', createdAtISO: '2025-05-01T00:00:00.000Z', ...over,
    };
  }
  function fixture(): Item[] {
    return [
      item({
        id: 'train', kind: 'booking', title: 'Train to Porto', startMin: 870, endMin: 960, sortOrder: 1,
        booking: { subtype: 'transport', provider: 'CP', reference: '', address: '', cutoffs: [] },
      }),
      item({
        id: 'flight2', kind: 'anchor', title: 'Flight to Madrid', startMin: 918, endMin: 990, sortOrder: 2, leaveByBufferMin: 30,
        booking: { subtype: 'flight', provider: 'TP', reference: '', address: '', cutoffs: [], departureUtc: '2025-05-10T14:38:00.000Z' },
      }),
    ];
  }

  afterEach(() => {
    vi.useRealTimers();
  });

  it('with no atISO given, the missed plan reads the current time, not the epoch', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2025-05-10T15:00:00.000Z'));
    const implicit = planDisruption(day, fixture(), { kind: 'missed', itemId: 'train', delayMin: 30 }, { makeId });
    const explicit = planDisruption(day, fixture(), { kind: 'missed', itemId: 'train', delayMin: 30 }, { makeId, atISO: '2025-05-10T15:00:00.000Z' });
    // The later flight's leave by (14:38 UTC minus its 30 minute buffer)
    // is already past at 15:00 UTC, so both readings call it impossible.
    expect(implicit.plainEnglish.some((l) => l.includes('Flight to Madrid') && l.includes('impossible'))).toBe(true);
    expect(implicit.plainEnglish).toEqual(explicit.plainEnglish);
  });
});

describe('slice 51: flythrough words and the highlights dead parameter', () => {
  it('S51-1: the flythrough header states a target with a per step floor, not a fixed budget', () => {
    expect(flySrc).not.toContain('Budget is fixed');
    expect(flySrc).toContain('MIN_STEP_MS');
  });

  it('S51-2: the promote event factory takes no patched item it would ignore', () => {
    expect(highlightsSrc).toContain('const event = (): ItemEvent => ({');
    expect(highlightsSrc).not.toContain('event(patched)');
  });
});

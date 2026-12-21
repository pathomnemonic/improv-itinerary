// Fog upgrade, slice 1: settlement gates.
//
// The delivered gate files (tests/background-recording.test.ts and
// tests/fog-grid.test.ts) pin the pure layer and the service seam.
// These gates pin what the settlement wired around them: the real
// production counts function, the backup exclusion for the new
// device only records, trip deletion removing the new records, and
// the app level wiring the delivery could only describe. Every
// fixture is invented.

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import { createBackup, restoreBackup } from '../src/services/backup';
import { computeTripCounts } from '../src/core/fog-grid';
import { trackDistanceKm } from '../src/core/day-track';
import type { Trip, Day } from '../src/core/types';
import type { VaultService } from '../src/services/vault';

describe('counts from stored day tracks (G13, production path)', () => {
  it('totals the stored tracks and counts only the days that hold one', () => {
    const dayA = [
      { lat: 38.72, lng: -9.14, t: 0 },
      { lat: 38.73, lng: -9.13, t: 60_000 },
    ];
    const dayB = [
      { lat: 41.15, lng: -8.63, t: 0 },
      { lat: 41.16, lng: -8.62, t: 60_000 },
      { lat: 41.17, lng: -8.61, t: 120_000 },
    ];
    const counts = computeTripCounts([{ points: dayA }, { points: [] }, { points: dayB }]);
    expect(counts.daysWithRecordings).toBe(2);
    expect(counts.totalDistanceKm).toBeCloseTo(trackDistanceKm(dayA) + trackDistanceKm(dayB), 9);
  });

  it('a trip with no recordings counts zero of both', () => {
    expect(computeTripCounts([])).toEqual({ totalDistanceKm: 0, daysWithRecordings: 0 });
    expect(computeTripCounts([{ points: [] }])).toEqual({ totalDistanceKm: 0, daysWithRecordings: 0 });
  });
});

describe('privacy exclusions for the new records (G16, production paths)', () => {
  it('a traveler made backup contains no track, fog cell, kept coverage, or recording state record', async () => {
    const store = new MemoryStore();
    await store.init();
    await store.put('trips', { id: 't1', title: 'Invented trip' } as never);
    await store.put('settings', { id: 'day-track:d1', tripId: 't1', points: [{ lat: 1, lng: 2, t: 3 }] } as never);
    await store.put('settings', { id: 'fog-cells:d1', dayId: 'd1', cells: '123;45' } as never);
    await store.put('settings', { id: 'fog-kept', cells: '999;1', keptTripCount: 2 } as never);
    await store.put('settings', { id: 'recording-background:t1', tripId: 't1', state: 'Recording' } as never);
    await store.put('settings', { id: 'track-recording:t1', tripId: 't1', enabled: true } as never);
    await store.put('settings', { id: 'plain-setting', value: 1 } as never);

    const { json } = await createBackup(store, new Date('2027-05-01T10:00:00Z'));
    expect(json).not.toContain('day-track:');
    expect(json).not.toContain('fog-cells:');
    expect(json).not.toContain('fog-kept');
    expect(json).not.toContain('recording-background:');
    expect(json).not.toContain('123;45');
    expect(json).toContain('plain-setting');

    // And an older backup that still carries them restores none of them.
    const restored = new MemoryStore();
    await restored.init();
    const foreign = JSON.stringify({
      format: 'improv-itinerary-backup',
      version: 1,
      createdISO: '2027-05-01T10:00:00Z',
      collections: {
        settings: [
          { id: 'fog-cells:d9', dayId: 'd9', cells: '5;5' },
          { id: 'fog-kept', cells: '7;7', keptTripCount: 1 },
          { id: 'recording-background:t9', tripId: 't9', state: 'Paused' },
          { id: 'plain-setting', value: 2 },
        ],
      },
    });
    const result = await restoreBackup(restored, foreign);
    expect(result.ok).toBe(true);
    expect(await restored.get('settings', 'fog-cells:d9')).toBeNull();
    expect(await restored.get('settings', 'fog-kept')).toBeNull();
    expect(await restored.get('settings', 'recording-background:t9')).toBeNull();
    expect(await restored.get('settings', 'plain-setting')).not.toBeNull();
  });
});

describe('trip deletion removes the new records (G14, production path)', () => {
  const vault = {
    list: async () => [],
    delete: async () => undefined,
  } as unknown as VaultService;

  it('removes tracks, fog cells, and recording state for the trip, and nothing else', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    const tripA = { id: 'a', title: 'Invented A', startDate: '2027-04-03', endDate: '2027-04-04', destinations: ['Lisbon'], createdBy: 'u', createdAtISO: '2027-01-01T00:00:00Z' } as Trip;
    const tripB = { id: 'b', title: 'Invented B', startDate: '2027-05-03', endDate: '2027-05-04', destinations: ['Porto'], createdBy: 'u', createdAtISO: '2027-01-01T00:00:00Z' } as Trip;
    await repo.saveTrip(tripA);
    await repo.saveTrip(tripB);
    await store.put('days', { id: 'd_a', tripId: 'a', date: '2027-04-03', title: 'Day', note: '' } as Day);
    await store.put('days', { id: 'd_b', tripId: 'b', date: '2027-05-03', title: 'Day', note: '' } as Day);
    await store.put('settings', { id: 'day-track:d_a', tripId: 'a', points: [{ lat: 1, lng: 2, t: 3 }] } as never);
    await store.put('settings', { id: 'fog-cells:d_a', dayId: 'd_a', cells: '10;2' } as never);
    await store.put('settings', { id: 'recording-background:a', tripId: 'a', state: 'Recording' } as never);
    await store.put('settings', { id: 'track-recording:a', tripId: 'a', enabled: true } as never);
    await store.put('settings', { id: 'day-track:d_b', tripId: 'b', points: [{ lat: 4, lng: 5, t: 6 }] } as never);
    await store.put('settings', { id: 'fog-cells:d_b', dayId: 'd_b', cells: '20;2' } as never);
    await store.put('settings', { id: 'fog-kept', cells: '30;2', keptTripCount: 1 } as never);

    await repo.deleteTrip(vault, 'a');

    expect(await store.get('settings', 'day-track:d_a')).toBeNull();
    expect(await store.get('settings', 'fog-cells:d_a')).toBeNull();
    expect(await store.get('settings', 'recording-background:a')).toBeNull();
    expect(await store.get('settings', 'track-recording:a')).toBeNull();
    // The other trip and the device wide kept outline are untouched.
    expect(await store.get('settings', 'day-track:d_b')).not.toBeNull();
    expect(await store.get('settings', 'fog-cells:d_b')).not.toBeNull();
    expect(await store.get('settings', 'fog-kept')).not.toBeNull();
  });
});

describe('foreground points pass through the drift pipeline (G10, service path)', () => {
  it('a spike fix never settles in the day track', async () => {
    const { startRecording, stopRecording } = await import('../src/services/track-recording');
    const data = new Map<string, unknown>();
    const store = {
      async get<T>(collection: string, id: string): Promise<T | null> {
        return (data.get(collection + ':' + id) as T) ?? null;
      },
      async put(collection: string, record: unknown): Promise<void> {
        data.set(collection + ':' + (record as { id: string }).id, record);
      },
    };
    const callbacks: ((pos: { lat: number; lng: number; accuracyM?: number; timestamp?: number } | null) => void)[] = [];
    const watcher = {
      watch(cb: (pos: { lat: number; lng: number; accuracyM?: number; timestamp?: number } | null) => void) {
        callbacks.push(cb);
        return 1;
      },
      clear() {},
    };
    const tick = () => new Promise((r) => setTimeout(r, 10));

    startRecording(store, 'trip1', 'day1', watcher);
    callbacks[0]({ lat: 38.72, lng: -9.14, accuracyM: 10, timestamp: 1_700_000_000_000 });
    await tick();
    // A teleport a full degree north one second later: impossible speed.
    callbacks[0]({ lat: 39.72, lng: -9.14, accuracyM: 10, timestamp: 1_700_000_001_000 });
    await tick();
    // Back near the first point two seconds after it.
    callbacks[0]({ lat: 38.7203, lng: -9.14, accuracyM: 10, timestamp: 1_700_000_002_000 });
    await tick();
    stopRecording(watcher);

    const record = data.get('settings:day-track:day1') as { points: { lat: number }[] } | undefined;
    expect(record).toBeDefined();
    expect(record!.points).toHaveLength(2);
    expect(record!.points.every((p) => Math.abs(p.lat - 39.72) > 0.5)).toBe(true);
  });
});

describe('app level wiring (source reading)', () => {
  const appSrc = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');
  const dayMapSrc = readFileSync(resolve(__dirname, '../src/ui/day-map.ts'), 'utf-8');
  const recapSrc = readFileSync(resolve(__dirname, '../src/ui/evening-recap.ts'), 'utf-8');

  it('the explanation paragraph splits by mode on the background record', () => {
    expect(appSrc).toContain('backgroundStateRecordId(trip.id)');
    expect(appSrc).toContain('backgroundExplanationCopy(backgroundRecord.mode)');
  });

  it('the fog cells are built in Today and supplied to the day map', () => {
    expect(appSrc).toContain('buildFogCellsRecord(day.id, dayTrackRecord.points)');
    expect(appSrc).toContain('fogCellsEncoded,');
    expect(dayMapSrc).toContain('fogCellsEncoded');
    expect(dayMapSrc).toContain('mountFogLayer');
  });

  it('clearing a recording day asks first and clears the cells with the track', () => {
    expect(appSrc).toContain('clearWhileRecordingCopy()');
    expect(appSrc).toContain("remove('settings', fogCellsRecordId(day.id))");
  });

  it('the delete flow asks and merges kept coverage at commit', () => {
    expect(appSrc).toContain('tripDeleteAskCopy(trip.title)');
    expect(appSrc).toContain('mergeIntoKept(existingKept, coverageCellSets)');
  });

  it('the recap reads a driven day as a recorded route', () => {
    expect(appSrc).toContain("'Recorded route'");
    expect(appSrc).toContain('isDayWalking(dayTrackRecord.points)');
    expect(recapSrc).toContain('walkedLabel');
  });

  it('the trip hub states the recorded counts', () => {
    expect(appSrc).toContain('computeTripCounts(hubTracks)');
    expect(appSrc).toContain('Recorded on this trip: ');
  });
});

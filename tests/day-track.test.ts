import { describe, it, expect, vi } from 'vitest';
import {
  trackDistanceKm,
  appendTrackPoint,
  emptyTrack,
  formatTrackDistance,
  trackRecordId,
  type TrackPoint,
  type DayTrack,
} from '../src/core/day-track';
import {
  startRecording,
  stopRecording,
  isRecording,
  type GeolocationWatcher,
  type TrackRecordingStore,
} from '../src/services/track-recording';

// Known coordinates for distance verification.
const lisbon: TrackPoint = { lat: 38.7223, lng: -9.1393, t: 1000 };
const coimbra: TrackPoint = { lat: 40.2033, lng: -8.4103, t: 2000 };
const porto: TrackPoint = { lat: 41.1579, lng: -8.6291, t: 3000 };

describe('day-track: trackDistanceKm', () => {
  it('1. a known polyline produces a distance within 1% of the known sum', () => {
    // Great circle legs: Lisbon to Coimbra 176.2 km, Coimbra to
    // Porto 107.7 km, total 283.9 km (the shipped haversineM sum,
    // verified independently; road distances are longer).
    const km = trackDistanceKm([lisbon, coimbra, porto]);
    expect(km).toBeGreaterThan(281);
    expect(km).toBeLessThan(287);
  });

  it('2. empty track returns 0', () => {
    expect(trackDistanceKm([])).toBe(0);
  });

  it('3. single point returns 0', () => {
    expect(trackDistanceKm([lisbon])).toBe(0);
  });
});

describe('day-track: appendTrackPoint', () => {
  it('4. adds the point and updates endedAt', () => {
    const track = emptyTrack('trip1', 'day1');
    expect(track.points).toHaveLength(0);
    expect(track.endedAt).toBeNull();

    const point: TrackPoint = { lat: 38.72, lng: -9.14, t: Date.now() };
    const updated = appendTrackPoint(track, point);

    expect(updated.points).toHaveLength(1);
    expect(updated.points[0]).toEqual(point);
    expect(updated.endedAt).not.toBeNull();
    expect(updated.tripId).toBe('trip1');
    expect(updated.dayId).toBe('day1');
  });
});

describe('day-track: formatTrackDistance', () => {
  it('formats km distances', () => {
    expect(formatTrackDistance(1.2)).toBe('1.2 km');
    expect(formatTrackDistance(15.3)).toBe('15.3 km');
  });

  it('formats sub-km distances in metres', () => {
    expect(formatTrackDistance(0.85)).toBe('850 m');
    expect(formatTrackDistance(0.1)).toBe('100 m');
  });
});

describe('day-track: trackRecordId', () => {
  it('produces the settings collection id', () => {
    expect(trackRecordId('day-abc')).toBe('day-track:day-abc');
  });
});

// ---------------------------------------------------------------------------
// Integration gate: recording service start/stop
// ---------------------------------------------------------------------------

function makeStore(): TrackRecordingStore & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    async get<T>(collection: string, id: string): Promise<T | null> {
      return (data.get(collection + ':' + id) as T) ?? null;
    },
    async put(collection: string, record: unknown): Promise<void> {
      const r = record as { id: string };
      data.set(collection + ':' + r.id, record);
    },
  };
}

function makeMockWatcher(): GeolocationWatcher & {
  callbacks: ((pos: { lat: number; lng: number; accuracyM?: number; timestamp?: number } | null) => void)[];
  cleared: (string | number)[];
} {
  const callbacks: ((pos: { lat: number; lng: number; accuracyM?: number; timestamp?: number } | null) => void)[] = [];
  const cleared: (string | number)[] = [];
  let nextId = 1;
  return {
    callbacks,
    cleared,
    watch(cb) {
      callbacks.push(cb);
      return nextId++;
    },
    clear(id) {
      cleared.push(id);
    },
  };
}

describe('track-recording service', () => {
  it('5. jitter filtering: points with accuracy > 50m are not recorded', async () => {
    const store = makeStore();
    const watcher = makeMockWatcher();

    startRecording(store, 'trip1', 'day1', watcher);
    expect(isRecording()).toBe(true);
    expect(watcher.callbacks).toHaveLength(1);

    // Send a good point
    watcher.callbacks[0]({ lat: 38.72, lng: -9.14, accuracyM: 10, timestamp: 1_700_000_000_000 });
    await new Promise((r) => setTimeout(r, 10));

    // Send a jittery point (accuracy > 50m)
    watcher.callbacks[0]({ lat: 38.73, lng: -9.13, accuracyM: 100, timestamp: 1_700_000_010_000 });
    await new Promise((r) => setTimeout(r, 10));

    // Send another good point
    watcher.callbacks[0]({ lat: 38.74, lng: -9.12, accuracyM: 15, timestamp: 1_700_000_020_000 });
    await new Promise((r) => setTimeout(r, 10));

    stopRecording(watcher);
    expect(isRecording()).toBe(false);
    expect(watcher.cleared).toHaveLength(1);

    // Only 2 good points should be recorded (the jittery one was skipped)
    const record = store.data.get('settings:day-track:day1') as { points: TrackPoint[] } | undefined;
    expect(record).toBeDefined();
    expect(record!.points).toHaveLength(2);
    expect(record!.points[0].lat).toBeCloseTo(38.72);
    expect(record!.points[1].lat).toBeCloseTo(38.74);
  });

  it('8. start and stop: points are appended to the track', async () => {
    const store = makeStore();
    const watcher = makeMockWatcher();

    startRecording(store, 'trip1', 'day1', watcher);

    // Send three points
    watcher.callbacks[0]({ lat: 38.72, lng: -9.14, timestamp: 1_700_000_000_000 });
    await new Promise((r) => setTimeout(r, 10));
    watcher.callbacks[0]({ lat: 38.73, lng: -9.13, timestamp: 1_700_000_010_000 });
    await new Promise((r) => setTimeout(r, 10));
    watcher.callbacks[0]({ lat: 38.74, lng: -9.12, timestamp: 1_700_000_020_000 });
    await new Promise((r) => setTimeout(r, 10));

    stopRecording(watcher);

    const record = store.data.get('settings:day-track:day1') as { points: TrackPoint[] } | undefined;
    expect(record).toBeDefined();
    expect(record!.points).toHaveLength(3);
    expect(record!.points[0].lat).toBeCloseTo(38.72);
    expect(record!.points[2].lat).toBeCloseTo(38.74);
  });

  it('null positions are ignored', async () => {
    const store = makeStore();
    const watcher = makeMockWatcher();

    startRecording(store, 'trip1', 'day1', watcher);
    watcher.callbacks[0](null);
    await new Promise((r) => setTimeout(r, 10));
    watcher.callbacks[0]({ lat: 38.72, lng: -9.14, timestamp: 1_700_000_000_000 });
    await new Promise((r) => setTimeout(r, 10));
    stopRecording(watcher);

    const record = store.data.get('settings:day-track:day1') as { points: TrackPoint[] } | undefined;
    expect(record).toBeDefined();
    expect(record!.points).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Source-reading gates
// ---------------------------------------------------------------------------

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('fog of war source-reading gates', () => {
  it('6. the opt-in toggle exists in app.ts', () => {
    const appSrc = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');
    expect(appSrc).toContain('data-action="track-recording"');
  });

  it('7. the track polyline layer is wired in app.ts', () => {
    const appSrc = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');
    expect(appSrc).toMatch(/trackPoints|day-track/);
  });
});

describe('fog of war deletion paths', () => {
  it('the clear track action exists in app.ts', () => {
    const appSrc = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');
    expect(appSrc).toContain("'clear-track'");
    expect(appSrc).toContain("day-track:");
  });

  it('deleteTrip cleans up track and opt-in records from settings', () => {
    const repoSrc = readFileSync(resolve(__dirname, '../src/services/repo.ts'), 'utf-8');
    // The deleteTrip method must reference day-track: and track-recording:
    // records for removal.
    expect(repoSrc).toMatch(/day-track:/);
    expect(repoSrc).toMatch(/track-recording:/);
    // And it must remove them inside deleteTrip.
    const deleteTripBlock = repoSrc.slice(
      repoSrc.indexOf('async deleteTrip'),
      repoSrc.indexOf('async getTrip'),
    );
    expect(deleteTripBlock).toContain("'day-track:'");
    expect(deleteTripBlock).toContain("'track-recording:'");
  });

  it('the backup excludes day-track records', () => {
    const backupSrc = readFileSync(resolve(__dirname, '../src/services/backup.ts'), 'utf-8');
    expect(backupSrc).toContain('day-track:');
  });

  it('the clear track button exists in day-map.ts', () => {
    const dayMapSrc = readFileSync(resolve(__dirname, '../src/ui/day-map.ts'), 'utf-8');
    expect(dayMapSrc).toContain('onClearTrack');
    expect(dayMapSrc).toContain('Clear track');
  });

  it('the opt-in explanation copy is present in app.ts', () => {
    const appSrc = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');
    expect(appSrc).toContain('stays on this phone only');
    expect(appSrc).toContain('never included in any export or backup');
  });
});

describe('track recording target (debug pass H5)', () => {
  it('reports the running target and re-targets to another day', async () => {
    const { recordingTarget, stopRecording: stop } = await import('../src/services/track-recording');
    const store = makeStore();
    const watcher = makeMockWatcher();
    startRecording(store, 'trip1', 'day-preview', watcher);
    expect(recordingTarget()).toEqual({ tripId: 'trip1', dayId: 'day-preview' });
    startRecording(store, 'trip1', 'day-today', watcher);
    expect(recordingTarget()).toEqual({ tripId: 'trip1', dayId: 'day-today' });
    stop(watcher);
    expect(recordingTarget()).toBeNull();
  });

  it('Today only records the real day and re-targets a stale recording', () => {
    const src = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');
    expect(src).toContain('locationEnabled() && previewDate === null');
    expect(src).toContain('target.dayId !== day.id');
  });
});

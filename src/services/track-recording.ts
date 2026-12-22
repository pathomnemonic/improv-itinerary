// Track recording service: foreground-only location subscription
// that appends points to a day's track record in the device-local
// settings collection. Composes with the existing measuredPosition
// pattern — it does not replace it. The subscription uses the
// Capacitor Geolocation watchPosition API; tests inject a watcher.
//
// Fog upgrade: each point carries its fix's own timestamp, and the
// trailing window of the track is run through the shared drift
// pipeline (core/day-track) before the record is written, so a
// spike or jitter the pipeline rejects never settles in the track.

import { Geolocation } from '@capacitor/geolocation';
import type { DayTrack, DayTrackRecord, TrackPoint } from '../core/day-track';
import { trackRecordId, emptyTrack, appendTrackPoint, filterDriftPipeline } from '../core/day-track';

export interface TrackRecordingStore {
  get<T extends { id: string }>(collection: string, id: string): Promise<T | null>;
  put(collection: string, record: unknown): Promise<void>;
}

export interface GeolocationWatcher {
  watch(
    callback: (position: { lat: number; lng: number; accuracyM?: number; timestamp?: number } | null) => void,
    options?: { interval?: number },
  ): string | number;
  clear(id: string | number): void;
}

/** Default watcher: the Capacitor Geolocation plugin, reached by
 *  the same static import the locate service uses. The plugin's
 *  watchPosition is asynchronous (it resolves with the callback id),
 *  so the watcher holds the pending id in its closure and a stop that
 *  lands before the id arrives clears the watch the moment it does.
 *  One watcher instance is shared, so a stop issued by a later call
 *  clears the watch an earlier start opened. */
let sharedWatcher: GeolocationWatcher | null = null;

export function defaultWatcherForTest() { return defaultWatcher(); }

function defaultWatcher(): GeolocationWatcher | null {
  if (sharedWatcher) return sharedWatcher;
  // Each watch() owns its own generation, so a stop that lands while an
  // earlier start is still waiting for its native id cannot be undone by a
  // later start: the late id is cleared because its generation is stale.
  let generation = 0;
  const live = new Set<string>();
  sharedWatcher = {
    watch(cb, opts) {
      const mine = ++generation;
      void Geolocation.watchPosition(
        {
          enableHighAccuracy: true,
          timeout: 15000,
          ...(opts?.interval ? { minimumUpdateInterval: opts.interval } : {}),
        },
        (pos) => {
          if (mine !== generation || !pos) return;
          cb({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracyM: pos.coords.accuracy,
            timestamp: pos.timestamp,
          });
        },
      )
        .then((id) => {
          if (mine === generation) live.add(id);
          else void Geolocation.clearWatch({ id }).catch(() => undefined);
        })
        .catch(() => undefined);
      // A new watch replaces any earlier one that already has an id.
      for (const id of [...live]) {
        live.delete(id);
        void Geolocation.clearWatch({ id }).catch(() => undefined);
      }
      return 'capacitor-geolocation';
    },
    clear() {
      generation++;
      for (const id of [...live]) {
        live.delete(id);
        void Geolocation.clearWatch({ id }).catch(() => undefined);
      }
    },
  };
  return sharedWatcher;
}

/** The accuracy threshold: points worse than this are skipped to
 *  avoid GPS jitter inflating the walked distance. */
const ACCURACY_THRESHOLD_M = 50;

/** Recording interval in milliseconds. */
const INTERVAL_MS = 10_000;

let activeWatchId: string | number | null = null;
let activeStore: TrackRecordingStore | null = null;
let activeTripId: string | null = null;
let activeDayId: string | null = null;

/**
 * Start recording the traveler's position for a day's track.
 * Only one recording runs at a time; calling start while one is
 * active stops the previous one first.
 */
export function startRecording(
  store: TrackRecordingStore,
  tripId: string,
  dayId: string,
  watcher?: GeolocationWatcher | null,
): void {
  stopRecording();

  const geo = watcher ?? defaultWatcher();
  if (!geo) return;

  activeStore = store;
  activeTripId = tripId;
  activeDayId = dayId;

  activeWatchId = geo.watch(
    (position) => {
      if (!position) return;
      if (position.accuracyM && position.accuracyM > ACCURACY_THRESHOLD_M) return;
      void recordPoint(position);
    },
    { interval: INTERVAL_MS },
  );
}

/** Stop the current recording, if any. */
export function stopRecording(watcher?: GeolocationWatcher | null): void {
  if (activeWatchId !== null) {
    const geo = watcher ?? defaultWatcher();
    geo?.clear(activeWatchId);
    activeWatchId = null;
  }
  activeStore = null;
  activeTripId = null;
  activeDayId = null;
}

/** The trip and day the running recording writes to, or null. */
export function recordingTarget(): { tripId: string; dayId: string } | null {
  return activeWatchId !== null && activeTripId && activeDayId
    ? { tripId: activeTripId, dayId: activeDayId }
    : null;
}

/** Whether a recording is currently running. */
export function isRecording(): boolean {
  return activeWatchId !== null;
}

async function recordPoint(position: { lat: number; lng: number; accuracyM?: number; timestamp?: number }): Promise<void> {
  if (!activeStore || !activeTripId || !activeDayId) return;

  const recordId = trackRecordId(activeDayId);
  const existing = await activeStore.get<DayTrackRecord>('settings', recordId);

  const track: DayTrack = existing
    ? {
        dayId: existing.dayId,
        tripId: existing.tripId,
        points: existing.points ?? [],
        startedAt: existing.startedAt,
        endedAt: existing.endedAt,
      }
    : emptyTrack(activeTripId, activeDayId);

  const point: TrackPoint = {
    lat: position.lat,
    lng: position.lng,
    // The fix's own timestamp when the watcher carries one; the
    // arrival time only when it does not (test doubles).
    t: position.timestamp ?? Date.now(),
    accuracyM: position.accuracyM,
  };

  const appended = appendTrackPoint(track, point);
  if (appended === track) return;

  // Drift pipeline over the trailing window: the new point can only
  // be judged with its neighbours, so the last three points are re
  // run through the pipeline and spliced back. A point the pipeline
  // drops (a spike, a bad fix) leaves the track again here; the
  // median step smooths what stays.
  const pts = appended.points;
  const tailCount = Math.min(3, pts.length);
  const tail = pts.slice(pts.length - tailCount);
  const cleaned = filterDriftPipeline(tail);
  const tailUnchanged =
    cleaned.length === tail.length &&
    cleaned.every((p, i) => p.lat === tail[i].lat && p.lng === tail[i].lng && p.t === tail[i].t);
  const updated: DayTrack = tailUnchanged
    ? appended
    : {
        ...appended,
        points: [...pts.slice(0, pts.length - tailCount), ...cleaned],
        endedAt:
          cleaned.length > 0
            ? new Date(cleaned[cleaned.length - 1].t).toISOString()
            : appended.endedAt,
      };

  await activeStore.put('settings', {
    id: recordId,
    tripId: updated.tripId,
    dayId: updated.dayId,
    points: updated.points,
    startedAt: updated.startedAt,
    endedAt: updated.endedAt,
  });
}

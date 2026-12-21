// Track recording service: foreground-only location subscription
// that appends points to a day's track record in the device-local
// settings collection. Composes with the existing measuredPosition
// pattern — it does not replace it. The subscription uses the
// Capacitor Geolocation watchPosition API; tests inject a watcher.

import { Geolocation } from '@capacitor/geolocation';
import type { DayTrack, DayTrackRecord, TrackPoint } from '../core/day-track';
import { trackRecordId, emptyTrack, appendTrackPoint } from '../core/day-track';

export interface TrackRecordingStore {
  get<T extends { id: string }>(collection: string, id: string): Promise<T | null>;
  put(collection: string, record: unknown): Promise<void>;
}

export interface GeolocationWatcher {
  watch(
    callback: (position: { lat: number; lng: number; accuracyM?: number } | null) => void,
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

function defaultWatcher(): GeolocationWatcher | null {
  if (sharedWatcher) return sharedWatcher;
  let callbackId: string | null = null;
  let stopped = false;
  sharedWatcher = {
    watch(cb, opts) {
      stopped = false;
      void Geolocation.watchPosition(
        {
          enableHighAccuracy: true,
          timeout: 15000,
          ...(opts?.interval ? { minimumUpdateInterval: opts.interval } : {}),
        },
        (pos) => {
          if (stopped || !pos) return;
          cb({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracyM: pos.coords.accuracy,
          });
        },
      )
        .then((id) => {
          callbackId = id;
          if (stopped) void Geolocation.clearWatch({ id }).catch(() => undefined);
        })
        .catch(() => undefined);
      return 'capacitor-geolocation';
    },
    clear() {
      stopped = true;
      if (callbackId !== null) {
        void Geolocation.clearWatch({ id: callbackId }).catch(() => undefined);
        callbackId = null;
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

async function recordPoint(position: { lat: number; lng: number }): Promise<void> {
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
    t: Date.now(),
  };

  const updated = appendTrackPoint(track, point);
  if (updated === track) return;

  await activeStore.put('settings', {
    id: recordId,
    tripId: updated.tripId,
    dayId: updated.dayId,
    points: updated.points,
    startedAt: updated.startedAt,
    endedAt: updated.endedAt,
  });
}

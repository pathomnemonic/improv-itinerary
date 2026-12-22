// Background recording service: the owned seam between the web layer
// and the vendored background geolocation fork. All logic is portable;
// the native bridge is injected so tests run without it.
//
// State machine states (section 7, user-visible names):
//   Recording, Stationary, Paused, Permission needed, Interrupted,
//   Scheduled, Finished

import type { TrackPoint, DayTrack, DayTrackRecord } from '../core/day-track';
import {
  trackRecordId, emptyTrack, appendTrackPoint,
} from '../core/day-track';
import { filterDriftPipeline } from '../core/day-track';
import type { TrackRecordingStore } from './track-recording';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type RecordingMode = 'light' | 'balanced' | 'detailed';

export type RecordingState =
  | 'Recording'
  | 'Stationary'
  | 'Paused'
  | 'Permission needed'
  | 'Interrupted'
  | 'Scheduled'
  | 'Finished';

export interface BackgroundStateRecord {
  id: string; // recording-background:{tripId}
  tripId: string;
  mode: RecordingMode;
  state: RecordingState;
  windowStart: string; // ISO date
  windowEnd: string; // ISO date
  timeZone: string;
  paused: boolean;
  pausedAt: string | null;
  // Ruling 2(b) counters for battery proof
  fixesTaken: number;
  fixesDropped: number;
  sleepWakeTransitions: number;
  recordingMinutesByMode: Record<RecordingMode, number>;
  lastFixAt: string | null; // ISO timestamp
  lastTransitionAt: string | null; // ISO timestamp
  enabledAt: string; // ISO timestamp when background was enabled
}

export function backgroundStateRecordId(tripId: string): string {
  return 'recording-background:' + tripId;
}

/** The expected interval between fixes for each mode, in milliseconds.
 *  Used by the stall check: if no fix arrives within 2x this, state
 *  becomes Interrupted. */
export const MODE_EXPECTED_INTERVAL_MS: Record<RecordingMode, number> = {
  light: 5 * 60 * 1000,     // 5 minutes (significant change)
  balanced: 60 * 1000,       // 60 seconds (20–30s sampling + margin)
  detailed: 30 * 1000,       // 30 seconds
};

/** Battery expectations per mode, stated as "about". */
export const MODE_BATTERY_EXPECTATION: Record<RecordingMode, string> = {
  light: 'about 2 percent a day',
  balanced: 'about 4 percent a day',
  detailed: 'about 8 to 10 percent a day',
};

// ---------------------------------------------------------------------------
// Stationary detection
// ---------------------------------------------------------------------------

const STATIONARY_RADIUS_M = 30;
const STATIONARY_TIMEOUT_MS = 5 * 60 * 1000;

export interface StationaryState {
  centre: { lat: number; lng: number };
  enteredAt: number; // Unix ms
  isStationary: boolean;
}

export function updateStationaryState(
  current: StationaryState | null,
  point: { lat: number; lng: number; t: number },
  haversine: (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => number,
): { state: StationaryState; becameStationary: boolean; wokeUp: boolean } {
  if (!current) {
    return {
      state: { centre: { lat: point.lat, lng: point.lng }, enteredAt: point.t, isStationary: false },
      becameStationary: false,
      wokeUp: false,
    };
  }

  const dist = haversine(current.centre, point);

  if (dist <= STATIONARY_RADIUS_M) {
    // Still within the radius
    const duration = point.t - current.enteredAt;
    if (!current.isStationary && duration >= STATIONARY_TIMEOUT_MS) {
      return {
        state: { ...current, isStationary: true },
        becameStationary: true,
        wokeUp: false,
      };
    }
    return { state: current, becameStationary: false, wokeUp: false };
  }

  // Moved outside the radius
  if (current.isStationary) {
    // Was stationary, now waking up
    return {
      state: { centre: { lat: point.lat, lng: point.lng }, enteredAt: point.t, isStationary: false },
      becameStationary: false,
      wokeUp: true,
    };
  }

  // Not stationary yet, reset the centre
  return {
    state: { centre: { lat: point.lat, lng: point.lng }, enteredAt: point.t, isStationary: false },
    becameStationary: false,
    wokeUp: false,
  };
}

// ---------------------------------------------------------------------------
// Sampling gate (section 7, Balanced mode bounds)
// ---------------------------------------------------------------------------

const BALANCED_MIN_TIME_MS = 20_000;  // 20 seconds
const BALANCED_MIN_DIST_M = 25;       // 25 metres

export function shouldKeepFix(
  mode: RecordingMode,
  point: TrackPoint,
  lastKept: TrackPoint | null,
  haversine: (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => number,
  isTransition: boolean,
): boolean {
  // Transition points are always kept
  if (isTransition) return true;
  if (!lastKept) return true;

  if (mode === 'balanced') {
    const dt = point.t - lastKept.t;
    const dist = haversine(lastKept, point);
    return dt >= BALANCED_MIN_TIME_MS || dist >= BALANCED_MIN_DIST_M;
  }

  // Light and Detailed: keep all (the fork's native filter handles the rate)
  return true;
}

// ---------------------------------------------------------------------------
// Native bridge interface (injected for tests)
// ---------------------------------------------------------------------------

export interface BackgroundGeolocationBridge {
  /** Start the native background location service. */
  start(config: {
    mode: RecordingMode;
    tripName: string;
    notificationTitle: string;
    notificationText: string;
  }): Promise<void>;

  /** Stop the native service. */
  stop(): Promise<void>;

  /** Whether the native bridge is available at all (web: false). */
  isAvailable(): boolean;

  /** Request background location permission. Returns true if granted. */
  requestBackgroundPermission(): Promise<boolean>;

  /** Check if background location permission is granted. */
  hasBackgroundPermission(): Promise<boolean>;

  /** Check if fine location permission is granted. */
  hasFinePermission(): Promise<boolean>;

  /** Request fine location permission. Returns true if granted. */
  requestFinePermission(): Promise<boolean>;
}

export interface NativeQueueBridge {
  /** Drain all queued fixes from the native persistence store.
   *  Each fix carries its own timestamp (never the drain time).
   *  Returns them in timestamp order. After drain, the native
   *  queue is empty. A second drain returns []. */
  drain(): Promise<Array<{ lat: number; lng: number; accuracyM?: number; t: number }>>;
}

export interface DisclosureSheetBridge {
  /** Show the in-app disclosure sheet. Resolves true if the
   *  traveler tapped Continue, false if they dismissed it. */
  show(opts: {
    tripName: string;
    mode: RecordingMode;
    batteryExpectation: string;
  }): Promise<boolean>;
}

export interface BatteryBridge {
  /** Current battery level as 0–1, or null if unavailable. */
  level(): Promise<number | null>;
}

// ---------------------------------------------------------------------------
// Null bridges for web / tests
// ---------------------------------------------------------------------------

export const nullBackgroundBridge: BackgroundGeolocationBridge = {
  async start() { /* no-op */ },
  async stop() { /* no-op */ },
  isAvailable() { return false; },
  async requestBackgroundPermission() { return false; },
  async hasBackgroundPermission() { return false; },
  async hasFinePermission() { return false; },
  async requestFinePermission() { return false; },
};

export const nullQueueBridge: NativeQueueBridge = {
  async drain() { return []; },
};

export const nullDisclosureBridge: DisclosureSheetBridge = {
  async show() { return false; },
};

export const nullBatteryBridge: BatteryBridge = {
  async level() { return null; },
};

// ---------------------------------------------------------------------------
// Trip window helpers
// ---------------------------------------------------------------------------

/** Whether the current moment falls inside the trip's date window,
 *  computed in the trip's time zone. */
export function isInsideWindow(
  windowStart: string,
  windowEnd: string,
  timeZone: string,
  now: Date = new Date(),
): 'before' | 'inside' | 'after' {
  // Compare using the trip's time zone. The window dates are plain
  // date strings (YYYY-MM-DD). We interpret them as the start of
  // the day in the trip's TZ and end of the day for windowEnd.
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
    const todayInZone = fmt.format(now);
    if (todayInZone < windowStart) return 'before';
    if (todayInZone > windowEnd) return 'after';
    return 'inside';
  } catch {
    // Fallback: compare as UTC dates
    const today = now.toISOString().slice(0, 10);
    if (today < windowStart) return 'before';
    if (today > windowEnd) return 'after';
    return 'inside';
  }
}

/** Day ID for the current moment in the trip's time zone. */
export function currentDayId(timeZone: string, now: Date = new Date()): string {
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
    return fmt.format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

// ---------------------------------------------------------------------------
// Stall check (section 8)
// ---------------------------------------------------------------------------

export function checkForStall(
  stateRecord: BackgroundStateRecord,
  now: Date = new Date(),
): boolean {
  if (stateRecord.state !== 'Recording' && stateRecord.state !== 'Stationary') return false;
  const expectedInterval = MODE_EXPECTED_INTERVAL_MS[stateRecord.mode];
  const lastActivity = stateRecord.lastFixAt ?? stateRecord.lastTransitionAt ?? stateRecord.enabledAt;
  const elapsed = now.getTime() - new Date(lastActivity).getTime();
  return elapsed > expectedInterval * 2;
}

// ---------------------------------------------------------------------------
// Consent flow (section 6)
// ---------------------------------------------------------------------------

export interface ConsentFlowResult {
  granted: boolean;
  foregroundFallback: boolean;
  /** The order of steps taken, for test assertions. */
  steps: string[];
}

export async function runConsentFlow(
  tripName: string,
  mode: RecordingMode,
  disclosure: DisclosureSheetBridge,
  bridge: BackgroundGeolocationBridge,
): Promise<ConsentFlowResult> {
  const steps: string[] = [];

  // Step 1: Show disclosure sheet
  steps.push('disclosure');
  const accepted = await disclosure.show({
    tripName,
    mode,
    batteryExpectation: MODE_BATTERY_EXPECTATION[mode],
  });
  if (!accepted) {
    return { granted: false, foregroundFallback: false, steps };
  }

  // Step 2: Fine location first if not held
  steps.push('check-fine');
  const hasFine = await bridge.hasFinePermission();
  if (!hasFine) {
    steps.push('request-fine');
    const fineGranted = await bridge.requestFinePermission();
    if (!fineGranted) {
      return { granted: false, foregroundFallback: true, steps };
    }
  }

  // Step 3: Background location as its own step
  steps.push('check-background');
  const hasBg = await bridge.hasBackgroundPermission();
  if (!hasBg) {
    steps.push('request-background');
    const bgGranted = await bridge.requestBackgroundPermission();
    if (!bgGranted) {
      return { granted: false, foregroundFallback: true, steps };
    }
  }

  return { granted: true, foregroundFallback: false, steps };
}

// ---------------------------------------------------------------------------
// Low battery handling (section 7)
// ---------------------------------------------------------------------------

export interface LowBatteryOffer {
  offered: boolean;
  level: number | null;
}

export async function checkLowBattery(battery: BatteryBridge): Promise<LowBatteryOffer> {
  const level = await battery.level();
  if (level !== null && level < 0.20) {
    return { offered: true, level };
  }
  return { offered: false, level };
}

// ---------------------------------------------------------------------------
// Queue drain (section 5, 8)
// ---------------------------------------------------------------------------

export async function drainNativeQueue(
  queue: NativeQueueBridge,
  store: TrackRecordingStore,
  tripId: string,
  dayIdForTimestamp: (t: number, timeZone: string) => string,
  timeZone: string,
): Promise<number> {
  const fixes = await queue.drain();
  if (fixes.length === 0) return 0;

  // Sort by timestamp (should already be, but be safe)
  fixes.sort((a, b) => a.t - b.t);

  // Run through drift pipeline
  const filtered = filterDriftPipeline(
    fixes.map(f => ({ lat: f.lat, lng: f.lng, t: f.t, accuracyM: f.accuracyM })),
  );

  // Group by day
  const byDay = new Map<string, TrackPoint[]>();
  for (const fix of filtered) {
    const dayId = dayIdForTimestamp(fix.t, timeZone);
    let arr = byDay.get(dayId);
    if (!arr) {
      arr = [];
      byDay.set(dayId, arr);
    }
    arr.push({ lat: fix.lat, lng: fix.lng, t: fix.t });
  }

  let count = 0;
  for (const [dayId, points] of byDay) {
    const recordId = trackRecordId(dayId);
    const existing = await store.get<DayTrackRecord>('settings', recordId);
    let track: DayTrack = existing
      ? { dayId: existing.dayId, tripId: existing.tripId, points: existing.points ?? [], startedAt: existing.startedAt, endedAt: existing.endedAt }
      : emptyTrack(tripId, dayId);

    // Deduplicate: skip points whose timestamp already exists
    const existingTimestamps = new Set(track.points.map(p => p.t));

    for (const point of points) {
      if (existingTimestamps.has(point.t)) continue;
      const updated = appendTrackPoint(track, point);
      if (updated !== track) {
        track = updated;
        count++;
      }
    }

    await store.put('settings', {
      id: recordId,
      tripId: track.tripId,
      dayId: track.dayId,
      points: track.points,
      startedAt: track.startedAt,
      endedAt: track.endedAt,
    });
  }

  return count;
}

// ---------------------------------------------------------------------------
// Disclosure copy (section 6, 11)
// ---------------------------------------------------------------------------

export function disclosureCopy(mode: RecordingMode): string {
  return (
    'This trip will record your location in the background, including while the app is closed or the screen is off. ' +
    'Your track stays on this phone only and is never uploaded or synced. ' +
    'Battery use is ' + MODE_BATTERY_EXPECTATION[mode] + '. ' +
    'You can pause or turn off recording at any time.'
  );
}

export function backgroundExplanationCopy(mode: RecordingMode): string {
  return (
    'Recording continues while the app is closed during this trip. ' +
    'Your track stays on this phone only and is never uploaded, synced, or included in any export or backup. ' +
    'Battery use is ' + MODE_BATTERY_EXPECTATION[mode] + '. ' +
    'You can pause or turn it off from the recording control.'
  );
}

export function foregroundExplanationCopy(): string {
  return (
    'Your location is recorded every few seconds while Today is open and drawn on the day\u2019s map. ' +
    'Recording stops when you leave Today or close the app. ' +
    'Your track stays on this phone only and is never included in any export or backup. ' +
    'You can clear a day\u2019s track from the map, or delete all tracks by deleting the trip.'
  );
}

/** Notification copy for the Android foreground service (section 7). */
export function serviceNotificationCopy(tripName: string): { title: string; text: string } {
  return {
    title: 'Recording ' + tripName,
    text: 'Your route is being recorded for this trip.',
  };
}

/** State label copy, the names the traveler sees (section 7). */
export function stateLabel(state: RecordingState): string {
  return state; // The spec says "named in copy exactly as the code names them"
}

// ---------------------------------------------------------------------------
// Trip delete ask copy (section 10)
// ---------------------------------------------------------------------------

export function tripDeleteAskCopy(tripTitle: string): {
  message: string;
  keepLabel: string;
  removeLabel: string;
} {
  return {
    message: tripTitle + ' has recorded exploration. Do you want to keep the coverage outline, or remove everything with the trip?',
    keepLabel: 'Keep the outline',
    removeLabel: 'Remove everything',
  };
}

/** Clear while recording ask copy (section 10). */
export function clearWhileRecordingCopy(): {
  message: string;
  clearAndPauseLabel: string;
  cancelLabel: string;
} {
  return {
    message: 'This day is still recording. Clear the track and pause recording?',
    clearAndPauseLabel: 'Clear and pause',
    cancelLabel: 'Cancel',
  };
}

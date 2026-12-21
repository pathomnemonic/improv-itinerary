// Day track: per-day location recording for the fog of
// war feature. Pure types and helpers; no DOM, no geolocation API.
// The track is a timestamped polyline stored in the device-local
// settings collection, one record per day.

import { haversineM } from './day-map';

/** One recorded position sample. */
export interface TrackPoint {
  lat: number;
  lng: number;
  /** Unix milliseconds. */
  t: number;
  /** Accuracy in metres, when known. */
  accuracyM?: number;
}

/** A day's recorded track. */
export interface DayTrack {
  dayId: string;
  tripId: string;
  points: TrackPoint[];
  startedAt: string;
  endedAt: string | null;
}

/** The settings record shape for a day track. */
export interface DayTrackRecord {
  id: string;
  tripId: string;
  dayId: string;
  points: TrackPoint[];
  startedAt: string;
  endedAt: string | null;
}

export function trackRecordId(dayId: string): string {
  return 'day-track:' + dayId;
}

/** Total walked distance in kilometres, summing Haversine between
 *  consecutive points. Returns 0 for empty or single-point tracks. */
export function trackDistanceKm(points: readonly TrackPoint[]): number {
  if (points.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += haversineM(points[i - 1], points[i]);
  }
  return total / 1000;
}

/** Format a walked distance for display: "1.2 km" or "850 m". */
export function formatTrackDistance(km: number): string {
  if (km >= 1) return km.toFixed(1) + ' km';
  return Math.round(km * 1000) + ' m';
}

/** Append a point to a track, returning the updated track (new object). */
export function appendTrackPoint(track: DayTrack, point: TrackPoint): DayTrack {
  // Standing still (a café table) adds nothing to the walk, and every point
  // is a write of the whole local database. A point within 10 m of the last
  // one, less than two minutes later, is dropped: the same track comes back.
  const last = track.points[track.points.length - 1];
  if (last && point.t - last.t < 120_000 && haversineM(last, point) < 10) return track;
  let points = [...track.points, point];
  // A long day stays bounded: past the cap, keep every second point.
  if (points.length > MAX_TRACK_POINTS) points = points.filter((_, i) => i % 2 === 0 || i === points.length - 1);
  return {
    ...track,
    points,
    endedAt: new Date(point.t).toISOString(),
  };
}

const MAX_TRACK_POINTS = 6000;

/** Create a fresh empty track for a day. */
export function emptyTrack(tripId: string, dayId: string): DayTrack {
  return {
    tripId,
    dayId,
    points: [],
    startedAt: new Date().toISOString(),
    endedAt: null,
  };
}

// ---------------------------------------------------------------------------
// Drift pipeline (section 8): applied to background and foreground
// points alike before they reach a day track.
// ---------------------------------------------------------------------------

/** The accuracy threshold: points worse than this are dropped. */
const ACCURACY_THRESHOLD_M = 50;

/** Speed threshold for spike detection: 340 m/s is roughly the speed
 *  of sound. Any point implying travel faster than this where the
 *  next point returns near the previous is a spike. */
const SPIKE_SPEED_MS = 340;

/** Detect whether a point is a speed spike: impossible speed from
 *  the previous kept point, and the next point returns near previous. */
export function isSpeedSpike(
  prev: TrackPoint,
  candidate: TrackPoint,
  next: TrackPoint | null,
): boolean {
  const dt = (candidate.t - prev.t) / 1000;
  if (dt <= 0) return false;
  const dist = haversineM(prev, candidate);
  const speed = dist / dt;
  if (speed <= SPIKE_SPEED_MS) return false;
  // If we have a next point and it returns near the previous, this is a spike
  if (next) {
    const returnDist = haversineM(prev, next);
    const outDist = haversineM(prev, candidate);
    if (returnDist < outDist * 0.5) return true;
  }
  // Without a next point, still flag implausible speed
  return speed > SPIKE_SPEED_MS;
}

/** Simple median filter over a window of projected points.
 *  Operates on lat/lng independently. Window size 3. */
export function medianFilter(points: TrackPoint[]): TrackPoint[] {
  if (points.length <= 2) return points;
  const result: TrackPoint[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const lats = [points[i - 1].lat, points[i].lat, points[i + 1].lat].sort((a, b) => a - b);
    const lngs = [points[i - 1].lng, points[i].lng, points[i + 1].lng].sort((a, b) => a - b);
    result.push({ lat: lats[1], lng: lngs[1], t: points[i].t, accuracyM: points[i].accuracyM });
  }
  result.push(points[points.length - 1]);
  return result;
}

/** The full drift pipeline: accuracy gate, spike removal, median filter.
 *  Takes raw fixes (with optional accuracyM) and returns cleaned points. */
export function filterDriftPipeline(
  raw: Array<{ lat: number; lng: number; t: number; accuracyM?: number }>,
): TrackPoint[] {
  // Step 1: accuracy gate
  const accurate = raw.filter(p => !p.accuracyM || p.accuracyM <= ACCURACY_THRESHOLD_M);

  // Step 2: convert to TrackPoint
  const points: TrackPoint[] = accurate.map(p => ({
    lat: p.lat, lng: p.lng, t: p.t, accuracyM: p.accuracyM,
  }));

  if (points.length <= 1) return points;

  // Step 3: spike removal
  const despiked: TrackPoint[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const prev = despiked[despiked.length - 1];
    const next = i + 1 < points.length ? points[i + 1] : null;
    if (!isSpeedSpike(prev, points[i], next)) {
      despiked.push(points[i]);
    }
  }

  // Step 4: median filter
  return medianFilter(despiked);
}

// Day track: per-day foreground location recording for the fog of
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
  return {
    ...track,
    points: [...track.points, point],
    endedAt: new Date(point.t).toISOString(),
  };
}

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

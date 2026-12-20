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

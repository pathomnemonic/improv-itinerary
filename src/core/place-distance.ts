// Place distance: Haversine straight-line distance and walking time
// estimate between two coordinates. Pure, no network, no DOM.
// The walking speed is 80 m/min (~5 km/h), the universal pedestrian
// planning speed. The tilde in the label signals the estimate.

import { haversineM } from './day-map';

const WALKING_M_PER_MIN = 80;

export interface WalkingEstimate {
  distanceM: number;
  walkingMin: number;
}

/** Straight-line distance and walking time between two points. */
export function walkingEstimate(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
): WalkingEstimate {
  const m = haversineM(from, to);
  return { distanceM: m, walkingMin: Math.ceil(m / WALKING_M_PER_MIN) };
}

/** Human-readable distance: "1.2 km" or "850 m". */
export function formatDistance(meters: number): string {
  if (meters >= 1000) return (meters / 1000).toFixed(1) + ' km';
  return Math.round(meters) + ' m';
}

/**
 * A compact walking label for display between consecutive stops:
 * "~15 min walk, 1.2 km". Returns null when either coordinate is null.
 */
export function walkingLabel(
  from: { lat: number; lng: number } | null | undefined,
  to: { lat: number; lng: number } | null | undefined,
): string | null {
  if (!from || !to) return null;
  const est = walkingEstimate(from, to);
  return '~' + est.walkingMin + ' min walk, ' + formatDistance(est.distanceM);
}

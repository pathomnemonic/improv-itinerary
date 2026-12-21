// Getting back onto a walking route with no connection. Recalculating needs
// the router; this needs only the saved line: the nearest point on the route
// and which way it lies, in plain words. Pure.

import { bearingDeg, compassWord } from './bearing';
import { distanceWords } from './navigation';
import { haversineM, type LatLng } from './day-map';

export interface RouteReturn {
  /** The route point to walk toward. */
  point: LatLng;
  distanceM: number;
  /** Degrees clockwise from north. */
  bearing: number;
  line: string;
}

/** Nearest vertex of the saved route and the way to it; null for an empty line. */
export function routeReturn(fix: LatLng, line: readonly LatLng[]): RouteReturn | null {
  if (line.length === 0) return null;
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < line.length; i++) {
    const d = haversineM(fix, line[i]);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  const point = line[best];
  const bearing = bearingDeg(fix, point);
  return {
    point,
    distanceM: bestD,
    bearing,
    line: 'The route is ' + distanceWords(bestD) + ' to the ' + compassWord(bearing) + '.',
  };
}

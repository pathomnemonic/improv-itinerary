// Turn by turn walking guidance from a cached route. Pure: a position and a
// route leg in, the next instruction and distances out. Nothing here needs a
// network; the leg comes from the device's route cache and the position from
// the device. It is a guide on top of the map, never a promise: accuracy is
// stated, and an unsure position is reported as unsure rather than guessed.

import { formatDistance, getPrefs, walkSpeedMps } from './prefs';
import { haversineM, type LatLng } from './day-map';
import type { RouteStep } from '../services/day-route';

/** Farther than this from the route line, and the traveler is off it. */
export const OFF_ROUTE_M = 50;
/** Within this of the destination counts as arrived. */
export const ARRIVE_M = 25;

const DIRECTION_WORD: Record<string, string> = {
  left: 'left',
  right: 'right',
  'slight left': 'slightly left',
  'slight right': 'slightly right',
  'sharp left': 'sharp left',
  'sharp right': 'sharp right',
  uturn: 'around (a U turn)',
};

/** One plain sentence for a step. */
export function instruction(step: RouteStep): string {
  const on = step.name ? ' onto ' + step.name : '';
  const along = step.name ? ' on ' + step.name : '';
  const dir = step.modifier ? DIRECTION_WORD[step.modifier] ?? step.modifier : '';
  switch (step.maneuver) {
    case 'depart':
      return 'Start walking' + along;
    case 'arrive':
      return step.modifier === 'left' ? 'Your destination is on the left' : step.modifier === 'right' ? 'Your destination is on the right' : 'You have arrived';
    case 'turn':
    case 'end of road':
      return step.modifier === 'straight' ? 'Continue straight' + along : 'Turn ' + (dir || 'ahead') + on;
    case 'fork':
      return 'Keep ' + (dir || 'ahead') + at(step.name);
    case 'merge':
      return 'Merge' + on;
    case 'roundabout':
    case 'rotary':
      return 'At the roundabout, take the exit' + on;
    case 'new name':
    case 'continue':
      return 'Continue' + (dir && dir !== 'straight' ? ' ' + dir : '') + along;
    default:
      return 'Continue' + along;
  }
}

function at(name: string): string {
  return name ? ' toward ' + name : '';
}

/** "120 m" under a kilometre, "1.3 km" above, rounded the way a person says it. */
export function distanceWords(m: number): string {
  if (m < 20) return 'now';
  if (getPrefs().distanceUnit === 'mi') return formatDistance(m);
  if (m < 100) return Math.round(m / 10) * 10 + ' m';
  if (m < 1000) return Math.round(m / 50) * 50 + ' m';
  return (Math.round(m / 100) / 10).toFixed(1) + ' km';
}

/** The part of a day's routed line that belongs to one leg, between the two stops' nearest points. */
export function sliceLeg(geometry: readonly LatLng[], from: LatLng, to: LatLng): LatLng[] {
  if (geometry.length < 2) return [];
  const nearest = (p: LatLng, start: number): number => {
    let best = start;
    let bestD = Infinity;
    for (let i = start; i < geometry.length; i++) {
      const d = haversineM(p, geometry[i]);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  };
  const a = nearest(from, 0);
  const b = nearest(to, a);
  return geometry.slice(a, Math.max(b, a + 1) + 1);
}

export interface Follow {
  /** Index of the step to act on next. */
  stepIndex: number;
  /** Metres along the route to that step's manoeuvre. */
  toStepM: number;
  /** Metres along the route to the destination. */
  remainingM: number;
  /** How far the position is from the route line. */
  offRouteM: number;
  arrived: boolean;
}

function cumulative(line: readonly LatLng[]): number[] {
  const out = [0];
  for (let i = 1; i < line.length; i++) out.push(out[i - 1] + haversineM(line[i - 1], line[i]));
  return out;
}

/**
 * Where a position stands against a leg. `line` is the leg's routed line and
 * `steps` its manoeuvres in order. Steps are placed on the line by nearest
 * point, so a step is "ahead" while the traveler's nearest line point is
 * before it.
 */
export function follow(fix: LatLng, line: readonly LatLng[], steps: readonly RouteStep[]): Follow | null {
  if (line.length < 2 || steps.length === 0) return null;
  const cum = cumulative(line);
  const total = cum[cum.length - 1];
  let ni = 0;
  let nd = Infinity;
  for (let i = 0; i < line.length; i++) {
    const d = haversineM(fix, line[i]);
    if (d < nd) {
      nd = d;
      ni = i;
    }
  }
  const here = cum[ni];
  const placed = steps.map((s) => {
    let bi = 0;
    let bd = Infinity;
    for (let i = 0; i < line.length; i++) {
      const d = haversineM(s.at, line[i]);
      if (d < bd) {
        bd = d;
        bi = i;
      }
    }
    return cum[bi];
  });
  const remainingM = Math.max(0, total - here);
  const dest = haversineM(fix, line[line.length - 1]);
  const arrived = dest <= ARRIVE_M;
  let stepIndex = steps.length - 1;
  for (let i = 1; i < steps.length; i++) {
    if (placed[i] - here > 12) {
      stepIndex = i;
      break;
    }
  }
  return { stepIndex, toStepM: Math.max(0, placed[stepIndex] - here), remainingM, offRouteM: nd, arrived };
}

/**
 * Off route only after two fixes in a row beyond the limit, widened by the
 * position's own stated accuracy, so one jumpy reading never raises it.
 */
export function offRouteVerdict(recentOffM: readonly number[], accuracyM: number | undefined): boolean {
  const limit = Math.max(OFF_ROUTE_M, 2 * (accuracyM ?? 0));
  const last = recentOffM.slice(-2);
  return last.length === 2 && last.every((m) => m > limit);
}

/** Minutes left on foot at an even pace, rounded up to a whole minute. */
export function walkMinutes(m: number, speedMps = walkSpeedMps()): number {
  return Math.max(1, Math.ceil(m / speedMps / 60));
}

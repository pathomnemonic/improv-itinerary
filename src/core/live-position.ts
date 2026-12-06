// Where the traveler is in the day: which stops are done, which one they are
// at or should be at, and the path between. Pure; the map and the day list
// draw from it. A location fix is optional and only ever adds the "you are
// here" dot and a nearest-stop hint; time and done marks carry the rest.
import type { DayStop, LatLng } from './day-map';
import { haversineM } from './day-map';

export type DayRelation = 'past' | 'today' | 'future';
export type StopState = 'done' | 'current' | 'upcoming';

export interface Progress {
  states: StopState[];
  /** Index of the stop the traveler is at or should be at next, or -1. */
  currentIndex: number;
  /** True when currentIndex is a stop that has not started yet. */
  currentIsNext: boolean;
}

const DEFAULT_STOP_MIN = 60;

export function stopProgress(
  stops: readonly DayStop[],
  relation: DayRelation,
  nowMin: number | null,
): Progress {
  if (relation === 'past') {
    return { states: stops.map(() => 'done'), currentIndex: -1, currentIsNext: false };
  }
  if (relation === 'future' || nowMin === null) {
    return {
      states: stops.map((s) => (s.item.status === 'done' ? 'done' : 'upcoming')),
      currentIndex: -1,
      currentIsNext: false,
    };
  }
  const states: StopState[] = stops.map((s) => {
    if (s.item.status === 'done') return 'done';
    const start = s.item.startMin ?? 0;
    const end = s.item.endMin ?? start + (s.durationMin ?? DEFAULT_STOP_MIN);
    if (nowMin >= end) return 'done';
    if (nowMin >= start) return 'current';
    return 'upcoming';
  });
  let currentIndex = states.indexOf('current');
  let currentIsNext = false;
  if (currentIndex < 0) {
    currentIndex = states.indexOf('upcoming');
    currentIsNext = currentIndex >= 0;
  }
  return { states, currentIndex, currentIsNext };
}

/** The route cut into the day's legs at each stop: [stop i to stop i+1].
 *  Each leg is the run of line points between the line vertices nearest the
 *  two stops (monotonic, so a looping route does not tangle). */
export function splitRouteAtStops(
  line: readonly LatLng[],
  stops: readonly DayStop[],
): LatLng[][] {
  if (stops.length < 2) return [];
  if (line.length < 2) return stops.slice(1).map((s, i) => [stops[i].coords, s.coords]);
  const idx: number[] = [];
  let from = 0;
  for (const s of stops) {
    let best = from;
    let bestD = Infinity;
    for (let i = from; i < line.length; i++) {
      const d = haversineM(line[i], s.coords);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    idx.push(best);
    from = best;
  }
  const legs: LatLng[][] = [];
  for (let i = 0; i + 1 < stops.length; i++) {
    const a = idx[i];
    const b = Math.max(idx[i + 1], a + 1);
    const seg = line.slice(a, b + 1);
    legs.push(seg.length >= 2 ? [...seg] : [stops[i].coords, stops[i + 1].coords]);
  }
  return legs;
}

export type LegState = 'done' | 'now' | 'next';

/** Each leg's state: legs behind the current stop are done, the leg that
 *  leads away from it is the path the traveler is on (it glows), the rest
 *  are still ahead. With no current stop, legs follow the stop states. */
export function legStates(progress: Progress, legCount: number): LegState[] {
  const out: LegState[] = [];
  for (let i = 0; i < legCount; i++) {
    if (progress.currentIndex < 0) {
      out.push(progress.states[i + 1] === 'done' ? 'done' : 'next');
    } else if (i + 1 <= progress.currentIndex && !(progress.currentIsNext && i + 1 === progress.currentIndex)) {
      out.push('done');
    } else if (progress.currentIsNext ? i + 1 === progress.currentIndex : i === progress.currentIndex) {
      out.push('now');
    } else {
      out.push('next');
    }
  }
  return out;
}

export interface Nearest {
  index: number;
  distanceM: number;
}

/** The stop closest to a fix, or null with no stops. */
export function nearestStop(fix: LatLng, stops: readonly DayStop[]): Nearest | null {
  let best: Nearest | null = null;
  stops.forEach((s, index) => {
    const distanceM = haversineM(fix, s.coords);
    if (!best || distanceM < best.distanceM) best = { index, distanceM };
  });
  return best;
}

export const AT_STOP_RADIUS_M = 150;

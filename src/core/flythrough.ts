// C3: "Preview my day", a flight over the day's stops in order targeting ten seconds.
// Pure plan of the steps; the map adapter plays them. The total is a target, not a
// fixed budget: every step keeps a floor of MIN_STEP_MS, so a long day moves quickly
// without rushing any one stop and can run past the target, while a short day lingers
// inside it. A one stop day has nothing to preview.

export interface FlyPoint { lat: number; lng: number }
export interface FlyStep { lat: number; lng: number; zoom: number; durationMs: number; index: number }

// The target total for a flight; the per step floor can push a long day past it.
// flightTotalMs reports the true sum of a plan's steps.
export const FLY_TOTAL_MS = 10000;
const MIN_STEP_MS = 700;

export function canFly(points: readonly FlyPoint[]): boolean {
  return points.length >= 2;
}

export function flightPlan(points: readonly FlyPoint[], totalMs = FLY_TOTAL_MS): FlyStep[] {
  if (!canFly(points)) return [];
  const per = Math.max(MIN_STEP_MS, Math.floor(totalMs / points.length));
  return points.map((p, index) => ({ lat: p.lat, lng: p.lng, zoom: index === 0 ? 15 : 14.5, durationMs: per, index }));
}

export function flightTotalMs(steps: readonly FlyStep[]): number {
  return steps.reduce((a, s) => a + s.durationMs, 0);
}

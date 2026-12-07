// Pinch maths for the day zoom: two fingers closer together means the
// overview, farther apart means detail. Pure; ui/pinch-zoom.ts feeds it points.
export type Zoom = 'overview' | 'detail';

export function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** The zoom a finished pinch asks for, or null when the change was too small to mean anything. */
export function zoomFromPinch(startDist: number, endDist: number, current: Zoom): Zoom | null {
  if (!(startDist > 0) || !Number.isFinite(endDist)) return null;
  const ratio = endDist / startDist;
  if (ratio <= 0.75 && current === 'detail') return 'overview';
  if (ratio >= 1.33 && current === 'overview') return 'detail';
  return null;
}

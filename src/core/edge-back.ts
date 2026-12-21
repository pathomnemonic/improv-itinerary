// The swipe-from-the-left-edge back gesture, as decisions only. A pushed screen follows the
// finger; letting go far enough (or fast enough) goes back, anything less springs the screen home.

/** How close to the left edge a touch must start to count (px). */
export const EDGE_PX = 20;
/** Fraction of the width that commits on a slow drag. */
export const COMMIT_FRACTION = 0.35;
/** A flick this fast (px per ms) commits after a short drag. */
export const FLICK_VELOCITY = 0.5;
export const FLICK_MIN_PX = 40;

export function startsAtEdge(x: number, rtl = false, width = 0): boolean {
  return rtl ? width > 0 && x >= width - EDGE_PX : x <= EDGE_PX;
}

/** Once the finger has moved, is this a sideways drag meant for going back? */
export type EdgeAxis = 'back' | 'other' | 'undecided';
export function edgeAxis(dx: number, dy: number): EdgeAxis {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return 'undecided';
  return dx > 0 && dx > Math.abs(dy) * 1.5 ? 'back' : 'other';
}

export function edgeBackCommits(dx: number, velocityPxPerMs: number, width: number): boolean {
  if (dx >= width * COMMIT_FRACTION) return true;
  return velocityPxPerMs >= FLICK_VELOCITY && dx >= FLICK_MIN_PX;
}

/** 0 at rest, 1 when the screen has left. */
export function edgeBackProgress(dx: number, width: number): number {
  if (width <= 0) return 0;
  return Math.max(0, Math.min(1, dx / width));
}

/** Whether the route is a pushed screen (not one of the five tabs or the trips list). */
export function isPushedRoute(hash: string, tabIndex: (h: string) => number): boolean {
  if (!hash || hash === '#' || hash === '#/' || hash === '#/trips') return false;
  return tabIndex(hash) < 0;
}

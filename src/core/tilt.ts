// Tilt maths for surfaces that react to the way the phone is held (the pass
// sheen on the wallet). Pure: numbers in, numbers out, so it tests without a
// browser. Everything is clamped, so a wild sensor reading cannot throw a
// card's light off the card.

export interface Tilt {
  /** -1 (tilted left) to 1 (tilted right). */
  x: number;
  /** -1 (tilted away) to 1 (tilted toward you). */
  y: number;
}

/** Degrees of tilt that reach the full effect either way. */
export const TILT_RANGE_DEG = 25;

export const NEUTRAL_TILT: Tilt = { x: 0, y: 0 };

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/** Tilt from device orientation, relative to how the phone was first held.
 *  beta is front to back, gamma is left to right, both in degrees. A missing
 *  or non-numeric reading (some desktops report null) is no tilt at all. */
export function tiltFromOrientation(
  beta: number | null | undefined,
  gamma: number | null | undefined,
  rest: { beta: number; gamma: number } = { beta: 0, gamma: 0 },
): Tilt {
  if (!finite(beta) || !finite(gamma)) return NEUTRAL_TILT;
  return {
    x: clamp((gamma - rest.gamma) / TILT_RANGE_DEG, -1, 1),
    y: clamp((beta - rest.beta) / TILT_RANGE_DEG, -1, 1),
  };
}

/** Tilt from where a pointer is over a box: the centre is level, the edges are
 *  full tilt. A box with no size is level. */
export function tiltFromPointer(
  px: number,
  py: number,
  box: { left: number; top: number; width: number; height: number },
): Tilt {
  if (!(box.width > 0) || !(box.height > 0) || !finite(px) || !finite(py)) return NEUTRAL_TILT;
  return {
    x: clamp(((px - box.left) / box.width) * 2 - 1, -1, 1),
    y: clamp(((py - box.top) / box.height) * 2 - 1, -1, 1),
  };
}

/** Ease from the last tilt toward the new one, so the light glides instead of
 *  snapping. k is how much of the gap to close each step (0 to 1). */
export function smoothTilt(prev: Tilt, next: Tilt, k = 0.18): Tilt {
  const f = clamp(k, 0, 1);
  return { x: prev.x + (next.x - prev.x) * f, y: prev.y + (next.y - prev.y) * f };
}

/** The values a card's style needs: where the foil band sits (0 to 1 across
 *  the card), the shadow's offset in pixels (opposite the tilt, so the card
 *  seems to lift toward the light), and how strong the sheen is. */
export function sheenFor(t: Tilt): { band: number; shadowX: number; shadowY: number; strength: number } {
  const band = clamp(0.5 + t.x * 0.5 + t.y * 0.15, 0, 1);
  return {
    band,
    shadowX: Math.round(-t.x * 6 * 10) / 10,
    shadowY: Math.round((5 - t.y * 3) * 10) / 10,
    strength: Math.round((0.35 + Math.min(1, Math.hypot(t.x, t.y)) * 0.65) * 100) / 100,
  };
}

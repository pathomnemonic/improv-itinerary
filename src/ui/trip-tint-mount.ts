// Mounts the trip identity tint (core/trip-tint.ts) on a screen root as
// the custom properties --trip-accent and --trip-accent-soft. The
// stylesheet reads them for the hero Now card glow, the active tab pill
// and the progress fills; nothing here paints anything itself.
//
// The grounds the accent must clear are the active palette's own paper,
// surface and deep tokens, read at mount time, so a light palette and a
// dark one each get an accent that is legible on them.

import { tintCssVars, tripTint } from '../core/trip-tint';

const GROUND_TOKENS = ['--paper', '--surface', '--paper-deep'] as const;

/** Read the palette's ground hexes through a getter (testable). */
export function readGrounds(getVar: (name: string) => string): string[] {
  return GROUND_TOKENS.map((t) => getVar(t).trim()).filter((v) => v !== '');
}

export interface StyleTarget {
  setProperty(name: string, value: string): void;
  removeProperty(name: string): string;
}

/** Apply the tint's variables. Pure over a style-like target. */
export function applyTint(
  style: StyleTarget,
  tripId: string,
  grounds: string[],
  coverPixels?: ArrayLike<number> | null,
): void {
  const vars = tintCssVars(tripTint({ tripId, grounds, coverPixels }));
  for (const [k, v] of Object.entries(vars)) style.setProperty(k, v);
}

/** Sample a cover image into a 24 by 24 canvas. Null on any failure. */
async function sampleCover(url: string): Promise<Uint8ClampedArray | null> {
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 24;
    canvas.height = 24;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, 24, 24);
    return ctx.getImageData(0, 0, 24, 24).data;
  } catch {
    return null;
  }
}

/**
 * Set the tint on root for a trip. The id based tint lands at once, so
 * the screen never waits on an image; a cover photo, when one is
 * given, refines it as soon as it has been sampled. destroy() removes
 * the properties again.
 */
export function mountTripTint(
  root: HTMLElement,
  tripId: string,
  opts: { coverUrl?: string | null } = {},
): { destroy(): void } {
  let alive = true;
  // No style or computed style (a non browser host) means no tint, not a crash.
  if (!root || !root.style || typeof getComputedStyle !== 'function') {
    return { destroy(): void {} };
  }
  const grounds = readGrounds((name) => getComputedStyle(document.documentElement).getPropertyValue(name));
  applyTint(root.style, tripId, grounds);
  if (opts.coverUrl) {
    void sampleCover(opts.coverUrl).then((pixels) => {
      if (alive && pixels) applyTint(root.style, tripId, grounds, pixels);
    });
  }
  return {
    destroy(): void {
      alive = false;
      root.style.removeProperty('--trip-accent');
      root.style.removeProperty('--trip-accent-soft');
    },
  };
}

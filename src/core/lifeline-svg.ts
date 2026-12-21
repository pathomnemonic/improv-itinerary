// Lifeline SVG serializer for the wallpaper path: takes a built
// Lifeline (from buildLifeline in ./lifeline.ts) and produces a
// self-contained SVG document string sized for a specific device
// screen. The existing buildLifeline already renders the SVG at
// its own canonical dimensions (390×844 viewBox, 3x pixel size);
// this module re-wraps the same visual at the wallpaper target
// dimensions so the rasterizer produces a crisp bitmap at the
// device's actual screen resolution. Pure, no DOM dependency.

import type { Lifeline } from './lifeline';
import { LIFELINE_WIDTH, LIFELINE_HEIGHT } from './lifeline';

export interface LifelineDimensions {
  width: number;
  height: number;
  /** Device pixel ratio for crisp rendering. Default 1, the same default the wallpaper bridge uses, so the two cannot disagree. */
  dpr?: number;
}

/**
 * Produce a self-contained SVG document string from a built Lifeline,
 * sized for the given device dimensions. The SVG's viewBox stays at
 * the canonical Lifeline dimensions (390×844) so the layout is
 * identical; the width and height attributes scale it to the target
 * device size × dpr for crisp rasterization.
 */
export function renderLifelineSvg(
  lifeline: Lifeline,
  dimensions: LifelineDimensions,
): string {
  const dpr = dimensions.dpr ?? 1;
  const pxWidth = dimensions.width * dpr;
  const pxHeight = dimensions.height * dpr;

  // The existing lifeline.svg is a complete SVG document with its own
  // width, height, and viewBox. Replace the opening <svg> tag's
  // width and height with the target dimensions while keeping the
  // viewBox intact, so the rasterizer produces a bitmap at the
  // exact device resolution.
  const svg = lifeline.svg;

  // The opening tag is always the first line, produced by renderSvg
  // in lifeline.ts: '<svg xmlns="..." width="W" height="H" viewBox="...">'
  const replaced = svg.replace(
    /^<svg\s+xmlns="[^"]*"\s+width="\d+"\s+height="\d+"/,
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      pxWidth +
      '" height="' +
      pxHeight +
      '"',
  );

  return replaced;
}

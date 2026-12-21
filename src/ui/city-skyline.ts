// The city's skyline as a thin band under the Today greeting. Drawn from core/city-personality.
// Decorative: hidden from screen readers, colours from the city hue mixed into the page tokens.

import type { SkyLook } from '../core/sun';
import { landmarkSpots, personalityFor, rooftopsFor, type Landmark } from '../core/city-personality';

const BASE = 24;

/** Landmark shapes, each in a box about 14 wide and up to 22 tall, centred on x, standing on the baseline. */
export function landmarkPath(kind: Landmark, x: number): string {
  const b = BASE;
  switch (kind) {
    case 'tower': return `M${x - 5} ${b} L${x - 0.8} ${b - 20} L${x} ${b - 22} L${x + 0.8} ${b - 20} L${x + 5} ${b} Z`;
    case 'dome': return `M${x - 7} ${b} L${x - 7} ${b - 8} A7 8 0 0 1 ${x + 7} ${b - 8} L${x + 7} ${b} Z M${x - 0.6} ${b - 16} h1.2 v-4 h-1.2 Z`;
    case 'spire': return `M${x - 3} ${b} L${x - 3} ${b - 12} L${x} ${b - 22} L${x + 3} ${b - 12} L${x + 3} ${b} Z`;
    case 'bridge': return `M${x - 9} ${b} L${x - 9} ${b - 7} Q${x} ${b - 18} ${x + 9} ${b - 7} L${x + 9} ${b} L${x + 7} ${b} L${x + 7} ${b - 6} Q${x} ${b - 14} ${x - 7} ${b - 6} L${x - 7} ${b} Z`;
    case 'tram': return `M${x - 7} ${b} L${x - 7} ${b - 8} Q${x - 7} ${b - 10} ${x - 5} ${b - 10} L${x + 5} ${b - 10} Q${x + 7} ${b - 10} ${x + 7} ${b - 8} L${x + 7} ${b} Z M${x - 1} ${b - 10} L${x + 4} ${b - 16}`;
    case 'minaret': return `M${x - 1.5} ${b} L${x - 1.5} ${b - 16} L${x} ${b - 22} L${x + 1.5} ${b - 16} L${x + 1.5} ${b} Z M${x + 4} ${b} L${x + 4} ${b - 6} A5 5 0 0 1 ${x + 14} ${b - 6} L${x + 14} ${b} Z`;
    case 'sails': return `M${x - 9} ${b} Q${x - 9} ${b - 14} ${x - 3} ${b - 18} Q${x - 2} ${b - 8} ${x - 2} ${b} Z M${x} ${b} Q${x} ${b - 12} ${x + 5} ${b - 15} Q${x + 7} ${b - 7} ${x + 7} ${b} Z`;
    case 'pagoda': return `M${x - 6} ${b} L${x - 6} ${b - 5} L${x - 8} ${b - 5} L${x} ${b - 9} L${x + 8} ${b - 5} L${x + 6} ${b - 5} L${x + 6} ${b} Z M${x - 4} ${b - 9} L${x - 5} ${b - 9} L${x} ${b - 13} L${x + 5} ${b - 9} L${x + 4} ${b - 9} Z M${x} ${b - 13} v-5`;
    case 'tallblock': return `M${x - 4} ${b} L${x - 4} ${b - 20} L${x - 2} ${b - 20} L${x - 2} ${b - 22} L${x + 2} ${b - 22} L${x + 2} ${b - 20} L${x + 4} ${b - 20} L${x + 4} ${b} Z`;
    case 'arch': return `M${x - 8} ${b} L${x - 8} ${b - 10} L${x + 8} ${b - 10} L${x + 8} ${b} L${x + 5} ${b} L${x + 5} ${b - 6} A5 5 0 0 0 ${x - 5} ${b - 6} L${x - 5} ${b} Z`;
  }
}

/** B3: the city's quiet texture as an SVG pattern laid over the rooftops. '' for none. */
export function texturePatternSvg(texture: string): string {
  const id = 'city-tex-' + texture;
  const body: Record<string, string> = {
    tile: '<pattern id="%" width="3" height="3" patternUnits="userSpaceOnUse"><path d="M0 0H3V3H0Z" fill="none" stroke="currentColor" stroke-width="0.3"/></pattern>',
    cobble: '<pattern id="%" width="3" height="3" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="0.55" fill="currentColor"/><circle cx="2.5" cy="2.5" r="0.4" fill="currentColor"/></pattern>',
    grid: '<pattern id="%" width="2.5" height="2.5" patternUnits="userSpaceOnUse"><path d="M0 0H2.5M0 0V2.5" fill="none" stroke="currentColor" stroke-width="0.2"/></pattern>',
    wave: '<pattern id="%" width="4" height="3" patternUnits="userSpaceOnUse"><path d="M0 1.5Q1 0.3 2 1.5T4 1.5" fill="none" stroke="currentColor" stroke-width="0.3"/></pattern>',
  };
  const t = body[texture];
  return t ? '<defs>' + t.replace('%', id) + '</defs>' : '';
}

/** The band as an SVG string, or '' when the city is unknown. Pure: the caller inserts it. */
export function citySkylineHtml(city: string | null | undefined, opts: { rise?: boolean; sky?: SkyLook | null } = {}): string {
  const p = personalityFor(city);
  if (!p) return '';
  const spots = landmarkSpots(p.landmarks.length);
  const roofs = rooftopsFor(p.city, p.landmarks.length)
    .map((r) => `<rect x="${r.x}" y="${BASE - r.h}" width="${r.w}" height="${r.h}"/>`)
    .join('');
  const marks = p.landmarks.map((k, i) => `<path d="${landmarkPath(k, spots[i])}"/>`).join('');
  const sky = opts.sky ?? null;
  const skySvg = sky
    ? `<defs><linearGradient id="city-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky.top}"/><stop offset="1" stop-color="${sky.horizon}"/></linearGradient></defs>` +
      `<rect class="city-skyline__sky" x="0" y="0" width="120" height="${BASE}" rx="2" fill="url(#city-sky)"/>` +
      (sky.sunX !== null && sky.sunY !== null
        ? `<circle class="city-skyline__sun" cx="${(sky.sunX * 120).toFixed(1)}" cy="${(sky.sunY * (BASE - 4) + 2).toFixed(1)}" r="2.4"/>`
        : '')
    : '';
  return (
    `<svg class="city-skyline${opts.rise ? ' city-skyline--rise' : ''}" data-texture="${p.texture}"${sky ? ` data-sky="${sky.phase}"` : ''} style="--city-hue:${p.hue}" viewBox="0 0 120 ${BASE}" aria-hidden="true" focusable="false">` +
    skySvg +
    texturePatternSvg(p.texture) +
    `<g class="city-skyline__roofs">${roofs}</g>` +
    (p.texture === 'none' ? '' : `<g class="city-skyline__tex" fill="url(#city-tex-${p.texture})">${roofs}</g>`) +
    `<g class="city-skyline__marks">${marks}</g></svg>`
  );
}

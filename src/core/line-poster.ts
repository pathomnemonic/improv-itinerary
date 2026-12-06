// The Line You Walked: the trip's route through its places, rendered as
// a designed poster. Poster first; other print forms ride the same print
// on demand route as the album.
//
// The line is drawn entirely from the itinerary itself (the stops and the
// path between them), exactly as approved: it uses NO GPS tracking of any
// kind. The raw GPS version was considered and rejected, because
// continuous tracking costs battery and attention.
//
// The places are the Ghost Trail's stops (src/core/trails.ts), so the
// poster inherits the trail's scrubbed, city level place list and its
// fail closed scan; a poster is an export and follows the same
// discipline. Each place gets exactly one node, in first visit order: a
// return to an earlier place rejoins its node rather than drawing a
// second one.
//
// Layout note: the model carries no geographic coordinates, so nodes are
// laid out deterministically along a gentle S curve down the page, in
// visit order. The curve is a designed keepsake shape, not a map; it
// claims no geography. The same input always produces the same poster.

import type { Day, Item, Trip } from './types';
import { buildGhostTrail } from './trails';

// A3 portrait, in millimetres: the viewBox is the print page.
export const POSTER_WIDTH_MM = 297;
export const POSTER_HEIGHT_MM = 420;

// The app's color language (src/style.css): warm paper, the coral Next
// gradient, coral strong for the nodes, ink for the words.
export const POSTER_COLORS = {
  paper: '#fff8f1',
  frame: '#e3d5c0',
  ink: '#1f1a2e',
  inkSoft: '#3d362e',
  muted: '#6b6252',
  coralFrom: '#ff8a5c',
  coralTo: '#ff5e7a',
  coralStrong: '#c2412d',
} as const;

const C = POSTER_COLORS;
const FONT = 'sans-serif';

export interface PosterNode {
  city: string;
  x: number;
  y: number;
  /** Which side of the node its label sits on. */
  labelSide: 'left' | 'right';
  /** True for the first and last place on the line. */
  endpoint: boolean;
}

export interface LinePoster {
  widthMm: number;
  heightMm: number;
  title: string;
  dayCount: number;
  /** "1 day" or "5 days": the only count the poster prints. */
  dayCountLabel: string;
  /** Smooth path through the nodes; empty with fewer than two places. */
  pathD: string;
  nodes: PosterNode[];
  /** The serialized, print ready SVG document. */
  svg: string;
}

// Round to two decimals and print plainly, so the output is byte stable.
function num(n: number): string {
  return String(Math.round(n * 100) / 100);
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

interface Point {
  x: number;
  y: number;
}

// Node positions along a gentle S curve: one full sine wave across the
// page width as the line descends, so the route sweeps right, returns
// through the centre, sweeps left, and settles back at the centre.
function layoutNodes(places: string[], daySpan: { top: number; bottom: number }): PosterNode[] {
  const cx = POSTER_WIDTH_MM / 2;
  const amplitude = 58;
  const n = places.length;
  return places.map((city, i) => {
    const t = n <= 1 ? 0.5 : i / (n - 1);
    const x = n <= 1 ? cx : cx + amplitude * Math.sin(t * Math.PI * 2);
    const y = daySpan.top + t * (daySpan.bottom - daySpan.top);
    return {
      city,
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100,
      labelSide: x <= cx ? 'left' : 'right',
      endpoint: i === 0 || i === n - 1,
    };
  });
}

// A smooth path through the points: Catmull-Rom, expressed as cubic
// Beziers, with the ends clamped. Deterministic in the points.
function smoothPath(points: Point[]): string {
  if (points.length < 2) return '';
  const at = (i: number): Point => points[Math.max(0, Math.min(points.length - 1, i))];
  let d = 'M ' + num(points[0].x) + ' ' + num(points[0].y);
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d +=
      ' C ' + num(c1x) + ' ' + num(c1y) + ', ' + num(c2x) + ' ' + num(c2y) + ', ' + num(p2.x) + ' ' + num(p2.y);
  }
  return d;
}

function renderSvg(
  title: string,
  dayCountLabel: string,
  pathD: string,
  nodes: PosterNode[],
): string {
  const parts: string[] = [];
  parts.push(
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      POSTER_WIDTH_MM +
      'mm" height="' +
      POSTER_HEIGHT_MM +
      'mm" viewBox="0 0 ' +
      POSTER_WIDTH_MM +
      ' ' +
      POSTER_HEIGHT_MM +
      '">',
  );
  parts.push(
    '<rect x="0" y="0" width="' + POSTER_WIDTH_MM + '" height="' + POSTER_HEIGHT_MM + '" fill="' + C.paper + '"/>',
  );
  parts.push(
    '<rect x="8" y="8" width="' + (POSTER_WIDTH_MM - 16) + '" height="' + (POSTER_HEIGHT_MM - 16) + '" fill="none" stroke="' + C.frame + '" stroke-width="0.6"/>',
  );
  parts.push(
    '<defs><linearGradient id="line" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="' + POSTER_HEIGHT_MM + '">' +
      '<stop offset="0" stop-color="' + C.coralFrom + '"/>' +
      '<stop offset="1" stop-color="' + C.coralTo + '"/>' +
      '</linearGradient></defs>',
  );
  // The only text on the poster: the trip title, the day count, and one
  // label per place. No dates, no references, nothing else.
  parts.push(
    '<text x="' + POSTER_WIDTH_MM / 2 + '" y="30" text-anchor="middle" font-family="' + FONT + '" font-size="13" font-weight="600" fill="' + C.ink + '">' + escapeXml(title) + '</text>',
  );
  parts.push(
    '<text x="' + POSTER_WIDTH_MM / 2 + '" y="40" text-anchor="middle" font-family="' + FONT + '" font-size="5.5" fill="' + C.muted + '">' + escapeXml(dayCountLabel) + '</text>',
  );
  if (pathD !== '') {
    parts.push(
      '<path d="' + pathD + '" fill="none" stroke="url(#line)" stroke-width="2.2" stroke-linecap="round"/>',
    );
  }
  for (const node of nodes) {
    parts.push(
      '<circle cx="' + num(node.x) + '" cy="' + num(node.y) + '" r="3.2" fill="' + C.paper + '" stroke="' + C.coralStrong + '" stroke-width="1.2"/>',
    );
    if (node.endpoint) {
      parts.push(
        '<circle cx="' + num(node.x) + '" cy="' + num(node.y) + '" r="1.4" fill="' + C.coralStrong + '"/>',
      );
    }
    const labelX = node.labelSide === 'left' ? node.x - 6 : node.x + 6;
    const anchor = node.labelSide === 'left' ? 'end' : 'start';
    parts.push(
      '<text x="' + num(labelX) + '" y="' + num(node.y + 1.8) + '" text-anchor="' + anchor + '" font-family="' + FONT + '" font-size="5.2" fill="' + C.inkSoft + '">' + escapeXml(node.city) + '</text>',
    );
  }
  parts.push('</svg>');
  return parts.join('\n');
}

export function buildLinePoster(trip: Trip, days: Day[], items: Item[], options: { includePrivate?: boolean } = {}): LinePoster {
  // The trail is the single source of the place order, already scrubbed
  // to city level and scanned; its ShareSafetyError propagates, so a
  // poster with an unpublishable place name fails closed too.
  const trail = buildGhostTrail(trip, days, items, options);
  const places: string[] = [];
  const seen = new Set<string>();
  for (const stop of trail.stops) {
    const key = stop.city.trim().toLowerCase().replace(/\s+/g, ' ');
    if (seen.has(key)) continue;
    seen.add(key);
    places.push(stop.city);
  }
  const nodes = layoutNodes(places, { top: 56, bottom: 384 });
  const pathD = smoothPath(nodes);
  const dayCountLabel = trail.dayCount === 1 ? '1 day' : trail.dayCount + ' days';
  const svg = renderSvg(trip.title, dayCountLabel, pathD, nodes);
  return {
    widthMm: POSTER_WIDTH_MM,
    heightMm: POSTER_HEIGHT_MM,
    title: trip.title,
    dayCount: trail.dayCount,
    dayCountLabel,
    pathD,
    nodes,
    svg,
  };
}

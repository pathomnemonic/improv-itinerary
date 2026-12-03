// The infographic edition, rendered: the whole trip on one page.
//
// The payload comes from buildInfographicEdition (src/core/editions.ts),
// which has already applied the family edition's exclusions and run its
// fail closed checks. This module only lays out what the payload carries:
// every text string in the SVG comes from the edition (trip title,
// destinations, dates, places, day titles, item titles, clock labels), and
// the only other strings are punctuation and the day count. No references,
// no costs, no addresses, nothing else can appear here because the payload
// has no field for them.
//
// The page is drawn as the trip's route. A route band under the header
// carries one node per place, joined by a visible route line; below it a
// vertical route spine carries one node per day stop, each day's lines
// anchored to its node, joined by the same route line. The canvas is A3
// width, and its height is driven by the content: header, route band,
// and the days at their natural size, plus margins. There is no fixed
// tall page for short trips to float in, and no scaling or cropping for
// long ones. The same edition always produces the same SVG, byte for
// byte.

import { dateLabel } from './time';
import type { InfographicEdition } from './editions';

// A3 portrait width, in millimetres. The height is no longer a fixed
// page: it is computed from the content on every render (see
// renderInfographicSvg), so a four day trip gets a short page and a
// month long trip a tall one.
export const INFOGRAPHIC_WIDTH_MM = 297;
// The A3 portrait height, kept for callers that frame the page on A3
// stock; the rendered canvas itself is content height, not this.
export const INFOGRAPHIC_HEIGHT_MM = 420;

// The app's color language (src/style.css and core/line-poster.ts): warm
// paper, ink, the coral gradient, violet for bookings, leaf for anchors.
export const INFOGRAPHIC_COLORS = {
  paper: '#fff8f1',
  frame: '#e3d5c0',
  ink: '#1f1a2e',
  inkSoft: '#3d362e',
  muted: '#6b6252',
  coralFrom: '#ff8a5c',
  coralTo: '#ff5e7a',
  coralStrong: '#c2412d',
  violet: '#6c4fd8',
  leaf: '#2a7030',
} as const;

const C = INFOGRAPHIC_COLORS;
const FONT = 'sans-serif';
// The trip title takes the display face (UI-SPEC: --font-display),
// the same serif the app reserves for trip and place titles. Body
// lines stay on the UI sans stack above.
const DISPLAY_FONT = '"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif';
const MARGIN = 14;
const CONTENT_W = INFOGRAPHIC_WIDTH_MM - MARGIN * 2;
const LEFT = MARGIN;
const RIGHT = INFOGRAPHIC_WIDTH_MM - MARGIN;
const CENTER_X = INFOGRAPHIC_WIDTH_MM / 2;
// The day route spine: a vertical route line down the left of the days
// block, one node per day stop, day text anchored to the right of it.
const SPINE_X = LEFT + 2.3;
const DAY_TEXT_X = LEFT + 10;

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

// Deterministic truncation: a line that cannot fit its measure is cut to
// a fixed character count with an ellipsis, never wrapped or shrunk.
function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return text.slice(0, Math.max(1, max - 1)) + '…';
}

function textEl(
  x: number,
  y: number,
  size: number,
  fill: string,
  anchor: 'start' | 'middle' | 'end',
  content: string,
  weight?: number,
  font: string = FONT,
): string {
  return (
    '<text x="' +
    num(x) +
    '" y="' +
    num(y) +
    '" text-anchor="' +
    anchor +
    '" font-family="' +
    // The font stack is an attribute value, so it is escaped like
    // the content: DISPLAY_FONT's family names carry double quotes,
    // and inserted raw they would terminate the attribute early and
    // leave the SVG malformed. Escaped, an XML reader decodes them
    // back to exactly the intended stack.
    escapeXml(font) +
    '" font-size="' +
    num(size) +
    '"' +
    (weight !== undefined ? ' font-weight="' + weight + '"' : '') +
    ' fill="' +
    fill +
    '">' +
    escapeXml(content) +
    '</text>'
  );
}

function routeNode(x: number, y: number, endPoint: boolean): string {
  let s =
    '<circle class="route-node" cx="' +
    num(x) +
    '" cy="' +
    num(y) +
    '" r="2.3" fill="' +
    C.paper +
    '" stroke="' +
    C.coralStrong +
    '" stroke-width="1.1"/>';
  if (endPoint) {
    s +=
      '<circle cx="' + num(x) + '" cy="' + num(y) + '" r="1.1" fill="' + C.coralStrong + '"/>';
  }
  return s;
}

export function renderInfographicSvg(edition: InfographicEdition): string {
  // The places the route band draws: the edition's route when the plan
  // names places, otherwise the trip's destinations, which are payload
  // too. (A trip whose filtered plan items are all untimed or placeless
  // still travels between its destinations; without this the band, and
  // the route with it, vanished from the page entirely.)
  const places: readonly string[] = edition.route.length > 0 ? edition.route : edition.destinations;

  // Pass one: lay out. Every y is absolute, from the top margin down.
  let y = MARGIN;
  const titleY = y + 11;
  y = titleY;
  let destinationsY: number | null = null;
  if (edition.destinations.length > 0) {
    destinationsY = y + 8;
    y = destinationsY;
  }
  const spanY = y + 7;
  y = spanY;

  // The route band: one node per place on a gently waving line.
  let band: { lineY: number; points: { x: number; y: number }[] } | null = null;
  if (places.length > 0) {
    const bandTop = y + 6;
    const lineY = bandTop + 5;
    const n = places.length;
    const inset = 10;
    const points = places.map((_, i) => ({
      x: n === 1 ? CENTER_X : LEFT + inset + (i * (CONTENT_W - inset * 2)) / (n - 1),
      y: lineY + (n === 1 ? 0 : Math.round(Math.sin(i * 1.35) * 220) / 100),
    }));
    band = { lineY, points };
    y = bandTop + 21;
  } else {
    y += 6;
  }
  const dividerY = y;

  // The days, each anchored to a node on the vertical route spine. The
  // node sits on the day's header line; items follow under it.
  interface DayLayout {
    headerY: number;
    nodeY: number;
    itemYs: number[];
  }
  const dayLayouts: DayLayout[] = [];
  edition.days.forEach((day) => {
    const headerY = y + 7;
    const itemYs = day.items.map((_, i) => headerY + (i + 1) * 4.9);
    dayLayouts.push({ headerY, nodeY: headerY - 1.8, itemYs });
    y = headerY + day.items.length * 4.9 + 3.6;
  });

  // The canvas height is the content height: the last day plus a bottom
  // margin, nothing more. No empty bands above or below the content.
  const pageHeight = y + MARGIN - 3.6;

  // Pass two: emit, in paint order (route lines under their nodes and
  // text).
  const body: string[] = [];
  body.push(textEl(CENTER_X, titleY, 11, C.ink, 'middle', truncate(edition.title, 60), 800, DISPLAY_FONT));
  if (destinationsY !== null) {
    body.push(
      textEl(CENTER_X, destinationsY, 4.6, C.muted, 'middle', truncate(edition.destinations.join(' · '), 118)),
    );
  }
  const dayCountLabel = edition.dayCount === 1 ? '1 day' : edition.dayCount + ' days';
  const span =
    edition.dayCount > 0
      ? dayCountLabel + ' · ' + dateLabel(edition.startDate) + ' – ' + dateLabel(edition.endDate)
      : dayCountLabel;
  body.push(textEl(CENTER_X, spanY, 4.6, C.muted, 'middle', span));

  if (band !== null) {
    const n = band.points.length;
    // The route line runs the full width of the band even for a single
    // place, so the route is always a drawn line, never just a dot.
    const d =
      n === 1
        ? 'M ' + num(LEFT + 10) + ' ' + num(band.lineY) + ' L ' + num(RIGHT - 10) + ' ' + num(band.lineY)
        : 'M ' + band.points.map((p) => num(p.x) + ' ' + num(p.y)).join(' L ');
    body.push(
      '<path class="route-line" d="' +
        d +
        '" fill="none" stroke="url(#route-line)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    );
    const labelMax = n === 1 ? 40 : Math.max(6, Math.floor(CONTENT_W / Math.max(1, n - 1) / 2.1));
    band.points.forEach((p, i) => {
      body.push(routeNode(p.x, p.y, i === 0 || i === n - 1));
      body.push(textEl(p.x, band.lineY + 11.5, 3.8, C.inkSoft, 'middle', truncate(places[i], labelMax)));
    });
  }
  body.push(
    '<line x1="' + LEFT + '" y1="' + num(dividerY) + '" x2="' + RIGHT + '" y2="' + num(dividerY) + '" stroke="' + C.frame + '" stroke-width="0.6"/>',
  );

  // The day spine: the route line continued down through every day stop.
  if (dayLayouts.length > 0) {
    const first = dayLayouts[0].nodeY;
    const last = dayLayouts[dayLayouts.length - 1].nodeY;
    const d =
      'M ' +
      num(SPINE_X) +
      ' ' +
      num(dayLayouts.length === 1 ? first - 3 : first) +
      ' L ' +
      num(SPINE_X) +
      ' ' +
      num(dayLayouts.length === 1 ? last + 3 : last);
    body.push(
      '<path class="route-line" d="' +
        d +
        '" fill="none" stroke="url(#route-line)" stroke-width="1.8" stroke-linecap="round"/>',
    );
    dayLayouts.forEach((layout, i) => {
      body.push(routeNode(SPINE_X, layout.nodeY, i === 0 || i === dayLayouts.length - 1));
    });
  }

  edition.days.forEach((day, dayIndex) => {
    const layout = dayLayouts[dayIndex];
    let header = dateLabel(day.date);
    if (day.place !== null) header += ' — ' + day.place;
    if (day.title && day.title !== day.place) header += ' · ' + day.title;
    body.push(textEl(DAY_TEXT_X, layout.headerY, 5, C.ink, 'start', truncate(header, 70), 600));
    const spanLabel =
      day.startLabel !== null && day.endLabel !== null
        ? day.startLabel === day.endLabel
          ? day.startLabel
          : day.startLabel + ' to ' + day.endLabel
        : (day.startLabel ?? day.endLabel ?? '');
    if (spanLabel) {
      body.push(textEl(RIGHT, layout.headerY, 4.4, C.muted, 'end', spanLabel));
    }
    day.items.forEach((item, itemIndex) => {
      const itemY = layout.itemYs[itemIndex];
      body.push(
        '<circle cx="' +
          num(DAY_TEXT_X + 1.2) +
          '" cy="' +
          num(itemY - 1.25) +
          '" r="1.05" fill="' +
          (item.kind === 'booking' ? C.violet : C.leaf) +
          '"/>',
      );
      const prefix =
        item.startLabel !== null
          ? item.endLabel !== null && item.endLabel !== item.startLabel
            ? item.startLabel + '–' + item.endLabel + '  '
            : item.startLabel + '  '
          : '';
      body.push(textEl(DAY_TEXT_X + 5, itemY, 3.9, C.inkSoft, 'start', truncate(prefix + item.title, 112)));
    });
  });

  const parts: string[] = [];
  parts.push(
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      INFOGRAPHIC_WIDTH_MM +
      'mm" height="' +
      num(pageHeight) +
      'mm" viewBox="0 0 ' +
      INFOGRAPHIC_WIDTH_MM +
      ' ' +
      num(pageHeight) +
      '">',
  );
  parts.push(
    '<rect x="0" y="0" width="' + INFOGRAPHIC_WIDTH_MM + '" height="' + num(pageHeight) + '" fill="' + C.paper + '"/>',
  );
  parts.push(
    '<rect x="8" y="8" width="' + (INFOGRAPHIC_WIDTH_MM - 16) + '" height="' + num(pageHeight - 16) + '" fill="none" stroke="' + C.frame + '" stroke-width="0.6"/>',
  );
  parts.push(
    '<defs><linearGradient id="route-line" x1="0" y1="0" x2="1" y2="0">' +
      '<stop offset="0" stop-color="' + C.coralFrom + '"/>' +
      '<stop offset="1" stop-color="' + C.coralTo + '"/>' +
      '</linearGradient></defs>',
  );
  parts.push(...body);
  parts.push('</svg>');
  return parts.join('\n');
}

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
  paper: '#f4f9f9',
  frame: '#d3e4e5',
  ink: '#1f1a2e',
  inkSoft: '#3d362e',
  muted: '#6b6252',
  coralFrom: '#ff8a5c',
  coralTo: '#ff5e7a',
  coralStrong: '#c2412d',
  violet: '#6c4fd8',
  leaf: '#2a7030',
  // The designed page (Dec 6): a deep teal masthead with white type and gold
  // accents, a cool white body, white day cards. No cream anywhere.
  teal: '#0a3340',
  tealMid: '#12586a',
  tealGlow: '#1b8a94',
  gold: '#ffc857',
  ice: '#eaf5f4',
  body: '#f4f9f9',
  card: '#ffffff',
  cardLine: '#d3e4e5',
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
const DAY_TEXT_X = LEFT + 23;
const CARD_X = LEFT + 7;
const BADGE_X = LEFT + 15;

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
    C.card +
    '" stroke="' +
    C.coralFrom +
    '" stroke-width="1.1"/>';
  if (endPoint) {
    s +=
      '<circle cx="' + num(x) + '" cy="' + num(y) + '" r="1.1" fill="' + C.coralStrong + '"/>';
  }
  return s;
}

function dayNumber(iso: string): string {
  return String(Number(iso.slice(8, 10)));
}
function weekdayWord(iso: string): string {
  const d = new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))));
  return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getUTCDay()];
}
function monthWord(iso: string): string {
  return ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][Number(iso.slice(5, 7)) - 1] ?? '';
}

export function renderInfographicSvg(edition: InfographicEdition): string {
  // The places the route band draws: the edition's route when the plan
  // names places, otherwise the trip's destinations, which are payload
  // too.
  const places: readonly string[] = edition.route.length > 0 ? edition.route : edition.destinations;

  // ---- Pass one: lay out. Every y is absolute. ----
  const kickerY = 17;
  const titleY = 31;
  let destinationsY: number | null = null;
  let y = titleY;
  if (edition.destinations.length > 0) {
    destinationsY = y + 9;
    y = destinationsY;
  }
  const chipY = y + 9;
  y = chipY;

  let band: { lineY: number; points: { x: number; y: number }[] } | null = null;
  if (places.length > 0) {
    const lineY = y + 14;
    const n = places.length;
    const inset = 14;
    const points = places.map((_, i) => ({
      x: n === 1 ? CENTER_X : LEFT + inset + (i * (CONTENT_W - inset * 2)) / (n - 1),
      y: lineY + (n === 1 ? 0 : Math.round(Math.sin(i * 1.35) * 220) / 100),
    }));
    band = { lineY, points };
    y = lineY + 20;
  } else {
    y += 8;
  }
  const mastheadH = y + 6;
  y = mastheadH + 12;

  interface DayLayout {
    top: number;
    headerY: number;
    nodeY: number;
    itemYs: number[];
    bottom: number;
  }
  const dayLayouts: DayLayout[] = [];
  edition.days.forEach((day) => {
    const top = y;
    const headerY = top + 8.4;
    const itemYs = day.items.map((_, i) => headerY + 3.2 + (i + 1) * 4.9);
    const bottom = (day.items.length > 0 ? itemYs[itemYs.length - 1] : headerY + 1) + 3.4;
    dayLayouts.push({ top, headerY, nodeY: headerY - 1.6, itemYs, bottom });
    y = bottom + 4;
  });
  const footerTop = y + 4;
  const pageHeight = footerTop + 15;

  // ---- Pass two: emit, in paint order. ----
  const body: string[] = [];
  // Masthead: a deep teal block with soft glow circles and a gold rule.
  body.push('<rect x="0" y="0" width="' + INFOGRAPHIC_WIDTH_MM + '" height="' + num(mastheadH) + '" fill="url(#masthead)"/>');
  body.push(
    '<clipPath id="mh-clip"><rect x="0" y="0" width="' + INFOGRAPHIC_WIDTH_MM + '" height="' + num(mastheadH) + '"/></clipPath>' +
      '<g clip-path="url(#mh-clip)"><circle cx="262" cy="-6" r="58" fill="' + C.tealGlow + '" opacity="0.28"/>' +
      '<circle cx="28" cy="' + num(mastheadH + 4) + '" r="44" fill="' + C.tealGlow + '" opacity="0.16"/></g>',
  );
  body.push('<rect x="' + LEFT + '" y="' + num(mastheadH - 1.2) + '" width="' + CONTENT_W + '" height="0.9" rx="0.45" fill="url(#route-line)"/>');
  body.push(textEl(CENTER_X, titleY, 13, '#ffffff', 'middle', truncate(edition.title, 54), 800, DISPLAY_FONT));
  body.push(textEl(CENTER_X, kickerY, 3.6, C.gold, 'middle', 'A TRIP, ON ONE PAGE', 700));
  if (destinationsY !== null) {
    body.push(textEl(CENTER_X, destinationsY, 4.8, C.ice, 'middle', truncate(edition.destinations.join(' · '), 118)));
  }
  const dayCountLabel = edition.dayCount === 1 ? '1 day' : edition.dayCount + ' days';
  const span =
    edition.dayCount > 0
      ? dayCountLabel + ' · ' + dateLabel(edition.startDate) + ' – ' + dateLabel(edition.endDate)
      : dayCountLabel;
  const chipW = Math.min(CONTENT_W, span.length * 2.5 + 12);
  body.push('<rect x="' + num(CENTER_X - chipW / 2) + '" y="' + num(chipY - 4.6) + '" width="' + num(chipW) + '" height="7.2" rx="3.6" fill="' + C.gold + '"/>');
  body.push(textEl(CENTER_X, chipY, 4, C.teal, 'middle', span, 700));

  if (band !== null) {
    const n = band.points.length;
    const d =
      n === 1
        ? 'M ' + num(LEFT + 14) + ' ' + num(band.lineY) + ' L ' + num(RIGHT - 14) + ' ' + num(band.lineY)
        : 'M ' + band.points.map((p) => num(p.x) + ' ' + num(p.y)).join(' L ');
    body.push(
      '<path class="route-line" d="' + d + '" fill="none" stroke="url(#route-line)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    );
    const labelMax = n === 1 ? 40 : Math.max(6, Math.floor(CONTENT_W / Math.max(1, n - 1) / 2.1));
    band.points.forEach((p, i) => {
      body.push(routeNode(p.x, p.y, i === 0 || i === n - 1));
      body.push(textEl(p.x, band.lineY + 10.5, 4, '#ffffff', 'middle', truncate(places[i], labelMax), 600));
    });
  }

  // The day spine, then a card per day.
  if (dayLayouts.length > 0) {
    const first = dayLayouts[0].nodeY;
    const last = dayLayouts[dayLayouts.length - 1].nodeY;
    const d =
      'M ' + num(SPINE_X) + ' ' + num(dayLayouts.length === 1 ? first - 3 : first) +
      ' L ' + num(SPINE_X) + ' ' + num(dayLayouts.length === 1 ? last + 3 : last);
    body.push('<path class="route-line" d="' + d + '" fill="none" stroke="url(#route-line)" stroke-width="1.8" stroke-linecap="round"/>');
    dayLayouts.forEach((layout, i) => {
      body.push(routeNode(SPINE_X, layout.nodeY, i === 0 || i === dayLayouts.length - 1));
    });
  }
  edition.days.forEach((day, dayIndex) => {
    const layout = dayLayouts[dayIndex];
    // Card.
    body.push(
      '<rect x="' + CARD_X + '" y="' + num(layout.top) + '" width="' + num(RIGHT - CARD_X) + '" height="' + num(layout.bottom - layout.top) +
        '" rx="2.6" fill="' + C.card + '" stroke="' + C.cardLine + '" stroke-width="0.4"/>',
    );
    body.push('<rect x="' + CARD_X + '" y="' + num(layout.top + 2) + '" width="1.1" height="' + num(layout.bottom - layout.top - 4) + '" rx="0.55" fill="url(#route-line)"/>');
    // Date badge.
    body.push('<circle cx="' + BADGE_X + '" cy="' + num(layout.headerY - 1.1) + '" r="5.2" fill="' + C.teal + '"/>');
    body.push(textEl(BADGE_X, layout.headerY - 0.6, 5.2, '#ffffff', 'middle', dayNumber(day.date), 800, DISPLAY_FONT));
    body.push(textEl(BADGE_X, layout.headerY + 6.4, 2.6, C.muted, 'middle', monthWord(day.date), 700));
    let header = weekdayWord(day.date);
    // The place is only known from bookings and is carried forward between them,
    // so it can be wrong for a day spent elsewhere; the route band carries it.
    if (day.title) header += ' · ' + day.title;
    body.push(textEl(DAY_TEXT_X, layout.headerY, 5, C.ink, 'start', truncate(header, 62), 700));
    const spanLabel =
      day.startLabel !== null && day.endLabel !== null
        ? day.startLabel === day.endLabel
          ? day.startLabel
          : day.startLabel + ' to ' + day.endLabel
        : (day.startLabel ?? day.endLabel ?? '');
    if (spanLabel) {
      const w = spanLabel.length * 2.1 + 6;
      body.push('<rect x="' + num(RIGHT - 3 - w) + '" y="' + num(layout.headerY - 4.6) + '" width="' + num(w) + '" height="6" rx="3" fill="' + C.body + '"/>');
      body.push(textEl(RIGHT - 3 - w / 2, layout.headerY - 0.5, 3.4, C.tealMid, 'middle', spanLabel, 700));
    }
    day.items.forEach((item, itemIndex) => {
      const itemY = layout.itemYs[itemIndex];
      body.push(
        '<circle cx="' + num(DAY_TEXT_X + 1.2) + '" cy="' + num(itemY - 1.25) + '" r="1.15" fill="' + (item.kind === 'booking' ? C.violet : C.leaf) + '"/>',
      );
      const time =
        item.startLabel !== null
          ? item.endLabel !== null && item.endLabel !== item.startLabel
            ? item.startLabel + '–' + item.endLabel
            : item.startLabel
          : '';
      let tx = DAY_TEXT_X + 5;
      if (time) {
        body.push(textEl(tx, itemY, 3.7, C.tealMid, 'start', time, 700));
        tx += time.length * 1.95 + 3;
      }
      body.push(textEl(tx, itemY, 3.9, C.inkSoft, 'start', truncate(item.title, Math.max(20, 104 - time.length)), item.kind === 'booking' ? 600 : undefined));
    });
  });

  // Footer band.
  body.push('<rect x="0" y="' + num(footerTop) + '" width="' + INFOGRAPHIC_WIDTH_MM + '" height="' + num(pageHeight - footerTop) + '" fill="url(#masthead)"/>');
  body.push(textEl(LEFT, footerTop + 9.2, 4.2, '#ffffff', 'start', 'Improv Itinerary', 700, DISPLAY_FONT));
  body.push(textEl(RIGHT, footerTop + 9.2, 3.6, C.ice, 'end', places.length > 0 ? truncate(places.join(' → '), 90) : dayCountLabel));

  const parts: string[] = [];
  parts.push(
    '<svg xmlns="http://www.w3.org/2000/svg" width="' + INFOGRAPHIC_WIDTH_MM + 'mm" height="' + num(pageHeight) + 'mm" viewBox="0 0 ' + INFOGRAPHIC_WIDTH_MM + ' ' + num(pageHeight) + '">',
  );
  parts.push('<rect x="0" y="0" width="' + INFOGRAPHIC_WIDTH_MM + '" height="' + num(pageHeight) + '" fill="' + C.paper + '"/>');
  parts.push(
    '<defs><linearGradient id="route-line" x1="0" y1="0" x2="1" y2="0">' +
      '<stop offset="0" stop-color="' + C.coralFrom + '"/>' +
      '<stop offset="1" stop-color="' + C.gold + '"/>' +
      '</linearGradient>' +
      '<linearGradient id="masthead" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="' + C.teal + '"/>' +
      '<stop offset="1" stop-color="' + C.tealMid + '"/>' +
      '</linearGradient></defs>',
  );
  parts.push(...body);
  parts.push('</svg>');
  return parts.join('\n');
}

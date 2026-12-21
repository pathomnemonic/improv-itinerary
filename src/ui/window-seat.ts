// Window seat view: a small porthole on a flight booking showing the flight
// as a curved line across a stylised globe, with progress by the schedule.
// Schedule only, no live tracking, no network.
//
// Framework free, built with createElement so text is never parsed as markup.
// SVG text via textContent only. Tokens only for styling; the spec author
// writes the .window-seat* rules in src/style.css.

import { arcPoints, progress, type GeoPoint } from '../core/great-circle';
import { project, type GlobeCenter } from '../core/globe-projection';
import { airportByCode } from '../data/airports';

/** The narrow flight shape: only what the view draws. */
export interface WindowSeatFlight {
  fromCode: string;
  toCode: string;
  departureUtc: string;
  arrivalUtc: string;
}

export interface WindowSeatHandle {
  destroy(): void;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const ARC_SEGMENTS = 100;
const TIMER_MS = 60_000; // once a minute

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K): SVGElementTagNameMap[K] {
  return document.createElementNS(SVG_NS, tag);
}

function svgElAny(tag: string): SVGElement {
  return document.createElementNS(SVG_NS, tag);
}

/**
 * Mount the window seat view into `host` for the given flight.
 *
 * Returns a handle with destroy(). If either airport is not in the table,
 * or either instant is missing, the view does not render: the host is left
 * empty and the handle's destroy is a no-op.
 */
export function mountWindowSeat(
  host: HTMLElement,
  flight: WindowSeatFlight,
): WindowSeatHandle {
  const noop: WindowSeatHandle = { destroy() {} };

  if (!flight.fromCode || !flight.toCode || !flight.departureUtc || !flight.arrivalUtc) {
    return noop;
  }

  const fromAirport = airportByCode(flight.fromCode);
  const toAirport = airportByCode(flight.toCode);
  if (!fromAirport || !toAirport) return noop;

  const from: GeoPoint = { lat: fromAirport.lat, lon: fromAirport.lon };
  const to: GeoPoint = { lat: toAirport.lat, lon: toAirport.lon };

  // Arc and centre.
  const pts = arcPoints(from, to, ARC_SEGMENTS);
  const midIdx = Math.floor(pts.length / 2);
  const center: GlobeCenter = { lat: pts[midIdx].lat, lon: pts[midIdx].lon };

  // Build SVG.
  const svg = svgEl('svg');
  svg.setAttribute('viewBox', '-1.15 -1.15 2.3 2.3');
  svg.setAttribute('class', 'window-seat');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Flight from ' + flight.fromCode + ' to ' + flight.toCode);
  svg.setAttribute('focusable', 'false');

  // Globe disc.
  const disc = svgEl('circle');
  disc.setAttribute('cx', '0');
  disc.setAttribute('cy', '0');
  disc.setAttribute('r', '1');
  disc.setAttribute('class', 'window-seat__globe');
  svg.appendChild(disc);

  // Graticule: lines every 30 degrees of latitude and longitude. Visible side only.
  const gratGroup = svgElAny('g');
  gratGroup.setAttribute('class', 'window-seat__graticule');

  // Latitude lines.
  for (let lat = -60; lat <= 60; lat += 30) {
    const segs: string[] = [];
    let drawing = false;
    for (let lon = -180; lon <= 180; lon += 2) {
      const p = project(lat, lon, center);
      if (p.visible) {
        segs.push((drawing ? 'L' : 'M') + p.x.toFixed(4) + ',' + (-p.y).toFixed(4));
        drawing = true;
      } else {
        drawing = false;
      }
    }
    if (segs.length > 1) {
      const path = svgEl('path');
      path.setAttribute('d', segs.join(' '));
      path.setAttribute('class', 'window-seat__grat-line');
      gratGroup.appendChild(path);
    }
  }

  // Longitude lines.
  for (let lon = -180; lon < 180; lon += 30) {
    const segs: string[] = [];
    let drawing = false;
    for (let lat = -90; lat <= 90; lat += 2) {
      const p = project(lat, lon, center);
      if (p.visible) {
        segs.push((drawing ? 'L' : 'M') + p.x.toFixed(4) + ',' + (-p.y).toFixed(4));
        drawing = true;
      } else {
        drawing = false;
      }
    }
    if (segs.length > 1) {
      const path = svgEl('path');
      path.setAttribute('d', segs.join(' '));
      path.setAttribute('class', 'window-seat__grat-line');
      gratGroup.appendChild(path);
    }
  }
  svg.appendChild(gratGroup);

  // Arc path: dotted, visible side only. Consecutive visible points form
  // segments; a run of hidden points breaks the path (never drawn as a
  // straight chord across the disc).
  const arcGroup = svgElAny('g');
  arcGroup.setAttribute('class', 'window-seat__arc');
  function buildArcPath(): void {
    arcGroup.replaceChildren();
    const segs: string[] = [];
    let drawing = false;
    for (const pt of pts) {
      const p = project(pt.lat, pt.lon, center);
      if (p.visible) {
        segs.push((drawing ? 'L' : 'M') + p.x.toFixed(4) + ',' + (-p.y).toFixed(4));
        drawing = true;
      } else {
        drawing = false;
      }
    }
    if (segs.length > 0) {
      const path = svgEl('path');
      path.setAttribute('d', segs.join(' '));
      path.setAttribute('class', 'window-seat__arc-line');
      arcGroup.appendChild(path);
    }
  }
  buildArcPath();
  svg.appendChild(arcGroup);

  // Endpoint dots and IATA labels.
  const endpointsGroup = svgElAny('g');
  endpointsGroup.setAttribute('class', 'window-seat__endpoints');

  function buildEndpoints(): void {
    endpointsGroup.replaceChildren();
    const fromP = project(from.lat, from.lon, center);
    if (fromP.visible) {
      const dot = svgEl('circle');
      dot.setAttribute('cx', fromP.x.toFixed(4));
      dot.setAttribute('cy', (-fromP.y).toFixed(4));
      dot.setAttribute('r', '0.04');
      dot.setAttribute('class', 'window-seat__dot window-seat__dot--from');
      endpointsGroup.appendChild(dot);
      const label = svgEl('text');
      label.setAttribute('x', (fromP.x + 0.06).toFixed(4));
      label.setAttribute('y', (-fromP.y + 0.02).toFixed(4));
      label.setAttribute('class', 'window-seat__label');
      label.textContent = flight.fromCode;
      endpointsGroup.appendChild(label);
    }
    const toP = project(to.lat, to.lon, center);
    if (toP.visible) {
      const dot = svgEl('circle');
      dot.setAttribute('cx', toP.x.toFixed(4));
      dot.setAttribute('cy', (-toP.y).toFixed(4));
      dot.setAttribute('r', '0.04');
      dot.setAttribute('class', 'window-seat__dot window-seat__dot--to');
      endpointsGroup.appendChild(dot);
      const label = svgEl('text');
      label.setAttribute('x', (toP.x + 0.06).toFixed(4));
      label.setAttribute('y', (-toP.y + 0.02).toFixed(4));
      label.setAttribute('class', 'window-seat__label');
      label.textContent = flight.toCode;
      endpointsGroup.appendChild(label);
    }
  }
  buildEndpoints();
  svg.appendChild(endpointsGroup);

  // Plane glyph at the current progress point.
  const planeGroup = svgElAny('g');
  planeGroup.setAttribute('class', 'window-seat__plane');

  function buildPlane(): void {
    planeGroup.replaceChildren();
    const t = progress(flight.departureUtc, flight.arrivalUtc, new Date().toISOString());
    // Find the arc point closest to t.
    const idx = Math.min(Math.round(t * ARC_SEGMENTS), pts.length - 1);
    const pt = pts[Math.max(0, idx)];
    const p = project(pt.lat, pt.lon, center);
    if (!p.visible) return;
    // A small triangle as the plane glyph.
    const size = 0.05;
    const cx = p.x;
    const cy = -p.y;
    const tri = svgEl('polygon');
    tri.setAttribute(
      'points',
      `${(cx).toFixed(4)},${(cy - size * 1.5).toFixed(4)} ${(cx - size).toFixed(4)},${(cy + size).toFixed(4)} ${(cx + size).toFixed(4)},${(cy + size).toFixed(4)}`,
    );
    tri.setAttribute('class', 'window-seat__plane-glyph');
    planeGroup.appendChild(tri);
  }
  buildPlane();
  svg.appendChild(planeGroup);

  host.appendChild(svg);

  // Timer: once a minute, recompute progress and move the glyph.
  // Reduced motion: no timer at all (static progress).
  let timer: ReturnType<typeof setInterval> | null = null;
  const reducedMotion =
    typeof matchMedia === 'function' &&
    matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reducedMotion) {
    timer = setInterval(() => {
      buildPlane();
    }, TIMER_MS);
  }

  return {
    destroy() {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
      svg.remove();
    },
  };
}

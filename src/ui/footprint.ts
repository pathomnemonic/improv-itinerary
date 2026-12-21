// Trip footprint view: counts, an SVG cell outline, day rows, and
// the GPX export button. Framework free; follows the mount/destroy
// pattern of src/ui/trails.ts.
//
// No map library, no tiles, no images, no network request.

import { formatTrackDistance } from '../core/day-track';
import type { Footprint } from '../core/footprint';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** The accent colour for this trip's cells. */
const TRIP_COLOR = '#ff8a5c';
/** The muted colour for kept-only cells. */
const KEPT_COLOR = '#9ca3af';

export interface FootprintViewOptions {
  footprint: Footprint;
  tripId: string;
}

export interface FootprintHandle {
  destroy: () => void;
}

export function mount(
  container: HTMLElement,
  options: FootprintViewOptions,
): FootprintHandle {
  const { footprint, tripId } = options;
  let destroyed = false;

  const root = document.createElement('section');
  root.className = 'footprint';
  root.setAttribute('aria-label', 'Trip footprint');
  container.appendChild(root);

  // Heading
  const heading = document.createElement('h3');
  heading.textContent = 'Trip footprint';
  root.appendChild(heading);

  // No tracks at all: show the nothing line and stop
  if (footprint.daysWithRecordings === 0) {
    const nothing = document.createElement('p');
    nothing.className = 'muted';
    nothing.textContent = 'Nothing recorded yet.';
    root.appendChild(nothing);

    return {
      destroy() {
        if (destroyed) return;
        destroyed = true;
        root.remove();
      },
    };
  }

  // Counts lines
  const distLine = document.createElement('p');
  distLine.textContent =
    'Recorded: ' +
    formatTrackDistance(footprint.totalDistanceKm) +
    ' over ' +
    footprint.daysWithRecordings +
    (footprint.daysWithRecordings === 1 ? ' day.' : ' days.');
  root.appendChild(distLine);

  const cellLine = document.createElement('p');
  cellLine.textContent = 'Explored squares: ' + footprint.tripCellCount + '.';
  root.appendChild(cellLine);

  if (footprint.keptTripCount > 0) {
    const keptLine = document.createElement('p');
    keptLine.textContent =
      'Kept from trips you deleted: ' +
      footprint.keptCellCount +
      ' squares from ' +
      footprint.keptTripCount +
      (footprint.keptTripCount === 1 ? ' trip.' : ' trips.');
    root.appendChild(keptLine);
  }

  // SVG outline
  if (footprint.outline.length > 0) {
    // Compute bounding box
    let minCx = Infinity;
    let maxCx = -Infinity;
    let minCy = Infinity;
    let maxCy = -Infinity;
    for (const entry of footprint.outline) {
      if (entry.cx < minCx) minCx = entry.cx;
      if (entry.cx > maxCx) maxCx = entry.cx;
      if (entry.cy < minCy) minCy = entry.cy;
      if (entry.cy > maxCy) maxCy = entry.cy;
    }

    const pad = 1;
    const vbX = minCx - pad;
    const vbY = minCy - pad;
    const vbW = maxCx - minCx + 1 + pad * 2;
    const vbH = maxCy - minCy + 1 + pad * 2;

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', vbX + ' ' + vbY + ' ' + vbW + ' ' + vbH);
    svg.setAttribute('width', '100%');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Outline of explored area');
    svg.style.display = 'block';
    svg.style.maxHeight = '400px';

    for (const entry of footprint.outline) {
      const rect = document.createElementNS(SVG_NS, 'rect');
      rect.setAttribute('x', String(entry.cx));
      rect.setAttribute('y', String(entry.cy));
      rect.setAttribute('width', '1');
      rect.setAttribute('height', '1');
      rect.setAttribute('fill', entry.kept ? KEPT_COLOR : TRIP_COLOR);
      svg.appendChild(rect);
    }

    root.appendChild(svg);

    // Legend
    const legend = document.createElement('div');
    legend.className = 'footprint__legend';

    const tripLegend = document.createElement('span');
    const tripSwatch = document.createElement('span');
    tripSwatch.className = 'footprint__swatch';
    tripSwatch.style.backgroundColor = TRIP_COLOR;
    tripSwatch.style.display = 'inline-block';
    tripSwatch.style.width = '12px';
    tripSwatch.style.height = '12px';
    tripSwatch.style.borderRadius = '2px';
    tripSwatch.style.marginRight = '4px';
    tripSwatch.style.verticalAlign = 'middle';
    const tripLabel = document.createElement('span');
    tripLabel.textContent = 'This trip';
    tripLegend.append(tripSwatch, tripLabel);
    legend.appendChild(tripLegend);

    if (footprint.keptTripCount > 0 || footprint.keptOnlyCells.size > 0) {
      const keptLegend = document.createElement('span');
      keptLegend.style.marginLeft = '16px';
      const keptSwatch = document.createElement('span');
      keptSwatch.className = 'footprint__swatch';
      keptSwatch.style.backgroundColor = KEPT_COLOR;
      keptSwatch.style.display = 'inline-block';
      keptSwatch.style.width = '12px';
      keptSwatch.style.height = '12px';
      keptSwatch.style.borderRadius = '2px';
      keptSwatch.style.marginRight = '4px';
      keptSwatch.style.verticalAlign = 'middle';
      const keptLabel = document.createElement('span');
      keptLabel.textContent = 'Kept from deleted trips';
      keptLegend.append(keptSwatch, keptLabel);
      legend.appendChild(keptLegend);
    }

    root.appendChild(legend);
  }

  // Day rows
  const table = document.createElement('div');
  table.className = 'footprint__days';
  for (const row of footprint.rows) {
    const rowEl = document.createElement('p');
    rowEl.className = 'footprint__day-row';
    rowEl.textContent =
      row.date +
      ': ' +
      formatTrackDistance(row.distanceKm) +
      ', ' +
      row.pointCount +
      (row.pointCount === 1 ? ' point' : ' points') +
      ', ' +
      row.cellCount +
      (row.cellCount === 1 ? ' square' : ' squares');
    table.appendChild(rowEl);
  }
  root.appendChild(table);

  // Export button: a data action the app shell handles, carrying
  // the trip id, in the same form as every other export button in
  // the app. The view itself downloads nothing.
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn-secondary';
  btn.setAttribute('data-action', 'fog-gpx-export');
  btn.setAttribute('data-trip', tripId);
  btn.textContent = 'Download tracks as GPX';
  root.appendChild(btn);

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      root.remove();
    },
  };
}

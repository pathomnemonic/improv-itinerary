// Trip book keepsake page rendering. Built with createElement and textContent only.
// Class names from the spec table; the spec author writes the .book-page* styles in
// src/style.css. This module writes no CSS.

import type { BookPage } from '../core/trip-book';

/** Object URLs created for photo images, to be revoked on cleanup. */
const activeObjectUrls: string[] = [];

/** Revoke all object URLs created by previous renderBookPage calls. */
export function cleanupBookPageUrls(): void {
  for (const url of activeObjectUrls) {
    try { URL.revokeObjectURL(url); } catch { /* already revoked */ }
  }
  activeObjectUrls.length = 0;
}

/**
 * Normalise a set of {lat, lon} points to a "0 0 100 100" SVG viewBox.
 * Returns the points string for a polyline. If fewer than 2 points, returns null.
 */
function normaliseRoutePoints(route: { lat: number; lon: number }[]): string | null {
  if (route.length < 2) return null;
  let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
  for (const p of route) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lon < minLon) minLon = p.lon;
    if (p.lon > maxLon) maxLon = p.lon;
  }
  const dLat = maxLat - minLat || 1;
  const dLon = maxLon - minLon || 1;
  // Map lon to x (0..100) and lat to y (0..100, inverted so north is up)
  return route
    .map((p) => {
      const x = ((p.lon - minLon) / dLon) * 100;
      const y = 100 - ((p.lat - minLat) / dLat) * 100;
      return x.toFixed(1) + ',' + y.toFixed(1);
    })
    .join(' ');
}

/**
 * Render a keepsake book page as an HTMLElement, using createElement and textContent only.
 * photoBlobs: a map from photo id to Blob, resolved by the caller from the vault or cache.
 */
export function renderBookPage(
  page: BookPage,
  photoBlobs?: ReadonlyMap<string, Blob>,
): HTMLElement {
  const el = document.createElement('section');
  el.className = 'book-page';

  // Header: date and title
  const header = document.createElement('h3');
  header.textContent = page.date + (page.title ? ' \u00B7 ' + page.title : '');
  el.appendChild(header);

  // Route drawing (SVG polyline, normalised to 0..100 box)
  if (page.route.length >= 2) {
    const points = normaliseRoutePoints(page.route);
    if (points) {
      const svgNS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(svgNS, 'svg');
      svg.setAttribute('viewBox', '0 0 100 100');
      svg.setAttribute('class', 'book-page__route');
      svg.setAttribute('aria-hidden', 'true');
      const polyline = document.createElementNS(svgNS, 'polyline');
      polyline.setAttribute('points', points);
      polyline.setAttribute('fill', 'none');
      polyline.setAttribute('stroke', 'currentColor');
      polyline.setAttribute('stroke-width', '2');
      polyline.setAttribute('stroke-linecap', 'round');
      polyline.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(polyline);
      el.appendChild(svg);
    }
  }

  // Photos (up to 4 img elements, object URLs from blobs)
  if (page.photos.length > 0 && photoBlobs && photoBlobs.size > 0) {
    const photosDiv = document.createElement('div');
    photosDiv.className = 'book-page__photos';
    for (const photo of page.photos) {
      const blob = photoBlobs.get(photo.id);
      if (!blob) continue;
      const url = URL.createObjectURL(blob);
      activeObjectUrls.push(url);
      const img = document.createElement('img');
      img.src = url;
      img.alt = '';
      photosDiv.appendChild(img);
    }
    if (photosDiv.children.length > 0) {
      el.appendChild(photosDiv);
    }
  }

  // Weather line
  if (page.weatherLine) {
    const weatherP = document.createElement('p');
    weatherP.className = 'book-page__line';
    weatherP.textContent = page.weatherLine;
    el.appendChild(weatherP);
  }

  // One line
  if (page.oneLine) {
    const oneP = document.createElement('p');
    oneP.className = 'book-page__line';
    oneP.textContent = page.oneLine;
    el.appendChild(oneP);
  }

  // Stops list
  if (page.stops.length > 0) {
    const ul = document.createElement('ul');
    ul.className = 'book-page__stops';
    for (const st of page.stops) {
      const li = document.createElement('li');
      const text =
        (st.time ? st.time + ' ' : '') +
        st.title +
        (st.fate === 'skipped' ? ' (skipped)' : '') +
        (st.note ? ' ' + st.note : '');
      li.textContent = text;
      ul.appendChild(li);
    }
    el.appendChild(ul);
  }

  return el;
}

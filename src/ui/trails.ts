// Ghost trail and Line You Walked poster view: the trail as a stop list
// with relative day numbers, and the poster rendered inline as SVG with
// a download link for the print file.
// Framework free. All text is written with textContent, never innerHTML,
// and the inline SVG is built element by element (the idiom journey.ts
// uses), from the same LinePoster data the serialized file is built
// from, so the two cannot drift apart.

import type { GhostTrail } from '../core/trails';
import { POSTER_COLORS, type LinePoster } from '../core/line-poster';

export const TRAILS_STRINGS = {
  heading: 'Your route',
  // The asynchronous design, stated on the surface: a trail is a route
  // that was walked, never a live position.
  asyncNote: 'Built on this device from the cities your bookings name. It is a route, never a live position.',
  posterHeading: 'Your travel route',
  downloadPoster: 'Download your travel route (SVG)',
  downloadName: 'line-you-walked.svg',
  emptyTrail: 'No places on this trail yet.',
  // The route line needs somewhere to go: the poster is hidden below two
  // stops and this says why, instead of showing a blank frame.
  noRouteYet: 'Your travel route draws itself once your trip moves between two places.',
  noRouteHow: 'Add a stop, flight or train in another city, or give your ideas a city, and the line appears here.',
  dayLabel: (n: number) => 'Day ' + n,
  daySpanLabel: (first: number, last: number) => 'Days ' + first + ' to ' + last,
  posterAlt: (title: string) => 'Poster of the route: ' + title,
};

const S = TRAILS_STRINGS;
const C = POSTER_COLORS;
const SVG_NS = 'http://www.w3.org/2000/svg';

export interface TrailsOptions {
  trail: GhostTrail;
  poster: LinePoster;
}

export interface TrailsHandle {
  update: (next: TrailsOptions) => void;
  destroy: () => void;
}

/** Module-level mount counter so each poster gets a unique gradient id. */
let nextGradientId = 0;

function svgEl(tag: string, attrs: Record<string, string>): SVGElement {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  return node;
}

function svgText(attrs: Record<string, string>, text: string): SVGElement {
  const node = svgEl('text', attrs);
  node.textContent = text;
  return node;
}

// The inline poster, from the poster's structured data. Positions mirror
// core/line-poster.ts's serialized layout (same viewBox, same anchors).
function posterSvg(poster: LinePoster, gradientId: string): SVGElement {
  const svg = svgEl('svg', {
    viewBox: '0 0 ' + poster.widthMm + ' ' + poster.heightMm,
    width: '100%',
    role: 'img',
    'aria-label': S.posterAlt(poster.title),
  });
  svg.appendChild(
    svgEl('rect', { x: '0', y: '0', width: String(poster.widthMm), height: String(poster.heightMm), fill: C.paper }),
  );
  svg.appendChild(
    svgEl('rect', {
      x: '8',
      y: '8',
      width: String(poster.widthMm - 16),
      height: String(poster.heightMm - 16),
      fill: 'none',
      stroke: C.frame,
      'stroke-width': '0.6',
    }),
  );
  const defs = svgEl('defs', {});
  const gradient = svgEl('linearGradient', { id: gradientId, gradientUnits: 'userSpaceOnUse', x1: '0', y1: '0', x2: '0', y2: String(poster.heightMm) });
  gradient.appendChild(svgEl('stop', { offset: '0', 'stop-color': C.coralFrom }));
  gradient.appendChild(svgEl('stop', { offset: '1', 'stop-color': C.coralTo }));
  defs.appendChild(gradient);
  svg.appendChild(defs);

  const cx = String(poster.widthMm / 2);
  svg.appendChild(
    svgText(
      { x: cx, y: '30', 'text-anchor': 'middle', 'font-family': 'sans-serif', 'font-size': '13', 'font-weight': '600', fill: C.ink },
      poster.title,
    ),
  );
  svg.appendChild(
    svgText(
      { x: cx, y: '40', 'text-anchor': 'middle', 'font-family': 'sans-serif', 'font-size': '5.5', fill: C.muted },
      poster.dayCountLabel,
    ),
  );
  if (poster.pathD !== '') {
    svg.appendChild(
      svgEl('path', {
        d: poster.pathD,
        fill: 'none',
        stroke: 'url(#' + gradientId + ')',
        'stroke-width': '2.2',
        'stroke-linecap': 'round',
      }),
    );
  }
  for (const node of poster.nodes) {
    svg.appendChild(
      svgEl('circle', {
        cx: String(node.x),
        cy: String(node.y),
        r: '3.2',
        fill: C.paper,
        stroke: C.coralStrong,
        'stroke-width': '1.2',
      }),
    );
    if (node.endpoint) {
      svg.appendChild(
        svgEl('circle', { cx: String(node.x), cy: String(node.y), r: '1.4', fill: C.coralStrong }),
      );
    }
    svg.appendChild(
      svgText(
        {
          x: String(node.labelSide === 'left' ? node.x - 6 : node.x + 6),
          y: String(Math.round((node.y + 1.8) * 100) / 100),
          'text-anchor': node.labelSide === 'left' ? 'end' : 'start',
          'font-family': 'sans-serif',
          'font-size': '5.2',
          fill: C.inkSoft,
        },
        node.city,
      ),
    );
  }
  return svg;
}

export function mount(container: HTMLElement, options: TrailsOptions): TrailsHandle {
  let state = options;
  let destroyed = false;
  let objectUrl: string | null = null;

  // Mint a unique gradient id for this mount instance.
  const gradientId = 'trails-line-gradient-' + nextGradientId++;

  const root = document.createElement('section');
  root.className = 'trails';
  root.setAttribute('aria-label', S.heading);
  container.appendChild(root);

  function dropObjectUrl(): void {
    if (objectUrl !== null && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(objectUrl);
    }
    objectUrl = null;
  }

  // A download URL for the serialized poster: an object URL where the
  // platform offers one, a data URI elsewhere (and in tests).
  function downloadHref(svg: string): string {
    dropObjectUrl();
    if (
      typeof Blob !== 'undefined' &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function'
    ) {
      objectUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      return objectUrl;
    }
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function render(): void {
    if (destroyed) return;
    const { trail, poster } = state;
    root.replaceChildren();
    root.dataset.tripId = trail.tripId;

    const heading = document.createElement('h3');
    heading.textContent = S.heading;
    root.appendChild(heading);

    const note = document.createElement('p');
    note.className = 'trails__note muted';
    note.textContent = S.asyncNote;
    root.appendChild(note);

    if (trail.stops.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'muted';
      empty.textContent = S.emptyTrail;
      root.appendChild(empty);
    } else {
      const list = document.createElement('ol');
      list.className = 'trails__stops';
      for (const stop of trail.stops) {
        const li = document.createElement('li');
        li.className = 'trails__stop';
        const days = document.createElement('span');
        days.className = 'trails__days';
        days.textContent =
          stop.firstDay === stop.lastDay
            ? S.dayLabel(stop.firstDay)
            : S.daySpanLabel(stop.firstDay, stop.lastDay);
        const sep = document.createElement('span');
        sep.textContent = ' · ';
        const city = document.createElement('span');
        city.className = 'trails__city';
        city.textContent = stop.city;
        li.append(days, sep, city);
        list.appendChild(li);
      }
      root.appendChild(list);
    }

    if (trail.stops.length < 2) {
      const none = document.createElement('div');
      none.className = 'trails__none';
      const l1 = document.createElement('p');
      l1.className = 'trails__none-title';
      l1.textContent = S.noRouteYet;
      const l2 = document.createElement('p');
      l2.className = 'muted';
      l2.textContent = S.noRouteHow;
      none.append(l1, l2);
      root.appendChild(none);
      return;
    }
    const posterHeading = document.createElement('h4');
    posterHeading.textContent = S.posterHeading;
    root.appendChild(posterHeading);

    const figure = document.createElement('figure');
    figure.className = 'trails__poster';
    figure.appendChild(posterSvg(poster, gradientId));
    root.appendChild(figure);

    const download = document.createElement('a');
    download.className = 'trails__download';
    download.textContent = S.downloadPoster;
    download.setAttribute('download', S.downloadName);
    download.setAttribute('href', downloadHref(poster.svg));
    root.appendChild(download);
  }

  render();
  return {
    update(next) {
      if (destroyed) return;
      state = next;
      render();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      dropObjectUrl();
      root.remove();
    },
  };
}

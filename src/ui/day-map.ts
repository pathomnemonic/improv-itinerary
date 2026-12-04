// Day map: the map surface for one trip day (parity build step
// 2). Numbered pins for the day's placed blocks in day order, the
// route line between them, per leg distance and duration when the
// routed line exists, and the catalog places near the line.
//
// The map itself is Leaflet over OpenStreetMap tiles (the zero
// cost standard): tiles load per view from tile.openstreetmap.org
// with the required attribution, nothing is bulk downloaded, and
// no API key or commercial tile service is involved. Leaflet is
// loaded lazily, only when a map is first shown, and behind an
// adapter seam: tests inject a fake adapter, and when the real
// one cannot load the surface falls back to a numbered list of
// the day's stops with the same leg lines, so the day still reads
// without a map and nothing throws.
//
// Honest degradation, the travel time provider's rule: when the
// routed line is unavailable (offline, OSRM failure), the line is
// drawn straight between the stops and NO distances or durations
// are stated anywhere. Straight lines are never dressed up as
// routed numbers.

import { offlineTileUrl } from './offline-tiles';
import { durationWords } from '../core/time';
import type { Item } from '../core/types';
import type { CorridorCandidate, DayStop, LatLng } from '../core/day-map';
import type { DayRoute } from '../services/day-route';

export const DAY_MAP_STRINGS = {
  heading: 'Day map',
  optimizeLabel: 'Optimize route order',
  corridorHeading: 'Ideas near this route',
  degradedNote:
    'Showing straight lines between stops: routed distances and times are unavailable right now.',
  totalPrefix: 'Day\u2019s travel: ',
  nearRoute: (label: string) => 'about ' + label + ' from the route',
  noStops: 'No stops on this day carry a known place yet, so there is nothing to map.',
};

const S = DAY_MAP_STRINGS;

/** A leg distance the way the map states it: metres under a
 *  kilometre, one decimal kilometres above. */
export function formatDistanceM(m: number): string {
  if (!Number.isFinite(m) || m < 0) return '';
  if (m < 1000) return Math.round(m) + ' m';
  return (m / 1000).toFixed(1) + ' km';
}

/** A leg duration the way the map states it: duration words, the
 *  app's one system ("6 minutes", "1 hour 20 minutes"). */
export function formatDurationSec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '';
  return durationWords(Math.max(1, Math.round(sec / 60)));
}

export interface DayMapPin {
  itemId: string;
  number: number;
  title: string;
  coords: LatLng;
  fixed: boolean;
  selected: boolean;
}

export interface DayMapLeg {
  fromNumber: number;
  toNumber: number;
  /** Null on the degraded (straight line) path: no numbers. */
  label: string | null;
  mid: LatLng;
}

export interface DayMapModel {
  pins: DayMapPin[];
  /** The line to draw: the routed geometry when there is one,
   *  the stop to stop straight line when there is not. */
  linePoints: LatLng[];
  legs: DayMapLeg[];
  /** True when no routed line backs the numbers. */
  degraded: boolean;
  /** The summary line over the map: totals, or the degraded note. */
  summary: string;
}

export function buildDayMapModel(
  stops: readonly DayStop[],
  route: DayRoute | null,
  selectedItemId: string | null,
): DayMapModel {
  const pins: DayMapPin[] = stops.map((stop) => ({
    itemId: stop.item.id,
    number: stop.number,
    title: stop.item.title,
    coords: stop.coords,
    fixed: stop.fixed,
    selected: stop.item.id === selectedItemId,
  }));
  const degraded = route === null;
  const linePoints = route ? route.geometry : stops.map((s) => s.coords);
  const legs: DayMapLeg[] = [];
  for (let i = 0; i + 1 < stops.length; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    const leg = route ? route.legs[i] : null;
    legs.push({
      fromNumber: a.number,
      toNumber: b.number,
      label: leg
        ? formatDistanceM(leg.distanceM) + ' \u00B7 ' + formatDurationSec(leg.durationSec)
        : null,
      mid: { lat: (a.coords.lat + b.coords.lat) / 2, lng: (a.coords.lng + b.coords.lng) / 2 },
    });
  }
  const summary =
    stops.length === 0
      ? S.noStops
      : route
        ? S.totalPrefix +
          formatDistanceM(route.totalDistanceM) +
          ' \u00B7 ' +
          formatDurationSec(route.totalDurationSec)
        : S.degradedNote;
  return { pins, linePoints, legs, degraded, summary };
}

// ---------------------------------------------------------------------------
// The Leaflet adapter seam
// ---------------------------------------------------------------------------

export interface DayMapAdapterHandle {
  update: (model: DayMapModel) => void;
  /** The part of the map the sheet covers, in px: the route is
   *  re-fitted into the strip that is still visible. */
  setBottomInset?: (px: number) => void;
  destroy: () => void;
}

export type DayMapAdapterFactory = (
  canvas: HTMLElement,
  model: DayMapModel,
  callbacks: { onPinClick: (itemId: string) => void },
) => Promise<DayMapAdapterHandle | null>;

// Tiles: the public OpenStreetMap server is for development and light use
// only (its tile usage policy forbids app scale traffic). Production sets
// VITE_TILE_URL (an XYZ template from a hosted or self hosted provider) and
// VITE_TILE_ATTRIBUTION (the provider's required credit, plain HTML), both
// read at build time. Whatever the provider, the map is recoloured by the
// palette filter in the stylesheet, so a plain light style works best.
const OSM_DEFAULT_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_DEFAULT_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
export const OSM_TILE_URL: string = (import.meta.env?.VITE_TILE_URL as string | undefined)?.trim() || OSM_DEFAULT_URL;
export const OSM_ATTRIBUTION: string =
  (import.meta.env?.VITE_TILE_ATTRIBUTION as string | undefined)?.trim() || OSM_DEFAULT_ATTRIBUTION;
export const ROUTE_LINE_COLOR = '#a34d28';

/** Escape a string for interpolation into a Leaflet divIcon html
 *  string. The adapter is the one place this codebase builds markup
 *  as a string for a third party renderer (Leaflet sets it as
 *  innerHTML), so every value that reaches it is escaped here, at
 *  the seam, whatever its source: today's leg labels and pin
 *  numbers are formatted numbers, but the seam must not depend on
 *  every future caller keeping them that way (pass 3, slice 11). */
export function escapeIconHtmlText(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** The leg label's icon html: the label escaped, in its span. */
export function legLabelHtml(label: string): string {
  return '<span class="day-map-leg-label">' + escapeIconHtmlText(label) + '</span>';
}

/** A pin's icon html: the state classes are this module's own
 *  literals; the number is escaped like any other value. */
export function pinIconHtml(pin: DayMapPin): string {
  return (
    '<span class="day-map-pin' +
    (pin.fixed ? ' day-map-pin--fixed' : '') +
    (pin.selected ? ' day-map-pin--selected' : '') +
    '">' +
    escapeIconHtmlText(String(pin.number)) +
    '</span>'
  );
}

/** The real adapter: Leaflet, dynamically imported so the map
 *  library only loads when a traveler first opens a map. Any
 *  failure (no window, blocked import) resolves to null and the
 *  mount falls back to its list rendering. */
export const leafletAdapterFactory: DayMapAdapterFactory = async (canvas, model, callbacks) => {
  try {
    const L = await import('leaflet');
    await import('leaflet/dist/leaflet.css');
    const map = L.map(canvas, { scrollWheelZoom: false, fadeAnimation: false, zoomControl: false, attributionControl: false });
    L.control.zoom({ position: 'topright' }).addTo(map);
    L.control.attribution({ position: 'bottomleft', prefix: false }).addTo(map);
    // Tiles from the trip's offline pack come first, the network after.
    const PackTileLayer = L.TileLayer.extend({
      getTileUrl(this: import('leaflet').TileLayer, coords: { x: number; y: number; z: number }): string {
        return offlineTileUrl(coords.z, coords.x, coords.y) ?? L.TileLayer.prototype.getTileUrl.call(this, coords as unknown as import('leaflet').Coords);
      },
    });
    new (PackTileLayer as unknown as new (url: string, o: object) => import('leaflet').TileLayer)(OSM_TILE_URL, { attribution: OSM_ATTRIBUTION, maxZoom: 19 }).addTo(map);
    let layer: import('leaflet').LayerGroup | null = null;
    let bottomInset = 230;
    let lastPoints: LatLng[] = [];
    const fit = (): void => {
      if (lastPoints.length === 0) return;
      map.invalidateSize();
      map.fitBounds(
        L.latLngBounds(lastPoints.map((p) => [p.lat, p.lng] as [number, number])),
        { paddingTopLeft: [40, 64], paddingBottomRight: [40, bottomInset + 24], maxZoom: 15, animate: true },
      );
    };
    const render = (m: DayMapModel): void => {
      if (layer) {
        layer.remove();
        layer = null;
      }
      layer = L.layerGroup();
      if (m.linePoints.length > 1) {
        const pts = m.linePoints.map((p) => [p.lat, p.lng] as [number, number]);
        // A casing under the line keeps it readable on any tile
        // colour; the colours live in the stylesheet (route tokens).
        L.polyline(pts, { className: 'day-map-route-casing', weight: 9, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(layer);
        L.polyline(pts, {
          className: 'day-map-route' + (m.degraded ? ' day-map-route--straight' : ''),
          weight: 4.5,
          lineCap: 'round',
          lineJoin: 'round',
          interactive: false,
        }).addTo(layer);
      }
      for (const leg of m.legs) {
        if (!leg.label) continue;
        L.marker([leg.mid.lat, leg.mid.lng], {
          interactive: false,
          icon: L.divIcon({
            className: 'day-map-leg-wrap',
            html: legLabelHtml(leg.label),
            iconSize: [0, 0],
          }),
        }).addTo(layer);
      }
      for (const pin of m.pins) {
        const marker = L.marker([pin.coords.lat, pin.coords.lng], {
          icon: L.divIcon({
            className: 'day-map-pin-wrap',
            html: pinIconHtml(pin),
            iconSize: [28, 28],
            iconAnchor: [14, 14],
          }),
        });
        marker.on('click', () => callbacks.onPinClick(pin.itemId));
        marker.addTo(layer);
      }
      layer.addTo(map);
      lastPoints = m.linePoints;
      fit();
    };
    render(model);
    return {
      update: (m) => render(m),
      setBottomInset: (px) => {
        if (Math.abs(px - bottomInset) < 2) return;
        bottomInset = px;
        fit();
      },
      destroy: () => {
        map.remove();
      },
    };
  } catch {
    return null;
  }
};

// ---------------------------------------------------------------------------
// The mount
// ---------------------------------------------------------------------------

export interface DayMapOptions {
  stops: readonly DayStop[];
  route: DayRoute | null;
  corridor: readonly CorridorCandidate[];
  selectedItemId: string | null;
  /** A pin tap (or a fallback row tap) selects the block: the
   *  host opens it, exactly as a stop tap in the day view does. */
  onSelect?: (item: Item) => void;
  /** Present when the host can propose a better route order:
   *  renders the optimize action. The proposal itself (a change
   *  review) is the host's surface; this button only asks. */
  onOptimize?: () => void;
}

export interface DayMapHandle {
  update: (next: DayMapOptions) => void;
  /** How much of the map the bottom sheet covers right now. */
  setBottomInset: (px: number) => void;
  setSelected: (itemId: string | null) => void;
  destroy: () => void;
}

export function mountDayMap(
  container: HTMLElement,
  options: DayMapOptions,
  adapterFactory: DayMapAdapterFactory = leafletAdapterFactory,
): DayMapHandle {
  let state: DayMapOptions = { ...options };
  let destroyed = false;
  let adapter: DayMapAdapterHandle | null = null;
  let adapterFailed = false;
  let inset = 230;

  const root = document.createElement('section');
  root.className = 'day-map';
  container.appendChild(root);
  const canvas = document.createElement('div');
  canvas.className = 'day-map__canvas';
  const fallbackEl = document.createElement('div');
  fallbackEl.className = 'day-map__fallback-wrap';
  const summary = document.createElement('p');
  summary.className = 'day-map__summary';
  const legsList = document.createElement('ul');
  legsList.className = 'day-map__legs';
  const optimizeBtn = document.createElement('button');
  optimizeBtn.type = 'button';
  optimizeBtn.className = 'btn-secondary day-map__optimize';
  optimizeBtn.textContent = S.optimizeLabel;
  optimizeBtn.addEventListener('click', () => state.onOptimize?.());
  const corridorWrap = document.createElement('div');
  corridorWrap.className = 'day-map__corridor';
  root.append(canvas, fallbackEl, summary, legsList, optimizeBtn, corridorWrap);

  const itemById = (): Map<string, Item> =>
    new Map(state.stops.map((s) => [s.item.id, s.item]));

  function renderFallbackList(model: DayMapModel): void {
    fallbackEl.replaceChildren();
    const list = document.createElement('ol');
    list.className = 'day-map__fallback';
    const byId = itemById();
    for (const pin of model.pins) {
      const li = document.createElement('li');
      li.className = 'day-map__fallback-row';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'day-map__fallback-btn';
      btn.textContent = pin.number + '. ' + pin.title + (pin.fixed ? ' (Fixed)' : '');
      btn.addEventListener('click', () => {
        const item = byId.get(pin.itemId);
        if (item) state.onSelect?.(item);
      });
      li.appendChild(btn);
      list.appendChild(li);
    }
    fallbackEl.appendChild(list);
  }

  function render(): void {
    const model = buildDayMapModel(state.stops, state.route, state.selectedItemId);
    root.className = 'day-map' + (adapterFailed ? ' day-map--fallback' : '');
    summary.textContent = model.summary;
    legsList.replaceChildren();
    for (const leg of model.legs) {
      const li = document.createElement('li');
      li.className = 'day-map__leg';
      li.textContent =
        'Stop ' + leg.fromNumber + ' to stop ' + leg.toNumber + (leg.label ? ': ' + leg.label : '');
      legsList.appendChild(li);
    }
    const movable = state.stops.filter((s) => !s.fixed).length;
    optimizeBtn.hidden = !(state.onOptimize && movable >= 2);
    corridorWrap.replaceChildren();
    if (state.corridor.length > 0) {
      const heading = document.createElement('h3');
      heading.className = 'day-map__corridor-title';
      heading.textContent = S.corridorHeading;
      corridorWrap.appendChild(heading);
      const list = document.createElement('ul');
      list.className = 'day-map__corridor-list';
      for (const candidate of state.corridor) {
        const li = document.createElement('li');
        li.className = 'day-map__corridor-row';
        li.textContent =
          candidate.name + ' \u2014 ' + S.nearRoute(formatDistanceM(candidate.distanceM));
        list.appendChild(li);
      }
      corridorWrap.appendChild(list);
    }
    if (adapter) {
      adapter.update(model);
    } else if (adapterFailed) {
      renderFallbackList(model);
    }
  }

  render();
  void adapterFactory(canvas, buildDayMapModel(state.stops, state.route, state.selectedItemId), {
    onPinClick: (itemId) => {
      const item = itemById().get(itemId);
      if (item) state.onSelect?.(item);
    },
  }).then((handle) => {
    if (destroyed) {
      handle?.destroy();
      return;
    }
    if (handle) {
      adapter = handle;
      adapter.setBottomInset?.(inset);
      fallbackEl.replaceChildren();
      adapter.update(buildDayMapModel(state.stops, state.route, state.selectedItemId));
    } else {
      adapterFailed = true;
      render();
    }
  });

  return {
    update(next) {
      if (destroyed) return;
      state = { ...next };
      render();
    },
    setBottomInset(px) {
      inset = px;
      adapter?.setBottomInset?.(px);
    },
    setSelected(itemId) {
      if (destroyed) return;
      state = { ...state, selectedItemId: itemId };
      render();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      adapter?.destroy();
      adapter = null;
      root.remove();
    },
  };
}

import { applyMapArt } from '../core/map-art';
import { canFly, flightPlan } from '../core/flythrough';
import { getPrefs } from '../core/prefs';
// The MapLibre day map: vector tiles from OpenFreeMap, drawn on WebGL, with the
// same pins, route and "you are here" as the Leaflet adapter. Tiles and glyphs
// go through the ofm:// protocol (src/services/ofm.ts) so the map works from the
// trip's offline pack with no signal. Any failure (no WebGL, blocked import, no
// style yet) resolves to null and the caller falls back to Leaflet.

import { getErrorLog } from '../services/error-log';
import { loadStyle, makeProtocol } from '../services/ofm';
import { offlineTileBytes, usingOfflineTiles } from './offline-tiles';
import {
  legLabelHtml,
  leafletAdapterFactory,
  pinIconHtml,
  sidePanelInset,
  type DayMapAdapterFactory,
  type DayMapModel,
} from './day-map';

let protocolAdded = false;

function cssVar(name: string, fallback: string): string {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  } catch {
    return fallback;
  }
}

function lineFeature(points: { lat: number; lng: number }[], state: string, straight: boolean) {
  return {
    type: 'Feature' as const,
    properties: { state, straight: straight ? 1 : 0 },
    geometry: { type: 'LineString' as const, coordinates: points.map((p) => [p.lng, p.lat]) },
  };
}

export const maplibreAdapterFactory: DayMapAdapterFactory = async (canvas, model, callbacks) => {
  try {
    const canWebgl = (() => {
      try {
        const c = document.createElement('canvas');
        return !!(c.getContext('webgl2') || c.getContext('webgl'));
      } catch {
        return false;
      }
    })();
    if (!canWebgl) return null;
    const base = await loadStyle();
    if (!base) return null;
    const style = applyMapArt(base, getPrefs().mapArt);
    const ml = await import('maplibre-gl');
    await import('maplibre-gl/dist/maplibre-gl.css');
    const lib = ml.default ?? ml;
    if (!protocolAdded) {
      lib.addProtocol(
        'ofm',
        makeProtocol({
          offline: () => usingOfflineTiles(),
          packTile: (z, x, y) => offlineTileBytes(z, x, y),
        }) as never,
      );
      protocolAdded = true;
    }
    const first = model.pins[0]?.coords ?? model.linePoints[0] ?? { lat: 0, lng: 0 };
    const map = new lib.Map({
      container: canvas,
      style: style as never,
      center: [first.lng, first.lat],
      zoom: 12,
      maxZoom: 18,
      attributionControl: false,
      cooperativeGestures: false,
      fadeDuration: 0,
    });
    map.addControl(new lib.NavigationControl({ showCompass: false }), 'top-right');
    // C3: Preview my day. A ten second flight over the stops in order; stops on tap or Escape.
    // Hidden under reduced motion, where the list and the pins already tell the day.
    const reducedMotion = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let flying = false;
    let flightPins: Array<{ lat: number; lng: number }> = model.pins.map((p) => p.coords).filter(Boolean) as Array<{ lat: number; lng: number }>;
    if (!reducedMotion) {
      const ctl = document.createElement('div');
      ctl.className = 'maplibregl-ctrl maplibregl-ctrl-group day-map__preview';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = 'Preview my day';
      btn.className = 'day-map__preview-btn';
      btn.hidden = !canFly(flightPins);
      const stop = (): void => {
        if (!flying) return;
        flying = false;
        map.stop();
        btn.textContent = 'Preview my day';
        fit();
      };
      btn.addEventListener('click', () => {
        if (flying) return stop();
        const steps = flightPlan(flightPins);
        if (steps.length === 0) return;
        flying = true;
        btn.textContent = 'Stop preview';
        let i = 0;
        const next = (): void => {
          if (!flying || i >= steps.length) {
            if (flying) stop();
            return;
          }
          const st = steps[i++];
          map.once('moveend', next);
          map.flyTo({ center: [st.lng, st.lat], zoom: st.zoom, duration: Math.round(st.durationMs * 0.8), essential: false });
        };
        next();
      });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') stop(); });
      ctl.appendChild(btn);
      map.addControl({ onAdd: () => ctl, onRemove: () => ctl.remove() } as never, 'top-right');
      (map as unknown as { __previewBtn?: HTMLButtonElement; __setFlight?: (p: typeof flightPins) => void }).__setFlight = (p) => {
        flightPins = p;
        btn.hidden = !canFly(p);
      };
    }
    // The style's vector source carries the OpenFreeMap credit (rewriteStyle).
    map.addControl(new lib.AttributionControl({ compact: true }), 'bottom-left');
    const markers: Array<{ remove: () => void }> = [];
    let bottomInset = 230;
    let lastPoints = model.linePoints;
    let ready = false;
    let pending: DayMapModel | null = model;

    const fit = (): void => {
      if (lastPoints.length === 0) return;
      map.resize();
      const b = new lib.LngLatBounds();
      for (const p of lastPoints) b.extend([p.lng, p.lat]);
      const side = sidePanelInset();
      map.fitBounds(b, {
        padding: { top: 64, left: 40, right: side ? side + 24 : 40, bottom: side ? 40 : bottomInset + 24 },
        maxZoom: 15,
        duration: 400,
      });
    };

    const setSource = (id: string, features: unknown[]): void => {
      const src = map.getSource(id) as { setData?: (d: unknown) => void } | undefined;
      src?.setData?.({ type: 'FeatureCollection', features });
    };

    const ensureLayers = (): void => {
      if (map.getSource('route')) return;
      map.addSource('route', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addSource('halo', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({
        id: 'route-casing',
        type: 'line',
        source: 'route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': cssVar('--map-route-casing', '#fff'),
          'line-width': 9,
          'line-opacity': ['match', ['get', 'state'], 'done', 0.4, 1],
        },
      });
      const lineColor = [
        'match',
        ['get', 'state'],
        'done', cssVar('--map-route-done', '#8a8a8a'),
        'next', cssVar('--map-route-ahead', cssVar('--map-route', '#a34d28')),
        'now', cssVar('--map-route-now', cssVar('--map-route', '#a34d28')),
        cssVar('--map-route', '#a34d28'),
      ] as never;
      const width = ['match', ['get', 'state'], 'now', 6, 4.5] as never;
      const layout = { 'line-cap': 'round', 'line-join': 'round' } as never;
      // line-dasharray cannot be data driven, so each look is its own layer.
      map.addLayer({ id: 'route-line', type: 'line', source: 'route', layout, filter: ['all', ['!=', ['get', 'straight'], 1], ['!=', ['get', 'state'], 'done']], paint: { 'line-color': lineColor, 'line-width': width } });
      map.addLayer({ id: 'route-line-done', type: 'line', source: 'route', layout, filter: ['all', ['!=', ['get', 'straight'], 1], ['==', ['get', 'state'], 'done']], paint: { 'line-color': lineColor, 'line-width': width, 'line-dasharray': [0.3, 2] } });
      map.addLayer({ id: 'route-line-straight', type: 'line', source: 'route', layout, filter: ['==', ['get', 'straight'], 1], paint: { 'line-color': lineColor, 'line-width': width, 'line-dasharray': [0.5, 2] } });
      map.addLayer({
        id: 'you-halo',
        type: 'circle',
        source: 'halo',
        paint: { 'circle-radius': 22, 'circle-color': cssVar('--map-route', '#a34d28'), 'circle-opacity': 0.18 },
      });
    };

    const render = (m: DayMapModel): void => {
      (map as unknown as { __setFlight?: (p: Array<{ lat: number; lng: number }>) => void }).__setFlight?.(m.pins.map((p) => p.coords));
      if (!ready) {
        pending = m;
        return;
      }
      ensureLayers();
      const features: unknown[] = [];
      if (m.segments && m.segments.length > 0) {
        for (const seg of m.segments) features.push(lineFeature(seg.points, seg.state, !!m.degraded));
      } else if (m.linePoints.length > 1) {
        features.push(lineFeature(m.linePoints, 'next', !!m.degraded));
      }
      setSource('route', features);
      setSource(
        'halo',
        m.you ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [m.you.lng, m.you.lat] } }] : [],
      );
      while (markers.length) markers.pop()?.remove();
      const add = (html: string, lng: number, lat: number, cls: string, onClick?: () => void): void => {
        const el = document.createElement('div');
        el.className = cls;
        el.innerHTML = html;
        if (onClick) {
          el.style.cursor = 'pointer';
          el.addEventListener('click', (e) => {
            e.stopPropagation();
            onClick();
          });
        } else {
          el.style.pointerEvents = 'none';
        }
        markers.push(new lib.Marker({ element: el }).setLngLat([lng, lat]).addTo(map));
      };
      for (const leg of m.legs) if (leg.label) add(legLabelHtml(leg.label), leg.mid.lng, leg.mid.lat, 'day-map-leg-wrap');
      for (const pin of m.pins) {
        add(pinIconHtml(pin), pin.coords.lng, pin.coords.lat, 'day-map-pin-wrap', () => callbacks.onPinClick(pin.itemId));
      }
      if (m.you) {
        add(
          '<span class="day-map-you" role="img" aria-label="You are here"><span class="day-map-you__ping"></span><span class="day-map-you__dot"></span></span>',
          m.you.lng,
          m.you.lat,
          'day-map-you-wrap',
        );
      }
      lastPoints = m.linePoints.length > 0 ? m.linePoints : m.pins.map((p) => p.coords);
      fit();
    };

    map.on('load', () => {
      ready = true;
      if (pending) render(pending);
      pending = null;
    });
    // A map that never gets a style or tiles (no signal, no pack) must not hang the page.
    // The error also goes to the on device error log, so a map that
    // renders blank or partial leaves a trace in the diagnostics
    // export instead of only in a console nobody on the trip sees.
    map.on('error', (e) => {
      const err = (e as { error?: Error }).error;
      console.debug('[map]', err?.message);
      getErrorLog().record('error', err ?? new Error('The map reported an error.'), 'day map (MapLibre)');
    });
    const onNet = (): void => map.triggerRepaint();
    window.addEventListener('online', onNet);
    window.addEventListener('offline', onNet);
    return {
      update: (m) => render(m),
      setBottomInset: (px) => {
        if (Math.abs(px - bottomInset) < 2) return;
        bottomInset = px;
        if (ready) fit();
      },
      destroy: () => {
        window.removeEventListener('online', onNet);
        window.removeEventListener('offline', onNet);
        map.remove();
      },
    };
  } catch {
    return null;
  }
};

/** MapLibre first, Leaflet when WebGL or the style is not available. */
export const defaultDayMapAdapterFactory: DayMapAdapterFactory = async (canvas, model, callbacks) => {
  const ml = await maplibreAdapterFactory(canvas, model, callbacks);
  if (ml) return ml;
  canvas.replaceChildren();
  return leafletAdapterFactory(canvas, model, callbacks);
};

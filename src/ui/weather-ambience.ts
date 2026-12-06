// Weather ambience: the day's weather as a quiet backdrop and as small
// changes to the traveler, never as a panel. This module only sets three
// attributes on the root element (sky, heat, gear) and makes sure the one
// decorative layer exists; every look lives in the stylesheet, where
// reduced motion, calm mode and low power turn the movement off.
// The words for people who cannot see the scene are set as the layer's
// title in the page's live region by the caller (the forecast chip already
// prints the numbers).

import type { WeatherMood } from '../core/weather-mood';

const LAYER_ID = 'wx-ambience';

function root(): HTMLElement | null {
  return (globalThis as { document?: Document }).document?.documentElement ?? null;
}

function ensureLayer(): void {
  const doc = (globalThis as { document?: Document }).document;
  if (!doc?.body || doc.getElementById(LAYER_ID)) return;
  const layer = doc.createElement('div');
  layer.id = LAYER_ID;
  layer.className = 'wx';
  layer.setAttribute('aria-hidden', 'true');
  for (const cls of ['wx__sun', 'wx__cloud wx__cloud--a', 'wx__cloud wx__cloud--b', 'wx__rain', 'wx__rain wx__rain--far', 'wx__snow', 'wx__fog', 'wx__flash', 'wx__heat']) {
    const part = doc.createElement('span');
    part.className = cls;
    layer.appendChild(part);
  }
  doc.body.insertBefore(layer, doc.body.firstChild);
}

/** Show this weather, or nothing when the mood is null. */
export function setWeather(mood: WeatherMood | null): void {
  const el = root();
  if (!el) return;
  if (!mood) {
    clearWeather();
    return;
  }
  ensureLayer();
  el.setAttribute('data-wx-sky', mood.sky);
  el.setAttribute('data-wx-heat', mood.heat);
  el.setAttribute('data-wx-gear', mood.gear.join(' '));
  if (mood.heavy) el.setAttribute('data-wx-heavy', '1');
  else el.removeAttribute('data-wx-heavy');
}

export function clearWeather(): void {
  const el = root();
  if (!el) return;
  for (const a of ['data-wx-sky', 'data-wx-heat', 'data-wx-gear', 'data-wx-heavy']) el.removeAttribute(a);
}

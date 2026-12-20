// Optional location: off until the traveler turns it on, on this device only.
// With it on, the map shows a "you are here" dot and which stop you are at,
// and ideas can sort by what is closest. Positions are read when needed and
// never stored or shared.

import { LOCATION_EXPLANATION } from '../services/locate-capacitor';

export const LOCATION_KEY = 'improv-itinerary.location';

export function locationEnabled(): boolean {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage?.getItem(LOCATION_KEY) === 'on';
  } catch {
    return false;
  }
}

export function setLocationEnabled(on: boolean): void {
  try {
    (globalThis as { localStorage?: Storage }).localStorage?.setItem(LOCATION_KEY, on ? 'on' : 'off');
  } catch {
    // A device that refuses storage keeps location off.
  }
}

export function locationCardHtml(enabled: boolean): string {
  return (
    '<section class="card settings-card settings-card--location"><h2>Use my location</h2>' +
    '<p class="muted">Optional, and off until you turn it on. It shows where you are on the map, which stop you are at, and the ideas closest to you. Your position stays on this device: it is never saved or shared.</p>' +
    '<p class="muted">' +
    LOCATION_EXPLANATION.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') +
    '</p>' +
    '<label class="settings-toggle"><input type="checkbox" id="location-share"' +
    (enabled ? ' checked' : '') +
    ' /> Show where I am</label>' +
    '<p class="muted" id="location-status" role="status"></p>' +
    '</section>'
  );
}

// A hairline across the top of the screen showing how far through the trip you
// are. Decorative for sight, spoken for screen readers; it never takes a tap.
import { spineFor } from '../core/trip-spine';
import type { Trip } from '../core/types';

let el: HTMLElement | null = null;

export function updateSpine(trip: Trip | null): void {
  if (typeof document === 'undefined' || !document.body) return;
  if (!trip) {
    el?.remove();
    el = null;
    return;
  }
  const spine = spineFor(trip, new Date().toISOString(), -new Date().getTimezoneOffset());
  if (!el || !el.isConnected) {
    el = document.createElement('div');
    el.className = 'trip-spine';
    el.setAttribute('role', 'img');
    const fill = document.createElement('div');
    fill.className = 'trip-spine__fill';
    el.appendChild(fill);
    document.body.appendChild(el);
  }
  el.setAttribute('aria-label', trip.title + ': ' + spine.label);
  el.title = spine.label;
  const fill = el.firstElementChild as HTMLElement | null;
  if (fill && fill.style) {
    fill.style.transform = 'scaleX(' + spine.fraction + ')';
  }
}

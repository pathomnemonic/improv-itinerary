// "Check my trip": the whole-trip health pass as one card. A single button
// runs it; the answer is either "Nothing stands out" or a short list of what
// to look at, each with a link to its day. Nothing changes the plan.

import { tripHealth, type TripFinding } from '../core/trip-health';
import type { Day, Item } from '../core/types';

const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

export function tripHealthHtml(findings: readonly TripFinding[], tripId: string): string {
  if (!findings.length) {
    return '<p class="trip-health__ok" role="status">Nothing stands out. Stays, connections and days all line up.</p>';
  }
  return (
    '<ul class="plain trip-health__list" role="status">' +
    findings
      .map(
        (f) =>
          '<li class="trip-health__item trip-health__item--' + f.severity + '"><span>' + esc(f.text) +
          '</span> <button type="button" class="btn-tertiary" data-health-day="' + esc(f.dayId) + '">Open day</button></li>',
      )
      .join('') +
    '</ul>'
  );
}

export function mountTripHealth(
  host: HTMLElement,
  tripId: string,
  load: () => Promise<{ days: Day[]; items: Item[] }>,
  todayISO: string,
  openDay: (dayId: string) => void,
): void {
  host.innerHTML =
    '<section class="card hub-card trip-health"><h2>Check my trip</h2>' +
    '<p class="muted">Looks across every day for nights with no stay, connections that are too short, and arrivals with no way into town.</p>' +
    '<p><button type="button" class="btn-secondary" data-trip-health-run>Check my trip</button></p>' +
    '<div class="trip-health__out"></div></section>';
  const out = host.querySelector<HTMLElement>('.trip-health__out')!;
  host.querySelector<HTMLButtonElement>('[data-trip-health-run]')!.addEventListener('click', () => {
    void load()
      .then(({ days, items }) => {
        out.innerHTML = tripHealthHtml(tripHealth(days, items, { todayISO }), tripId);
        out.querySelectorAll<HTMLElement>('[data-health-day]').forEach((b) =>
          b.addEventListener('click', () => openDay(b.dataset.healthDay ?? '')),
        );
      })
      .catch(() => {
        out.innerHTML = '<p class="muted" role="status">Could not read the trip just now.</p>';
      });
  });
}

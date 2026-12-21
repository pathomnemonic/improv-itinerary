// The passport book: a cover with the totals, then a page per country with a round seal per place.
// Built with createElement and textContent only.

import type { PassportCollection } from '../core/passport-collection';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function plural(n: number, one: string, many: string): string {
  return n + ' ' + (n === 1 ? one : many);
}

export function passportCollectionView(c: PassportCollection): HTMLElement {
  const root = el('div', 'pcoll');
  const cover = el('section', 'pcoll__cover');
  cover.appendChild(el('h2', 'pcoll__title', 'Passport'));
  if (c.totals.places === 0) {
    cover.appendChild(el('p', 'pcoll__lead', 'Your first stamp lands the night you arrive somewhere. Nothing here yet, and that is fine.'));
    root.appendChild(cover);
    return root;
  }
  cover.appendChild(
    el(
      'p',
      'pcoll__lead',
      [
        c.totals.countries > 0 ? plural(c.totals.countries, 'country', 'countries') : '',
        plural(c.totals.places, 'place', 'places'),
        plural(c.totals.nights, 'night', 'nights'),
        plural(c.totals.trips, 'trip', 'trips'),
      ]
        .filter(Boolean)
        .join(', ') + '.',
    ),
  );
  root.appendChild(cover);
  for (const country of c.countries) {
    const page = el('section', 'pcoll__page');
    page.appendChild(el('h3', 'pcoll__country', country.country));
    const grid = el('ul', 'pcoll__seals');
    for (const p of country.places) {
      const li = el('li', 'pcoll__seal');
      li.style.setProperty('--seal-hue', String(p.hue));
      li.appendChild(el('span', 'pcoll__seal-city', p.city));
      li.appendChild(el('span', 'pcoll__seal-meta', p.firstDate + (p.trips > 1 ? ' · ' + p.trips + ' visits' : '')));
      li.appendChild(el('span', 'pcoll__seal-nights', plural(p.nights, 'night', 'nights')));
      grid.appendChild(li);
    }
    page.appendChild(grid);
    root.appendChild(page);
  }
  return root;
}

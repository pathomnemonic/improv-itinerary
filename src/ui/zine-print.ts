// Zine print: renders the printable zine as DOM elements.
// Uses createElement and textContent exclusively (no innerHTML, no network).
// Day pages are the keepsake book pages (renderBookPage), set small for the zine.

import { renderBookPage } from './trip-book-pages';
import type { TripBook, BookPage } from '../core/trip-book';
import { impose, zinePages, type ImposedSide, type ZinePage } from '../core/zine-layout';

/** Render one day page (possibly condensed: two days). */
function renderDaySlot(book: TripBook, zinePage: ZinePage): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.className = 'zine-day';
  for (const idx of zinePage.dayIndices) {
    const bp = book.pages[idx];
    if (!bp) continue;
    const el = renderBookPage(bp);
    el.classList.add('book-page--zine');
    if (bp.stops.length > 14) el.classList.add('zine-page--tight');
    else if (bp.stops.length > 8) el.classList.add('zine-page--dense');
    wrapper.appendChild(el);
  }
  return wrapper;
}

/** Render the cover page. */
function renderCover(book: TripBook): HTMLElement {
  const div = document.createElement('div');
  div.className = 'zine-cover';

  const h = document.createElement('h2');
  h.className = 'zine-cover__title';
  h.textContent = book.title;
  div.appendChild(h);

  const range = document.createElement('p');
  range.className = 'zine-cover__range';
  range.textContent = book.startDate === book.endDate
    ? book.startDate
    : book.startDate + ' to ' + book.endDate;
  div.appendChild(range);

  if (book.cities.length) {
    const cities = document.createElement('p');
    cities.className = 'zine-cover__cities';
    cities.textContent = book.cities.join(', ');
    div.appendChild(cities);
  }

  const stats = document.createElement('p');
  stats.className = 'zine-cover__stats';
  stats.textContent =
    book.dayCount + (book.dayCount === 1 ? ' day' : ' days') + ', ' +
    book.stopCount + (book.stopCount === 1 ? ' stop' : ' stops');
  div.appendChild(stats);

  return div;
}

/** Render the postcards page. */
function renderPostcardsPage(book: TripBook): HTMLElement {
  const div = document.createElement('div');
  div.className = 'zine-postcards';

  const h = document.createElement('h3');
  h.textContent = 'Postcards';
  div.appendChild(h);

  const ul = document.createElement('ul');
  for (const pc of book.postcards) {
    const li = document.createElement('li');
    const b = document.createElement('strong');
    b.textContent = pc.city;
    li.appendChild(b);
    li.appendChild(document.createTextNode(' '));
    const sp = document.createElement('span');
    sp.textContent = pc.line;
    li.appendChild(sp);
    ul.appendChild(li);
  }
  div.appendChild(ul);
  return div;
}

/** Render the awards page. */
function renderAwardsPage(book: TripBook): HTMLElement {
  const div = document.createElement('div');
  div.className = 'zine-awards';

  const h = document.createElement('h3');
  h.textContent = 'Awards';
  div.appendChild(h);

  const ul = document.createElement('ul');
  for (const aw of book.awards) {
    const li = document.createElement('li');
    const b = document.createElement('strong');
    b.textContent = aw.title;
    li.appendChild(b);
    li.appendChild(document.createTextNode(' '));
    const sp = document.createElement('span');
    sp.textContent = aw.detail;
    li.appendChild(sp);
    ul.appendChild(li);
  }
  div.appendChild(ul);
  return div;
}

/** Render the back cover. */
function renderBackCover(book: TripBook): HTMLElement {
  const div = document.createElement('div');
  div.className = 'zine-back';

  const p = document.createElement('p');
  p.className = 'zine-back__label';
  p.textContent = book.title;
  div.appendChild(p);

  return div;
}

/** Render content for one ZinePage. */
function renderZinePageContent(book: TripBook, zp: ZinePage): HTMLElement {
  switch (zp.kind) {
    case 'cover': return renderCover(book);
    case 'day': return renderDaySlot(book, zp);
    case 'postcards': return renderPostcardsPage(book);
    case 'awards': return renderAwardsPage(book);
    case 'back': return renderBackCover(book);
  }
}

/**
 * Build the printable zine as a single HTMLElement containing all sheets.
 * Each sheet is a `.zine-sheet` with a `.zine-side` for front and back,
 * each containing `.zine-slot` elements in imposition order.
 */
export function renderZine(
  book: TripBook,
  opts: { paper: 'letter' | 'a4' },
): HTMLElement {
  const perSheet = 8;
  const logicalPages = zinePages(book, perSheet);
  const imposed = impose(logicalPages.length, perSheet);

  const container = document.createElement('div');
  container.className = 'zine';
  container.dataset.paper = opts.paper;

  // Group imposed sides by sheet
  const sheetMap = new Map<number, ImposedSide[]>();
  for (const side of imposed) {
    if (!sheetMap.has(side.sheet)) sheetMap.set(side.sheet, []);
    sheetMap.get(side.sheet)!.push(side);
  }

  for (const [sheetNum, sides] of sheetMap) {
    const sheetEl = document.createElement('div');
    sheetEl.className = 'zine-sheet';
    sheetEl.dataset.sheet = String(sheetNum);
    sheetEl.dataset.paper = opts.paper;

    for (const side of sides) {
      const sideEl = document.createElement('div');
      sideEl.className = 'zine-side';
      sideEl.dataset.side = side.side;

      // Fold line mark
      const fold = document.createElement('div');
      fold.className = 'zine-fold';
      sideEl.appendChild(fold);

      for (const slot of side.slots) {
        const slotEl = document.createElement('div');
        slotEl.className = 'zine-slot';

        if (slot !== null && slot < logicalPages.length) {
          const content = renderZinePageContent(book, logicalPages[slot]);
          slotEl.appendChild(content);
        } else {
          slotEl.classList.add('zine-slot--blank');
        }

        sideEl.appendChild(slotEl);
      }

      sheetEl.appendChild(sideEl);
    }

    container.appendChild(sheetEl);
  }

  return container;
}

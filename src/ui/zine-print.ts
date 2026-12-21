// Zine print: renders the printable zine as DOM elements.
// Uses createElement and textContent exclusively (no innerHTML, no network).
// At this head B8 (renderBookPage) is not present; the simple text page
// fallback is used, built from BookPage's own fields.

import type { TripBook, BookPage } from '../core/trip-book';
import { impose, zinePages, type ImposedSide, type ZinePage } from '../core/zine-layout';

/**
 * B8 (renderBookPage) is not present in the tree at this head, so day pages
 * use the simple text page fallback below, built from BookPage's own fields.
 * When B8 lands, renderDaySlot is the one place that switches to it.
 */
const renderBookPage: ((page: BookPage) => HTMLElement) | null = null;

/** Build a simple text page from a BookPage's own fields (the B8 fallback). */
function renderSimplePage(page: BookPage): HTMLElement {
  const div = document.createElement('div');
  div.className = 'zine-page' + (page.stops.length > 14 ? ' zine-page--tight' : page.stops.length > 8 ? ' zine-page--dense' : '');

  const h = document.createElement('h3');
  h.className = 'zine-page__date';
  h.textContent = page.date;
  div.appendChild(h);

  if (page.title) {
    const t = document.createElement('p');
    t.className = 'zine-page__title';
    t.textContent = page.title;
    div.appendChild(t);
  }

  if (page.city) {
    const c = document.createElement('p');
    c.className = 'zine-page__city';
    c.textContent = page.city;
    div.appendChild(c);
  }

  if (page.stops.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'zine-page__empty';
    empty.textContent = 'A day left open.';
    div.appendChild(empty);
  } else {
    const ul = document.createElement('ul');
    ul.className = 'zine-page__stops';
    for (const stop of page.stops) {
      const li = document.createElement('li');
      li.className = 'zine-page__stop' + (stop.time ? '' : ' zine-page__stop--untimed');
      if (stop.time) {
        const timeSpan = document.createElement('span');
        timeSpan.className = 'zine-page__time';
        timeSpan.textContent = stop.time;
        li.appendChild(timeSpan);
      }
      const what = document.createElement('span');
      what.className = 'zine-page__what';
      const titleSpan = document.createElement('strong');
      titleSpan.textContent = stop.title;
      what.appendChild(titleSpan);
      if (stop.fate === 'skipped') {
        const skipped = document.createElement('span');
        skipped.className = 'zine-page__skipped';
        skipped.textContent = ' (skipped)';
        what.appendChild(skipped);
      }
      if (stop.note) {
        const note = document.createElement('span');
        note.className = 'zine-page__note';
        note.textContent = ' ' + stop.note;
        what.appendChild(note);
      }
      li.appendChild(what);
      ul.appendChild(li);
    }
    div.appendChild(ul);
  }

  return div;
}

/** Render one day page (possibly condensed: two days). */
function renderDaySlot(book: TripBook, zinePage: ZinePage): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.className = 'zine-day';
  for (const idx of zinePage.dayIndices) {
    const bp = book.pages[idx];
    if (!bp) continue;
    const el = renderBookPage ? renderBookPage(bp) : renderSimplePage(bp);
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

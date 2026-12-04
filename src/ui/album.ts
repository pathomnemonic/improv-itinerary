// The end of trip album view: the book core/album.ts builds, rendered
// page by page. The traveler's photos are the foreground and come
// first on every page; an openly licensed background appears only
// where the builder put one (a thin day with a license ledger entry),
// credited with its license and source. Gaps the builder reported are
// shown as quiet notes, never hidden: a page without a licensed
// background says so.
// Framework free. All text is written with textContent, never
// innerHTML, because captions and titles are traveler content.

import type { Album, AlbumDayPage } from '../core/album';
import { dateLabel } from '../core/time';
import { heroAccentIndex } from './journey';

export const ALBUM_STRINGS = {
  heading: 'Trip album',
  backgroundCredit: (credit: string, license: string) =>
    'Background photo by ' + credit + ' · ' + license,
  backgroundSource: 'Source',
  photoAlt: (name: string) => 'Your photo: ' + name,
  empty: 'The album has no pages yet.',
  // The cover only state: a cover exists, so the no pages line would
  // be false on its face; this line names what is actually missing.
  noDays: 'No days in this album yet.',
};

const S = ALBUM_STRINGS;

export interface AlbumOptions {
  album: Album;
  /** Object URLs for traveler photos, by photo id. Owned and revoked
   *  by the caller; a photo with no URL renders as a named placeholder
   *  rather than a broken image. */
  photoUrls?: Record<string, string>;
  /** Display names for traveler photos, by photo id. */
  photoNames?: Record<string, string>;
  /** Credit lines ("Author · CC BY 2.0") for photos found online, by photo id.
   *  A Creative Commons photo is never shown without its credit. */
  photoCredits?: Record<string, string>;
}

export interface AlbumHandle {
  update: (next: AlbumOptions) => void;
  destroy: () => void;
}

export function mount(container: HTMLElement, options: AlbumOptions): AlbumHandle {
  let state = options;
  let destroyed = false;
  const root = document.createElement('section');
  root.className = 'album';
  root.setAttribute('aria-label', S.heading);
  container.appendChild(root);

  function el<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className: string,
    text?: string,
  ): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function backgroundFigure(
    background: NonNullable<AlbumDayPage['background']>,
    cover = false,
  ): HTMLElement {
    const figure = el(
      'figure',
      'album__background album__background--accent-' + heroAccentIndex(background.place),
    );
    const img = document.createElement('img');
    img.src = background.imageRef;
    img.alt = background.place;
    const credit = el('figcaption', 'album__credit');
    credit.textContent = S.backgroundCredit(background.credit, background.license) + ' · ';
    const source = document.createElement('a');
    source.setAttribute('href', background.sourceUrl);
    source.textContent = S.backgroundSource;
    credit.appendChild(source);
    // A background that cannot load (offline, uncached) never shows
    // the broken image icon, the raw alt text, or a credit for a
    // photo that is not there. On a day page the figure becomes the
    // place accent band instead, stamp kept, so the page still
    // leads with the place's colors; on the cover the figure goes
    // away entirely and the cover falls back to its own gradient.
    img.onerror = () => {
      if (cover) {
        figure
          .closest('.album__page--cover')
          ?.classList.remove('album__page--cover-photo');
        figure.remove();
        return;
      }
      img.remove();
      credit.remove();
      figure.classList.add('album__background--fallback');
    };
    figure.appendChild(img);
    figure.appendChild(el('span', 'album__stamp', background.place));
    figure.appendChild(credit);
    return figure;
  }

  function renderDay(page: AlbumDayPage): HTMLElement {
    const section = el('section', 'album__page album__page--day');
    const heading = el(
      'h3',
      'album__day-title',
      dateLabel(page.date) + (page.title ? ' · ' + page.title : ''),
    );
    section.appendChild(heading);
    if (page.place && page.place !== page.title) {
      section.appendChild(el('p', 'album__place muted', page.place));
    }
    // Foreground first: the traveler's own photos for the day.
    if (page.photoIds.length > 0) {
      const strip = el('div', 'album__photos');
      page.photoIds.forEach((photoId, index) => {
        const given = state.photoNames?.[photoId];
        const name = given ?? 'Photo';
        const url = state.photoUrls?.[photoId];
        if (url) {
          const img = document.createElement('img');
          img.className = 'album__photo';
          img.src = url;
          img.alt = S.photoAlt(name);
          // A traveler photo whose object URL fails to load (revoked,
          // corrupt, or otherwise unreadable) is replaced by the same
          // named placeholder the no-URL path renders, so the album
          // never shows a broken image icon for foreground content.
          img.onerror = () => {
            const placeholder = el(
              'p',
              'album__photo-missing muted',
              given ?? 'Photo ' + (index + 1),
            );
            img.replaceWith(placeholder);
          };
          const credit = state.photoCredits?.[photoId];
          if (credit) {
            const fig = document.createElement('figure');
            fig.className = 'album__figure';
            fig.append(img, el('figcaption', 'album__credit muted', credit));
            strip.appendChild(fig);
          } else {
            strip.appendChild(img);
          }
        } else {
          // A photo with no URL and no name would otherwise be one of
          // several identical "Photo" placeholders: number the unnamed
          // ones by their place in the day's strip so the traveler can
          // tell them apart.
          strip.appendChild(
            el('p', 'album__photo-missing muted', given ?? 'Photo ' + (index + 1)),
          );
        }
      });
      section.appendChild(strip);
    }
    if (page.background) section.appendChild(backgroundFigure(page.background));
    if (page.captions.length > 0) {
      const list = el('ul', 'album__captions plain');
      for (const caption of page.captions) {
        list.appendChild(el('li', 'album__caption', caption));
      }
      section.appendChild(list);
    }
    for (const gap of page.gaps) {
      section.appendChild(el('p', 'album__gap muted', gap));
    }
    return section;
  }

  function render(): void {
    if (destroyed) return;
    const { album } = state;
    root.replaceChildren();
    root.dataset.tripId = album.tripId;

    if (album.pages.length === 0) {
      root.appendChild(el('p', 'muted', S.empty));
      return;
    }
    for (const page of album.pages) {
      if (page.kind === 'cover') {
        // The cover is composed like the journey hero: the licensed
        // photo full bleed under a scrim, the trip's name over it.
        // Without a background it falls back to a place accent
        // gradient in the stylesheet.
        const cover = el(
          'section',
          'album__page album__page--cover' + (page.background ? ' album__page--cover-photo' : ''),
        );
        if (page.background) cover.appendChild(backgroundFigure(page.background, true));
        const coverBody = el('div', 'album__cover-body');
        coverBody.appendChild(el('h2', 'album__cover-title', page.title));
        coverBody.appendChild(
          el(
            'p',
            'album__cover-dates',
            dateLabel(page.startDate) + ' to ' + dateLabel(page.endDate),
          ),
        );
        if (page.destinations.length > 0) {
          coverBody.appendChild(
            el('p', 'album__cover-places', page.destinations.join(' · ')),
          );
        }
        cover.appendChild(coverBody);
        root.appendChild(cover);
      } else {
        root.appendChild(renderDay(page));
      }
    }
    // A trip with no days builds a cover and nothing else: the album
    // has no days yet, and it says so instead of presenting the bare
    // cover as a finished book. (The pages.length check above can
    // never fire on a built album, because the cover is always a page.)
    if (!album.pages.some((p) => p.kind === 'day')) {
      root.appendChild(el('p', 'album__empty muted', S.noDays));
    }
    // Album level gaps that belong to no single page (the cover's
    // missing background, for one) are already on their pages; anything
    // left over still shows, at the end, rather than vanishing.
    const pageGaps = new Set(
      album.pages.flatMap((p) => (p.kind === 'day' ? p.gaps : [])),
    );
    const leftover = album.gaps.filter((g) => !pageGaps.has(g));
    for (const gap of leftover) {
      root.appendChild(el('p', 'album__gap muted', gap));
    }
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
      root.remove();
    },
  };
}

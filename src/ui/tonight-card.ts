// Tonight near you card: things actually happening nearby tonight that
// the traveler did not plan, listed by live external sources.
//
// The card is conditional, and this module keeps it that way:
// * It renders only when a live source is registered in the tonight
//   registry (services/tonight.ts). With the registry empty, as the app
//   ships, mount appends nothing; the handle stays able to come alive
//   if a provider is registered later and an update arrives.
// * It renders only with survivors: candidates the filter in
//   core/tonight.ts did not exclude as already on the itinerary or the
//   bench. When every candidate is excluded, or a source covers nothing
//   here tonight, the card does not appear.
// * Every candidate is labelled with the source that listed it. These
//   are never presented as the app's own picks, and never as bench
//   items in a different coat.
//
// Framework free. All text is written with textContent, never innerHTML.

import type { Day, Item } from '../core/types';
import { filterTonight, type TonightSourcedCandidate } from '../core/tonight';
import { minutesToLabel } from '../core/time';
import { isWebUrl, tonightRegistry, type TonightRegistry } from '../services/tonight';

export const TONIGHT_CARD_STRINGS = {
  heading: 'Tonight near you',
  fromSource: (sourceName: string) => 'From ' + sourceName,
  viewListing: 'View listing',
};

const S = TONIGHT_CARD_STRINGS;

export interface TonightCardOptions {
  /** Where the traveler is tonight: the place query for the sources. */
  place: string;
  /** Local date of the evening, yyyy-mm-dd. */
  dateISO: string;
  days: readonly Day[];
  items: readonly Item[];
  bench?: readonly Item[];
  /**
   * The registry to draw live sources from. Defaults to the shared
   * registry the shell registers into; tests and previews pass their
   * own. An empty registry means the card never appears.
   */
  registry?: TonightRegistry;
}

export interface TonightCardHandle {
  update: (next: TonightCardOptions) => void;
  destroy: () => void;
}

function startLabel(candidate: TonightSourcedCandidate): string | null {
  const m = /[T ](\d{2}):(\d{2})/.exec(candidate.startsAtISO);
  if (!m) return null;
  return minutesToLabel(Number(m[1]) * 60 + Number(m[2]));
}

export function mount(container: HTMLElement, options: TonightCardOptions): TonightCardHandle {
  const registry = options.registry ?? tonightRegistry;

  let state = options;
  let destroyed = false;
  let generation = 0;
  let root: HTMLElement | null = null;
  // Whether a live source existed at mount. With none, as the app
  // ships, nothing is appended; but the handle is not dead: update
  // rechecks, and a provider registered since mount promotes the
  // handle to a live one that renders from then on.
  let live = registry.hasProviders();

  function clearRoot(): void {
    if (root) {
      root.remove();
      root = null;
    }
  }

  function render(survivors: readonly TonightSourcedCandidate[]): void {
    clearRoot();
    if (survivors.length === 0) return;

    const section = document.createElement('section');
    section.className = 'tonight-card';
    section.setAttribute('aria-label', S.heading);

    const heading = document.createElement('h3');
    heading.textContent = S.heading;
    section.appendChild(heading);

    const list = document.createElement('ul');
    list.className = 'tonight-card__list';
    for (const candidate of survivors) {
      const li = document.createElement('li');
      li.className = 'tonight-card__candidate';

      const title = document.createElement('p');
      title.className = 'tonight-card__title';
      title.textContent = candidate.title;
      li.appendChild(title);

      const meta: string[] = [];
      const start = startLabel(candidate);
      if (start) meta.push(start);
      if (candidate.kind && candidate.kind.trim()) meta.push(candidate.kind.trim());
      if (candidate.place && candidate.place.trim()) meta.push(candidate.place.trim());
      if (meta.length > 0) {
        const metaEl = document.createElement('p');
        metaEl.className = 'tonight-card__meta';
        metaEl.textContent = meta.join(' · ');
        li.appendChild(metaEl);
      }

      // Attribution is part of the candidate, not decoration: the
      // source that listed it, named on the card, with the listing
      // itself one tap away.
      const source = document.createElement('p');
      source.className = 'tonight-card__source';
      source.textContent = S.fromSource(candidate.sourceName);
      li.appendChild(source);

      // The registry validates sourceUrl at the seam; the sink re
      // checks anyway, so no URL reaches an anchor href unfiltered
      // however the candidate arrived. A candidate whose URL fails
      // keeps its attribution line but gets no link.
      if (isWebUrl(candidate.sourceUrl)) {
        const link = document.createElement('a');
        link.className = 'tonight-card__link';
        link.setAttribute('href', candidate.sourceUrl);
        link.textContent = S.viewListing;
        li.appendChild(link);
      }

      list.appendChild(li);
    }
    section.appendChild(list);

    root = section;
    container.appendChild(section);
  }

  function refresh(): void {
    const gen = ++generation;
    const current = state;
    const activeRegistry = current.registry ?? registry;
    if (!activeRegistry.hasProviders()) {
      clearRoot();
      return;
    }
    // A refresh supersedes whatever is on screen: the previous
    // listings stop presenting as current while the new collection
    // is in flight, however long it takes to settle. The card has
    // no loading treatment of its own; absence is its empty state.
    clearRoot();
    void activeRegistry
      .collectTonight(current.place, current.dateISO)
      .then((collected) => {
        if (destroyed || gen !== generation) return;
        render(
          filterTonight(collected, {
            days: current.days,
            items: current.items,
            bench: current.bench,
          }),
        );
      })
      .catch(() => {
        // collectTonight already turns provider failures into silence;
        // this guard is only so a rejection can never surface as UI.
        if (destroyed || gen !== generation) return;
        clearRoot();
      });
  }

  if (live) refresh();
  return {
    update(next) {
      if (destroyed) return;
      state = next;
      if (!live) {
        // Promotion: a provider registered after a providerless
        // mount revives this handle. Until one exists, an update
        // renders nothing, exactly as the mount did.
        const activeRegistry = next.registry ?? registry;
        if (!activeRegistry.hasProviders()) return;
        live = true;
      }
      refresh();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      generation += 1;
      clearRoot();
    },
  };
}

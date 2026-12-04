// Place view: what tapping an address in an expansion opens
// (UI-SPEC.md, "Expansion: tap any block": "an address opens the
// place view (photo, the Google Maps entry data: rating, hours,
// reviews summary, and a Directions action)").
//
// Honest data rule: this app has no Google Places API and no place
// provider that carries ratings or review text, so the view shows
// none of those and never fabricates them. What it honestly
// carries is: a photo (the license ledger photo for the place or its
// city, or the traveler's own photo of the item), the builder
// catalog's gloss and popularity signal where the place matches the
// catalog (labeled as popularity, a 1 to 5 proxy from public review
// volume, never dressed up as a rating), the address itself, and a
// Directions action (the maps link lives here, as the action, not as
// the primary path out of the app).
//
// Hours are the one additive extra: where the matched catalog place
// carries OpenStreetMap opening_hours (src/data/place-hours.ts),
// today's hours and state render as one more row, with the ODbL
// attribution under it. Where the place carries none, the view is
// byte for byte what it was before hours existed: no row, no
// placeholder, no mention that anything is missing.
//
// Framework free; all text is written with textContent, never
// innerHTML, because names and addresses are user content.

import { foldForMatch, matchForTitle, type PlaceCandidate } from '../data/places';
import { sizedPhotoRef } from '../data/license-ledger';
import { PLACE_HOURS_ATTRIBUTION, placeHoursLabel } from '../core/place-hours';
import type { PlaceEnrichment } from '../core/place-enrichment';

export const PLACE_VIEW_STRINGS = {
  photoUnavailable: 'Photo unavailable',
  popularity: 'Popularity',
  popularityValue: (n: number) => n + ' of 5',
  popularityNote: 'Catalog popularity signal, not a rating.',
  hours: 'Hours',
  hoursAttribution: PLACE_HOURS_ATTRIBUTION,
  address: 'Address',
  directions: 'Directions',
  website: 'Website',
  wikipedia: 'Wikipedia',
  photoLicense: 'Photo license (Wikimedia Commons)',
  similar: 'Similar places',
};

const S = PLACE_VIEW_STRINGS;

export interface PlaceViewData {
  name: string;
  address: string;
  /** The item's own gloss where it carries one; else the catalog
   *  gloss where the place matches the catalog; else null and no
   *  gloss renders. */
  gloss: string | null;
  /** The catalog popularity signal (1 to 5) where the place matches
   *  the catalog, else null. Labeled as popularity, never a rating. */
  popularity: number | null;
  /** Today's hours line for the matched catalog place, where it
   *  carries OpenStreetMap hours and the view is about today; else
   *  null and no hours row renders at all. */
  hours: string | null;
  photoUrl: string | null;
  directionsUrl: string | null;
  /** Enrichment description (Wikidata CC0 or the OSM description
   *  tag), where a lazy enrichment lookup offered one and it adds
   *  anything beyond the gloss. Else null and nothing renders. */
  description: string | null;
  /** The place's own website, where enrichment states one. */
  website: string | null;
  /** The English Wikipedia article, where enrichment links one. */
  wikipediaUrl: string | null;
  /** The Commons file page for the photo, where the photo is an
   *  enrichment image: where its license lives. */
  imagePageUrl: string | null;
  /** Names of similar catalog places in the same city. Empty when
   *  none share a tag, and no row renders. */
  similarNames: string[];
}

// The shortest folded needle whose containment in a title is
// identifying enough, with the day's city as corroboration, to
// carry catalog facts. Below it, a contained word is as likely a
// coincidence as a name ("MALBA" inside a sentence about modern
// art), and the view shows no catalog facts rather than the wrong
// place's.
const STRONG_CONTAINMENT_MIN = 8;

export function buildPlaceViewData(input: {
  name: string;
  address: string;
  /** The item's own gloss. It wins over the catalog gloss: the
   *  item's own words about the place outrank the catalog's. */
  gloss?: string | null;
  /** The day's city, scoping the catalog match to that city. */
  city?: string | null;
  photoUrl?: string | null;
  directionsUrl?: string | null;
  /** Overrides the catalog match, for callers that already hold the
   *  candidate. Null forces no match. */
  candidate?: PlaceCandidate | null;
  /** The date the view is about (the day item's date). Hours render
   *  only when it is today; see core/place-hours for why. */
  dateIso?: string | null;
  /** The evaluation instant for the hours line. Defaults to the
   *  real clock; tests pass their own. */
  now?: Date;
  /** The lazily fetched enrichment record for the matched catalog
   *  place, where one has been fetched. Every field is additive:
   *  absent enrichment leaves the view byte for byte as before. */
  enrichment?: PlaceEnrichment | null;
  /** Similar catalog places for the similar row, where the caller
   *  computed them (core/discover.ts similarPlaces). */
  similar?: PlaceCandidate[] | null;
}): PlaceViewData {
  const matched = matchForTitle(input.name, input.city ?? null);
  const candidate =
    input.candidate !== undefined
      ? input.candidate
      : (matched?.candidate ?? null);
  // Popularity is a catalog signal about the catalog place: it is
  // carried only when the item has no gloss of its own (so the
  // catalog entry is what describes this place) or when the match
  // is exact (the title is the catalog name itself).
  const exactMatch =
    candidate !== null &&
    (foldForMatch(input.name) === foldForMatch(candidate.name) ||
      (candidate.shortName !== undefined &&
        foldForMatch(input.name) === foldForMatch(candidate.shortName)));
  // A containment match earns the same trust only when it is
  // strong: the matched needle is long enough to be a name rather
  // than a stray word, and the match was scoped to the day's own
  // city, so the catalog place is a place this trip is actually
  // near. A short needle, or a match with no city to corroborate
  // it, carries the catalog gloss (a description costs little)
  // but never the popularity or hours facts.
  const strongMatch =
    matched !== null &&
    matched.candidate === candidate &&
    !matched.exact &&
    matched.needleLength >= STRONG_CONTAINMENT_MIN &&
    !!input.city &&
    candidate !== null &&
    candidate.city === input.city;
  const popularity =
    candidate && (exactMatch || (!input.gloss && strongMatch))
      ? candidate.popularity
      : null;
  // Hours follow the same gate as popularity: they are facts about
  // the catalog place, shown only when the catalog entry is what
  // describes this place (no gloss of its own, or an exact match).
  // Enrichment hours ride the same gate, on a candidate copy that
  // carries them, and only where the catalog itself has none.
  const enrichment = input.enrichment ?? null;
  const hoursCandidate =
    candidate && enrichment?.openingHours && !candidate.openingHours
      ? { ...candidate, openingHours: enrichment.openingHours }
      : candidate;
  const hours =
    hoursCandidate && (exactMatch || (!input.gloss && strongMatch)) && input.dateIso
      ? placeHoursLabel(hoursCandidate, input.dateIso, input.now ?? new Date())
      : null;
  // Enrichment facts are about the catalog place, so they follow
  // the same trust gate as popularity and hours: shown only when
  // the catalog entry is what describes this place.
  const trusted = !!candidate && (exactMatch || (!input.gloss && strongMatch));
  const gloss = input.gloss ?? candidate?.gloss ?? null;
  const description =
    trusted && enrichment?.description && enrichment.description !== gloss
      ? enrichment.description
      : null;
  return {
    name: input.name,
    address: input.address,
    gloss,
    popularity,
    hours,
    photoUrl: input.photoUrl ?? (trusted ? (enrichment?.imageUrl ?? null) : null),
    directionsUrl: input.directionsUrl ?? null,
    description,
    website: trusted ? (enrichment?.website ?? null) : null,
    wikipediaUrl: trusted ? (enrichment?.wikipediaUrl ?? null) : null,
    imagePageUrl:
      trusted && enrichment?.imageUrl && !input.photoUrl
        ? (enrichment.imagePageUrl ?? null)
        : null,
    similarNames: (input.similar ?? []).map((c) => c.name),
  };
}

export interface PlaceViewOptions {
  data: PlaceViewData;
}

export interface PlaceViewHandle {
  update: (next: PlaceViewOptions) => void;
  destroy: () => void;
}

export function mount(container: HTMLElement, options: PlaceViewOptions): PlaceViewHandle {
  let state = options;
  let destroyed = false;
  const root = document.createElement('section');
  root.className = 'place-view';
  const body = document.createElement('div');
  root.appendChild(body);
  container.appendChild(root);

  function render(): void {
    if (destroyed) return;
    const data = state.data;
    body.replaceChildren();
    root.setAttribute('aria-label', data.name);

    if (data.photoUrl) {
      const img = document.createElement('img');
      img.className = 'place-view__photo';
      img.alt = data.name;
      // The photo panel is never a bare blank (UI phase 2, the
      // detail card capture defect): the error handler attaches
      // BEFORE the source is assigned, so a fast failure cannot
      // slip past it, the already settled case is checked after
      // the assignment, and a failure swaps the img for a labeled
      // placeholder at the same place in the view.
      let photoHandled = false;
      let photoAttached = false;
      const onPhotoError = (): void => {
        if (photoHandled) return;
        photoHandled = true;
        img.removeEventListener('error', onPhotoError);
        if (!photoAttached) return;
        const placeholder = document.createElement('p');
        placeholder.className = 'place-view__photo-placeholder';
        placeholder.textContent = S.photoUnavailable;
        img.replaceWith(placeholder);
      };
      img.addEventListener('error', onPhotoError);
      img.src = sizedPhotoRef(data.photoUrl, 1280);
      if (img.complete === true && img.naturalWidth === 0) onPhotoError();
      if (photoHandled) {
        const placeholder = document.createElement('p');
        placeholder.className = 'place-view__photo-placeholder';
        placeholder.textContent = S.photoUnavailable;
        body.appendChild(placeholder);
      } else {
        photoAttached = true;
        body.appendChild(img);
      }
    }

    const title = document.createElement('h3');
    title.className = 'place-view__title';
    title.textContent = data.name;
    body.appendChild(title);

    if (data.gloss) {
      const p = document.createElement('p');
      p.className = 'place-view__gloss';
      p.textContent = data.gloss;
      body.appendChild(p);
    }

    if (data.description) {
      const p = document.createElement('p');
      p.className = 'place-view__description';
      p.textContent = data.description;
      body.appendChild(p);
    }

    if (data.imagePageUrl) {
      const a = document.createElement('a');
      a.className = 'place-view__photo-license';
      a.href = data.imagePageUrl;
      a.textContent = S.photoLicense;
      body.appendChild(a);
    }

    const rows: Array<[string, string]> = [];
    if (data.popularity !== null) rows.push([S.popularity, S.popularityValue(data.popularity)]);
    if (data.hours !== null) rows.push([S.hours, data.hours]);
    if (data.address) rows.push([S.address, data.address]);
    if (rows.length > 0) {
      const dl = document.createElement('dl');
      dl.className = 'place-view__rows';
      for (const [label, value] of rows) {
        const dt = document.createElement('dt');
        dt.textContent = label;
        const dd = document.createElement('dd');
        dd.textContent = value;
        dl.append(dt, dd);
      }
      body.appendChild(dl);
      if (data.popularity !== null) {
        const note = document.createElement('p');
        note.className = 'place-view__popularity-note';
        note.textContent = S.popularityNote;
        body.appendChild(note);
      }
      if (data.hours !== null) {
        const note = document.createElement('p');
        note.className = 'place-view__hours-note';
        note.textContent = S.hoursAttribution;
        body.appendChild(note);
      }
    }

    if (data.website || data.wikipediaUrl) {
      const links = document.createElement('p');
      links.className = 'place-view__links';
      if (data.website) {
        const a = document.createElement('a');
        a.href = data.website;
        a.textContent = S.website;
        links.appendChild(a);
      }
      if (data.wikipediaUrl) {
        const a = document.createElement('a');
        a.href = data.wikipediaUrl;
        a.textContent = S.wikipedia;
        links.appendChild(a);
      }
      body.appendChild(links);
    }

    if (data.similarNames.length > 0) {
      const p = document.createElement('p');
      p.className = 'place-view__similar';
      const label = document.createElement('strong');
      label.textContent = S.similar + ': ';
      p.appendChild(label);
      p.appendChild(document.createTextNode(data.similarNames.join(' · ')));
      body.appendChild(p);
    }

    if (data.directionsUrl) {
      const a = document.createElement('a');
      a.className = 'place-view__directions btn-primary';
      a.href = data.directionsUrl;
      a.textContent = S.directions;
      body.appendChild(a);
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

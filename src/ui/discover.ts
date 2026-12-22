// Discover view: the catalog for each of the trip's destinations,
// grouped by kind, with on device recommendations for a chosen day.
//
// Framework free; all text is written with textContent, never
// innerHTML, because catalog glosses and trip titles are content.
// The module owns only presentation state (the chosen city, kind
// filter, and target day); every fact comes from core/discover.ts
// and every write goes back through the options callbacks, the
// highlights module pattern.

import type { Day, Item, Trip } from '../core/types';
import type { PlaceCandidate } from '../data/places';
import { cityForDay } from '../core/jit';
import { dateLabel } from '../core/time';
import {
  DISCOVER_KIND_LABELS,
  DISCOVER_KINDS,
  discoverCitiesForTrip,
  discoverForCity,
  pickedCandidatesInTrip,
  recommendForDay,
  type DiscoverKind,
} from '../core/discover';
// F2: collections
import { collectionsForCity, type CityCollection } from '../core/collections';

export const DISCOVER_STRINGS = {
  heading: 'Find new',
  empty: 'No catalog for this trip yet. Discover covers the catalog cities among your destinations.',
  forDay: (dayNumber: number) => 'Recommended for day ' + dayNumber,
  addToDay: 'Add to day',
  addToBench: 'Save idea',
  added: 'Added',
  minutes: (n: number) => n + ' min',
  popularity: (n: number) => 'Popularity ' + n + ' of 5',
  all: 'All',
  stayWhy: 'Why here',
  stayNear: 'Near',
  collections: 'Collections', // F2
};

const S = DISCOVER_STRINGS;

export interface DiscoverOptions {
  trip: Trip;
  days: readonly Day[];
  items: readonly Item[];
  /** Add the candidate to the day as a planned anchor item. */
  onAddToDay: (candidate: PlaceCandidate, dayId: string) => void;
  /** Add the candidate to the day's bench as an idea. */
  onAddToBench: (candidate: PlaceCandidate, dayId: string) => void;
}

export interface DiscoverHandle {
  update: (next: DiscoverOptions) => void;
  destroy: () => void;
}

// The traveler's place in Discover (city, kind filter, target day) is
// kept per trip on this device, so leaving and coming back lands where
// they were. Render validates every restored value against the trip.
export const DISCOVER_SELECTION_KEY = 'improv-itinerary.discover-selection';
interface DiscoverSelection {
  city: string | null;
  kind: DiscoverKind | null;
  dayId: string | null;
}
function readDiscoverSelection(tripId: string): DiscoverSelection {
  const none: DiscoverSelection = { city: null, kind: null, dayId: null };
  try {
    const raw = (globalThis as { localStorage?: Storage }).localStorage?.getItem(DISCOVER_SELECTION_KEY);
    if (!raw) return none;
    const all = JSON.parse(raw) as Record<string, Partial<DiscoverSelection>>;
    const one = all?.[tripId];
    if (!one || typeof one !== 'object') return none;
    return {
      city: typeof one.city === 'string' ? one.city : null,
      kind: DISCOVER_KINDS.find((k) => k === one.kind) ?? null,
      dayId: typeof one.dayId === 'string' ? one.dayId : null,
    };
  } catch {
    return none;
  }
}
function writeDiscoverSelection(tripId: string, selection: DiscoverSelection): void {
  try {
    const store = (globalThis as { localStorage?: Storage }).localStorage;
    if (!store) return;
    let all: Record<string, DiscoverSelection> = {};
    try {
      const parsed: unknown = JSON.parse(store.getItem(DISCOVER_SELECTION_KEY) ?? '{}');
      if (parsed && typeof parsed === 'object') all = parsed as Record<string, DiscoverSelection>;
    } catch {
      all = {};
    }
    all[tripId] = selection;
    const keys = Object.keys(all);
    for (const k of keys.slice(0, Math.max(0, keys.length - 30))) delete all[k];
    store.setItem(DISCOVER_SELECTION_KEY, JSON.stringify(all));
  } catch {
    // A device that refuses storage just opens unfiltered next time.
  }
}
export function removeDiscoverSelection(tripId: string): void {
  try {
    const store = (globalThis as { localStorage?: Storage }).localStorage;
    if (!store) return;
    let all: Record<string, DiscoverSelection> = {};
    try {
      const parsed: unknown = JSON.parse(store.getItem(DISCOVER_SELECTION_KEY) ?? '{}');
      if (parsed && typeof parsed === 'object') all = parsed as Record<string, DiscoverSelection>;
    } catch {
      return;
    }
    if (!(tripId in all)) return;
    delete all[tripId];
    store.setItem(DISCOVER_SELECTION_KEY, JSON.stringify(all));
  } catch {
    // A device that refuses storage keeps the stale entry, which the
    // 30 entry prune in writeDiscoverSelection ages out on its own.
  }
}

export function mount(container: HTMLElement, options: DiscoverOptions): DiscoverHandle {
  let state = options;
  let destroyed = false;
  const saved = readDiscoverSelection(options.trip.id);
  let city: string | null = saved.city;
  let kind: DiscoverKind | null = saved.kind;
  let dayId: string | null = saved.dayId;
  // F2: when a collection is selected, its name; null means show the main view
  let activeCollection: string | null = null;

  const root = document.createElement('section');
  root.className = 'discover';
  container.appendChild(root);

  const catalogCityCache = new Map<string, string | null>();
  function catalogCity(name: string | null | undefined): string | null {
    if (!name) return null;
    if (catalogCityCache.has(name)) return catalogCityCache.get(name) ?? null;
    const found = discoverCitiesForTrip([name]);
    const result = found.length > 0 ? found[0] : null;
    catalogCityCache.set(name, result);
    return result;
  }

  const dayCityCache = new Map<string, string | null>();
  function derivedCatalogCity(day: Day): string | null {
    if (dayCityCache.has(day.id)) return dayCityCache.get(day.id) ?? null;
    const result = catalogCity(cityForDay(day, state.items)?.city);
    dayCityCache.set(day.id, result);
    return result;
  }

  function resolvedCityForDay(day: Day, cities: readonly string[]): string | null {
    const own = derivedCatalogCity(day);
    if (own) return own;
    const index = state.days.findIndex((d) => d.id === day.id);
    for (let i = index - 1; i >= 0; i--) {
      const prior = derivedCatalogCity(state.days[i]);
      if (prior) return prior;
    }
    return cities[0] ?? null;
  }

  function dayLabel(day: Day): string {
    const index = state.days.findIndex((d) => d.id === day.id);
    const derived = cityForDay(day, state.items);
    return (
      'Day ' +
      (index + 1) +
      ' · ' +
      dateLabel(day.date) +
      (derived ? ' · ' + derived.city : '')
    );
  }

  function placeCard(
    candidate: PlaceCandidate,
    picked: Set<string>,
    reason: string | undefined,
    forDay: string | null,
  ): HTMLElement {
    const card = document.createElement('article');
    card.className = 'discover__card';

    const name = document.createElement('h3');
    name.className = 'discover__name';
    name.textContent = candidate.name;
    card.appendChild(name);

    const gloss = document.createElement('p');
    gloss.className = 'discover__gloss';
    gloss.textContent = candidate.gloss;
    card.appendChild(gloss);

    const meta = document.createElement('p');
    meta.className = 'discover__meta';
    meta.textContent =
      S.minutes(candidate.estimatedDurationMin) + ' · ' + S.popularity(candidate.popularity);
    card.appendChild(meta);

    if (reason) {
      const why = document.createElement('p');
      why.className = 'discover__reason';
      why.textContent = reason;
      card.appendChild(why);
    }

    const actions = document.createElement('div');
    actions.className = 'discover__actions';
    if (picked.has(candidate.id)) {
      const added = document.createElement('span');
      added.className = 'discover__added';
      added.textContent = S.added;
      actions.appendChild(added);
    } else {
      const toDay = document.createElement('button');
      toDay.type = 'button';
      toDay.className = 'discover__add-day btn-primary';
      toDay.textContent = S.addToDay;
      toDay.addEventListener('click', () => {
        if (forDay) state.onAddToDay(candidate, forDay);
      });
      const toBench = document.createElement('button');
      toBench.type = 'button';
      toBench.className = 'discover__add-bench';
      toBench.textContent = S.addToBench;
      toBench.addEventListener('click', () => {
        if (forDay) state.onAddToBench(candidate, forDay);
      });
      if (forDay === null) {
        toDay.disabled = true;
        toBench.disabled = true;
      }
      actions.append(toDay, toBench);
    }
    card.appendChild(actions);
    return card;
  }

  function render(): void {
    if (destroyed) return;
    const focused = document.activeElement as HTMLElement | null;
    const focusKey =
      focused && root.contains(focused) ? { cls: focused.className, label: focused.textContent ?? '', tag: focused.tagName } : null;
    renderInner();
    writeDiscoverSelection(state.trip.id, { city, kind, dayId });
    if (focusKey) {
      const again = Array.from(root.querySelectorAll<HTMLElement>(focusKey.tag.toLowerCase())).find(
        (el) => el.className === focusKey.cls && (el.textContent ?? '') === focusKey.label,
      );
      again?.focus?.();
    }
  }

  function renderInner(): void {
    dayCityCache.clear();
    root.replaceChildren();

    const cities = discoverCitiesForTrip(state.trip.destinations);
    if (cities.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'discover__empty';
      empty.textContent = S.empty;
      root.appendChild(empty);
      return;
    }
    if (city === null || !cities.includes(city)) city = cities[0];
    if (dayId === null || !state.days.some((d) => d.id === dayId)) {
      const inCity = state.days.find((d) => resolvedCityForDay(d, cities) === city);
      dayId = inCity?.id ?? null;
    }

    if (cities.length > 1) {
      const cityRow = document.createElement('div');
      cityRow.className = 'discover__cities';
      for (const c of cities) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'discover__chip' + (c === city ? ' discover__chip--active' : '');
        chip.textContent = c;
        chip.addEventListener('click', () => {
          city = c;
          dayId = null;
          kind = null;
          activeCollection = null; // F2: reset collection on city change
          render();
        });
        cityRow.appendChild(chip);
      }
      root.appendChild(cityRow);
    }

    // The target day picker
    const picker = document.createElement('label');
    picker.className = 'discover__day-picker';
    const select = document.createElement('select');
    select.className = 'discover__day-select';
    select.setAttribute('aria-label', 'Target day');
    select.setAttribute('autocomplete', 'off');
    if (dayId === null) {
      const none = document.createElement('option');
      none.value = '';
      none.textContent = state.days.length === 0 ? 'No days yet' : 'No day in ' + city + ' yet';
      none.selected = true;
      select.appendChild(none);
    }
    for (const day of state.days) {
      const option = document.createElement('option');
      option.value = day.id;
      option.textContent = dayLabel(day);
      if (day.id === dayId) option.selected = true;
      select.appendChild(option);
    }
    select.addEventListener('change', () => {
      if (!select.value) return;
      dayId = select.value;
      const chosen = state.days.find((d) => d.id === dayId);
      const resolved = chosen ? resolvedCityForDay(chosen, cities) : null;
      if (resolved) city = resolved;
      render();
    });
    picker.appendChild(select);
    root.appendChild(picker);
    if (dayId === null) {
      const note = document.createElement('p');
      note.className = 'discover__no-day muted';
      note.textContent =
        state.days.length === 0
          ? 'This trip has no days yet, so there is nowhere to add a place.'
          : 'None of your days are in ' + city + ' yet, so adds are off here. Pick another city to add places.';
      root.appendChild(note);
    }

    // F2: If a collection is active, render its places and a back button
    if (activeCollection && city) {
      const collections = collectionsForCity(city);
      const col = collections.find((c) => c.name === activeCollection);
      if (col) {
        const back = document.createElement('button');
        back.type = 'button';
        back.className = 'discover__chip discover__chip--back';
        back.textContent = 'Back to Discover';
        back.addEventListener('click', () => {
          activeCollection = null;
          render();
        });
        root.appendChild(back);

        const heading = document.createElement('h2');
        heading.textContent = col.name;
        root.appendChild(heading);

        const picked = new Set(pickedCandidatesInTrip(state.items, city).map((c) => c.id));
        for (const candidate of col.places) {
          root.appendChild(placeCard(candidate, picked, undefined, dayId));
        }
        return;
      }
      // Collection not found (city changed?), fall through to main view
      activeCollection = null;
    }

    const kindRow = document.createElement('div');
    kindRow.className = 'discover__kinds';
    const allChip = document.createElement('button');
    allChip.type = 'button';
    allChip.className = 'discover__chip' + (kind === null ? ' discover__chip--active' : '');
    allChip.textContent = S.all;
    allChip.addEventListener('click', () => {
      kind = null;
      render();
    });
    kindRow.appendChild(allChip);
    for (const k of DISCOVER_KINDS) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'discover__chip' + (kind === k ? ' discover__chip--active' : '');
      chip.textContent = DISCOVER_KIND_LABELS[k];
      chip.addEventListener('click', () => {
        kind = k;
        render();
      });
      kindRow.appendChild(chip);
    }
    root.appendChild(kindRow);

    // F2: Collections section for this city
    if (city) {
      const collections = collectionsForCity(city);
      if (collections.length > 0) {
        const colSection = document.createElement('section');
        colSection.className = 'discover__collections';
        const colHeading = document.createElement('h2');
        colHeading.textContent = S.collections;
        colSection.appendChild(colHeading);
        const colRow = document.createElement('div');
        colRow.className = 'discover__collections-row';
        for (const col of collections) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'discover__collection-entry';
          btn.textContent = col.name + ' (' + col.places.length + ')';
          btn.addEventListener('click', () => {
            activeCollection = col.name;
            render();
          });
          colRow.appendChild(btn);
        }
        colSection.appendChild(colRow);
        root.appendChild(colSection);
      }
    }

    const picked = new Set(pickedCandidatesInTrip(state.items, city).map((c) => c.id));
    const targetDay = state.days.find((d) => d.id === dayId) ?? null;
    let recommendedIds = new Set<string>();

    if (targetDay && resolvedCityForDay(targetDay, cities) === city) {
      const recommendations = recommendForDay({
        day: targetDay,
        dayItems: state.items.filter((i) => i.dayId === targetDay.id),
        tripItems: state.items,
        city,
      });
      recommendedIds = new Set(recommendations.map((r) => r.candidate.id));
      if (recommendations.length > 0) {
        const section = document.createElement('section');
        section.className = 'discover__recommendations';
        const heading = document.createElement('h2');
        heading.textContent = S.forDay(state.days.findIndex((d) => d.id === targetDay.id) + 1);
        section.appendChild(heading);
        for (const rec of recommendations) {
          section.appendChild(placeCard(rec.candidate, picked, rec.reason, dayId));
        }
        root.appendChild(section);
      }
    }

    for (const group of discoverForCity(city, kind)) {
      const section = document.createElement('section');
      section.className = 'discover__group discover__group--' + group.kind;
      const heading = document.createElement('h2');
      heading.textContent = DISCOVER_KIND_LABELS[group.kind];
      section.appendChild(heading);
      if (group.kind === 'stay' && group.stayArea) {
        const card = document.createElement('article');
        card.className = 'discover__card discover__stay';
        const name = document.createElement('h3');
        name.className = 'discover__name';
        name.textContent = group.stayArea.areaName;
        const why = document.createElement('p');
        why.className = 'discover__gloss';
        why.textContent = group.stayArea.why;
        const near = document.createElement('p');
        near.className = 'discover__meta';
        near.textContent = S.stayNear + ': ' + group.stayArea.near;
        card.append(name, why, near);
        section.appendChild(card);
      }
      const fresh = group.places.filter((c) => !picked.has(c.id) && !recommendedIds.has(c.id));
      const shown = fresh.length > 0 ? fresh : group.places.filter((c) => !recommendedIds.has(c.id));
      for (const candidate of shown) {
        section.appendChild(placeCard(candidate, picked, undefined, dayId));
      }
      if (shown.length === 0 && group.kind !== 'stay') {
        const above = document.createElement('p');
        above.className = 'discover__above muted';
        above.textContent = 'These are in the recommendations above.';
        section.appendChild(above);
      }
      root.appendChild(section);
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

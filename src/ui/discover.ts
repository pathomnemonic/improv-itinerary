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
import {
  DISCOVER_KIND_LABELS,
  DISCOVER_KINDS,
  discoverCitiesForTrip,
  discoverForCity,
  pickedCandidatesInTrip,
  recommendForDay,
  type DiscoverKind,
} from '../core/discover';

export const DISCOVER_STRINGS = {
  heading: 'Discover',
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

export function mount(container: HTMLElement, options: DiscoverOptions): DiscoverHandle {
  let state = options;
  let destroyed = false;
  let city: string | null = null;
  let kind: DiscoverKind | null = null;
  let dayId: string | null = null;

  const root = document.createElement('section');
  root.className = 'discover';
  container.appendChild(root);

  function dayLabel(day: Day): string {
    const index = state.days.findIndex((d) => d.id === day.id);
    const derived = cityForDay(day, state.items);
    return (
      'Day ' +
      (index + 1) +
      ' · ' +
      day.date +
      (derived ? ' · ' + derived.city : '')
    );
  }

  function placeCard(
    candidate: PlaceCandidate,
    picked: Set<string>,
    reason?: string,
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
        if (dayId) state.onAddToDay(candidate, dayId);
      });
      const toBench = document.createElement('button');
      toBench.type = 'button';
      toBench.className = 'discover__add-bench';
      toBench.textContent = S.addToBench;
      toBench.addEventListener('click', () => {
        if (dayId) state.onAddToBench(candidate, dayId);
      });
      // With no day to land on (a trip that has destinations but no
      // days yet), dayId is null and the handlers above can only
      // swallow the tap. Render the buttons disabled instead of live
      // and silent (code review pass 3, slice 15, finding 4).
      if (dayId === null) {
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
      const inCity = state.days.find(
        (d) => cityForDay(d, state.items)?.city === city,
      );
      dayId = (inCity ?? state.days[0])?.id ?? null;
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
          render();
        });
        cityRow.appendChild(chip);
      }
      root.appendChild(cityRow);
    }

    // The target day: every add lands here, and recommendations
    // are ranked for it.
    const picker = document.createElement('label');
    picker.className = 'discover__day-picker';
    const select = document.createElement('select');
    select.className = 'discover__day-select';
    select.setAttribute('aria-label', 'Target day');
    for (const day of state.days) {
      const option = document.createElement('option');
      option.value = day.id;
      option.textContent = dayLabel(day);
      if (day.id === dayId) option.selected = true;
      select.appendChild(option);
    }
    select.addEventListener('change', () => {
      dayId = select.value;
      const derived = state.days.find((d) => d.id === dayId);
      const derivedCity = derived ? cityForDay(derived, state.items)?.city : null;
      if (derivedCity && discoverCitiesForTrip([derivedCity]).length > 0) {
        city = derivedCity;
      }
      render();
    });
    picker.appendChild(select);
    root.appendChild(picker);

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

    const picked = new Set(pickedCandidatesInTrip(state.items, city).map((c) => c.id));
    const targetDay = state.days.find((d) => d.id === dayId) ?? null;

    // Recommendations for the target day, when the day belongs to
    // the city on show. Every card carries its reason line.
    if (targetDay && cityForDay(targetDay, state.items)?.city === city && kind === null) {
      const recommendations = recommendForDay({
        day: targetDay,
        dayItems: state.items.filter((i) => i.dayId === targetDay.id),
        tripItems: state.items,
        city,
      });
      if (recommendations.length > 0) {
        const section = document.createElement('section');
        section.className = 'discover__recommendations';
        const heading = document.createElement('h2');
        heading.textContent = S.forDay(state.days.findIndex((d) => d.id === targetDay.id) + 1);
        section.appendChild(heading);
        for (const rec of recommendations) {
          section.appendChild(placeCard(rec.candidate, picked, rec.reason));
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
      for (const candidate of group.places) {
        section.appendChild(placeCard(candidate, picked));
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

// Highlights view: the trip level Ideas list, scoped by place.
// Standalone module in the learn view idiom: it renders the groups
// built by core/highlights.ts and owns no state beyond its options.
// Framework free. All text is written with textContent, never
// innerHTML, because titles are user content on shared trips.
//
// Promotion rides the existing bench and swap machinery: the callback
// hands the core promotion's target day to the caller, which saves the
// patched bench item through the repo; the day's swap decks then draw
// it as a candidate like any other bench Idea. This view invents no
// placement logic of its own.

import { emptyArt } from './states';
import type { Day, Item, Trip } from '../core/types';
import {
  buildHighlights,
  promotionTargetDay,
  type HighlightEntry,
} from '../core/highlights';
import { dateLabel, durationWords, minutesToLabel } from '../core/time';

export const HIGHLIGHTS_STRINGS = {
  heading: 'Highlights',
  intro:
    'The best things on the route that are not in the plan yet, and what did not fit, grouped by place.',
  empty: 'No highlights yet. Ideas that never made the plan and anything dropped along the way gather here, by place.',
  emptyAction: 'Add an idea on the plan',
  benchBadge: 'Idea',
  droppedBadge: 'Removed',
  // The promote destination is the swap slot mechanism, named the
  // way Today names it (iteration 8: these said "swap ideas",
  // a second name for the same machinery). The wording carries the
  // entry's origin and its destination day: an idea that was never
  // in the plan is added, a removed item is restored, and a target
  // that is not today names its day.
  promoteToday: 'Add to today',
  promoteRestoreToday: 'Put back in today',
  promoteDay: (dayLabel: string) => 'Add to ' + dayLabel,
  promoteRestoreDay: (dayLabel: string) => 'Put back in ' + dayLabel,
  duration: (minutes: number) => 'about ' + durationWords(minutes),
  atTime: (startMin: number) => 'was at ' + minutesToLabel(startMin),
};

const S = HIGHLIGHTS_STRINGS;

export interface HighlightsOptions {
  trip: Trip;
  days: readonly Day[];
  items: readonly Item[];
  /** The day the traveler is on, when the trip covers today. Drives
   * the "promote into a swap slot when the traveler reaches its city"
   * rule: only a highlight whose place matches this day's place can be
   * promoted into it. Required, with null as the explicit "the trip
   * does not cover today" value, so a caller cannot omit it silently
   * and get restore wording for entries whose target is today. */
  currentDayId: string | null;
  onPromote?: (itemId: string, targetDayId: string) => void;
}

export interface HighlightsHandle {
  update: (next: HighlightsOptions) => void;
  destroy: () => void;
}

export function mount(container: HTMLElement, options: HighlightsOptions): HighlightsHandle {
  let state = options;
  let destroyed = false;

  const root = document.createElement('section');
  root.className = 'highlights';
  root.setAttribute('aria-label', S.heading);
  container.appendChild(root);

  function entryRow(entry: HighlightEntry): HTMLElement {
    const li = document.createElement('li');
    li.className = 'highlights__item highlights__item--' + entry.source;

    const title = document.createElement('span');
    title.className = 'highlights__title';
    title.textContent = entry.item.title;
    li.appendChild(title);

    const badge = document.createElement('span');
    badge.className = 'highlights__badge';
    badge.textContent = entry.source === 'dropped' ? S.droppedBadge : S.benchBadge;
    li.appendChild(badge);

    const meta: string[] = [];
    if (entry.date) meta.push(dateLabel(entry.date));
    // Duration and the former start time are separate facts and both
    // print when both exist: a dropped item's length does not erase
    // when it was, which is the fact that explains what did not fit.
    if (entry.item.durationMin !== null) meta.push(S.duration(entry.item.durationMin));
    if (entry.item.startMin !== null) meta.push(S.atTime(entry.item.startMin));
    if (meta.length > 0) {
      const line = document.createElement('span');
      line.className = 'highlights__meta';
      line.textContent = meta.join(' · ');
      li.appendChild(line);
    }
    if (entry.item.notes) {
      const notes = document.createElement('span');
      notes.className = 'highlights__notes';
      notes.textContent = entry.item.notes;
      li.appendChild(notes);
    }

    const target = promotionTargetDay(
      state.trip,
      state.days,
      state.items,
      entry,
      state.currentDayId ?? null,
    );
    if (target && state.onPromote) {
      const onPromote = state.onPromote;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'highlights__promote';
      button.dataset.action = 'highlight-promote';
      button.dataset.itemId = entry.item.id;
      button.dataset.dayId = target.id;
      const isToday = state.currentDayId !== null && target.id === state.currentDayId;
      button.textContent =
        entry.source === 'dropped'
          ? isToday
            ? S.promoteRestoreToday
            : S.promoteRestoreDay(dateLabel(target.date))
          : isToday
            ? S.promoteToday
            : S.promoteDay(dateLabel(target.date));
      button.addEventListener('click', () => onPromote(entry.item.id, target.id));
      li.appendChild(button);
    }
    return li;
  }

  function render(): void {
    if (destroyed) return;
    root.replaceChildren();

    const heading = document.createElement('h2');
    heading.textContent = S.heading;
    root.appendChild(heading);
    const intro = document.createElement('p');
    intro.className = 'highlights__intro';
    intro.textContent = S.intro;
    root.appendChild(intro);

    const groups = buildHighlights(state.trip, state.days, state.items);
    if (groups.length === 0) {
      const art = document.createElement('div');
      art.className = 'highlights__empty-art';
      art.innerHTML = emptyArt('no-ideas');
      root.appendChild(art);
      const p = document.createElement('p');
      p.className = 'highlights__empty';
      p.textContent = S.empty;
      root.appendChild(p);
      // The first action beside the explanation: ideas are added on
      // the plan's day cards, so the empty state links there.
      const action = document.createElement('a');
      action.className = 'highlights__empty-action';
      action.href = '#/trip/' + state.trip.id;
      action.textContent = S.emptyAction;
      root.appendChild(action);
      return;
    }
    for (const group of groups) {
      const section = document.createElement('div');
      section.className = 'highlights__group';
      section.dataset.place = group.place ?? '';
      const h = document.createElement('h3');
      h.textContent = group.label;
      section.appendChild(h);
      const ul = document.createElement('ul');
      ul.className = 'highlights__list';
      for (const entry of group.entries) ul.appendChild(entryRow(entry));
      section.appendChild(ul);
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

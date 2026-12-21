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
import { buildDemo } from './empty-demos';
import type { Day, Item, Trip } from '../core/types';
import {
  buildHighlights,
  promotionTargetDay,
  type HighlightEntry,
} from '../core/highlights';
import { dateLabel, durationWords, minutesToLabel } from '../core/time';
import { sortRank, type IdeaSort } from '../core/idea-suggest';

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
  sortRecommended: 'Most recommended',
  sortToday: 'Best fit for today',
  sortNear: 'Closest to me',
  away: (m: number) => (m < 1000 ? Math.round(m / 10) * 10 + ' m away' : (m / 1000).toFixed(1) + ' km away'),
  rankChip: (rank: number, dayLabel: string) => '#' + rank + ' for ' + dayLabel,
  suggestedAt: (startMin: number) => 'Suggested ' + minutesToLabel(startMin),
  schedule: 'Add to my plan',
  scheduleDay: 'Day',
  scheduleTime: 'Time (optional)',
  scheduleConfirm: 'Add',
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
  /** Put an idea in the plan on a chosen day, at a chosen time or loosely. */
  /** Metres from where the traveler is (device location when shared, else
   *  where the plan puts them) to an idea, or null when unknown. Absent when
   *  there is no origin yet: the Closest button then asks for location. */
  distanceM?: (item: Item) => number | null;
  /** Called when "Closest to me" is chosen with no origin; the host asks for
   *  location permission and re-renders. */
  onAskLocation?: () => void;
  onSchedule?: (itemId: string, dayId: string, startMin: number | null) => void;
}

export interface HighlightsHandle {
  update: (next: HighlightsOptions) => void;
  destroy: () => void;
}

// Remembered across re-renders (granting location re-renders the screen).
let lastSort: IdeaSort = 'recommended';

export function mount(container: HTMLElement, options: HighlightsOptions): HighlightsHandle {
  let state = options;
  let destroyed = false;
  let sort: IdeaSort = lastSort;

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

    const away = sort === 'near' && state.distanceM ? state.distanceM(entry.item) : null;
    if (away !== null) {
      const d = document.createElement('span');
      d.className = 'highlights__away';
      d.textContent = S.away(away);
      li.appendChild(d);
    }
    const suggestions = entry.item.suggest ?? [];
    if (entry.source === 'bench' && suggestions.length > 0) {
      const chips = document.createElement('span');
      chips.className = 'highlights__ranks';
      for (const sg of [...suggestions].sort((a, b) => (a.date < b.date ? -1 : 1))) {
        const chip = document.createElement('span');
        chip.className = 'highlights__rank' + (sg.rank === 1 ? ' highlights__rank--top' : '');
        chip.textContent =
          S.rankChip(sg.rank, dateLabel(sg.date)) +
          (sg.startMin != null ? ' · ' + S.suggestedAt(sg.startMin) : '');
        chips.appendChild(chip);
      }
      li.appendChild(chips);
    }
    if (entry.source === 'bench' && state.onSchedule) {
      li.appendChild(scheduleControl(entry, state.onSchedule));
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

  function scheduleControl(
    entry: HighlightEntry,
    onSchedule: NonNullable<HighlightsOptions['onSchedule']>,
  ): HTMLElement {
    const box = document.createElement('details');
    box.className = 'highlights__schedule';
    const sum = document.createElement('summary');
    sum.className = 'highlights__schedule-open';
    sum.setAttribute('aria-label', S.schedule + ': ' + entry.item.title);
    sum.textContent = '+ ' + S.schedule;
    box.appendChild(sum);
    const form = document.createElement('div');
    form.className = 'highlights__schedule-form';
    const dayLabel = document.createElement('label');
    dayLabel.textContent = S.scheduleDay;
    const daySel = document.createElement('select');
    daySel.setAttribute('autocomplete', 'off');
    const wanted = entry.item.suggest?.[0]?.date ?? entry.date;
    for (const d of [...state.days].sort((a, b) => (a.date < b.date ? -1 : 1))) {
      const o = document.createElement('option');
      o.value = d.id;
      o.textContent = dateLabel(d.date) + (d.title ? ' · ' + d.title : '');
      if (d.date === wanted) o.selected = true;
      daySel.appendChild(o);
    }
    dayLabel.appendChild(daySel);
    const timeLabel = document.createElement('label');
    timeLabel.textContent = S.scheduleTime;
    const time = document.createElement('input');
    time.type = 'time';
    time.setAttribute('autocomplete', 'off');
    const hint = entry.item.suggest?.[0]?.startMin;
    if (hint != null) {
      time.value =
        String(Math.floor(hint / 60)).padStart(2, '0') + ':' + String(hint % 60).padStart(2, '0');
    }
    timeLabel.appendChild(time);
    const go = document.createElement('button');
    go.type = 'button';
    go.className = 'btn-secondary highlights__schedule-go';
    go.textContent = S.scheduleConfirm;
    go.addEventListener('click', () => {
      const m = /^(\d{2}):(\d{2})$/.exec(time.value);
      onSchedule(entry.item.id, daySel.value, m ? Number(m[1]) * 60 + Number(m[2]) : null);
    });
    form.append(dayLabel, timeLabel, go);
    box.appendChild(form);
    return box;
  }

  function sortBar(): HTMLElement {
    const bar = document.createElement('div');
    bar.className = 'highlights__sort';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Sort ideas');
    const options: [IdeaSort, string][] = [
      ['recommended', S.sortRecommended],
      ['today', S.sortToday],
      ['near', S.sortNear],
    ];
    for (const [value, label] of options) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'highlights__sort-btn';
      b.textContent = label;
      b.setAttribute('aria-pressed', sort === value ? 'true' : 'false');
      b.addEventListener('click', () => {
        lastSort = value;
        if (value === 'near' && !state.distanceM) {
          state.onAskLocation?.();
          return;
        }
        sort = value;
        render();
      });
      bar.appendChild(b);
    }
    return bar;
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
      const wrapper = document.createElement('div');
      wrapper.className = 'empty-state empty-state--no-ideas';
      const art = document.createElement('div');
      art.className = 'highlights__empty-art';
      art.innerHTML = emptyArt('no-ideas');
      wrapper.appendChild(art);
      const p = document.createElement('p');
      p.className = 'highlights__empty empty-state__body';
      p.textContent = S.empty;
      wrapper.appendChild(p);
      const demo = buildDemo('no-ideas', wrapper);
      if (demo) wrapper.appendChild(demo);
      root.appendChild(wrapper);
      // The first action beside the explanation: ideas are added on
      // the plan's day cards, so the empty state links there.
      const action = document.createElement('a');
      action.className = 'highlights__empty-action';
      action.href = '#/trip/' + state.trip.id;
      action.textContent = S.emptyAction;
      root.appendChild(action);
      return;
    }
    root.appendChild(sortBar());
    const todayDate = state.days.find((d) => d.id === state.currentDayId)?.date ?? null;
    for (const group of groups) {
      const dist = state.distanceM;
      if (sort === 'near' && dist) {
        group.entries.sort(
          (a, b) => (dist(a.item) ?? Infinity) - (dist(b.item) ?? Infinity),
        );
      } else {
        group.entries.sort(
          (a, b) => sortRank(a.item, sort, todayDate) - sortRank(b.item, sort, todayDate),
        );
      }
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

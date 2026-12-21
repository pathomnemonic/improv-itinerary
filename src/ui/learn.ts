// Learn the trip view: the micro lessons for a trip, grouped by day.
// Standalone module in the leg-card idiom: it renders the plan built by
// core/learn.ts and owns no state beyond it. Framework free. All text is
// written with textContent, never innerHTML.

import { emptyArt } from './states';
import type { Day, Item, Trip } from '../core/types';
import { buildLearnPlan, type Lesson } from '../core/learn';
import { dateLabel } from '../core/time';

export const LEARN_STRINGS = {
  heading: 'Learn',
  dayHeading: (dayNumber: number, date: string) => 'Day ' + dayNumber + ' · ' + dateLabel(date),
  empty: 'No lessons yet. They appear when the trip reaches a place with a phrase pack.',
  omitted: (countries: string[]) =>
    'Phrase lessons for ' + countries.join(', ') + ' are not available yet.',
};

const S = LEARN_STRINGS;

export interface LearnOptions {
  trip: Trip;
  days: readonly Day[];
  items: readonly Item[];
}

export interface LearnHandle {
  update: (next: LearnOptions) => void;
  destroy: () => void;
}

function lessonCard(lesson: Lesson): HTMLElement {
  const li = document.createElement('li');
  li.className = 'learn__card learn__card--' + lesson.kind;

  const phrase = document.createElement('span');
  phrase.className = 'learn__phrase';
  phrase.textContent = lesson.phrase;
  li.appendChild(phrase);

  if (lesson.romanized) {
    const romanized = document.createElement('span');
    romanized.className = 'learn__romanized';
    romanized.textContent = lesson.romanized;
    li.appendChild(romanized);
  }

  const meaning = document.createElement('span');
  meaning.className = 'learn__meaning';
  meaning.textContent = lesson.meaning;
  li.appendChild(meaning);

  if (lesson.gloss) {
    const gloss = document.createElement('span');
    gloss.className = 'learn__gloss';
    gloss.textContent = lesson.gloss;
    li.appendChild(gloss);
  }

  const when = document.createElement('span');
  when.className = 'learn__when';
  when.textContent = lesson.when;
  li.appendChild(when);

  return li;
}

export function mount(container: HTMLElement, options: LearnOptions): LearnHandle {
  let state = options;
  let destroyed = false;

  const root = document.createElement('section');
  root.className = 'learn';
  root.setAttribute('aria-label', S.heading);
  container.appendChild(root);

  function render(): void {
    if (destroyed) return;
    const plan = buildLearnPlan(state.trip, state.days, state.items);
    root.replaceChildren();

    const heading = document.createElement('h2');
    heading.textContent = S.heading;
    root.appendChild(heading);

    if (plan.days.length === 0 && plan.omittedCountries.length === 0) {
      const art = document.createElement('div');
      art.className = 'learn__empty-art';
      art.innerHTML = emptyArt('no-lessons');
      root.appendChild(art);
      const p = document.createElement('p');
      p.className = 'learn__empty kit-empty';
      p.textContent = S.empty;
      root.appendChild(p);
    }

    for (const day of plan.days) {
      const group = document.createElement('div');
      group.className = 'learn__day';
      group.dataset.dayId = day.dayId;

      const h = document.createElement('h3');
      h.className = 'learn__day-heading';
      h.textContent = S.dayHeading(day.dayNumber, day.date);
      group.appendChild(h);

      const ul = document.createElement('ul');
      ul.className = 'learn__list';
      for (const lesson of day.lessons) ul.appendChild(lessonCard(lesson));
      group.appendChild(ul);
      root.appendChild(group);
    }

    if (plan.omittedCountries.length > 0) {
      const note = document.createElement('p');
      note.className = 'learn__omitted kit-empty';
      note.textContent = S.omitted(plan.omittedCountries);
      root.appendChild(note);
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

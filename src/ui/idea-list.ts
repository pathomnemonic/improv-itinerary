// Ideas for open time: a plain list of saved ideas with one clear
// action per row, "Add to <day>". It replaces the card deck for the
// open time slot, where flipping through cards hid the point.
// Framework free. Titles are user content, so all text is written with
// textContent, never innerHTML.

import { emptyArt } from './states';
import { buildDemo } from './empty-demos';
import { benchFitsGap } from '../core/derive';
import { durationWords } from '../core/time';
import type { Item } from '../core/types';
import { orderCandidates } from './swap-deck';

export const IDEA_LIST_STRINGS = {
  heading: 'Ideas for open time',
  empty: 'No saved ideas yet. Add some from Explore.',
  addLabel: (dayLabel: string) => 'Add to ' + dayLabel,
  addAria: (title: string, dayLabel: string) => 'Add ' + title + ' to ' + dayLabel,
  flexible: 'Flexible length',
  fits: 'fits the free time',
  longer: 'longer than the free time',
  showMore: (n: number) => 'Show ' + n + ' more',
  showFewer: 'Show fewer',
};

const S = IDEA_LIST_STRINGS;
const INITIAL_ROWS = 3;

export interface IdeaListOptions {
  candidates: Item[];
  /** Length of the day's biggest open gap, in minutes. */
  gapMinutes: number;
  /** Words for the day, e.g. "today" or "Sat, May 15". */
  dayLabel: string;
  onAdd: (candidateId: string) => void;
}

export interface IdeaListHandle {
  destroy: () => void;
}

export function mount(container: HTMLElement, options: IdeaListOptions): IdeaListHandle {
  let expanded = false;
  let destroyed = false;
  const root = document.createElement('section');
  root.className = 'idea-list';
  root.setAttribute('aria-label', S.heading);
  container.appendChild(root);

  function render(): void {
    if (destroyed) return;
    root.replaceChildren();
    const h = document.createElement('h3');
    h.className = 'idea-list__heading';
    h.textContent = S.heading;
    root.appendChild(h);

    const ordered = orderCandidates(options.candidates, options.gapMinutes);
    if (ordered.length === 0) {
      const wrapper = document.createElement('div');
      wrapper.className = 'empty-state empty-state--no-ideas';
      const art = document.createElement('div');
      art.className = 'idea-list__empty-art';
      art.innerHTML = emptyArt('no-ideas');
      wrapper.appendChild(art);
      const p = document.createElement('p');
      p.className = 'idea-list__empty muted empty-state__body';
      p.textContent = S.empty;
      wrapper.appendChild(p);
      const demo = buildDemo('no-ideas', wrapper);
      if (demo) wrapper.appendChild(demo);
      root.appendChild(wrapper);
      return;
    }
    const shown = expanded ? ordered : ordered.slice(0, INITIAL_ROWS);
    const ul = document.createElement('ul');
    ul.className = 'idea-list__rows plain';
    for (const item of shown) {
      const li = document.createElement('li');
      li.className = 'idea-list__row';
      const text = document.createElement('div');
      text.className = 'idea-list__text';
      const title = document.createElement('span');
      title.className = 'idea-list__title';
      title.textContent = item.title;
      const meta = document.createElement('span');
      meta.className = 'idea-list__meta muted';
      const duration = item.durationMin === null ? S.flexible : 'about ' + durationWords(item.durationMin);
      const fits = benchFitsGap(item, {
        startMin: 0,
        endMin: options.gapMinutes,
        minutes: options.gapMinutes,
      });
      meta.textContent = duration + ' · ' + (fits ? S.fits : S.longer);
      text.append(title, meta);
      const add = document.createElement('button');
      add.type = 'button';
      add.className = 'idea-list__add btn-secondary';
      add.dataset.action = 'add';
      add.dataset.candidateId = item.id;
      add.textContent = S.addLabel(options.dayLabel);
      add.setAttribute('aria-label', S.addAria(item.title, options.dayLabel));
      add.addEventListener('click', () => options.onAdd(item.id));
      li.append(text, add);
      ul.appendChild(li);
    }
    root.appendChild(ul);
    if (ordered.length > INITIAL_ROWS) {
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'idea-list__more btn-tertiary';
      more.dataset.action = 'more';
      more.textContent = expanded ? S.showFewer : S.showMore(ordered.length - INITIAL_ROWS);
      more.addEventListener('click', () => {
        expanded = !expanded;
        render();
      });
      root.appendChild(more);
    }
  }

  render();
  return {
    destroy() {
      destroyed = true;
      root.remove();
    },
  };
}

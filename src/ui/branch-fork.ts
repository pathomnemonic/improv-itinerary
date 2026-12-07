// The fork: a day's decision between two or more options, drawn as the options side by side
// (stacked on a narrow screen) instead of a stacked card deck. Every option is visible at once,
// the chosen one is marked, and choosing is one plain button per option, so touch, mouse and
// keyboard all work the same way. Nothing is committed by looking; only "Choose this" saves.
// Item text is written with textContent only: titles are user content on shared trips.

import { durationWords, minutesToLabel } from '../core/time';
import type { Item, VoteChoice } from '../core/types';
import type { VoteTally } from '../core/votes';

export const BRANCH_FORK_STRINGS = {
  chosen: 'Chosen',
  choose: 'Choose this',
  chooseAria: (title: string) => 'Choose "' + title + '"',
  noTime: 'No set time',
  voteUp: 'Vote up',
  voteDown: 'Vote down',
  votes: (up: number, down: number) => up + ' up · ' + down + ' down',
};
const S = BRANCH_FORK_STRINGS;

export interface BranchForkOptions {
  label: string;
  /** The option items of the branch, in the branch's own order. */
  options: Item[];
  /** The id of the chosen option's item, or null while undecided. */
  chosenId: string | null;
  tallies?: ReadonlyMap<string, VoteTally>;
  onChoose: (itemId: string) => void;
  onVote?: (itemId: string, choice: VoteChoice) => void;
}

export function optionSummary(item: Item): string {
  const parts: string[] = [];
  if (item.startMin !== null) {
    parts.push(
      minutesToLabel(item.startMin) +
        (item.endMin !== null && item.endMin !== item.startMin ? ' to ' + minutesToLabel(item.endMin) : ''),
    );
  } else parts.push(S.noTime);
  if (item.durationMin !== null && item.durationMin > 0) parts.push(durationWords(item.durationMin));
  return parts.join(' · ');
}

export function mount(container: HTMLElement, options: BranchForkOptions): { destroy: () => void } {
  const root = document.createElement('section');
  root.className = 'fork';
  root.setAttribute('aria-label', options.label);
  const h = document.createElement('h3');
  h.className = 'fork__title';
  h.textContent = options.label;
  const list = document.createElement('ul');
  list.className = 'fork__options';
  for (const item of options.options) {
    const chosen = item.id === options.chosenId;
    const li = document.createElement('li');
    li.className = 'fork__option' + (chosen ? ' is-chosen' : '');
    const name = document.createElement('p');
    name.className = 'fork__name';
    name.textContent = item.title;
    const meta = document.createElement('p');
    meta.className = 'fork__meta';
    meta.textContent = optionSummary(item);
    li.append(name, meta);
    const tally = options.tallies?.get(item.id);
    if (tally && options.onVote) {
      const votes = document.createElement('p');
      votes.className = 'fork__votes';
      votes.textContent = S.votes(tally.up, tally.down);
      const up = document.createElement('button');
      up.type = 'button';
      up.className = 'btn-secondary fork__vote';
      up.textContent = S.voteUp;
      up.addEventListener('click', () => options.onVote?.(item.id, 'up'));
      const down = document.createElement('button');
      down.type = 'button';
      down.className = 'btn-secondary fork__vote';
      down.textContent = S.voteDown;
      down.addEventListener('click', () => options.onVote?.(item.id, 'down'));
      li.append(votes, up, down);
    }
    if (chosen) {
      const badge = document.createElement('p');
      badge.className = 'fork__badge';
      badge.textContent = S.chosen;
      li.appendChild(badge);
    } else {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-secondary fork__choose';
      btn.textContent = S.choose;
      btn.setAttribute('aria-label', S.chooseAria(item.title));
      btn.addEventListener('click', () => options.onChoose(item.id));
      li.appendChild(btn);
    }
    list.appendChild(li);
  }
  root.append(h, list);
  container.appendChild(root);
  return { destroy: () => root.remove() };
}

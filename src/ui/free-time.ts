// "I have some time": pick how long you are free and get one answer from
// your saved ideas, ranked by how well each fits. One button adds it, one
// asks for another. The ranking is the bench ranking the rest of the app
// already uses; this is only the front door to it.
// Framework free. Titles are user content: text only, never innerHTML.

import { rankBench, type BenchContext } from '../core/bench';
import { durationWords } from '../core/time';
import { companionsNear, companionsWords } from '../core/walk-cluster';
import type { Item } from '../core/types';

export const FREE_TIME_STRINGS = {
  heading: 'Free for a while?',
  prompt: 'How long do you have?',
  options: [60, 120, 180] as const,
  optionLabel: (min: number) => durationWords(min),
  addLabel: (dayLabel: string) => 'Add to ' + dayLabel,
  anotherLabel: 'Another idea',
  surprise: 'Surprise me',
  surpriseNote: 'A random pick from what fits.',
  nothing: 'Nothing saved fits that long. Try a shorter time, or find new ideas in Explore.',
  fitNote: (min: number) => 'about ' + durationWords(min),
};

const S = FREE_TIME_STRINGS;

function reducedMotion(): boolean {
  try {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

const DEFAULT_CONTEXT: BenchContext = { energy: 'medium', weather: 'unknown', indoorsOnly: false };

/** Saved ideas that fit the time, best first. Pure. */
export function ideasForFreeTime(
  items: readonly Item[],
  freeMin: number,
  ctx: BenchContext = DEFAULT_CONTEXT,
): Item[] {
  return rankBench(items.slice(), freeMin, ctx)
    .filter((m) => m.verdict !== 'does-not-fit')
    .map((m) => m.item);
}

export interface FreeTimeOptions {
  candidates: Item[];
  dayLabel: string;
  context?: BenchContext;
  onAdd: (candidateId: string) => void;
}

export interface FreeTimeHandle {
  destroy: () => void;
}

export function mount(container: HTMLElement, options: FreeTimeOptions): FreeTimeHandle {
  let freeMin: number | null = null;
  let index = 0;
  let destroyed = false;
  const root = document.createElement('section');
  root.className = 'free-time';
  root.setAttribute('aria-label', S.heading);
  container.appendChild(root);

  function render(): void {
    if (destroyed) return;
    root.replaceChildren();
    const h = document.createElement('h3');
    h.className = 'free-time__heading';
    h.textContent = S.heading;
    const prompt = document.createElement('p');
    prompt.className = 'free-time__prompt muted';
    prompt.textContent = S.prompt;
    root.append(h, prompt);

    const chips = document.createElement('div');
    chips.className = 'free-time__chips';
    for (const min of S.options) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'free-time__chip btn-secondary' + (freeMin === min ? ' free-time__chip--on' : '');
      chip.dataset.action = 'free-time';
      chip.dataset.minutes = String(min);
      chip.setAttribute('aria-pressed', freeMin === min ? 'true' : 'false');
      chip.textContent = S.optionLabel(min);
      chip.addEventListener('click', () => {
        freeMin = min;
        index = 0;
        render();
      });
      chips.appendChild(chip);
    }
    const surprise = document.createElement('button');
    surprise.type = 'button';
    surprise.className = 'free-time__chip free-time__surprise btn-secondary';
    surprise.dataset.action = 'free-time-surprise';
    surprise.textContent = S.surprise;
    surprise.addEventListener('click', () => {
      const all = ideasForFreeTime(options.candidates, 240, options.context);
      freeMin = 240;
      const target = all.length ? Math.floor(Math.random() * all.length) : 0;
      if (all.length < 2 || reducedMotion()) {
        index = target;
        render();
        return;
      }
      // A quick slot-machine roll through the options, landing on the pick.
      let tick = 0;
      const total = 10;
      const spin = (): void => {
        if (destroyed) return;
        index = tick >= total ? target : (target + tick + 1) % all.length;
        render();
        const t = root.querySelector('.free-time__title');
        if (t && tick < total) t.classList.add('free-time__title--rolling');
        tick += 1;
        if (tick <= total) setTimeout(spin, 70 + tick * 12);
      };
      spin();
    });
    chips.appendChild(surprise);
    root.appendChild(chips);

    if (freeMin === null) return;
    const picks = ideasForFreeTime(options.candidates, freeMin, options.context);
    if (picks.length === 0) {
      const none = document.createElement('p');
      none.className = 'free-time__none muted';
      none.textContent = S.nothing;
      root.appendChild(none);
      return;
    }
    const pick = picks[index % picks.length];
    const card = document.createElement('div');
    card.className = 'free-time__pick';
    const title = document.createElement('span');
    title.className = 'free-time__title';
    title.textContent = pick.title;
    const meta = document.createElement('span');
    meta.className = 'free-time__meta muted';
    meta.textContent = pick.durationMin === null ? 'Flexible length' : S.fitNote(pick.durationMin);
    const actions = document.createElement('div');
    actions.className = 'free-time__actions';
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'free-time__add btn-primary';
    add.dataset.action = 'free-time-add';
    add.dataset.candidateId = pick.id;
    add.textContent = S.addLabel(options.dayLabel);
    add.addEventListener('click', () => options.onAdd(pick.id));
    actions.appendChild(add);
    if (picks.length > 1) {
      const another = document.createElement('button');
      another.type = 'button';
      another.className = 'free-time__another btn-tertiary';
      another.dataset.action = 'free-time-another';
      another.textContent = S.anotherLabel;
      another.addEventListener('click', () => {
        index += 1;
        render();
      });
      actions.appendChild(another);
    }
    const near = companionsWords(companionsNear(pick, options.candidates, freeMin));
    if (near) {
      const nearEl = document.createElement('span');
      nearEl.className = 'free-time__near muted';
      nearEl.textContent = near;
      card.append(title, meta, nearEl, actions);
    } else {
      card.append(title, meta, actions);
    }
    root.appendChild(card);
  }

  render();
  return {
    destroy() {
      destroyed = true;
      root.remove();
    },
  };
}

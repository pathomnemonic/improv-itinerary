// Heads up: the plan linter's findings as one quiet in-page card on Today. Nothing to dismiss, and
// it disappears when the plan is fixed. Warnings lead; the words always say what and where.


import { poseForVoice } from '../core/voice';
import { mascotFigure } from './mascot';

/** What the card needs from any checker: how serious, and the words. */
export interface HeadsUpFinding {
  severity: 'warn' | 'note';
  text: string;
}

const MAX_SHOWN = 4;

export function headsUpCard(findings: readonly HeadsUpFinding[]): HTMLElement | null {
  if (!findings.length) return null;
  const card = document.createElement('section');
  card.className = 'heads-up';
  card.setAttribute('aria-label', 'Heads up on today');
  const head = document.createElement('div');
  head.className = 'heads-up__head';
  // The traveler stands the way the plan stands: calm and a little wry when something needs a look,
  // plain ready when it is only a note.
  const art = mascotFigure(poseForVoice(findings.some((f) => f.severity === 'warn') ? 'heads-up' : 'info'));
  art.classList.add('heads-up__art');
  const h = document.createElement('h2');
  h.className = 'heads-up__title';
  h.textContent = findings.length === 1 ? 'One thing to look at' : findings.length + ' things to look at';
  head.append(art, h);
  card.appendChild(head);
  const ul = document.createElement('ul');
  ul.className = 'heads-up__list plain';
  for (const f of findings.slice(0, MAX_SHOWN)) {
    const li = document.createElement('li');
    li.className = 'heads-up__item heads-up__item--' + f.severity;
    li.textContent = f.text;
    ul.appendChild(li);
  }
  card.appendChild(ul);
  if (findings.length > MAX_SHOWN) {
    const more = document.createElement('p');
    more.className = 'heads-up__more muted';
    more.textContent = '+' + (findings.length - MAX_SHOWN) + ' more';
    card.appendChild(more);
  }
  return card;
}

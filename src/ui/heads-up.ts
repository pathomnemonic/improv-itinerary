// Heads up: the plan linter's findings as one quiet in-page card on Today. Nothing to dismiss, and
// it disappears when the plan is fixed. Warnings lead; the words always say what and where.

import type { PlanFinding } from '../core/plan-lint';
import type { DateFinding } from '../core/date-guard';

const MAX_SHOWN = 4;

export function headsUpCard(findings: readonly (PlanFinding | DateFinding)[]): HTMLElement | null {
  if (!findings.length) return null;
  const card = document.createElement('section');
  card.className = 'heads-up';
  card.setAttribute('aria-label', 'Heads up on today');
  const h = document.createElement('h2');
  h.className = 'heads-up__title';
  h.textContent = findings.length === 1 ? 'One thing to look at' : findings.length + ' things to look at';
  card.appendChild(h);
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

// "Suggested for this trip" above the packing list: what the length and likely weather of the trip
// suggest, each with the reason and an Add button. Nothing is added unless the traveler taps.

import type { PackingSuggestion } from '../core/packing-advice';

export function packingAdviceCard(
  suggestions: readonly PackingSuggestion[],
  haveLabels: readonly string[],
  onAdd: (label: string) => void,
): HTMLElement | null {
  const have = new Set(haveLabels.map((l) => l.trim().toLowerCase()));
  const open = suggestions.filter((s) => !have.has(s.label.trim().toLowerCase()));
  if (!open.length) return null;
  const card = document.createElement('section');
  card.className = 'card packing-advice';
  card.setAttribute('aria-label', 'Suggested for this trip');
  const h = document.createElement('h2');
  h.textContent = 'Suggested for this trip';
  card.appendChild(h);
  const ul = document.createElement('ul');
  ul.className = 'packing-advice__list plain';
  for (const s of open) {
    const li = document.createElement('li');
    li.className = 'packing-advice__item';
    const text = document.createElement('div');
    const b = document.createElement('b');
    b.textContent = s.label;
    const why = document.createElement('p');
    why.className = 'muted';
    why.textContent = s.why;
    text.append(b, why);
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'packing-advice__add';
    add.textContent = 'Add';
    add.setAttribute('aria-label', 'Add ' + s.label + ' to the packing list');
    add.addEventListener('click', () => onAdd(s.label));
    li.append(text, add);
    ul.appendChild(li);
  }
  card.appendChild(ul);
  return card;
}

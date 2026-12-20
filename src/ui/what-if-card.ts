// "What if I run late?" on Today: pick a stop, tap a delay, read what it does to the rest of the day.
// Nothing changes in the plan; it is a question, not an edit. The room line says where the day breaks first.

import { bufferReport, bufferWords, whatIfLate, whatIfWords } from '../core/what-if';
import type { Item } from '../core/types';

export const DELAYS = [15, 30, 60] as const;

export function whatIfAnswer(items: readonly Item[], itemId: string, delayMin: number): string {
  return whatIfWords(items, itemId, whatIfLate(items, itemId, delayMin));
}

function stopsOf(items: readonly Item[]): Item[] {
  return items
    .filter((i) => i.status === 'planned' && i.startMin !== null && !(i.kind === 'booking' && i.booking?.subtype === 'hotel'))
    .sort((a, b) => (a.startMin as number) - (b.startMin as number));
}

/** Null when the day has fewer than two timed stops: nothing to push. */
export function whatIfCard(items: readonly Item[]): HTMLElement | null {
  const stops = stopsOf(items);
  if (stops.length < 2) return null;
  const card = document.createElement('details');
  card.className = 'what-if';
  const sum = document.createElement('summary');
  sum.textContent = 'What if I run late?';
  card.appendChild(sum);

  const room = bufferWords(stops, bufferReport(stops));
  if (room) {
    const p = document.createElement('p');
    p.className = 'what-if__room muted';
    p.textContent = room;
    card.appendChild(p);
  }

  const pick = document.createElement('select');
  pick.className = 'what-if__pick';
  pick.setAttribute('aria-label', 'Which stop runs late');
  pick.setAttribute('autocomplete', 'off');
  for (const s of stops.slice(0, -1)) {
    const o = document.createElement('option');
    o.value = s.id;
    o.textContent = s.title.trim() || 'A stop';
    pick.appendChild(o);
  }
  card.appendChild(pick);

  const out = document.createElement('p');
  out.className = 'what-if__answer';
  out.setAttribute('aria-live', 'polite');
  const row = document.createElement('div');
  row.className = 'what-if__chips';
  for (const d of DELAYS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'what-if__chip';
    b.textContent = '+' + d + ' min';
    b.addEventListener('click', () => {
      out.textContent = whatIfAnswer(stops, pick.value, d);
    });
    row.appendChild(b);
  }
  card.append(row, out);
  return card;
}

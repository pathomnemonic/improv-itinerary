// "Cash, cards and tips" on the Money view: one short entry for each country the trip visits.
// A country with no written entry is named plainly, never filled in with a guess.

import { moneyCustomsForDestinations } from '../data/money-customs';

export function moneyCustomsCard(destinations: readonly string[]): HTMLElement | null {
  const rows = moneyCustomsForDestinations(destinations);
  if (!rows.length) return null;
  const card = document.createElement('section');
  card.className = 'card money-customs';
  const h = document.createElement('h2');
  h.textContent = 'Cash, cards and tips';
  card.appendChild(h);
  for (const r of rows) {
    const block = document.createElement('div');
    block.className = 'money-customs__country';
    const name = document.createElement('h3');
    name.textContent = r.country;
    block.appendChild(name);
    if (r.customs) {
      for (const [label, text] of [['Tips', r.customs.tip], ['Paying', r.customs.pay]] as const) {
        const p = document.createElement('p');
        const b = document.createElement('b');
        b.textContent = label + ': ';
        const t = document.createElement('span');
        t.textContent = text;
        p.append(b, t);
        block.appendChild(p);
      }
    } else {
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = 'No offline guide on tipping and payments yet.';
      block.appendChild(p);
    }
    card.appendChild(block);
  }
  const note = document.createElement('p');
  note.className = 'muted money-customs__note';
  note.textContent = 'General guidance, written Dec 2026. Venues vary.';
  card.appendChild(note);
  return card;
}

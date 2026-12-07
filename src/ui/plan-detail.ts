// The detail pane under the map on a wide Itinerary: the selected stop, read
// in place, with Edit. It replaces opening a sheet over the plan.
import { planDetailFor } from '../core/plan-detail';
import type { Item } from '../core/types';

export interface PlanDetailPane {
  /** Read a stop in the pane. `body` is the stop's own opened body (actions, tiles, notes): it is shown in place of a copy, so every action stays reachable and ids stay unique. */
  show(item: Item | null, body?: HTMLElement | null): void;
}

export function mountPlanDetail(host: HTMLElement, onEdit: (itemId: string) => void): PlanDetailPane {
  const section = document.createElement('section');
  section.className = 'plan-detail';
  section.setAttribute('aria-live', 'polite');
  host.appendChild(section);
  const show = (item: Item | null, body: HTMLElement | null = null): void => {
    section.replaceChildren();
    if (!item) {
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = 'Pick a stop on the map or in the list to read it here.';
      section.appendChild(p);
      return;
    }
    const d = planDetailFor(item);
    const h = document.createElement('h3');
    h.textContent = d.title;
    const meta = document.createElement('p');
    meta.className = 'muted';
    meta.textContent = d.kindLabel + ' · ' + d.when;
    section.append(h, meta);
    if (body) {
      section.appendChild(body);
      // The body carries Edit for a planned stop; a done or bench stop has none, so the pane keeps its own.
      if (body.querySelector('[data-action="item-edit"]')) return;
    } else if (d.notes) {
      const n = document.createElement('p');
      n.textContent = d.notes;
      section.appendChild(n);
    }
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'btn-secondary';
    edit.textContent = 'Edit this stop';
    edit.addEventListener('click', () => onEdit(item.id));
    section.appendChild(edit);
  };
  show(null);
  return { show };
}

// The detail pane under the map on a wide Itinerary: the selected stop, read
// in place, with Edit. It replaces opening a sheet over the plan.
import { planDetailFor } from '../core/plan-detail';
import type { Item } from '../core/types';

export interface PlanDetailPane {
  show(item: Item | null): void;
}

export function mountPlanDetail(host: HTMLElement, onEdit: (itemId: string) => void): PlanDetailPane {
  const section = document.createElement('section');
  section.className = 'plan-detail';
  section.setAttribute('aria-live', 'polite');
  host.appendChild(section);
  const show = (item: Item | null): void => {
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
    if (d.notes) {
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

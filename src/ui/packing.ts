// Packing view: the trip level packing checklist, separate from
// To-dos. Standalone module in the learn view idiom: it renders
// PackingItem records and reports taps through callbacks; the caller
// persists through the repo's packing collection, never through
// checks. Framework free. All text is written with textContent, never
// innerHTML, because labels are user content on shared trips.

import type { PackingItem } from '../core/types';
import { PACKING_BUDGET_KG, packingProgress, sortPackingItems } from '../core/packing';

export const PACKING_STRINGS = {
  heading: 'Packing',
  budget: (kg: number) => 'Light packing budget: ' + kg + ' kg',
  note: 'Swipe a row right to tick it, left to remove it. The list carries to your next trip.',
  progress: (packed: number, total: number) =>
    total === 0 ? 'Nothing on the list yet.' : packed + ' of ' + total + ' packed',
  allPacked: 'Everything is packed.',
  empty: 'Nothing on the list yet. Add the first thing below.',
  addPlaceholder: 'Add a thing to pack',
  addLabel: 'Add',
  packLabel: 'Mark packed',
  unpackLabel: 'Packed',
  removeLabel: 'Remove',
};

const S = PACKING_STRINGS;

export interface PackingOptions {
  items: readonly PackingItem[];
  budgetKg?: number;
  onAdd?: (label: string) => void;
  onToggle?: (itemId: string) => void;
  onRemove?: (itemId: string) => void;
}

export interface PackingHandle {
  update: (next: PackingOptions) => void;
  destroy: () => void;
}

export function mount(container: HTMLElement, options: PackingOptions): PackingHandle {
  let state = options;
  let destroyed = false;
  // The add draft: while the traveler is typing a label, re renders
  // (for example after a toggle or a remove) must not clobber what
  // they typed. Same idiom as the evening recap journal draft: the
  // draft is captured on every input event, restored on rebuild, and
  // cleared only when an add succeeds.
  let addDraft = '';

  const root = document.createElement('section');
  root.className = 'packing';
  root.setAttribute('aria-label', S.heading);
  container.appendChild(root);

  function render(): void {
    if (destroyed) return;
    root.replaceChildren();
    const items = sortPackingItems(state.items);
    const progress = packingProgress(items);

    const heading = document.createElement('h2');
    heading.textContent = S.heading;
    root.appendChild(heading);

    const budget = document.createElement('p');
    budget.className = 'packing__budget';
    budget.textContent = S.budget(state.budgetKg ?? PACKING_BUDGET_KG);
    root.appendChild(budget);

    const note = document.createElement('p');
    note.className = 'packing__note';
    note.textContent = S.note;
    root.appendChild(note);

    const progressLine = document.createElement('p');
    progressLine.className = 'packing__progress';
    progressLine.textContent =
      S.progress(progress.packed, progress.total) +
      (progress.allPacked ? ' ' + S.allPacked : '');
    root.appendChild(progressLine);

    if (items.length === 0) {
      const p = document.createElement('p');
      p.className = 'packing__empty kit-empty';
      p.textContent = S.empty;
      root.appendChild(p);
    } else {
      const ul = document.createElement('ul');
      ul.className = 'packing__list';
      for (const item of items) {
        const li = document.createElement('li');
        li.className = 'packing__item' + (item.done ? ' packing__item--done' : '');

        const label = document.createElement('span');
        label.className = 'packing__label';
        label.textContent = item.label;
        li.appendChild(label);

        if (state.onToggle) {
          const onToggle = state.onToggle;
          const toggle = document.createElement('button');
          toggle.type = 'button';
          toggle.className = 'btn-secondary packing__toggle';
          toggle.dataset.action = 'packing-toggle';
          toggle.dataset.itemId = item.id;
          toggle.textContent = item.done ? S.unpackLabel : S.packLabel;
          toggle.addEventListener('click', () => onToggle(item.id));
          li.appendChild(toggle);
        }
        if (state.onRemove) {
          const onRemove = state.onRemove;
          const remove = document.createElement('button');
          remove.type = 'button';
          remove.className = 'btn-tertiary packing__remove';
          remove.dataset.action = 'packing-remove';
          remove.dataset.itemId = item.id;
          remove.textContent = S.removeLabel;
          remove.addEventListener('click', () => onRemove(item.id));
          li.appendChild(remove);
        }
        ul.appendChild(li);
      }
      root.appendChild(ul);
    }

    if (state.onAdd) {
      const onAdd = state.onAdd;
      const row = document.createElement('p');
      row.className = 'packing__add';
      const input = document.createElement('input');
      input.className = 'packing__input';
      input.setAttribute('placeholder', S.addPlaceholder);
      input.setAttribute('autocomplete', 'off');
      input.value = addDraft;
      input.addEventListener('input', () => {
        addDraft = input.value;
      });
      const add = document.createElement('button');
      add.type = 'button';
      add.className = 'btn-primary packing__add-button';
      add.dataset.action = 'packing-add';
      add.textContent = S.addLabel;
      const submitAdd = (): void => {
        if (add.disabled) return;
        const raw = input.value;
        const label = raw.trim();
        if (label === '') return;
        // Duplicate guard: clear the input and disable the button
        // immediately so a second tap before the host's update()
        // re-render cannot submit the same label again.
        input.value = '';
        addDraft = '';
        add.disabled = true;
        try {
          onAdd(label);
        } catch {
          // The host failed and did not re-render (a re-render would
          // have rebuilt this control anyway): restore the draft so
          // the label is not lost, and re-enable the button so this
          // render still has a working submission path.
          input.value = raw;
          addDraft = raw;
          add.disabled = false;
        }
      };
      add.addEventListener('click', submitAdd);
      input.addEventListener('keydown', (event) => {
        if ((event as KeyboardEvent).key !== 'Enter') return;
        (event as KeyboardEvent).preventDefault?.();
        submitAdd();
      });
      row.append(input, add);
      root.appendChild(row);
    }
  }

  render();
  return {
    update(next) {
      if (destroyed) return;
      state = next;
      render();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      root.remove();
    },
  };
}

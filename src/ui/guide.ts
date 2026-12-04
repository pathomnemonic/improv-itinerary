// Guide view: the trip's practical notes, grouped by section (money,
// SIM and data, health and insurance, getting around, stay life,
// arrival, people, other). Every section is always shown so the
// traveler sees what has no home yet. Text is written with textContent
// only: notes are user content. Framework free; the caller persists.

import type { GuideNote, GuideSection } from '../core/types';
import { groupGuideNotes } from '../core/guide';
import { setLinkedText } from './linked-text';

export interface GuideDraft {
  id: string | null;
  section: GuideSection;
  title: string;
  place: string;
  body: string;
}

export interface GuideOptions {
  notes: readonly GuideNote[];
  onSave: (draft: GuideDraft) => void;
  onRemove: (id: string) => void;
}

export interface GuideHandle {
  update: (next: GuideOptions) => void;
  destroy: () => void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function mount(container: HTMLElement, options: GuideOptions): GuideHandle {
  let state = options;
  let destroyed = false;
  // Which form is open, and what is typed in it, survives a re-render.
  let open: { section: GuideSection; id: string | null } | null = null;
  const draft = { title: '', place: '', body: '' };
  const root = el('div', 'guide');
  container.appendChild(root);

  function form(section: GuideSection, id: string | null): HTMLElement {
    const f = el('form', 'guide__form');
    const title = el('input');
    title.type = 'text';
    title.placeholder = 'Title (for example, Cards and ATMs in Vietnam)';
    title.value = draft.title;
    title.setAttribute('aria-label', 'Title');
    const place = el('input');
    place.type = 'text';
    place.placeholder = 'Place (optional)';
    place.value = draft.place;
    place.setAttribute('aria-label', 'Place');
    const body = el('textarea');
    body.rows = 6;
    body.placeholder = 'What to know';
    body.value = draft.body;
    body.setAttribute('aria-label', 'Note');
    title.addEventListener('input', () => (draft.title = title.value));
    place.addEventListener('input', () => (draft.place = place.value));
    body.addEventListener('input', () => (draft.body = body.value));
    const save = el('button', 'btn-primary', 'Save note');
    save.type = 'submit';
    const cancel = el('button', 'btn-secondary', 'Cancel');
    cancel.type = 'button';
    cancel.addEventListener('click', () => {
      open = null;
      render();
    });
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!draft.title.trim()) {
        title.focus();
        return;
      }
      const out: GuideDraft = { id, section, title: draft.title.trim(), place: draft.place.trim(), body: draft.body.trim() };
      open = null;
      draft.title = draft.place = draft.body = '';
      state.onSave(out);
    });
    const actions = el('p', 'guide__actions');
    actions.append(save, cancel);
    f.append(title, place, body, actions);
    return f;
  }

  function render(): void {
    if (destroyed) return;
    root.replaceChildren();
    for (const group of groupGuideNotes(state.notes)) {
      const sec = el('details', 'guide__section card');
      sec.open = group.notes.length > 0 || open?.section === group.section;
      const sum = el('summary', 'guide__summary');
      sum.append(el('span', 'guide__label', group.label), el('span', 'guide__count', String(group.notes.length)));
      sec.appendChild(sum);
      sec.appendChild(el('p', 'muted guide__hint', group.hint));
      for (const note of group.notes) {
        if (open && open.id === note.id) {
          sec.appendChild(form(group.section, note.id));
          continue;
        }
        const card = el('article', 'guide__note');
        const head = el('h3', 'guide__title', note.title);
        if (note.place) head.appendChild(el('span', 'guide__place', note.place));
        card.appendChild(head);
        if (note.body) {
          const bodyEl = el('p', 'guide__body');
          setLinkedText(bodyEl, note.body);
          card.appendChild(bodyEl);
        }
        if (note.source === 'ai') card.appendChild(el('p', 'guide__source', 'Written by your AI from general knowledge. Check an official source before you rely on it; editing the note marks it reviewed.'));
        const edit = el('button', 'btn-tertiary', 'Edit');
        edit.type = 'button';
        edit.setAttribute('aria-label', 'Edit ' + note.title);
        edit.addEventListener('click', () => {
          open = { section: group.section, id: note.id };
          draft.title = note.title;
          draft.place = note.place;
          draft.body = note.body;
          render();
        });
        const del = el('button', 'btn-tertiary', 'Remove');
        del.type = 'button';
        del.setAttribute('aria-label', 'Remove ' + note.title);
        del.addEventListener('click', () => state.onRemove(note.id));
        const row = el('p', 'guide__actions');
        row.append(edit, del);
        card.appendChild(row);
        sec.appendChild(card);
      }
      if (open && open.id === null && open.section === group.section) {
        sec.appendChild(form(group.section, null));
      } else {
        const add = el('button', 'btn-secondary guide__add', 'Add a note');
        add.type = 'button';
        add.setAttribute('aria-label', 'Add a note to ' + group.label);
        add.addEventListener('click', () => {
          open = { section: group.section, id: null };
          draft.title = draft.place = draft.body = '';
          render();
        });
        sec.appendChild(add);
      }
      root.appendChild(sec);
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
      destroyed = true;
      root.remove();
    },
  };
}

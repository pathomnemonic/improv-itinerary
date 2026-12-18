// The Ghost Trails exchange section on the Trails screen: write a short note for each place on
// your route and copy it out to a friend, and load a friend's route as a ghost path over your own.
// Everything is a plain button, a text area or a field, so touch, mouse and keyboard work alike.
// All text is written with textContent: notes and place names come from other people.

import type { GhostTrail } from '../core/trails';
import { cityKey } from '../core/trails';
import {
  ghostOverlay,
  MAX_NOTE,
  overlapSummary,
  parseTrail,
  serializeTrail,
  type ReceivedTrail,
} from '../core/trail-exchange';

export const TRAIL_EXCHANGE_STRINGS = {
  shareHeading: 'Share this route',
  shareHelp: 'Add a note to any place if you like, then copy the route and send it to a friend. It carries cities, day numbers and your notes, nothing else.',
  noteLabel: (city: string) => 'Note for ' + city,
  notePlaceholder: 'Why go, or what to eat',
  copy: 'Copy route',
  copied: 'Copied. Paste it in a message.',
  copyFailed: 'Could not copy. Select the text below and copy it.',
  blocked: 'A note looks like personal details, so the route was not made. Edit the notes and try again.',
  loadHeading: 'Load a friend’s route',
  loadHelp: 'Paste a route a friend sent you. It shows as a ghost path next to yours and never changes your trip.',
  loadLabel: 'Pasted route',
  load: 'Show route',
  remove: 'Remove',
  savedHeading: 'Routes friends shared',
  noneSaved: 'No friend routes yet.',
  dayLabel: (a: number, b: number) => (a === b ? 'Day ' + a : 'Days ' + a + ' to ' + b),
  onYours: (a: number, b: number) => 'You are here ' + (a === b ? 'on day ' + a : 'on days ' + a + ' to ' + b),
  friendRoute: 'A friend’s route',
};
const S = TRAIL_EXCHANGE_STRINGS;

export interface TrailExchangeOptions {
  trail: GhostTrail;
  notes: Record<string, string>;
  received: { id: string; trail: ReceivedTrail }[];
  onSaveNote: (city: string, text: string) => void;
  onLoad: (trail: ReceivedTrail) => void;
  onRemove: (id: string) => void;
}

export function mount(container: HTMLElement, options: TrailExchangeOptions): { update: (o: TrailExchangeOptions) => void; destroy: () => void } {
  let state = options;
  const root = document.createElement('section');
  root.className = 'trail-ex';
  container.appendChild(root);
  const status = document.createElement('p');
  status.className = 'trail-ex__status muted';
  status.setAttribute('role', 'status');

  function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
    const e = document.createElement(tag);
    e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function shareSection(): HTMLElement {
    const sec = el('div', 'trail-ex__share');
    sec.appendChild(el('h4', 'trail-ex__h', S.shareHeading));
    sec.appendChild(el('p', 'muted', S.shareHelp));
    if (state.trail.stops.length === 0) return sec;
    for (const stop of state.trail.stops) {
      const row = el('label', 'trail-ex__note');
      row.appendChild(el('span', 'trail-ex__note-city', S.noteLabel(stop.city)));
      const input = document.createElement('input');
      input.type = 'text';
      input.maxLength = MAX_NOTE;
      input.placeholder = S.notePlaceholder;
      input.value = state.notes[cityKey(stop.city)] ?? '';
      input.setAttribute('autocomplete', 'off');
      input.addEventListener('change', () => state.onSaveNote(stop.city, input.value));
      row.appendChild(input);
      sec.appendChild(row);
    }
    const copy = el('button', 'btn-secondary trail-ex__copy', S.copy);
    copy.type = 'button';
    copy.addEventListener('click', () => {
      let text: string;
      try {
        text = serializeTrail(state.trail, state.notes);
      } catch {
        status.textContent = S.blocked;
        return;
      }
      const nav = (globalThis as { navigator?: { clipboard?: { writeText(t: string): Promise<void> } } }).navigator;
      if (nav?.clipboard) {
        nav.clipboard.writeText(text).then(
          () => (status.textContent = S.copied),
          () => (status.textContent = S.copyFailed),
        );
      } else status.textContent = S.copyFailed;
    });
    sec.append(copy);
    return sec;
  }

  function loadSection(): HTMLElement {
    const sec = el('div', 'trail-ex__load');
    sec.appendChild(el('h4', 'trail-ex__h', S.loadHeading));
    sec.appendChild(el('p', 'muted', S.loadHelp));
    const label = el('label', 'trail-ex__paste');
    label.appendChild(el('span', 'visually-hidden', S.loadLabel));
    const area = document.createElement('textarea');
    area.rows = 4;
    area.setAttribute('aria-label', S.loadLabel);
    area.setAttribute('autocomplete', 'off');
    label.appendChild(area);
    const go = el('button', 'btn-secondary trail-ex__go', S.load);
    go.type = 'button';
    go.addEventListener('click', () => {
      const r = parseTrail(area.value);
      if (!r.ok) {
        status.textContent = r.reason;
        return;
      }
      status.textContent = '';
      area.value = '';
      state.onLoad(r.trail);
    });
    sec.append(label, go);
    return sec;
  }

  function savedSection(): HTMLElement {
    const sec = el('div', 'trail-ex__saved');
    sec.appendChild(el('h4', 'trail-ex__h', S.savedHeading));
    if (state.received.length === 0) {
      sec.appendChild(el('p', 'muted', S.noneSaved));
      return sec;
    }
    for (const { id, trail } of state.received) {
      const card = el('article', 'trail-ex__ghost');
      const head = el('div', 'trail-ex__ghost-head');
      head.appendChild(el('h5', 'trail-ex__ghost-name', trail.name ?? S.friendRoute));
      const rm = el('button', 'btn-secondary trail-ex__remove', S.remove);
      rm.type = 'button';
      rm.setAttribute('aria-label', S.remove + ' ' + (trail.name ?? S.friendRoute));
      rm.addEventListener('click', () => state.onRemove(id));
      head.appendChild(rm);
      card.appendChild(head);
      const rows = ghostOverlay(state.trail, trail);
      card.appendChild(el('p', 'muted trail-ex__overlap', overlapSummary(rows)));
      const list = el('ol', 'trail-ex__stops');
      for (const row of rows) {
        const li = el('li', 'trail-ex__stop' + (row.mine ? ' is-shared' : ''));
        li.appendChild(el('span', 'trail-ex__days', S.dayLabel(row.stop.firstDay, row.stop.lastDay)));
        li.appendChild(el('span', 'trail-ex__city', row.stop.city));
        if (row.mine) li.appendChild(el('span', 'trail-ex__mine', S.onYours(row.mine.firstDay, row.mine.lastDay)));
        if (row.stop.note) li.appendChild(el('span', 'trail-ex__note-text', row.stop.note));
        list.appendChild(li);
      }
      card.appendChild(list);
      sec.appendChild(card);
    }
    return sec;
  }

  function render(): void {
    root.replaceChildren(shareSection(), loadSection(), status, savedSection());
  }
  render();
  return {
    update(next) {
      state = next;
      render();
    },
    destroy() {
      root.remove();
    },
  };
}

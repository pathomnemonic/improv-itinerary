// The map's time strip and card rail. With the map on, the day sheet opens with a thin strip
// that lays the day's stops out along the clock, and under it a rail of one card per stop that
// scrolls sideways and snaps. Choosing a card (tap, click, arrow keys) selects the stop and the
// map follows; choosing a pin on the map scrolls the rail to its card. Both are plain buttons,
// so touch, mouse and keyboard all work. The model is pure and tested; the mount only draws it.

import type { DayStop } from '../core/day-map';
import { minutesToLabel } from '../core/time';
import type { Item } from '../core/types';

export interface RailCard {
  itemId: string;
  number: number;
  title: string;
  /** "9:00 AM to 10:00 AM", "10:30 AM", or '' when the stop has no set time. */
  when: string;
  /** The leg to the next stop ("12 minutes · 1.4 km"), or ''. */
  leg: string;
  fixed: boolean;
  selected: boolean;
  label: string;
}

export interface StripSegment {
  itemId: string;
  number: number;
  /** 0 to 1 along the day's clock span. */
  from: number;
  to: number;
  fixed: boolean;
  selected: boolean;
}

export interface RailModel {
  cards: RailCard[];
  /** Empty when fewer than two stops have times: a strip of guesses would mislead. */
  strip: StripSegment[];
}

function whenFor(item: Item): string {
  if (item.startMin === null) return '';
  const start = minutesToLabel(item.startMin);
  if (item.endMin !== null && item.endMin !== item.startMin) return start + ' to ' + minutesToLabel(item.endMin);
  return start;
}

const MIN_SEGMENT = 0.035;

export function buildRailModel(
  stops: readonly DayStop[],
  legLabels: readonly (string | null)[],
  selectedId: string | null,
): RailModel {
  const cards: RailCard[] = stops.map((s, i) => {
    const when = whenFor(s.item);
    const leg = legLabels[i] ?? '';
    return {
      itemId: s.item.id,
      number: s.number,
      title: s.item.title,
      when,
      leg,
      fixed: s.fixed,
      selected: s.item.id === selectedId,
      label: s.number + ', ' + s.item.title + (when ? ', ' + when : ', no set time'),
    };
  });
  const timed = stops.filter((s) => s.item.startMin !== null);
  let strip: StripSegment[] = [];
  if (timed.length >= 2) {
    const ends = timed.map((s) => s.item.endMin ?? (s.item.startMin as number) + (s.durationMin ?? 30));
    const lo = Math.min(...timed.map((s) => s.item.startMin as number));
    const hi = Math.max(...ends);
    const span = Math.max(hi - lo, 1);
    strip = timed.map((s, i) => {
      const from = ((s.item.startMin as number) - lo) / span;
      const to = Math.max((ends[i] - lo) / span, from + MIN_SEGMENT);
      return { itemId: s.item.id, number: s.number, from, to: Math.min(to, 1), fixed: s.fixed, selected: s.item.id === selectedId };
    });
  }
  return { cards, strip };
}

/** The neighbouring card id for an arrow key, or null at an end. */
export function neighbourId(cards: readonly RailCard[], currentId: string | null, dir: -1 | 1): string | null {
  if (cards.length === 0) return null;
  const at = cards.findIndex((c) => c.itemId === currentId);
  if (at < 0) return cards[dir === 1 ? 0 : cards.length - 1].itemId;
  const next = at + dir;
  return next < 0 || next >= cards.length ? null : cards[next].itemId;
}

export interface MapRailHandle {
  update(model: RailModel): void;
  destroy(): void;
  element: HTMLElement;
}

export function mountMapRail(onSelect: (itemId: string) => void): MapRailHandle {
  const root = document.createElement('section');
  root.className = 'map-rail';
  root.setAttribute('aria-label', 'Stops on the map');
  const strip = document.createElement('div');
  strip.className = 'map-rail__strip';
  const rail = document.createElement('ol');
  rail.className = 'map-rail__cards';
  const prev = document.createElement('button');
  prev.type = 'button';
  prev.className = 'map-rail__nav map-rail__nav--prev';
  prev.setAttribute('aria-label', 'Previous stop');
  prev.textContent = '‹';
  const next = document.createElement('button');
  next.type = 'button';
  next.className = 'map-rail__nav map-rail__nav--next';
  next.setAttribute('aria-label', 'Next stop');
  next.textContent = '›';
  const wrap = document.createElement('div');
  wrap.className = 'map-rail__wrap';
  wrap.append(prev, rail, next);
  root.append(strip, wrap);

  let model: RailModel = { cards: [], strip: [] };
  const selectedId = (): string | null => model.cards.find((c) => c.selected)?.itemId ?? null;

  function draw(): void {
    root.hidden = model.cards.length === 0;
    strip.replaceChildren();
    strip.hidden = model.strip.length === 0;
    for (const seg of model.strip) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'map-rail__seg' + (seg.selected ? ' is-selected' : '') + (seg.fixed ? ' is-fixed' : '');
      b.style.left = (seg.from * 100).toFixed(2) + '%';
      b.style.width = ((seg.to - seg.from) * 100).toFixed(2) + '%';
      b.setAttribute('aria-label', 'Stop ' + seg.number);
      b.tabIndex = -1;
      b.addEventListener('click', () => onSelect(seg.itemId));
      strip.appendChild(b);
    }
    rail.replaceChildren();
    for (const c of model.cards) {
      const li = document.createElement('li');
      li.className = 'map-rail__item';
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'map-rail__card' + (c.selected ? ' is-selected' : '') + (c.fixed ? ' is-fixed' : '');
      b.dataset.itemId = c.itemId;
      b.setAttribute('aria-label', c.label);
      b.setAttribute('aria-current', c.selected ? 'true' : 'false');
      const num = document.createElement('span');
      num.className = 'map-rail__num';
      num.textContent = String(c.number);
      const title = document.createElement('span');
      title.className = 'map-rail__title';
      title.textContent = c.title;
      const when = document.createElement('span');
      when.className = 'map-rail__when';
      when.textContent = c.when || 'No set time';
      b.append(num, title, when);
      if (c.leg) {
        const leg = document.createElement('span');
        leg.className = 'map-rail__leg';
        leg.textContent = '→ ' + c.leg;
        b.appendChild(leg);
      }
      b.addEventListener('click', () => onSelect(c.itemId));
      li.appendChild(b);
      rail.appendChild(li);
    }
    prev.disabled = model.cards.length < 2;
    next.disabled = model.cards.length < 2;
    const sel = rail.querySelector<HTMLElement>('.is-selected');
    if (sel && typeof sel.scrollIntoView === 'function') sel.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }

  const step = (dir: -1 | 1): void => {
    const id = neighbourId(model.cards, selectedId(), dir);
    if (id) onSelect(id);
  };
  prev.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  rail.addEventListener('keydown', (e) => {
    const k = (e as KeyboardEvent).key;
    if (k !== 'ArrowLeft' && k !== 'ArrowRight') return;
    const id = neighbourId(model.cards, (document.activeElement as HTMLElement | null)?.dataset?.itemId ?? selectedId(), k === 'ArrowRight' ? 1 : -1);
    if (!id) return;
    e.preventDefault();
    onSelect(id);
    queueMicrotask(() => rail.querySelector<HTMLElement>('[data-item-id="' + id + '"]')?.focus());
  });

  return {
    element: root,
    update(m) {
      model = m;
      draw();
    },
    destroy() {
      root.remove();
    },
  };
}

// Drag a stop in time on a wide screen: grab the grip, move up or down, and a live line says what
// the move does to the stops either side. Release applies it as one undoable change. The stop
// editor stays as the keyboard and touch path; this is the mouse shortcut. Pure maths lives in
// core/retime-preview.ts; this module only wires pointers.

import { PX_PER_MIN } from './plan-timeline';
import { retimePreview } from '../core/retime-preview';
import type { Item } from '../core/types';

export interface RetimeOptions {
  itemsFor: (itemId: string) => Item[];
  onCommit: (itemId: string, startMin: number, endMin: number) => void;
}

export function attachRetimeDrag(root: HTMLElement, opts: RetimeOptions): () => void {
  let row: HTMLElement | null = null;
  let tip: HTMLElement | null = null;
  let itemId = '';
  let items: Item[] = [];
  let startY = 0;
  let baseStart = 0;
  let pid = -1;
  let last: ReturnType<typeof retimePreview> = null;

  const down = (e: PointerEvent): void => {
    const grip = (e.target as HTMLElement | null)?.closest?.('.plan-row__grip');
    if (!grip || e.button > 0) return;
    const li = (grip as HTMLElement).closest('li.plan-row') as HTMLElement | null;
    const id = li?.id.replace(/^item-/, '');
    if (!li || !id) return;
    items = opts.itemsFor(id);
    const me = items.find((i) => i.id === id);
    if (!me || me.startMin === null) return;
    row = li;
    itemId = id;
    baseStart = me.startMin;
    startY = e.clientY;
    pid = e.pointerId;
    li.classList.add('retime--dragging');
    tip = document.createElement('p');
    tip.className = 'retime-tip';
    tip.setAttribute('role', 'status');
    document.body.appendChild(tip);
    try {
      (grip as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* capture is a nicety */
    }
    e.preventDefault();
  };
  const move = (e: PointerEvent): void => {
    if (!row || e.pointerId !== pid) return;
    const dy = e.clientY - startY;
    row.style.transform = 'translateY(' + dy + 'px)';
    last = retimePreview(items, itemId, baseStart + dy / PX_PER_MIN);
    if (tip && last) {
      tip.textContent = last.words;
      tip.classList.toggle('retime-tip--no', !last.ok);
      tip.style.top = Math.max(8, e.clientY - 56) + 'px';
      tip.style.left = Math.min(window.innerWidth - 320, e.clientX + 24) + 'px';
    }
  };
  const finish = (e: PointerEvent, commit: boolean): void => {
    if (!row || e.pointerId !== pid) return;
    const r = row;
    row = null;
    r.classList.remove('retime--dragging');
    r.style.transform = '';
    tip?.remove();
    tip = null;
    const p = last;
    last = null;
    if (commit && p && p.ok && p.startMin !== baseStart) opts.onCommit(itemId, p.startMin, p.endMin);
  };
  const up = (e: PointerEvent): void => finish(e, true);
  const cancel = (e: PointerEvent): void => finish(e, false);
  root.addEventListener('pointerdown', down);
  root.addEventListener('pointermove', move);
  root.addEventListener('pointerup', up);
  root.addEventListener('pointercancel', cancel);
  return () => {
    root.removeEventListener('pointerdown', down);
    root.removeEventListener('pointermove', move);
    root.removeEventListener('pointerup', up);
    root.removeEventListener('pointercancel', cancel);
  };
}

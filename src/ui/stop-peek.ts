// Long-press peek on a stop (touch), right-click or the menu key (mouse,
// keyboard). A small card lifts with the stop's likeliest actions. On touch,
// keep the finger down, slide onto an action and let go to run it; or lift and
// tap. Actions click the buttons the row already holds, so nothing new to keep
// in step. Bookings only ever open.
import { peekActionsFor, type PeekAction } from '../core/peek-actions';
import type { Item } from '../core/types';
import { registerBackClose } from './modal';

const HOLD_MS = 450;
const SLOP = 10;
const LABEL: Record<PeekAction, string> = {
  'item-edit': 'Edit',
  'item-promote': 'Put on the day',
  'item-demote': 'Move to ideas',
  'item-drop': 'Remove',
};

export interface PeekMove {
  /** The days a stop can move to, in order. */
  days: (itemId: string) => { id: string; label: string }[];
  move: (itemId: string, dayId: string) => void;
}

export function attachStopPeek(root: HTMLElement, itemOf: (id: string) => Item | undefined, mover?: PeekMove): () => void {
  let card: HTMLElement | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let sx = 0;
  let sy = 0;
  let sliding = false;
  let heldId = '';
  let hotChip: HTMLElement | null = null;
  let strip: HTMLElement | null = null;
  let unregisterBack: (() => void) | null = null;

  const chipAt = (x: number, y: number): HTMLElement | null =>
    ((document.elementFromPoint(x, y) as HTMLElement | null)?.closest?.('.carry-days__day[data-day]') as HTMLElement | null) ?? null;
  const heat = (chip: HTMLElement | null): void => {
    if (chip === hotChip) return;
    hotChip?.classList.remove('carry-days__day--over');
    hotChip = chip;
    hotChip?.classList.add('carry-days__day--over');
  };

  const close = (): void => {
    card?.remove();
    card = null;
    sliding = false;
    heat(null);
    strip?.remove();
    strip = null;
    unregisterBack?.();
    unregisterBack = null;
  };

  const open = (li: HTMLElement, x: number, y: number, fromTouch: boolean): void => {
    close();
    const id = li.id.replace(/^item-/, '');
    heldId = id;
    const item = itemOf(id);
    if (!item) return;
    const has = new Set<string>();
    for (const a of Object.keys(LABEL)) if (li.querySelector('[data-action="' + a + '"]')) has.add(a);
    const actions = peekActionsFor(item, has);
    if (!actions.length) return;
    card = document.createElement('div');
    card.className = 'stop-peek';
    card.setAttribute('role', 'menu');
    card.setAttribute('aria-label', item.title);
    const title = document.createElement('p');
    title.className = 'stop-peek__title';
    title.textContent = item.title;
    card.appendChild(title);
    for (const a of actions) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'stop-peek__action' + (a === 'item-drop' ? ' stop-peek__action--quiet' : '');
      b.setAttribute('role', 'menuitem');
      b.dataset.peek = a;
      b.textContent = LABEL[a];
      b.addEventListener('click', () => {
        const src = li.querySelector('[data-action="' + a + '"]') as HTMLElement | null;
        close();
        src?.click();
      });
      card.appendChild(b);
    }
    if (mover && item.kind !== 'booking' && item.status === 'planned') {
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'stop-peek__action';
      more.setAttribute('role', 'menuitem');
      more.dataset.peek = 'move-day';
      more.textContent = 'Move to another day';
      more.addEventListener('click', () => {
        const days = mover.days(id).filter((d) => d.id !== item.dayId);
        card?.querySelectorAll('.stop-peek__action').forEach((b) => b.remove());
        for (const d of days) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'stop-peek__action';
          b.setAttribute('role', 'menuitem');
          b.textContent = d.label;
          b.addEventListener('click', () => {
            close();
            mover.move(id, d.id);
          });
          card?.appendChild(b);
        }
        (card?.querySelector('button') as HTMLElement | null)?.focus();
      });
      card.appendChild(more);
    }
    document.body.appendChild(card);
    // The system back button and gesture close the card first.
    unregisterBack = registerBackClose(close);
    const w = card.offsetWidth || 220;
    const left = Math.max(8, Math.min(x - w / 2, window.innerWidth - w - 8));
    card.style.left = left + 'px';
    card.style.top = Math.max(8, y - (card.offsetHeight || 140) - 12) + 'px';
    sliding = fromTouch;
    // Holding a stop on touch also lays a strip of the other days along the bottom, within thumb reach:
    // slide past the card onto one and let go to move the stop there.
    if (fromTouch && mover && item.kind !== 'booking' && item.status === 'planned') {
      const days = mover.days(id).filter((d) => d.id !== item.dayId);
      if (days.length) {
        strip = document.createElement('div');
        strip.className = 'carry-days';
        strip.setAttribute('aria-hidden', 'true');
        for (const d of days) {
          const c = document.createElement('div');
          c.className = 'carry-days__day';
          c.dataset.day = d.id;
          c.textContent = d.label;
          strip.appendChild(c);
        }
        document.body.appendChild(strip);
      }
    }
    (card.querySelector('button') as HTMLElement | null)?.focus();
  };

  const rowOf = (t: EventTarget | null): HTMLElement | null =>
    ((t as HTMLElement | null)?.closest?.('li.plan-row') as HTMLElement | null) ?? null;

  const down = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' || card) return;
    const li = rowOf(e.target);
    if (!li || (e.target as HTMLElement).closest('button,a,input,select,textarea,.plan-row__body')) return;
    sx = e.clientX;
    sy = e.clientY;
    clearTimeout(timer);
    timer = setTimeout(() => {
      open(li, sx, sy, true);
      if (card && navigator.vibrate) navigator.vibrate(12);
    }, HOLD_MS);
  };
  const move = (e: PointerEvent): void => {
    if (timer && Math.hypot(e.clientX - sx, e.clientY - sy) > SLOP) {
      clearTimeout(timer);
      timer = undefined;
    }
    if (card && sliding) {
      const hit = document.elementFromPoint(e.clientX, e.clientY);
      for (const b of Array.from(card.querySelectorAll('.stop-peek__action'))) b.classList.toggle('stop-peek__action--hot', b === hit);
      // Carry the stop past the card onto a day chip: let go there to move it to that day.
      const item = itemOf(heldId);
      const canMove = !!mover && !!item && item.kind !== 'booking' && item.status === 'planned';
      const chip = canMove ? chipAt(e.clientX, e.clientY) : null;
      heat(chip && chip.dataset.day !== item?.dayId ? chip : null);
    }
  };
  const up = (e: PointerEvent): void => {
    clearTimeout(timer);
    timer = undefined;
    if (card && sliding) {
      const hit = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      sliding = false;
      const chip = hotChip;
      strip?.remove();
      strip = null;
      heat(null);
      if (chip?.dataset.day && mover) {
        const day = chip.dataset.day;
        close();
        mover.move(heldId, day);
        return;
      }
      if (hit?.classList.contains('stop-peek__action')) hit.click();
    }
  };
  const menu = (e: Event): void => {
    const li = rowOf(e.target);
    if (!li || (e.target as HTMLElement).closest('input,textarea,select,.plan-row__body')) return;
    e.preventDefault();
    const m = e as MouseEvent;
    const r = li.getBoundingClientRect();
    open(li, m.clientX || r.left + r.width / 2, m.clientY || r.top + 8, false);
  };
  const key = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      if (card) {
        e.preventDefault();
        close();
      }
    } else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) menu(e);
  };
  const outside = (e: Event): void => {
    if (card && !(e.target as HTMLElement).closest?.('.stop-peek')) close();
  };

  // Once the card is up under a held finger the slide belongs to us, not to page scrolling; without this
  // the browser takes the touch over on the first move and cancels it.
  const hold = (e: TouchEvent): void => {
    if (sliding && e.cancelable) e.preventDefault();
  };
  root.addEventListener('touchmove', hold as EventListener, { passive: false });
  root.addEventListener('pointerdown', down as EventListener);
  root.addEventListener('pointermove', move as EventListener);
  root.addEventListener('pointerup', up as EventListener);
  root.addEventListener('pointercancel', up as EventListener);
  root.addEventListener('contextmenu', menu);
  document.addEventListener('keydown', key as EventListener);
  document.addEventListener('pointerdown', outside, true);
  return () => {
    close();
    root.removeEventListener('touchmove', hold as EventListener);
    root.removeEventListener('pointerdown', down as EventListener);
    root.removeEventListener('pointermove', move as EventListener);
    root.removeEventListener('pointerup', up as EventListener);
    root.removeEventListener('pointercancel', up as EventListener);
    root.removeEventListener('contextmenu', menu);
    document.removeEventListener('keydown', key as EventListener);
    document.removeEventListener('pointerdown', outside, true);
  };
}

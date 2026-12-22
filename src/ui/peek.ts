// Peek everywhere: the same hold-to-preview as a plan stop, for ideas, to-dos and
// packing lines. Touch: hold, slide onto an action, let go. Mouse: right click.
// Keyboard: the menu key or Shift+F10. Actions click the row's own buttons.
import { peekCardFor } from '../core/peek-card';
import { registerBackClose } from './modal';

const ROWS = 'li.idea-list__row, li.today-checks__item, li.packing__item';
const HOLD_MS = 450;
const SLOP = 10;

export function attachPeek(root: HTMLElement): () => void {
  let card: HTMLElement | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let sx = 0;
  let sy = 0;
  let sliding = false;
  let unBack: (() => void) | null = null;

  const close = (): void => {
    card?.remove();
    card = null;
    sliding = false;
    unBack?.();
    unBack = null;
  };

  const open = (li: HTMLElement, x: number, y: number, fromTouch: boolean): void => {
    close();
    const title = li.querySelector('[class*="__title"], strong, b, label, span')?.textContent ?? li.textContent ?? '';
    const meta = li.querySelector('[class*="__meta"], .muted, small')?.textContent ?? '';
    const btns = Array.from(li.querySelectorAll<HTMLElement>('button, a[href]')).filter((b) => !b.closest('.swipe-row__actions'));
    const peek = peekCardFor({
      title,
      meta,
      buttons: btns.map((b, index) => ({ label: b.getAttribute('aria-label') || b.textContent || '', index })),
    });
    if (!peek) return;
    card = document.createElement('div');
    card.className = 'stop-peek peek-card';
    card.setAttribute('role', 'menu');
    card.setAttribute('aria-label', peek.title);
    const t = document.createElement('p');
    t.className = 'stop-peek__title peek-card__title';
    t.textContent = peek.title;
    card.appendChild(t);
    if (peek.meta) {
      const m = document.createElement('p');
      m.className = 'peek-card__meta';
      m.textContent = peek.meta;
      card.appendChild(m);
    }
    for (const a of peek.actions) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'stop-peek__action';
      b.setAttribute('role', 'menuitem');
      b.textContent = a.label;
      b.addEventListener('click', () => {
        const src = btns[a.index];
        close();
        src?.click();
      });
      card.appendChild(b);
    }
    document.body.appendChild(card);
    unBack = registerBackClose(close);
    const w = card.offsetWidth || 220;
    card.style.left = Math.max(8, Math.min(x - w / 2, window.innerWidth - w - 8)) + 'px';
    card.style.top = Math.max(8, y - (card.offsetHeight || 120) - 12) + 'px';
    sliding = fromTouch;
    (card.querySelector('button') as HTMLElement | null)?.focus();
  };

  const rowOf = (t: EventTarget | null): HTMLElement | null => ((t as HTMLElement | null)?.closest?.(ROWS) as HTMLElement | null) ?? null;

  const down = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' || card) return;
    const li = rowOf(e.target);
    if (!li || (e.target as HTMLElement).closest('button,a,input,select,textarea')) return;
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
    }
  };
  const up = (e: PointerEvent): void => {
    clearTimeout(timer);
    timer = undefined;
    if (card && sliding) {
      const hit = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      sliding = false;
      if (hit?.classList.contains('stop-peek__action')) hit.click();
    }
  };
  const menu = (e: Event): void => {
    const li = rowOf(e.target);
    if (!li || (e.target as HTMLElement).closest('input,textarea,select')) return;
    e.preventDefault();
    const m = e as MouseEvent;
    const r = li.getBoundingClientRect();
    open(li, m.clientX || r.left + r.width / 2, m.clientY || r.top + 8, false);
  };
  const key = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && card) {
      e.preventDefault();
      close();
    } else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) menu(e);
  };
  const outside = (e: Event): void => {
    if (card && !(e.target as HTMLElement).closest?.('.peek-card')) close();
  };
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

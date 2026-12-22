// Long-press context menu for trip cards and vault document rows.
// Reuses the stop-peek rendering (the floating card of 44px actions)
// without forking stop-peek's own behavior.

const HOLD_MS = 450;
const SLOP = 10;

export interface LongPressAction {
  label: string;
  action: () => void;
  danger?: boolean;
}

export interface LongPressMenuOptions {
  /** CSS selector for the rows that carry the menu. */
  rowSelector: string;
  /** Given a row element, return its actions. Empty array means no menu. */
  actionsFor: (row: HTMLElement) => LongPressAction[];
  /** Optional: element to use as the visible affordance trigger (the three-dot button). */
  affordanceSelector?: string;
}

/** The visible "More" button a row carries so the menu does not depend on a long press or a context menu key. */
export function moreActionsButton(forTitle: string, dataAttr: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'row-more';
  b.setAttribute(dataAttr, '');
  b.setAttribute('aria-haspopup', 'menu');
  b.setAttribute('aria-label', 'More actions for ' + (forTitle.trim() || 'this stop'));
  b.textContent = '\u22EF';
  return b;
}

export function attachLongPressMenu(
  root: HTMLElement,
  options: LongPressMenuOptions,
): () => void {
  let card: HTMLElement | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let sx = 0;
  let sy = 0;
  let sliding = false;

  const close = (): void => {
    card?.remove();
    card = null;
    sliding = false;
  };

  const open = (row: HTMLElement, x: number, y: number, fromTouch: boolean): void => {
    close();
    const actions = options.actionsFor(row);
    if (!actions.length) return;
    card = document.createElement('div');
    card.className = 'stop-peek';
    card.setAttribute('role', 'menu');
    for (const a of actions) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'stop-peek__action' + (a.danger ? ' stop-peek__action--quiet' : '');
      b.setAttribute('role', 'menuitem');
      b.textContent = a.label;
      b.addEventListener('click', () => {
        close();
        a.action();
      });
      card.appendChild(b);
    }
    document.body.appendChild(card);
    const w = card.offsetWidth || 220;
    const left = Math.max(8, Math.min(x - w / 2, window.innerWidth - w - 8));
    card.style.left = left + 'px';
    card.style.top = Math.max(8, y - (card.offsetHeight || 100) - 12) + 'px';
    sliding = fromTouch;
    (card.querySelector('button') as HTMLElement | null)?.focus();
  };

  const rowOf = (t: EventTarget | null): HTMLElement | null =>
    ((t as HTMLElement | null)?.closest?.(options.rowSelector) as HTMLElement | null) ?? null;

  const down = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' || card) return;
    const row = rowOf(e.target);
    if (!row) return;
    if ((e.target as HTMLElement).closest('button,a,input,select,textarea')) return;
    sx = e.clientX;
    sy = e.clientY;
    clearTimeout(timer);
    timer = setTimeout(() => {
      open(row, sx, sy, true);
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
      for (const b of Array.from(card.querySelectorAll('.stop-peek__action'))) {
        b.classList.toggle('stop-peek__action--hot', b === hit);
      }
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
    const row = rowOf(e.target);
    if (!row) return;
    e.preventDefault();
    const m = e as MouseEvent;
    const r = row.getBoundingClientRect();
    open(row, m.clientX || r.left + r.width / 2, m.clientY || r.top + 8, false);
  };

  const key = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && card) {
      e.preventDefault();
      close();
      return;
    }
    // Keyboard route to the same menu: the ContextMenu key or Shift+F10 on a focused row.
    if (!card && (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) {
      const row = rowOf(e.target);
      if (!row) return;
      e.preventDefault();
      const r = row.getBoundingClientRect();
      open(row, r.left + r.width / 2, r.top + 8, false);
      return;
    }
    // Arrow keys move within an open menu.
    if (card && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      const items = Array.from(card.querySelectorAll<HTMLElement>('.stop-peek__action'));
      if (!items.length) return;
      e.preventDefault();
      const at = items.indexOf(document.activeElement as HTMLElement);
      const next = e.key === 'ArrowDown' ? (at + 1) % items.length : (at <= 0 ? items.length - 1 : at - 1);
      items[next].focus();
    }
  };

  const outside = (e: Event): void => {
    if (card && !(e.target as HTMLElement).closest?.('.stop-peek')) close();
  };

  // Visible affordance: a three-dot button that opens the menu without long-press
  if (options.affordanceSelector) {
    root.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest?.(options.affordanceSelector!) as HTMLElement | null;
      if (!btn) return;
      const row = rowOf(btn);
      if (!row) return;
      e.stopPropagation();
      const r = btn.getBoundingClientRect();
      open(row, r.left + r.width / 2, r.bottom, false);
    });
  }

  root.addEventListener('pointerdown', down as EventListener);
  root.addEventListener('pointermove', move as EventListener);
  root.addEventListener('pointerup', up as EventListener);
  root.addEventListener('pointercancel', up as EventListener);
  root.addEventListener('contextmenu', menu);
  const doc = root.ownerDocument ?? document;
  const docCanListen =
    typeof doc?.addEventListener === 'function' && typeof doc?.removeEventListener === 'function';
  if (docCanListen) {
    doc.addEventListener('keydown', key as EventListener);
    doc.addEventListener('pointerdown', outside, true);
  }

  return () => {
    close();
    root.removeEventListener('pointerdown', down as EventListener);
    root.removeEventListener('pointermove', move as EventListener);
    root.removeEventListener('pointerup', up as EventListener);
    root.removeEventListener('pointercancel', up as EventListener);
    root.removeEventListener('contextmenu', menu);
    if (docCanListen) {
      doc.removeEventListener('keydown', key as EventListener);
      doc.removeEventListener('pointerdown', outside, true);
    }
  };
}

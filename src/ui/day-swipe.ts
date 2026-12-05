// One continuous day: swipe the Today headline sideways to look ahead one
// day (left) or come back to today (right). It drives the same two buttons
// the quick bar already has, so the rules about peeking stay in one place.
// Mouse drag works too; the keyboard uses the arrow keys (shortcuts.ts).

import { swipeAxis } from './swipe-row';

export const DAY_SWIPE_PX = 72;

/** Pure: which way a finished horizontal drag means. */
export function daySwipeDirection(dx: number): 'next' | 'back' | null {
  if (dx <= -DAY_SWIPE_PX) return 'next';
  if (dx >= DAY_SWIPE_PX) return 'back';
  return null;
}

export function attachDaySwipe(root: HTMLElement): () => void {
  let startX = 0;
  let startY = 0;
  let active = false;
  let id = -1;
  const down = (e: PointerEvent): void => {
    const t = e.target as HTMLElement | null;
    if (!t?.closest?.('.today-header')) return;
    if (t.closest('button, a, input, select, textarea')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    active = true;
    id = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
  };
  const up = (e: PointerEvent): void => {
    if (!active || e.pointerId !== id) return;
    active = false;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (swipeAxis(dx, dy) !== 'x') return;
    const dir = daySwipeDirection(dx);
    if (!dir) return;
    const sel = dir === 'next' ? '[data-action="today-peek"]' : '[data-action="today-peek-back"]';
    root.querySelector<HTMLElement>(sel)?.click();
  };
  const cancel = (): void => {
    active = false;
  };
  root.addEventListener('pointerdown', down);
  root.addEventListener('pointerup', up);
  root.addEventListener('pointercancel', cancel);
  return () => {
    root.removeEventListener('pointerdown', down);
    root.removeEventListener('pointerup', up);
    root.removeEventListener('pointercancel', cancel);
  };
}

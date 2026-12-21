// One continuous day: swipe the Today headline sideways to look ahead one
// day (left) or come back to today (right). It drives the same two buttons
// the quick bar already has, so the rules about peeking stay in one place.
// Mouse drag works too; the keyboard uses the arrow keys (shortcuts.ts).
//
// A7: The header moves with the drag and settles on release, so the
// gesture is discoverable while it is happening.

import { swipeAxis } from './swipe-row';

export const DAY_SWIPE_PX = 72;

/** Resistance past the threshold, same feel as swipe rows. */
function daySwipeDamp(dx: number): number {
  const abs = Math.abs(dx);
  if (abs <= DAY_SWIPE_PX) return dx;
  const extra = (abs - DAY_SWIPE_PX) * 0.35;
  return Math.sign(dx) * (DAY_SWIPE_PX + extra);
}

/** Pure: which way a finished horizontal drag means. */
export function daySwipeDirection(dx: number): 'next' | 'back' | null {
  if (dx <= -DAY_SWIPE_PX) return 'next';
  if (dx >= DAY_SWIPE_PX) return 'back';
  return null;
}

/** Things that already own a sideways drag or a tap; a day swipe never starts on them. */
export const DAY_SWIPE_EXCLUDE =
  'button, a, input, select, textarea, summary, [role="slider"], [draggable="true"], .swipe-row, .scrubber, ' +
  '.map-rail, .plan-day-rail, .trip-ribbon, .map-digest__strip, .maplibregl-map, .leaflet-container, ' +
  '.day-map, [data-drag-handle], [data-reorder-handle]';

/**
 * Where a day swipe may begin. The header always counts (any pointer). The
 * rest of the Today body counts for touch and pen only (a mouse drag there
 * selects text), and only when the page really is the day view, which is the
 * page that carries the peek buttons.
 */
export function daySwipeStartsHere(target: Element, pointerType: string, root: ParentNode): boolean {
  if (target.closest(DAY_SWIPE_EXCLUDE)) return false;
  if (target.closest('.today-header')) return true;
  if (pointerType === 'mouse') return false;
  return !!root.querySelector('[data-action="today-peek"], [data-action="today-peek-back"]');
}

export function attachDaySwipe(root: HTMLElement): () => void {
  let startX = 0;
  let startY = 0;
  let active = false;
  let id = -1;
  let axis: 'x' | 'y' | 'undecided' = 'undecided';

  const getHeader = (): HTMLElement | null =>
    root.querySelector('.today-header') as HTMLElement | null;

  const setOffset = (px: number): void => {
    const h = getHeader();
    if (!h) return;
    if (px === 0) {
      h.style.transform = '';
      h.style.transition = '';
    } else {
      h.style.transition = 'none';
      h.style.transform = 'translateX(' + px + 'px)';
    }
  };

  const settle = (): void => {
    const h = getHeader();
    if (!h) return;
    h.style.transition = 'transform 0.2s ease-out';
    h.style.transform = '';
    // Clean up after transition
    const cleanup = (): void => {
      h.style.transition = '';
      h.removeEventListener('transitionend', cleanup);
    };
    h.addEventListener('transitionend', cleanup);
  };

  const down = (e: PointerEvent): void => {
    const t = e.target as HTMLElement | null;
    if (!t?.closest) return;
    if (!daySwipeStartsHere(t, e.pointerType, root)) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    active = true;
    axis = 'undecided';
    id = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
  };

  const move = (e: PointerEvent): void => {
    if (!active || e.pointerId !== id) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (axis === 'undecided') {
      axis = swipeAxis(dx, dy);
    }
    if (axis !== 'x') return;
    setOffset(daySwipeDamp(dx));
  };

  const up = (e: PointerEvent): void => {
    if (!active || e.pointerId !== id) return;
    active = false;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    // Settle the header back
    settle();
    if (swipeAxis(dx, dy) !== 'x') return;
    const dir = daySwipeDirection(dx);
    if (!dir) return;
    const sel = dir === 'next' ? '[data-action="today-peek"]' : '[data-action="today-peek-back"]';
    root.querySelector<HTMLElement>(sel)?.click();
  };

  const cancel = (): void => {
    if (!active) return;
    active = false;
    settle();
  };

  root.addEventListener('pointerdown', down);
  root.addEventListener('pointermove', move);
  root.addEventListener('pointerup', up);
  root.addEventListener('pointercancel', cancel);
  return () => {
    root.removeEventListener('pointerdown', down);
    root.removeEventListener('pointermove', move);
    root.removeEventListener('pointerup', up);
    root.removeEventListener('pointercancel', cancel);
    // Clear any residual transform
    const h = getHeader();
    if (h) {
      h.style.transform = '';
      h.style.transition = '';
    }
  };
}

// Swipe rows: drag a row sideways to act on it. Right completes,
// left snoozes or removes. One shared component so every list (Checklist,
// Packing, Today to-dos, Ideas) moves the same way. The buttons stay in
// the row as the keyboard and screen reader path; the swipe is the touch
// shortcut, never the only way.
//
// Pure decision helpers are exported for tests; attachSwipe is the thin
// pointer-event wiring on top.

import { primaryConfirmHaptic, tickHaptic } from '../services/haptics-capacitor';

export type SwipeDecision = 'right' | 'left' | 'none';

/** Fraction of the row width a drag must pass to count as a swipe. */
export const SWIPE_COMMIT_FRACTION = 0.35;
/** Distance (px) that also commits, so narrow rows are not too stubborn. */
export const SWIPE_COMMIT_PX = 96;
/** Movement before the gesture picks an axis. */
export const SWIPE_AXIS_LOCK_PX = 8;

/** Which axis a gesture belongs to, once it has moved far enough to say. */
export function swipeAxis(dx: number, dy: number): 'x' | 'y' | 'undecided' {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (Math.max(ax, ay) < SWIPE_AXIS_LOCK_PX) return 'undecided';
  // Horizontal needs to clearly win so vertical scrolling is never stolen.
  return ax > ay * 1.5 ? 'x' : 'y';
}

/** Whether releasing at this offset commits an action. */
export function swipeDecision(dx: number, width: number): SwipeDecision {
  const limit = Math.min(width * SWIPE_COMMIT_FRACTION, SWIPE_COMMIT_PX);
  if (dx >= limit) return 'right';
  if (dx <= -limit) return 'left';
  return 'none';
}

/** Resistance past the commit point, so the row feels like it has weight. */
export function swipeDamp(dx: number, width: number): number {
  const limit = Math.min(width * SWIPE_COMMIT_FRACTION, SWIPE_COMMIT_PX);
  const abs = Math.abs(dx);
  if (abs <= limit) return dx;
  const extra = (abs - limit) * 0.35;
  return Math.sign(dx) * (limit + extra);
}

export interface SwipeOptions {
  /** Called when the row is released past the threshold to the right. */
  onRight?: () => void;
  /** Called when the row is released past the threshold to the left. */
  onLeft?: () => void;
  /** Left-handed: the physical directions swap, so a drag left runs onRight
   *  (the finishing action) and a drag right runs onLeft. */
  mirror?: boolean;
}

export interface SwipeHandle {
  destroy: () => void;
}

function reducedMotion(): boolean {
  try {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/**
 * Make `row` swipeable. The row gets class swipe-row and the data
 * attribute data-swipe="right|left|idle" while dragging, which the
 * stylesheet uses to colour the revealed edge.
 */
export function attachSwipe(row: HTMLElement, options: SwipeOptions): SwipeHandle {
  row.classList.add('swipe-row');
  let startX = 0;
  let startY = 0;
  let active = false;
  let axis: 'x' | 'y' | 'undecided' = 'undecided';
  let pointerId = -1;
  let dx = 0;
  let crossed = false;

  const setOffset = (value: number): void => {
    const phys = value * sign;
    row.style.transform = phys === 0 ? '' : 'translateX(' + phys + 'px)';
    row.dataset.swipe = phys > 0 ? 'right' : phys < 0 ? 'left' : 'idle';
  };

  if (options.mirror) row.dataset.mirror = 'on';
  const sign = options.mirror ? -1 : 1;
  const finish = (commit: SwipeDecision): void => {
    const width = row.getBoundingClientRect().width || 1;
    const animate = !reducedMotion();
    row.classList.remove('swipe-row--dragging');
    if (commit === 'none') {
      setOffset(0);
      return;
    }
    const handler = commit === 'right' ? options.onRight : options.onLeft;
    if (handler) void primaryConfirmHaptic();
    if (!handler) {
      setOffset(0);
      return;
    }
    if (animate) {
      row.classList.add('swipe-row--leaving');
      row.style.transform = 'translateX(' + (commit === 'right' ? width : -width) * sign + 'px)';
      row.style.opacity = '0';
      window.setTimeout(() => handler(), 180);
    } else {
      handler();
    }
  };

  const onDown = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // Never start a swipe from a control: taps on buttons stay taps.
    // A plan row's face is its summary, so a drag may start there: the
    // axis lock below keeps scrolls and taps (which still toggle the
    // row) exactly as they were, and only a clearly horizontal drag
    // becomes a swipe.
    const t = e.target as HTMLElement | null;
    if (t?.closest('button, a, input, select, textarea')) return;
    if (t?.closest('summary') && !row.classList.contains('plan-row')) return;
    active = true;
    axis = 'undecided';
    pointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    dx = 0;
    crossed = false;
  };

  const onMove = (e: PointerEvent): void => {
    if (!active || e.pointerId !== pointerId) return;
    const mx = (e.clientX - startX) * sign;
    const my = e.clientY - startY;
    if (axis === 'undecided') {
      axis = swipeAxis(mx, my);
      if (axis === 'x') {
        row.classList.add('swipe-row--dragging');
        try {
          row.setPointerCapture(pointerId);
        } catch {
          /* capture is a nicety */
        }
      }
    }
    if (axis !== 'x') return;
    const width = row.getBoundingClientRect().width || 1;
    dx = swipeDamp(mx, width);
    setOffset(dx);
    // One light tick as the drag crosses the commit point, and again if it
    // comes back: the finger feels where "let go now" begins.
    const nowCrossed = swipeDecision(dx, width) !== 'none';
    if (nowCrossed !== crossed) {
      crossed = nowCrossed;
      void tickHaptic();
    }
  };

  const onUp = (e: PointerEvent): void => {
    if (!active || e.pointerId !== pointerId) return;
    active = false;
    if (axis !== 'x') return;
    const width = row.getBoundingClientRect().width || 1;
    finish(swipeDecision(dx, width));
  };

  const onCancel = (): void => {
    if (!active) return;
    active = false;
    row.classList.remove('swipe-row--dragging');
    setOffset(0);
  };

  row.addEventListener('pointerdown', onDown);
  row.addEventListener('pointermove', onMove);
  row.addEventListener('pointerup', onUp);
  row.addEventListener('pointercancel', onCancel);

  return {
    destroy() {
      row.removeEventListener('pointerdown', onDown);
      row.removeEventListener('pointermove', onMove);
      row.removeEventListener('pointerup', onUp);
      row.removeEventListener('pointercancel', onCancel);
      row.classList.remove('swipe-row', 'swipe-row--dragging', 'swipe-row--leaving');
      row.style.transform = '';
      row.style.opacity = '';
      delete row.dataset.swipe;
      delete row.dataset.mirror;
    },
  };
}

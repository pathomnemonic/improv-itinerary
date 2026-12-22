// A bottom sheet with three snap points (peek, half, full): the map
// day view's list lives in one, so the map stays the stage and the
// day is one drag away. Pure snap math is exported for tests; the
// attach function wires pointer drag, a flick, and the keyboard
// (Enter or Space on the handle steps peek, half, full, peek).

// 'quarter' leaves the top quarter of the sheet's height as map: where
// the day opens when the map and the day share one screen.
import { playHaptic } from '../services/haptics-capacitor';

export type SnapName = 'peek' | 'half' | 'quarter' | 'full';
export const SNAPS: readonly SnapName[] = ['peek', 'half', 'quarter', 'full'];

export function snapOffsets(sheetHeight: number, peekHeight = 168, topInset = 0): Record<SnapName, number> {
  const h = Math.max(0, sheetHeight);
  return { full: topInset, quarter: Math.round(h * 0.25), half: Math.round(h * 0.5), peek: Math.max(0, Math.round(h - Math.min(peekHeight, h))) };
}

// Where a release lands: the offset the sheet would reach if it kept
// its velocity for 180ms, snapped to the nearest point.
export function nearestSnap(
  offset: number,
  velocityPxPerMs: number,
  offsets: Record<SnapName, number>,
  snaps: readonly SnapName[] = SNAPS,
): SnapName {
  const projected = offset + velocityPxPerMs * 180;
  let best: SnapName = snaps[0] ?? 'peek';
  let bestD = Infinity;
  for (const n of snaps) {
    const d = Math.abs(offsets[n] - projected);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best;
}

export function nextSnap(current: SnapName, snaps: readonly SnapName[] = SNAPS): SnapName {
  const i = snaps.indexOf(current);
  return snaps[(i + 1) % snaps.length]!;
}

/** The three detents of the day canvas: glance (the map with a strip), list (map on top, the day
 *  below) and detail (the day fills the screen). Today, Plan day and Journey all use these. */
export const DAY_DETENTS: readonly SnapName[] = ['peek', 'quarter', 'full'];
export const DETENT_LABEL: Record<SnapName, string> = { peek: 'glance', half: 'half', quarter: 'list', full: 'detail' };

export type DragOwner = 'sheet' | 'scroll';

/** One rule for who owns a vertical drag that starts on the sheet body.
 *  Finger up: the sheet rises until it is at detail, then the content scrolls.
 *  Finger down: the content scrolls until it is back at the top; at detail and at the top the
 *  sheet comes down to list. At list a pull down is left alone: it opens Adjust my day. */
export function dragOwner(dx: number, dy: number, snap: SnapName, scrollTop: number): DragOwner {
  if (Math.abs(dy) < Math.abs(dx) * 1.2) return 'scroll';
  if (dy < 0) return snap === 'full' ? 'scroll' : 'sheet';
  return snap === 'full' && scrollTop <= 0 ? 'sheet' : 'scroll';
}

export interface SheetHandle {
  snap: (name: SnapName) => void;
  current: () => SnapName;
  destroy: () => void;
}

export function attachSheetDrag(sheet: HTMLElement, handle: HTMLElement, initial: SnapName = 'half', peekHeight = 168, onSnap?: (name: SnapName, visiblePx: number) => void, topInsetArg: number | (() => number) = 0, snaps: readonly SnapName[] = SNAPS, bodyDrag = false): SheetHandle {
  const insetNow = (): number => (typeof topInsetArg === 'function' ? topInsetArg() : topInsetArg);
  let current: SnapName = initial;
  let dragging = false;
  let startY = 0;
  let startOffset = 0;
  let lastY = 0;
  let lastT = 0;
  let velocity = 0;
  const offsets = (): Record<SnapName, number> => snapOffsets((sheet.getBoundingClientRect?.().height ?? 0) || sheet.offsetHeight || 0, peekHeight, insetNow());
  const apply = (px: number): void => sheet.style.setProperty('--sheet-y', px + 'px');
  const snap = (name: SnapName): void => {
    current = name;
    sheet.dataset.snap = name;
    void playHaptic('tick');
    const o = offsets();
    apply(o[name]);
    const h = (sheet.getBoundingClientRect?.().height ?? 0) || sheet.offsetHeight || 0;
    onSnap?.(name, Math.max(0, h - o[name]));
    handle.setAttribute('aria-label', 'Resize the day panel: ' + (name === 'full' ? 'detail, fully open' : name === 'quarter' ? 'list, map on top' : name === 'half' ? 'half open' : 'glance, map only'));
  };
  const down = (e: PointerEvent): void => {
    dragging = true;
    startY = lastY = e.clientY;
    lastT = e.timeStamp;
    startOffset = offsets()[current];
    velocity = 0;
    sheet.classList.add('sheet--dragging');
    try {
      handle.setPointerCapture(e.pointerId);
    } catch {
      // Capture is a nicety.
    }
  };
  const move = (e: PointerEvent): void => {
    if (!dragging) return;
    const o = offsets();
    const next = Math.min(o.peek, Math.max(insetNow(), startOffset + (e.clientY - startY)));
    const dt = Math.max(1, e.timeStamp - lastT);
    velocity = (e.clientY - lastY) / dt;
    lastY = e.clientY;
    lastT = e.timeStamp;
    apply(next);
  };
  const up = (): void => {
    if (!dragging) return;
    dragging = false;
    sheet.classList.remove('sheet--dragging');
    // A tap (barely any travel) steps to the next stop.
    if (Math.abs(lastY - startY) < 4) {
      snap(nextSnap(current, snaps));
      return;
    }
    const current0 = parseFloat(sheet.style.getPropertyValue('--sheet-y')) || 0;
    snap(nearestSnap(current0, velocity, offsets(), snaps));
  };
  const key = (e: KeyboardEvent): void => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      snap(nextSnap(current, snaps));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      snap(snaps[Math.min(snaps.length - 1, Math.max(0, snaps.indexOf(current)) + 1)]!);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      snap(snaps[Math.max(0, snaps.indexOf(current) - 1)]!);
    }
  };
  handle.addEventListener('pointerdown', down);
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', up);
  handle.addEventListener('pointercancel', up);
  handle.addEventListener('keydown', key);
  // A drag that starts on the body (touch): one rule decides whether the sheet or the content moves.
  let t: { x: number; y: number; owner: DragOwner | null; start: number; lastY: number; lastT: number; v: number } | null = null;
  const tstart = (e: TouchEvent): void => {
    const p = e.touches[0];
    const target = e.target as Element | null;
    if (!p || e.touches.length !== 1 || target?.closest?.('input, select, textarea, [data-no-sheet-drag], .day-map, .map-rail')) { t = null; return; }
    t = { x: p.clientX, y: p.clientY, owner: null, start: offsets()[current], lastY: p.clientY, lastT: e.timeStamp, v: 0 };
  };
  const tmove = (e: TouchEvent): void => {
    const p = e.touches[0];
    if (!t || !p) return;
    const dx = p.clientX - t.x;
    const dy = p.clientY - t.y;
    if (t.owner === null) {
      if (Math.hypot(dx, dy) < 8) return;
      t.owner = dragOwner(dx, dy, current, sheet.scrollTop);
      if (t.owner === 'sheet') { dragging = true; sheet.classList.add('sheet--dragging'); }
    }
    if (t.owner !== 'sheet') return;
    if (e.cancelable) e.preventDefault();
    const o = offsets();
    apply(Math.min(o.peek, Math.max(insetNow(), t.start + dy)));
    t.v = (p.clientY - t.lastY) / Math.max(1, e.timeStamp - t.lastT);
    t.lastY = p.clientY;
    t.lastT = e.timeStamp;
  };
  const tend = (): void => {
    if (t?.owner === 'sheet') {
      dragging = false;
      sheet.classList.remove('sheet--dragging');
      const y = parseFloat(sheet.style.getPropertyValue('--sheet-y')) || 0;
      snap(nearestSnap(y, t.v, offsets(), snaps));
    }
    t = null;
  };
  const bodyOk = (): boolean => bodyDrag && !(typeof matchMedia === 'function' && matchMedia('(min-width: 1000px)').matches);
  const tstartG = (e: TouchEvent): void => { if (bodyOk()) tstart(e); };
  if (bodyDrag) {
    sheet.addEventListener('touchstart', tstartG, { passive: true });
    sheet.addEventListener('touchmove', tmove, { passive: false });
    sheet.addEventListener('touchend', tend);
    sheet.addEventListener('touchcancel', tend);
  }
  snap(initial);
  return {
    snap,
    current: () => current,
    destroy() {
      if (bodyDrag) {
        sheet.removeEventListener('touchstart', tstartG);
        sheet.removeEventListener('touchmove', tmove);
        sheet.removeEventListener('touchend', tend);
        sheet.removeEventListener('touchcancel', tend);
      }
      handle.removeEventListener('pointerdown', down);
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      handle.removeEventListener('keydown', key);
    },
  };
}

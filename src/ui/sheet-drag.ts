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
): SnapName {
  const projected = offset + velocityPxPerMs * 180;
  let best: SnapName = 'peek';
  let bestD = Infinity;
  for (const n of SNAPS) {
    const d = Math.abs(offsets[n] - projected);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best;
}

export function nextSnap(current: SnapName): SnapName {
  return SNAPS[(SNAPS.indexOf(current) + 1) % SNAPS.length];
}

export interface SheetHandle {
  snap: (name: SnapName) => void;
  current: () => SnapName;
  destroy: () => void;
}

export function attachSheetDrag(sheet: HTMLElement, handle: HTMLElement, initial: SnapName = 'half', peekHeight = 168, onSnap?: (name: SnapName, visiblePx: number) => void, topInset = 0): SheetHandle {
  let current: SnapName = initial;
  let dragging = false;
  let startY = 0;
  let startOffset = 0;
  let lastY = 0;
  let lastT = 0;
  let velocity = 0;
  const offsets = (): Record<SnapName, number> => snapOffsets((sheet.getBoundingClientRect?.().height ?? 0) || sheet.offsetHeight || 0, peekHeight, topInset);
  const apply = (px: number): void => sheet.style.setProperty('--sheet-y', px + 'px');
  const snap = (name: SnapName): void => {
    current = name;
    sheet.dataset.snap = name;
    void playHaptic('tick');
    const o = offsets();
    apply(o[name]);
    const h = (sheet.getBoundingClientRect?.().height ?? 0) || sheet.offsetHeight || 0;
    onSnap?.(name, Math.max(0, h - o[name]));
    handle.setAttribute('aria-label', 'Resize the day panel: ' + (name === 'full' ? 'fully open' : name === 'quarter' ? 'map on top' : name === 'half' ? 'half open' : 'peeking'));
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
    const next = Math.min(o.peek, Math.max(topInset, startOffset + (e.clientY - startY)));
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
      snap(nextSnap(current));
      return;
    }
    const current0 = parseFloat(sheet.style.getPropertyValue('--sheet-y')) || 0;
    snap(nearestSnap(current0, velocity, offsets()));
  };
  const key = (e: KeyboardEvent): void => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      snap(nextSnap(current));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      snap(current === 'peek' ? 'half' : current === 'half' ? 'quarter' : 'full');
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      snap(current === 'full' ? 'quarter' : current === 'quarter' ? 'half' : 'peek');
    }
  };
  handle.addEventListener('pointerdown', down);
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', up);
  handle.addEventListener('pointercancel', up);
  handle.addEventListener('keydown', key);
  snap(initial);
  return {
    snap,
    current: () => current,
    destroy() {
      handle.removeEventListener('pointerdown', down);
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      handle.removeEventListener('keydown', key);
    },
  };
}

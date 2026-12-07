// Pinch the itinerary to zoom between the overview (titles and times only)
// and the detail (notes and previews too). Ctrl and wheel, or the plus and
// minus keys on the zoom buttons' behalf, do the same for mouse and keyboard.
import { distance, zoomFromPinch, type Zoom } from '../core/pinch';

let zoom: Zoom = 'detail';

function apply(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>('.plan-days').forEach((el) => {
    if (zoom === 'overview') el.setAttribute('data-zoom', 'overview');
    else el.removeAttribute('data-zoom');
  });
}

export function attachPinchZoom(root: HTMLElement): () => void {
  const points = new Map<number, { x: number; y: number }>();
  let start = 0;
  const set = (z: Zoom): void => {
    zoom = z;
    apply(root);
  };
  const down = (e: PointerEvent): void => {
    if (e.pointerType !== 'touch' || !(e.target as HTMLElement).closest?.('.plan-days')) return;
    points.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (points.size === 2) {
      const [a, b] = [...points.values()];
      start = distance(a, b);
    }
  };
  const up = (e: PointerEvent): void => {
    if (points.size === 2 && points.has(e.pointerId)) {
      points.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const [a, b] = [...points.values()];
      const next = zoomFromPinch(start, distance(a, b), zoom);
      if (next) set(next);
    }
    points.delete(e.pointerId);
  };
  const wheel = (e: WheelEvent): void => {
    if (!e.ctrlKey || !(e.target as HTMLElement).closest?.('.plan-days')) return;
    e.preventDefault();
    set(e.deltaY > 0 ? 'overview' : 'detail');
  };
  const refresh = (): void => apply(root);
  root.addEventListener('pointerdown', down as EventListener);
  root.addEventListener('pointerup', up as EventListener);
  root.addEventListener('pointercancel', up as EventListener);
  root.addEventListener('wheel', wheel as EventListener, { passive: false });
  const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(refresh) : null;
  mo?.observe(root, { childList: true, subtree: false });
  return () => mo?.disconnect();
}

/** A plain button for mouse, keyboard and screen readers: flips the zoom. */
export function toggleZoom(root: HTMLElement): Zoom {
  zoom = zoom === 'detail' ? 'overview' : 'detail';
  apply(root);
  return zoom;
}

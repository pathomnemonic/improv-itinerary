// Pull down on Today to open Adjust my day: at the top of the page, drag down
// past the threshold and let go. It presses the same button the screen shows,
// so mouse and keyboard users just use that button.
const PULL_PX = 90;

export function pullDownDistance(startY: number, y: number, scrollTop: number): number {
  if (scrollTop > 0) return 0;
  return Math.max(0, y - startY);
}

export function attachPullDown(root: HTMLElement, selector: string): () => void {
  let startY = 0;
  let startX = 0;
  let tracking = false;
  const down = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse') return;
    const t = e.target as HTMLElement | null;
    if (!t?.closest?.('.today-header, .today-shell') || t.closest('button, a, input, select, textarea, .day-map, .journey')) return;
    tracking = true;
    startY = e.clientY;
    startX = e.clientX;
  };
  const up = (e: PointerEvent): void => {
    if (!tracking) return;
    tracking = false;
    const top = (document.scrollingElement?.scrollTop ?? 0) + (document.documentElement?.scrollTop ?? 0) > 0 ? 1 : 0;
    const dy = pullDownDistance(startY, e.clientY, top);
    if (dy < PULL_PX || Math.abs(e.clientX - startX) > dy / 2) return;
    (root.querySelector(selector) as HTMLElement | null)?.click();
  };
  root.addEventListener('pointerdown', down as EventListener);
  root.addEventListener('pointerup', up as EventListener);
  root.addEventListener('pointercancel', () => (tracking = false));
  return () => {
    root.removeEventListener('pointerdown', down as EventListener);
    root.removeEventListener('pointerup', up as EventListener);
  };
}

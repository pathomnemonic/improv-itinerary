// A bar that stays out of the way: it hides while the page scrolls down and
// comes back the moment the traveler scrolls up (or reaches the top), so search
// and view switching are always one flick away. Pure decision, thin wiring.
export function barShouldShow(prevY: number, y: number, current: boolean, threshold = 8): boolean {
  if (y <= 48) return true;
  if (y > prevY + threshold) return false;
  if (y < prevY - threshold) return true;
  return current;
}

/** Toggles data-hidden on matching elements as the window scrolls. Returns detach. */
export function attachScrollBar(win: Window, root: HTMLElement, selector: string): () => void {
  let prev = win.scrollY;
  let shown = true;
  const onScroll = (): void => {
    const y = win.scrollY;
    const next = barShouldShow(prev, y, shown);
    prev = y;
    if (next === shown) return;
    shown = next;
    for (const el of Array.from(root.querySelectorAll<HTMLElement>(selector))) {
      if (shown) el.removeAttribute('data-hidden');
      else el.setAttribute('data-hidden', '');
    }
  };
  win.addEventListener('scroll', onScroll, { passive: true });
  return () => win.removeEventListener('scroll', onScroll);
}

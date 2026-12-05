// Motion with meaning: ticking something off should feel like finishing it.
// A tick on a to-do, a checklist row or a packing item first plays a short
// "done" fill on the row, then the app does what it was going to do. The
// action is never lost or doubled: the original click is held for one beat
// and replayed once. Reduced motion skips the beat entirely.

import { primaryConfirmHaptic } from '../services/haptics-capacitor';

const TRIGGER = '.today-checks__complete, .packing__toggle, .checks-row .today-checks__complete';
const ROW = 'li';
export const COMPLETE_BEAT_MS = 220;

function reduced(): boolean {
  try {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function attachCompleteMotion(root: HTMLElement): () => void {
  const replaying = new WeakSet<Element>();
  const onClick = (e: Event): void => {
    const target = e.target as HTMLElement | null;
    const btn = target?.closest?.(TRIGGER) as HTMLElement | null;
    if (!btn || replaying.has(btn) || reduced()) return;
    const row = btn.closest(ROW) as HTMLElement | null;
    if (!row) return;
    // Reopening or un-ticking plays no celebration.
    if (btn.getAttribute('aria-pressed') === 'true' || /reopen|undo|put back/i.test(btn.textContent ?? '')) return;
    e.preventDefault();
    e.stopPropagation();
    row.classList.add('row--completing');
    void primaryConfirmHaptic();
    window.setTimeout(() => {
      replaying.add(btn);
      btn.click();
    }, COMPLETE_BEAT_MS);
  };
  root.addEventListener('click', onClick, true);
  return () => root.removeEventListener('click', onClick, true);
}

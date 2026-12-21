// A form in a bottom sheet over a scrim, the way every other phone app edits something. One helper
// so the stop editor and the later action sheets share the same chrome, focus contract, swipe down
// to dismiss, Escape, and the system back button (the sheet registers with the overlay stack).
import { attachOverlayBehavior, registerBackClose } from './modal';
import { growFrom, growKeyframes, worthGrowing } from '../core/sheet-grow';

export interface FormSheet {
  root: HTMLElement;
  panel: HTMLElement;
  close: () => void;
}

export function openFormSheet(opts: { title: string; bodyHtml: string; className?: string; opener?: HTMLElement | null; onClose?: () => void }): FormSheet {
  const root = document.createElement('div');
  root.className = 'sheet form-sheet' + (opts.className ? ' ' + opts.className : '');
  const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
  root.innerHTML =
    '<div class="sheet__scrim" data-sheet-scrim></div>' +
    '<div class="sheet__panel" role="dialog" aria-modal="true" aria-label="' + esc(opts.title) + '">' +
    '<div class="sheet__handle" aria-hidden="true"></div><h2 class="form-sheet__title">' + esc(opts.title) + '</h2>' +
    opts.bodyHtml +
    '</div>';
  document.body.appendChild(root);
  const panel = root.querySelector('.sheet__panel') as HTMLElement;
  let closed = false;
  let overlay: { close: () => void } | null = null;
  let unregister: (() => void) | null = null;
  const close = (): void => {
    if (closed) return;
    closed = true;
    unregister?.();
    overlay?.close();
    root.remove();
    opts.onClose?.();
  };
  growFromOpener(panel, opts.opener ?? null);
  overlay = attachOverlayBehavior(panel, { onClose: close, opener: opts.opener ?? null });
  unregister = registerBackClose(close);
  root.querySelector('[data-sheet-scrim]')?.addEventListener('click', close);
  return { root, panel, close };
}

/** B6: the panel grows out of the card that opened it. Skipped under reduced motion or without an opener. */
function growFromOpener(panel: HTMLElement, opener: HTMLElement | null): void {
  if (!opener || typeof panel.animate !== 'function') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const o = opener.getBoundingClientRect();
  const p = panel.getBoundingClientRect();
  if (!worthGrowing(o, window.innerHeight)) return;
  const g = growFrom(o, p);
  if (!g) return;
  panel.animate(growKeyframes(g), { duration: 320, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1)' });
}

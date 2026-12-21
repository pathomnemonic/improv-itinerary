// A transient toast for confirmations with no undo: "Copied", "Saved",
// validation errors. No action button, no undo. Disappears after a few
// seconds. Lives on document.body so a re-render never removes it.
// One toast at a time: a new one replaces the previous.

export const TOAST_MS = 4000;

export interface ToastOptions {
  message: string;
  ms?: number;
}

interface ActiveToast {
  el: HTMLElement;
  timer: ReturnType<typeof setTimeout>;
}

let active: ActiveToast | null = null;

export function dismissToast(): void {
  if (!active) return;
  clearTimeout(active.timer);
  active.el.remove();
  active = null;
}

export function showToast(opts: ToastOptions): void {
  dismissToast();
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  el.textContent = opts.message;
  document.body.append(el);
  const timer = setTimeout(() => {
    el.remove();
    if (active && active.el === el) active = null;
  }, opts.ms ?? TOAST_MS);
  active = { el, timer };
}

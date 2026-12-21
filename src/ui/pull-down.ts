// Pull down on Today to open Adjust my day. At the top of the page, drag down:
// the space the pull opens shows "Adjust my day", turns to "Release to open"
// once the pull is far enough, and the screen opens only when the finger lets
// go past that point. Letting go short of it, or pulling back up, closes the
// space and nothing opens. It presses the same button the screen shows, so
// mouse and keyboard users just use that button.
import { tickHaptic } from '../services/haptics-capacitor';

/** How far to pull, in pixels, before letting go opens the screen. */
export const PULL_PX = 90;
/** The most the revealed space ever opens. */
const REVEAL_MAX = 76;

export type PullState = 'idle' | 'pulling' | 'armed';

export function pullDownDistance(startY: number, y: number, scrollTop: number): number {
  if (scrollTop > 0) return 0;
  return Math.max(0, y - startY);
}

/** What the pull looks like: the state, and how much space it has opened (damped, capped). */
export function pullView(dy: number, dx = 0): { state: PullState; reveal: number } {
  if (dy <= 0 || Math.abs(dx) > dy / 2) return { state: 'idle', reveal: 0 };
  const reveal = Math.min(REVEAL_MAX, Math.round(dy * 0.8));
  return { state: dy >= PULL_PX ? 'armed' : 'pulling', reveal };
}

function revealHtml(): string {
  return (
    '<div class="pull-reveal" aria-hidden="true" data-pull="idle">' +
    '<span class="pull-reveal__label">Adjust my day</span>' +
    '<span class="pull-reveal__hint">Pull a little more</span>' +
    '</div>'
  );
}

export function attachPullDown(root: HTMLElement, selector: string): () => void {
  let startY = 0;
  let startX = 0;
  let tracking = false;
  let armed = false;
  let el: HTMLElement | null = null;

  const pageTop = (): number => (document.scrollingElement?.scrollTop ?? 0) + (document.documentElement?.scrollTop ?? 0);
  const onToday = (): boolean => root.querySelector('#today-header, .today-shell') !== null;

  const ensure = (): HTMLElement => {
    if (el && el.isConnected) return el;
    const wrap = document.createElement('div');
    wrap.innerHTML = revealHtml();
    el = wrap.firstElementChild as HTMLElement;
    document.body.appendChild(el);
    return el;
  };
  const paint = (state: PullState, reveal: number): void => {
    const node = ensure();
    node.dataset.pull = state;
    node.style.setProperty('--pull-reveal', reveal + 'px');
    const hint = node.querySelector('.pull-reveal__hint');
    if (hint) hint.textContent = state === 'armed' ? 'Release to open' : 'Pull a little more';
  };
  const close = (): void => {
    armed = false;
    if (el) {
      el.dataset.pull = 'idle';
      el.style.setProperty('--pull-reveal', '0px');
    }
  };

  const start = (e: TouchEvent): void => {
    tracking = false;
    if (e.touches.length !== 1 || !onToday() || pageTop() > 0) return;
    const t = e.target as HTMLElement | null;
    if (!t?.closest || t.closest('button, a, input, select, textarea, .day-map, .journey, [data-no-pull]')) return;
    tracking = true;
    startY = e.touches[0].clientY;
    startX = e.touches[0].clientX;
  };
  const move = (e: TouchEvent): void => {
    if (!tracking) return;
    const touch = e.touches[0];
    const dy = pullDownDistance(startY, touch.clientY, pageTop());
    const v = pullView(dy, touch.clientX - startX);
    if (v.state === 'idle') {
      if (dy === 0 && touch.clientY < startY) tracking = false; // went up: a normal scroll
      close();
      return;
    }
    if (e.cancelable) e.preventDefault(); // the pull is ours, not the browser's refresh
    const nowArmed = v.state === 'armed';
    if (nowArmed && !armed) void tickHaptic();
    armed = nowArmed;
    paint(v.state, v.reveal);
  };
  const end = (e: TouchEvent): void => {
    if (!tracking) return;
    tracking = false;
    const touch = e.changedTouches[0];
    const dy = pullDownDistance(startY, touch.clientY, pageTop());
    const open = pullView(dy, touch.clientX - startX).state === 'armed';
    close();
    if (open) (root.querySelector(selector) as HTMLElement | null)?.click();
  };
  const cancel = (): void => {
    tracking = false;
    close();
  };

  root.addEventListener('touchstart', start as EventListener, { passive: true });
  root.addEventListener('touchmove', move as EventListener, { passive: false });
  root.addEventListener('touchend', end as EventListener);
  root.addEventListener('touchcancel', cancel);
  return () => {
    root.removeEventListener('touchstart', start as EventListener);
    root.removeEventListener('touchmove', move as EventListener);
    root.removeEventListener('touchend', end as EventListener);
    root.removeEventListener('touchcancel', cancel);
    el?.remove();
  };
}

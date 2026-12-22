// Swipe in from the left edge to go back from a pushed screen. The screen follows the finger, and
// a second touch during the spring catches it where it is, so the motion is never a fixed clip.
// Keyboard and mouse: browser back, Alt+Left and the back buttons already on each screen.
import { edgeAxis, edgeBackCommits, edgeBackProgress, isPushedRoute, startsAtEdge } from '../core/edge-back';
import { tabIndexForHash } from './nav-direction';

const SETTLE_MS = 220;

export function attachEdgeBack(root: HTMLElement, goBack: () => void): () => void {
  let el: HTMLElement | null = null;
  let sx = 0;
  let sy = 0;
  let base = 0;
  let lastX = 0;
  let lastT = 0;
  let v = 0;
  let mode: 'idle' | 'armed' | 'drag' = 'idle';
  let timer: ReturnType<typeof setTimeout> | undefined;
  const reduced = (): boolean => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const width = (): number => window.innerWidth || 390;

  const currentX = (n: HTMLElement): number => {
    const m = /matrix\(([^)]+)\)/.exec(getComputedStyle(n).transform || '');
    return m ? parseFloat(m[1].split(',')[4]) || 0 : 0;
  };
  const place = (n: HTMLElement, x: number): void => {
    n.style.transition = 'none';
    n.style.transform = 'translateX(' + Math.max(0, x) + 'px)';
    n.style.boxShadow = '-8px 0 24px rgb(0 0 0 / ' + (0.18 * (1 - edgeBackProgress(x, width()))).toFixed(3) + ')';
  };
  const clear = (n: HTMLElement): void => {
    n.style.transition = '';
    n.style.transform = '';
    n.style.boxShadow = '';
  };
  const settle = (n: HTMLElement, to: number, done: () => void): void => {
    clearTimeout(timer);
    if (reduced()) {
      done();
      return;
    }
    n.style.transition = 'transform ' + SETTLE_MS + 'ms cubic-bezier(.2,.8,.2,1)';
    n.style.transform = 'translateX(' + to + 'px)';
    timer = setTimeout(done, SETTLE_MS + 20);
  };

  const down = (e: TouchEvent): void => {
    const t = e.touches[0];
    const main = root.querySelector('main') as HTMLElement | null;
    // A touch while the screen is still springing home catches it.
    const catching = !!main && mode === 'idle' && main.style.transform !== '' && currentX(main) > 1;
    if (!main || e.touches.length !== 1) return;
    if (!catching && (!startsAtEdge(t.clientX) || !isPushedRoute(location.hash, tabIndexForHash))) return;
    clearTimeout(timer);
    el = main;
    base = catching ? currentX(main) : 0;
    if (catching) place(main, base);
    sx = t.clientX - (catching ? base : 0);
    sy = t.clientY;
    lastX = t.clientX;
    lastT = e.timeStamp;
    v = 0;
    mode = catching ? 'drag' : 'armed';
  };
  const move = (e: TouchEvent): void => {
    if (mode === 'idle' || !el) return;
    const t = e.touches[0];
    const dx = t.clientX - sx;
    if (mode === 'armed') {
      const axis = edgeAxis(dx, t.clientY - sy);
      if (axis === 'undecided') return;
      if (axis === 'other') {
        mode = 'idle';
        el = null;
        return;
      }
      mode = 'drag';
    }
    if (e.cancelable) e.preventDefault();
    const dt = e.timeStamp - lastT;
    if (dt > 0) v = (t.clientX - lastX) / dt;
    lastX = t.clientX;
    lastT = e.timeStamp;
    place(el, dx);
  };
  const up = (): void => {
    if (mode !== 'drag' || !el) {
      mode = 'idle';
      el = null;
      return;
    }
    const n = el;
    const dx = Math.max(0, lastX - sx);
    mode = 'idle';
    el = null;
    if (edgeBackCommits(dx, v, width())) {
      settle(n, width(), () => {
        goBack();
        // The router replaces the screen; clear in case the same node survives.
        setTimeout(() => clear(n), 60);
      });
    } else {
      settle(n, 0, () => clear(n));
    }
  };

  document.addEventListener('touchstart', down, { passive: true });
  document.addEventListener('touchmove', move, { passive: false });
  document.addEventListener('touchend', up);
  document.addEventListener('touchcancel', up);
  return () => {
    clearTimeout(timer);
    document.removeEventListener('touchstart', down);
    document.removeEventListener('touchmove', move);
    document.removeEventListener('touchend', up);
    document.removeEventListener('touchcancel', up);
  };
}

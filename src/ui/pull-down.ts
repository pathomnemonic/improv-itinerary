// Pull down on Today to open Adjust my day: at the top of the page, drag down
// past the threshold and let go. It presses the same button the screen shows,
// so mouse and keyboard users just use that button.
//
// A7 feedback (the fleet's half): while pulling, the page follows the finger
// with damping and an "Adjust my day" label reveals in the space the pull
// creates. Nothing fires mid pull; the action fires only on release past the
// threshold. Releasing short of it, or pulling back up, closes the space.
//
// Input (the other half): touch events, not pointer events. A browser takes a
// vertical touch drag at the top of a page for its own pan or refresh and
// cancels the pointer stream, so pointer events never delivered the pull on a
// real touch screen (checked in Chromium with touch input). A touchmove that
// is cancelable lets us keep the drag. Past the threshold the label gains a
// "Release to open" line and the phone ticks once.
import { tickHaptic } from '../services/haptics-capacitor';

export const PULL_PX = 90;

/** Damping factor: past halfway the pull gets heavier. */
export function pullDamp(raw: number): number {
  if (raw <= 0) return 0;
  const half = PULL_PX / 2;
  if (raw <= half) return raw;
  return half + (raw - half) * 0.4;
}

export function pullDownDistance(startY: number, y: number, scrollTop: number): number {
  if (scrollTop > 0) return 0;
  return Math.max(0, y - startY);
}

/** Progress from 0 to 1 based on damped distance toward the threshold. */
export function pullProgress(damped: number): number {
  if (damped <= 0) return 0;
  return Math.min(1, damped / PULL_PX);
}

/** A mostly sideways drag is a swipe, not a pull. */
export function isPull(dy: number, dx: number): boolean {
  return dy > 0 && Math.abs(dx) <= dy / 2;
}

export function attachPullDown(root: HTMLElement, selector: string): () => void {
  let startY = 0;
  let startX = 0;
  let tracking = false;
  let armed = false;
  let indicator: HTMLElement | null = null;

  const pageTop = (): number => (document.scrollingElement?.scrollTop ?? 0) + (document.documentElement?.scrollTop ?? 0);
  const onToday = (): boolean => root.querySelector('#today-header, .today-header, .today-shell') !== null;

  const ensureIndicator = (): HTMLElement => {
    if (indicator) return indicator;
    indicator = document.createElement('div');
    indicator.className = 'pull-down-indicator';
    indicator.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.className = 'pull-down-indicator__label';
    label.textContent = 'Adjust my day';
    label.dataset.hint = 'Keep pulling';
    indicator.appendChild(label);
    indicator.style.opacity = '0';
    // Insert at the top of the today shell or body
    const shell = root.querySelector('.today-header, .today-shell');
    if (shell && shell.parentElement) {
      shell.parentElement.insertBefore(indicator, shell);
    } else {
      root.insertBefore(indicator, root.firstChild);
    }
    return indicator;
  };

  const clearVisuals = (): void => {
    armed = false;
    if (indicator) {
      indicator.style.opacity = '0';
      indicator.style.height = '0px';
      indicator.style.transition = 'opacity 0.2s ease-out, height 0.2s ease-out';
      const el = indicator;
      setTimeout(() => el.remove(), 220);
      indicator = null;
    }
  };

  const applyVisuals = (damped: number, progress: number, isArmed: boolean): void => {
    // The indicator is the space the pull creates: it grows in the page flow,
    // pushing the day down with the finger, and carries the label.
    const ind = ensureIndicator();
    ind.style.transition = 'none';
    ind.style.height = damped + 'px';
    ind.style.opacity = String(Math.min(1, progress * 1.5));
    ind.style.transform = '';
    ind.dataset.armed = isArmed ? 'true' : 'false';
    const label = ind.querySelector('.pull-down-indicator__label') as HTMLElement | null;
    if (label) label.dataset.hint = isArmed ? 'Release to open' : 'Keep pulling';
  };

  const down = (e: TouchEvent): void => {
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
    const raw = pullDownDistance(startY, touch.clientY, pageTop());
    if (!isPull(raw, touch.clientX - startX)) {
      // Dragged up, or sideways: a normal scroll or swipe, and no pull.
      if (touch.clientY < startY) tracking = false;
      clearVisuals();
      return;
    }
    if (e.cancelable) e.preventDefault(); // the pull is ours, not the browser's
    const damped = pullDamp(raw);
    const nowArmed = raw >= PULL_PX;
    if (nowArmed && !armed) void tickHaptic();
    armed = nowArmed;
    applyVisuals(damped, pullProgress(damped), nowArmed);
  };

  const up = (e: TouchEvent): void => {
    if (!tracking) return;
    tracking = false;
    const touch = e.changedTouches[0];
    const dy = pullDownDistance(startY, touch.clientY, pageTop());
    const open = dy >= PULL_PX && isPull(dy, touch.clientX - startX);
    clearVisuals();
    if (open) (root.querySelector(selector) as HTMLElement | null)?.click();
  };

  const cancel = (): void => {
    if (!tracking) return;
    tracking = false;
    clearVisuals();
  };

  root.addEventListener('touchstart', down as EventListener, { passive: true });
  root.addEventListener('touchmove', move as EventListener, { passive: false });
  root.addEventListener('touchend', up as EventListener);
  root.addEventListener('touchcancel', cancel as EventListener);
  return () => {
    root.removeEventListener('touchstart', down as EventListener);
    root.removeEventListener('touchmove', move as EventListener);
    root.removeEventListener('touchend', up as EventListener);
    root.removeEventListener('touchcancel', cancel as EventListener);
    clearVisuals();
  };
}

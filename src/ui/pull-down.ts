// Pull down on Today to open Adjust my day: at the top of the page, drag down
// past the threshold and let go. It presses the same button the screen shows,
// so mouse and keyboard users just use that button.
//
// A7: While pulling, the page follows the finger with damping and an
// "Adjust my day" label reveals progressively in the space the pull
// creates. Nothing fires mid pull; the action fires only on release
// past the threshold, exactly as before. Exit is as easy as entry.

export const PULL_PX = 90;

/** Damping factor: past halfway the pull gets heavier. */
function pullDamp(raw: number): number {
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

export function attachPullDown(root: HTMLElement, selector: string): () => void {
  let startY = 0;
  let startX = 0;
  let tracking = false;
  let pointerId = -1;
  let indicator: HTMLElement | null = null;
  let target: HTMLElement | null = null;

  const ensureIndicator = (): HTMLElement => {
    if (indicator) return indicator;
    indicator = document.createElement('div');
    indicator.className = 'pull-down-indicator';
    indicator.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.className = 'pull-down-indicator__label';
    label.textContent = 'Adjust my day';
    indicator.appendChild(label);
    indicator.style.opacity = '0';
    indicator.style.transform = 'translateY(-100%)';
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
    if (target) {
      target.style.transform = '';
      target.style.transition = '';
      target = null;
    }
    if (indicator) {
      indicator.style.opacity = '0';
      indicator.style.transform = 'translateY(-100%)';
      indicator.style.transition = 'opacity 0.2s ease-out, transform 0.2s ease-out';
      const el = indicator;
      setTimeout(() => el.remove(), 220);
      indicator = null;
    }
  };

  const applyVisuals = (damped: number, progress: number): void => {
    if (!target) {
      target = root.querySelector('.today-header, .today-shell') as HTMLElement | null;
    }
    if (target) {
      target.style.transition = 'none';
      target.style.transform = damped > 0 ? 'translateY(' + damped + 'px)' : '';
    }
    const ind = ensureIndicator();
    ind.style.transition = 'none';
    ind.style.opacity = String(Math.min(1, progress * 1.5));
    ind.style.transform = 'translateY(' + (-100 + progress * 100) + '%)';
  };

  const down = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse') return;
    const t = e.target as HTMLElement | null;
    if (!t?.closest?.('.today-header, .today-shell') || t.closest('button, a, input, select, textarea, .day-map, .journey')) return;
    tracking = true;
    pointerId = e.pointerId;
    startY = e.clientY;
    startX = e.clientX;
  };

  const move = (e: PointerEvent): void => {
    if (!tracking || e.pointerId !== pointerId) return;
    const scrollTop = (document.scrollingElement?.scrollTop ?? 0) + (document.documentElement?.scrollTop ?? 0);
    const raw = pullDownDistance(startY, e.clientY, scrollTop > 0 ? 1 : 0);
    // If horizontal movement exceeds vertical, do not pull
    if (Math.abs(e.clientX - startX) > raw / 2 && raw > 0) return;
    const damped = pullDamp(raw);
    const progress = pullProgress(damped);
    if (damped > 0) {
      applyVisuals(damped, progress);
    }
  };

  const up = (e: PointerEvent): void => {
    if (!tracking || e.pointerId !== pointerId) return;
    tracking = false;
    const top = (document.scrollingElement?.scrollTop ?? 0) + (document.documentElement?.scrollTop ?? 0) > 0 ? 1 : 0;
    const dy = pullDownDistance(startY, e.clientY, top);
    clearVisuals();
    if (dy < PULL_PX || Math.abs(e.clientX - startX) > dy / 2) return;
    (root.querySelector(selector) as HTMLElement | null)?.click();
  };

  const cancel = (): void => {
    if (!tracking) return;
    tracking = false;
    clearVisuals();
  };

  root.addEventListener('pointerdown', down as EventListener);
  root.addEventListener('pointermove', move as EventListener);
  root.addEventListener('pointerup', up as EventListener);
  root.addEventListener('pointercancel', cancel as EventListener);
  return () => {
    root.removeEventListener('pointerdown', down as EventListener);
    root.removeEventListener('pointermove', move as EventListener);
    root.removeEventListener('pointerup', up as EventListener);
    root.removeEventListener('pointercancel', cancel as EventListener);
    clearVisuals();
  };
}

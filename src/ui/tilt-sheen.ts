// The pass sheen: foil, grain and a shadow that follow the way the phone is
// held (device orientation) or where a mouse is over the card. It writes four
// CSS variables on each matching card and nothing else; the look lives in the
// stylesheet. Nothing is asked of the person: if the browser needs a
// permission to report orientation (iOS), no reading arrives and the card
// keeps its level look. With reduced motion the card stays level always.
import { NEUTRAL_TILT, sheenFor, smoothTilt, tiltFromOrientation, tiltFromPointer, type Tilt } from '../core/tilt';

export interface TiltSheenOptions {
  /** Injected for tests. Default window.matchMedia. */
  reducedMotion?: () => boolean;
  raf?: (cb: () => void) => number;
  cancelRaf?: (id: number) => void;
}

function apply(el: HTMLElement, t: Tilt): void {
  const s = sheenFor(t);
  el.style.setProperty('--sheen-band', String(s.band));
  el.style.setProperty('--sheen-shadow-x', s.shadowX + 'px');
  el.style.setProperty('--sheen-shadow-y', s.shadowY + 'px');
  el.style.setProperty('--sheen-strength', String(s.strength));
}

/** Attach the sheen to every element under `root` matching `selector`.
 *  Returns a cleanup. Safe to call again after the cards are redrawn. */
export function attachTiltSheen(root: HTMLElement, selector: string, options: TiltSheenOptions = {}): () => void {
  const reduced =
    options.reducedMotion ?? (() => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const raf = options.raf ?? ((cb: () => void) => requestAnimationFrame(cb));
  const cancelRaf = options.cancelRaf ?? ((id: number) => cancelAnimationFrame(id));
  const cards = (): HTMLElement[] => Array.from(root.querySelectorAll<HTMLElement>(selector));

  if (typeof root.querySelectorAll !== 'function') return () => undefined;
  cards().forEach((c) => apply(c, NEUTRAL_TILT));
  // No window (a server render or a bare test DOM) or reduced motion: level cards only.
  if (typeof window === 'undefined' || typeof root.addEventListener !== 'function' || reduced()) return () => undefined;

  let current: Tilt = NEUTRAL_TILT;
  let target: Tilt = NEUTRAL_TILT;
  let rest: { beta: number; gamma: number } | null = null;
  let frame = 0;

  const step = (): void => {
    frame = 0;
    current = smoothTilt(current, target);
    // The pointer sets its own card; the sensor moves all of them together.
    for (const c of cards()) if (!c.dataset.sheenHover) apply(c, current);
    if (Math.abs(current.x - target.x) + Math.abs(current.y - target.y) > 0.003) frame = raf(step);
  };
  const kick = (): void => {
    if (!frame) frame = raf(step);
  };

  const onOrientation = (e: Event): void => {
    const o = e as DeviceOrientationEvent;
    if (typeof o.beta !== 'number' || typeof o.gamma !== 'number') return;
    // The way the phone is first held is level, so tilting from there is what counts.
    rest ??= { beta: o.beta, gamma: o.gamma };
    target = tiltFromOrientation(o.beta, o.gamma, rest);
    kick();
  };
  const onPointer = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') return;
    const card = (e.target as HTMLElement | null)?.closest?.<HTMLElement>(selector);
    if (!card || !root.contains(card)) return;
    card.dataset.sheenHover = '1';
    const r = card.getBoundingClientRect();
    apply(card, tiltFromPointer(e.clientX, e.clientY, r));
  };
  const onLeave = (e: PointerEvent): void => {
    const card = (e.target as HTMLElement | null)?.closest?.<HTMLElement>(selector);
    if (!card) return;
    delete card.dataset.sheenHover;
    apply(card, current);
  };

  window.addEventListener('deviceorientation', onOrientation);
  root.addEventListener('pointermove', onPointer as EventListener);
  root.addEventListener('pointerout', onLeave as EventListener);
  return () => {
    if (frame) cancelRaf(frame);
    window.removeEventListener('deviceorientation', onOrientation);
    root.removeEventListener('pointermove', onPointer as EventListener);
    root.removeEventListener('pointerout', onLeave as EventListener);
  };
}

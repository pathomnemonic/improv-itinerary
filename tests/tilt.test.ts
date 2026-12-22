// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { NEUTRAL_TILT, sheenFor, smoothTilt, tiltFromOrientation, tiltFromPointer } from '../src/core/tilt';
import { attachTiltSheen } from '../src/ui/tilt-sheen';

describe('tilt maths', () => {
  it('reads a level phone as no tilt, relative to how it was first held', () => {
    expect(tiltFromOrientation(40, 5, { beta: 40, gamma: 5 })).toEqual({ x: 0, y: 0 });
    expect(tiltFromOrientation(52.5, 5, { beta: 40, gamma: 5 }).y).toBeCloseTo(0.5);
  });
  it('clamps a wild reading and ignores a missing one', () => {
    expect(tiltFromOrientation(500, -500)).toEqual({ x: -1, y: 1 });
    expect(tiltFromOrientation(null, 3)).toEqual(NEUTRAL_TILT);
    expect(tiltFromOrientation(Number.NaN, 3)).toEqual(NEUTRAL_TILT);
  });
  it('reads a pointer over a box: centre level, edges full', () => {
    const box = { left: 10, top: 10, width: 100, height: 50 };
    expect(tiltFromPointer(60, 35, box)).toEqual({ x: 0, y: 0 });
    expect(tiltFromPointer(110, 10, box)).toEqual({ x: 1, y: -1 });
    expect(tiltFromPointer(5000, 5000, box)).toEqual({ x: 1, y: 1 });
    expect(tiltFromPointer(1, 1, { left: 0, top: 0, width: 0, height: 0 })).toEqual(NEUTRAL_TILT);
  });
  it('eases toward the target and never overshoots', () => {
    let t = NEUTRAL_TILT;
    for (let i = 0; i < 50; i++) t = smoothTilt(t, { x: 1, y: -1 });
    expect(t.x).toBeGreaterThan(0.99);
    expect(t.x).toBeLessThanOrEqual(1);
    expect(smoothTilt(NEUTRAL_TILT, { x: 1, y: 0 }, 5).x).toBe(1);
  });
  it('keeps the sheen band on the card and the strength in range', () => {
    for (const x of [-1, 0, 1]) {
      for (const y of [-1, 0, 1]) {
        const s = sheenFor({ x, y });
        expect(s.band).toBeGreaterThanOrEqual(0);
        expect(s.band).toBeLessThanOrEqual(1);
        expect(s.strength).toBeGreaterThanOrEqual(0.35);
        expect(s.strength).toBeLessThanOrEqual(1);
      }
    }
    // The shadow falls away from the light.
    expect(sheenFor({ x: 1, y: 0 }).shadowX).toBeLessThan(0);
  });
});

describe('attachTiltSheen', () => {
  const setup = () => {
    const root = document.createElement('div');
    root.innerHTML = '<a class="wallet-pass"></a><a class="wallet-pass"></a>';
    document.body.appendChild(root);
    return root;
  };
  const queue: Array<() => void> = [];
  const raf = (cb: () => void): number => {
    queue.push(cb);
    return queue.length;
  };
  const flush = (n = 80): void => {
    for (let i = 0; i < n && queue.length; i++) queue.shift()!();
  };

  it('starts every card level', () => {
    const root = setup();
    const off = attachTiltSheen(root, '.wallet-pass', { reducedMotion: () => false, raf });
    const card = root.querySelector<HTMLElement>('.wallet-pass')!;
    expect(card.style.getPropertyValue('--sheen-band')).toBe('0.5');
    off();
  });
  it('moves the foil when the phone tilts, and stops listening on cleanup', () => {
    const root = setup();
    const off = attachTiltSheen(root, '.wallet-pass', { reducedMotion: () => false, raf });
    const evt = (beta: number, gamma: number) => {
      const e = new Event('deviceorientation') as Event & { beta: number; gamma: number };
      e.beta = beta;
      e.gamma = gamma;
      window.dispatchEvent(e);
    };
    evt(40, 0); // first reading sets the resting hold
    evt(40, 25);
    flush();
    const card = root.querySelector<HTMLElement>('.wallet-pass')!;
    expect(Number(card.style.getPropertyValue('--sheen-band'))).toBeGreaterThan(0.9);
    off();
    evt(40, -25);
    flush();
    expect(Number(card.style.getPropertyValue('--sheen-band'))).toBeGreaterThan(0.9);
  });
  it('leaves the card level with reduced motion', () => {
    const root = setup();
    const off = attachTiltSheen(root, '.wallet-pass', { reducedMotion: () => true, raf });
    const e = new Event('deviceorientation') as Event & { beta: number; gamma: number };
    e.beta = 90;
    e.gamma = 90;
    window.dispatchEvent(e);
    flush();
    expect(root.querySelector<HTMLElement>('.wallet-pass')!.style.getPropertyValue('--sheen-band')).toBe('0.5');
    off();
  });
});

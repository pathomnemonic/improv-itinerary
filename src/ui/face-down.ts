// Lay the phone face down and the screen goes quiet for now (the same hide list
// as Quiet mode); pick it up and it returns. Temporary and automatic, nothing
// is saved. On iPhone it starts only after motion was allowed in context.
import { makeFaceDownDetector } from '../core/face-down';

export function attachFaceDownQuiet(doc?: Document): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined' || typeof DeviceMotionEvent === 'undefined') return () => undefined;
  const d = doc ?? document;
  const needsAsk = typeof (DeviceMotionEvent as unknown as { requestPermission?: unknown }).requestPermission === 'function';
  const listen = (): (() => void) => {
    const detect = makeFaceDownDetector();
    const el = d.documentElement;
    const onMotion = (e: DeviceMotionEvent): void => {
      const a = e.accelerationIncludingGravity;
      if (!a || a.x == null || a.y == null || a.z == null) return;
      const s = detect({ t: Date.now(), x: a.x, y: a.y, z: a.z });
      if (s === 'down') el.setAttribute('data-quiet-now', 'on');
      else if (s === 'up') el.removeAttribute('data-quiet-now');
    };
    window.addEventListener('devicemotion', onMotion);
    return () => {
      window.removeEventListener('devicemotion', onMotion);
      el.removeAttribute('data-quiet-now');
    };
  };
  if (needsAsk) {
    let inner: (() => void) | null = null;
    const start = (e: Event): void => {
      if ((e as CustomEvent).detail?.name !== 'motion' || inner) return;
      inner = listen();
    };
    window.addEventListener('permission-granted', start);
    return () => {
      window.removeEventListener('permission-granted', start);
      inner?.();
    };
  }
  return listen();
}

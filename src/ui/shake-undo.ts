// Shake the phone to undo the last change, where the device reports motion
// without asking (Android and most browsers; iOS asks for motion access, so
// there the shake is left off rather than prompt out of the blue). It only
// presses an Undo button that is already on screen, so it can never undo
// something the traveler cannot see.
import { makeShakeDetector } from '../core/shake';

const UNDO = '[data-action="unified-undo"],[data-action="disruption-undo"],[data-action="adjust-undo"],[data-action="fork-undo"],[data-action="pivot-undo"]';

export function attachShakeUndo(root: HTMLElement): () => void {
  if (typeof window === 'undefined' || typeof DeviceMotionEvent === 'undefined') return () => undefined;
  const needsAsk = typeof (DeviceMotionEvent as unknown as { requestPermission?: unknown }).requestPermission === 'function';
  // Where the phone gates motion (iPhone) the shake starts only after the traveler allowed motion
  // somewhere in context (the wallet offer, Compass); it never prompts out of the blue.
  if (needsAsk) {
    let inner: (() => void) | null = null;
    const start = (e: Event): void => {
      if ((e as CustomEvent).detail?.name !== 'motion' || inner) return;
      inner = listen(root);
    };
    window.addEventListener('permission-granted', start);
    return () => {
      window.removeEventListener('permission-granted', start);
      inner?.();
    };
  }
  return listen(root);
}

function listen(root: HTMLElement): () => void {
  const detect = makeShakeDetector();
  const onMotion = (e: DeviceMotionEvent): void => {
    const a = e.accelerationIncludingGravity;
    if (!a || a.x == null || a.y == null || a.z == null) return;
    if (!detect({ t: Date.now(), x: a.x, y: a.y, z: a.z })) return;
    const btn = root.querySelector(UNDO) as HTMLElement | null;
    btn?.click();
  };
  window.addEventListener('devicemotion', onMotion);
  return () => window.removeEventListener('devicemotion', onMotion);
}

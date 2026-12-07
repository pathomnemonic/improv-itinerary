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
  if (needsAsk) return () => undefined;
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

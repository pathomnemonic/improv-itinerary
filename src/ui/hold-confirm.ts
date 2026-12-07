// Hold to confirm: for the few destructive actions that cannot be undone, a
// ring fills while you keep pressing, and the action runs when it completes.
// Keyboard and screen reader activation (a click with no pointer) run it at
// once, because those paths are already deliberate. Let go early and nothing
// happens.
import { playHaptic } from '../services/haptics-capacitor';

export const HOLD_MS = 900;

export function attachHoldConfirm(button: HTMLElement, onConfirm: () => void, ms = HOLD_MS): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  button.classList.add('hold-confirm');
  button.style.setProperty('--hold-ms', ms + 'ms');
  const cancel = (): void => {
    clearTimeout(timer);
    timer = undefined;
    button.classList.remove('hold-confirm--holding');
  };
  button.addEventListener('pointerdown', (e) => {
    if ((e as PointerEvent).button > 0) return;
    cancel();
    button.classList.add('hold-confirm--holding');
    timer = setTimeout(() => {
      cancel();
      void playHaptic('done');
      onConfirm();
    }, ms);
  });
  for (const t of ['pointerup', 'pointerleave', 'pointercancel']) button.addEventListener(t, cancel);
  button.addEventListener('contextmenu', (e) => e.preventDefault());
  button.addEventListener('click', (e) => {
    // A pointer click is only a tap: the hold decides. No pointer means keyboard or assistive tech.
    if ((e as MouseEvent).detail > 0) return;
    onConfirm();
  });
}

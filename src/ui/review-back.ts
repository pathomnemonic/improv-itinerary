// A step inside a screen (the import review) that behaves like a place of its own: opening it takes
// one history entry, and every way back (browser back, edge swipe, system back, Escape, the Back
// button) closes it the same way. Without this the browser back button would leave the whole screen.
import { registerBackClose } from './modal';

export interface ReviewBack {
  /** Show the step. `close` undoes the visual change; it runs once however the step ends. */
  open: (close: () => void) => void;
  /** The Back button: same as the browser's back. */
  back: () => void;
  /** True while the step is showing. */
  readonly isOpen: boolean;
}

export function createReviewBack(isConnected: () => boolean = () => true): ReviewBack {
  let closeFn: (() => void) | null = null;
  let pushed = false;
  let unregister: (() => void) | null = null;

  const finish = (): void => {
    const fn = closeFn;
    closeFn = null;
    unregister?.();
    unregister = null;
    fn?.();
  };
  const onPop = (): void => {
    if (!closeFn) return;
    pushed = false;
    if (!isConnected()) {
      closeFn = null;
      unregister?.();
      unregister = null;
      return;
    }
    finish();
  };
  window.addEventListener('popstate', onPop);

  const back = (): void => {
    if (!closeFn) return;
    if (pushed) history.back(); // popstate then finishes it
    else finish();
  };
  return {
    open(close) {
      if (closeFn) finish();
      closeFn = close;
      if (!pushed) {
        history.pushState({ stepBack: true }, '');
        pushed = true;
      }
      unregister = registerBackClose(back);
    },
    back,
    get isOpen() {
      return closeFn !== null;
    },
  };
}

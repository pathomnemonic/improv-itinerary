// Overlay behavior: the shared modal contract every overlay in
// the app owes its users (accessibility audit finding 5.1,
// iteration 5). An element that claims to be a modal dialog
// (role dialog, aria-modal) must behave like one:
//
//   - focus moves into the overlay when it opens,
//   - Tab and Shift+Tab cycle inside it, never behind it,
//   - Escape closes it,
//   - closing returns focus to the element that opened it.
//
// The behavior attaches to the panel element itself: focus is
// inside the panel by construction, so its keydown listener
// hears every key the trap needs. Callers own showing and
// hiding; this module owns the focus contract while open.
//
// The wake lock helper lives here too: the full screen show
// cards (finding 7.1) hold the screen awake while they are
// open, because a phone that dims mid handover fails the one
// job those cards have. Every platform call is guarded; where
// the Wake Lock API does not exist, holding is a no-op.

export interface OverlayOptions {
  /** Called when the user presses Escape. The caller hides the
   *  overlay and calls the returned handle's close(). */
  onClose: () => void;
  /** The element that opened the overlay; focus returns to it
   *  on close. Defaults to the focused element at attach time. */
  opener?: HTMLElement | null;
  /** Element to focus on open. Defaults to the first focusable
   *  element inside the panel, or the panel itself. */
  initialFocus?: HTMLElement | null;
}

export interface OverlayHandle {
  /** Detach the key handling and return focus to the opener.
   *  Safe to call more than once. */
  close: () => void;
}

const FOCUSABLE_TAGS = new Set(['A', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA']);

function isFocusable(el: HTMLElement): boolean {
  if (el.hidden) return false;
  const tag = el.tagName.toUpperCase();
  if (FOCUSABLE_TAGS.has(tag)) {
    if (tag === 'A' && el.getAttribute('href') === null) return false;
    if ((el as HTMLButtonElement).disabled) return false;
    // An input of type hidden is not focusable.
    if (tag === 'INPUT' && (el as HTMLInputElement).getAttribute('type')?.toLowerCase() === 'hidden') return false;
    // A native control with tabindex="-1" is removed from the
    // sequential focus order and must not be collected.
    if (el.getAttribute('tabindex') === '-1') return false;
    return true;
  }
  const tabIndex = el.getAttribute('tabindex');
  return tabIndex !== null && tabIndex !== '-1';
}

/** Focusable descendants of root, in tree order. Walks the child
 *  list directly rather than trusting a selector engine, so the
 *  same code path runs in the app and in the test DOM. */
export function focusableWithin(root: HTMLElement): HTMLElement[] {
  const found: HTMLElement[] = [];
  const walk = (el: HTMLElement): void => {
    for (const child of Array.from(el.children) as HTMLElement[]) {
      // Skip hidden subtrees entirely: descendants of a hidden
      // container cannot receive focus even though their own
      // hidden property may be false (it does not inherit).
      if (child.hidden) continue;
      if (isFocusable(child)) found.push(child);
      walk(child);
    }
  };
  walk(root);
  return found;
}

/** Distance (px) a downward drag must pass to dismiss an overlay. */
export const SWIPE_DISMISS_PX = 110;

/** Pure: does this drag mean dismiss? Mostly downward, far enough. */
export function isDismissDrag(dx: number, dy: number): boolean {
  return dy >= SWIPE_DISMISS_PX && dy > Math.abs(dx) * 1.5;
}

/** Overlays that are open now, newest last, so a hardware back button can close the top one. */
const openOverlays: Array<{ onClose: () => void }> = [];

/** Close the topmost open overlay. True when there was one (the back button is then used up). */
export function closeTopOverlay(): boolean {
  const top = openOverlays[openOverlays.length - 1];
  if (!top) return false;
  top.onClose();
  return true;
}

/** For a sheet that manages its own focus and keys: make the back button close it. Returns the unregister. */
export function registerBackClose(onClose: () => void): () => void {
  const entry = { onClose };
  openOverlays.push(entry);
  return () => {
    const at = openOverlays.indexOf(entry);
    if (at >= 0) openOverlays.splice(at, 1);
  };
}

export function attachOverlayBehavior(
  panel: HTMLElement,
  options: OverlayOptions,
): OverlayHandle {
  const doc = panel.ownerDocument ?? document;
  const opener =
    options.opener ?? (doc.activeElement as HTMLElement | null) ?? null;
  let closed = false;
  const entry = { onClose: options.onClose };
  openOverlays.push(entry);

  const onKeydown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      options.onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusables = focusableWithin(panel);
    if (focusables.length === 0) {
      event.preventDefault();
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = doc.activeElement as HTMLElement | null;
    if (event.shiftKey) {
      if (active === first || active === panel || !panel.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last || !panel.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  };

  panel.addEventListener('keydown', onKeydown);
  // Swipe down to dismiss: the thumb's way to say "done" on a sheet. It only
  // starts from the panel's own surface (not a control, not a scrolled
  // panel), so scrolling and taps are untouched. Escape stays the keyboard way.
  let dragX = 0;
  let dragY = 0;
  let dragging = false;
  const onDown = (e: PointerEvent): void => {
    const t = e.target as HTMLElement | null;
    if (t?.closest?.('button, a, input, select, textarea, summary')) return;
    if (e.pointerType === 'mouse') return;
    if ((panel.scrollTop ?? 0) > 0) return;
    dragging = true;
    dragX = e.clientX;
    dragY = e.clientY;
  };
  const onUp = (e: PointerEvent): void => {
    if (!dragging) return;
    dragging = false;
    if (isDismissDrag(e.clientX - dragX, e.clientY - dragY)) options.onClose();
  };
  panel.addEventListener('pointerdown', onDown);
  panel.addEventListener('pointerup', onUp);
  // The panel itself takes focus when it holds nothing focusable,
  // so the key listener always has a home inside the overlay.
  if (panel.getAttribute('tabindex') === null) panel.setAttribute('tabindex', '-1');
  const target = options.initialFocus ?? focusableWithin(panel)[0] ?? panel;
  target.focus();

  return {
    close: () => {
      if (closed) return;
      closed = true;
      const at = openOverlays.indexOf(entry);
      if (at >= 0) openOverlays.splice(at, 1);
      panel.removeEventListener('keydown', onKeydown);
      panel.removeEventListener('pointerdown', onDown);
      panel.removeEventListener('pointerup', onUp);
      if (opener && typeof opener.focus === 'function') opener.focus();
    },
  };
}

interface WakeLockSentinelLike {
  release: () => Promise<void>;
  addEventListener?: (type: 'release', listener: () => void) => void;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request: (type: 'screen') => Promise<WakeLockSentinelLike>;
  };
}

interface DocumentWithVisibility {
  visibilityState?: string;
  addEventListener?: (type: 'visibilitychange', listener: () => void) => void;
  removeEventListener?: (type: 'visibilitychange', listener: () => void) => void;
}

/** Hold a screen wake lock until the returned release is called.
 *  Returns a no-op release where the API is unavailable or the
 *  request is refused (a locked or backgrounded phone refuses;
 *  the card still works, the screen just may dim). The platform
 *  drops the lock whenever the page hides, so while the hold
 *  lasts the lock is taken back when the page returns to visible,
 *  the same shape as WakeLockScreenAwakeService's onVisible in
 *  services/capabilities.ts. */
export function holdWakeLock(): () => void {
  const nav = (globalThis as { navigator?: NavigatorWithWakeLock }).navigator;
  if (!nav?.wakeLock) return () => {};
  const wakeLock = nav.wakeLock;
  let sentinel: WakeLockSentinelLike | null = null;
  let released = false;
  let requesting = false;
  const acquire = (): void => {
    if (released || sentinel || requesting) return;
    requesting = true;
    wakeLock
      .request('screen')
      .then((lock) => {
        requesting = false;
        if (released) {
          void lock.release().catch(() => {});
          return;
        }
        sentinel = lock;
        lock.addEventListener?.('release', () => {
          if (sentinel === lock) sentinel = null;
        });
      })
      .catch(() => {
        requesting = false;
      });
  };
  acquire();
  const doc = (globalThis as { document?: DocumentWithVisibility }).document;
  const onVisible = (): void => {
    if (!released && doc?.visibilityState === 'visible') acquire();
  };
  if (doc && typeof doc.addEventListener === 'function') {
    doc.addEventListener('visibilitychange', onVisible);
  }
  return () => {
    released = true;
    if (doc && typeof doc.removeEventListener === 'function') {
      doc.removeEventListener('visibilitychange', onVisible);
    }
    if (sentinel) {
      void sentinel.release().catch(() => {});
      sentinel = null;
    }
  };
}

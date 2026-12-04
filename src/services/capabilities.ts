// The notify and locate capabilities behind owned interfaces, one function
// signature each. Phase 1 implementations are local and small: notify uses
// the browser Notification API when granted and otherwise records the
// message in memory; locate builds a maps search or directions link out to
// the system maps app, with no key and no bundled map of our own.

export interface NotifyMessage {
  title: string;
  body: string;
  atISO?: string;
}

export interface NotifyService {
  notify(message: NotifyMessage): Promise<void>;
}

export class LocalNotifyService implements NotifyService {
  sent: NotifyMessage[] = [];

  async notify(message: NotifyMessage): Promise<void> {
    this.sent.push(message);
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification(message.title, { body: message.body });
    }
  }
}

export interface LocateService {
  // A link out to the system maps app for a place or an address.
  placeUrl(query: string): string;
  directionsUrl(query: string): string;
}

export class MapsLinkLocateService implements LocateService {
  placeUrl(query: string): string {
    return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query);
  }

  directionsUrl(query: string): string {
    return 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(query);
  }
}

// Keep the screen on, behind one owned interface. A pass held up at a gate
// must not dim or lock mid scan. The browser implementation uses the Screen
// Wake Lock API (also available in the Capacitor web view); a native plugin
// can replace it without touching callers. Where the platform has no wake
// lock, keepOn resolves false and the caller says so in its own words.
export interface ScreenAwakeService {
  /** True when the platform can keep the screen on at all. */
  isSupported(): boolean;
  /** Resolves true when the screen is now held on. Safe to call twice. */
  keepOn(): Promise<boolean>;
  /** Lets the screen sleep again. Safe to call when not held. */
  release(): Promise<void>;
}

// The subset of navigator.wakeLock and document the browser implementation
// reads, injected so tests need no browser.
export interface WakeLockSentinelPort {
  release(): Promise<void>;
  addEventListener?(type: 'release', listener: () => void): void;
}

export interface WakeLockPort {
  request?: (type: 'screen') => Promise<WakeLockSentinelPort>;
  isVisible?: () => boolean;
  onVisible?: (listener: () => void) => () => void;
}

function browserWakeLockPort(): WakeLockPort {
  const port: WakeLockPort = {};
  if (typeof navigator !== 'undefined') {
    const wl = (
      navigator as unknown as {
        wakeLock?: { request: (t: 'screen') => Promise<WakeLockSentinelPort> };
      }
    ).wakeLock;
    if (wl && typeof wl.request === 'function') port.request = (t) => wl.request(t);
  }
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    port.isVisible = () => document.visibilityState === 'visible';
    port.onVisible = (listener) => {
      document.addEventListener('visibilitychange', listener);
      return () => document.removeEventListener('visibilitychange', listener);
    };
  }
  return port;
}

export class WakeLockScreenAwakeService implements ScreenAwakeService {
  private sentinel: WakeLockSentinelPort | null = null;
  private wanted = false;
  private pending: Promise<boolean> | null = null;
  private unsubscribe: (() => void) | null = null;
  private readonly port: WakeLockPort;

  constructor(port?: WakeLockPort) {
    this.port = port ?? browserWakeLockPort();
  }

  isSupported(): boolean {
    return typeof this.port.request === 'function';
  }

  async keepOn(): Promise<boolean> {
    this.wanted = true;
    if (!this.isSupported()) return false;
    if (this.port.onVisible && !this.unsubscribe) {
      // The platform drops the lock when the page hides; take it back when
      // the page returns, if the caller still wants it.
      this.unsubscribe = this.port.onVisible(() => {
        if (this.wanted && !this.sentinel && (this.port.isVisible?.() ?? true)) {
          void this.acquire();
        }
      });
    }
    return this.acquire();
  }

  private acquire(): Promise<boolean> {
    if (this.sentinel) return Promise.resolve(true);
    if (this.pending) return this.pending;
    const request = this.port.request;
    if (!request) return Promise.resolve(false);
    this.pending = (async () => {
      try {
        const sentinel = await request('screen');
        if (!this.wanted) {
          await sentinel.release().catch(() => undefined);
          return false;
        }
        this.sentinel = sentinel;
        sentinel.addEventListener?.('release', () => {
          if (this.sentinel === sentinel) this.sentinel = null;
        });
        return true;
      } catch {
        // Denied or unavailable (low battery, hidden page): not an error.
        return false;
      } finally {
        this.pending = null;
      }
    })();
    return this.pending;
  }

  async release(): Promise<void> {
    this.wanted = false;
    this.unsubscribe?.();
    this.unsubscribe = null;
    const sentinel = this.sentinel;
    this.sentinel = null;
    if (sentinel) await sentinel.release().catch(() => undefined);
  }
}

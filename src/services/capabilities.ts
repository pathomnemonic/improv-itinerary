// The notify and locate capabilities behind owned interfaces, one function
// signature each. Phase 1 implementations are local and small: notify uses
// the browser Notification API when granted and otherwise records the
// message in memory; locate builds a maps search or directions link out to
// the system maps app, with no key and no bundled map of our own.

export interface NotifyMessage {
  title: string;
  body: string;
  atISO?: string;
  /** An in-app hash route to open when the notification is tapped, e.g. '#/trip/x/arrive'. */
  route?: string;
  /** The registered action type offering buttons on this notification (E1). */
  actionTypeId?: string;
  /** Extra data attached to the notification for action handlers (the leave-by actions need it). */
  extra?: Record<string, string>;
}

/** The action type planned alerts (behind, leave by, cutoff) offer: one Open today button. */
export const ACTION_TYPE_ALERT = 'alert-actions';
export const ACTION_ALERT_OPEN_TODAY = 'alert-open-today';

export interface NotifyService {
  notify(message: NotifyMessage): Promise<void>;
}

export class LocalNotifyService implements NotifyService {
  sent: NotifyMessage[] = [];

  async notify(message: NotifyMessage): Promise<void> {
    this.sent.push(message);
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      const n = new Notification(message.title, { body: message.body });
      const route = message.route;
      if (route) {
        n.onclick = () => {
          try {
            window.focus();
            location.hash = route;
          } catch {
            // Not in a window: nothing to open.
          }
        };
      }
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

// ---------------------------------------------------------------------------
// Screen brightness. A ticket is scanned off the screen, so the wallet raises
// the brightness while a pass is open and puts it back after. The web platform
// has no brightness API, so this goes through a native plugin (the community
// screen-brightness plugin exposes getBrightness and setBrightness); where it
// is absent, boost resolves false and nothing changes.
export interface ScreenBrightnessService {
  isSupported(): boolean;
  /** Resolves true when the brightness was raised. Safe to call twice. */
  boost(): Promise<boolean>;
  /** Puts the brightness back to what it was. Safe to call when not boosted. */
  restore(): Promise<void>;
}

export interface BrightnessPluginPort {
  getBrightness(): Promise<{ brightness: number }>;
  setBrightness(options: { brightness: number }): Promise<void>;
}

function capacitorBrightnessPlugin(): BrightnessPluginPort | undefined {
  const cap = (globalThis as { Capacitor?: { Plugins?: Record<string, unknown> } }).Capacitor;
  const p = cap?.Plugins?.['ScreenBrightness'] as BrightnessPluginPort | undefined;
  return p && typeof p.setBrightness === 'function' ? p : undefined;
}

export class PluginScreenBrightnessService implements ScreenBrightnessService {
  private before: number | null = null;
  private readonly port: BrightnessPluginPort | undefined;

  constructor(port?: BrightnessPluginPort) {
    this.port = port ?? capacitorBrightnessPlugin();
  }

  isSupported(): boolean {
    return this.port !== undefined;
  }

  async boost(): Promise<boolean> {
    const port = this.port;
    if (!port) return false;
    try {
      if (this.before === null) this.before = (await port.getBrightness()).brightness;
      await port.setBrightness({ brightness: 1 });
      return true;
    } catch {
      this.before = null;
      return false;
    }
  }

  async restore(): Promise<void> {
    const port = this.port;
    if (!port || this.before === null) return;
    const was = this.before;
    this.before = null;
    try {
      await port.setBrightness({ brightness: was });
    } catch {
      // The screen's own auto brightness will take over again.
    }
  }
}

// --- Permissions (C10): one port the permissions center talks to. `state` never prompts. ---
export type PermissionName = 'camera' | 'location' | 'notifications' | 'photos' | 'contacts' | 'motion' | 'calendar';
export type PermissionState = 'granted' | 'denied' | 'prompt' | 'limited' | 'unavailable';
export interface PermissionsPort {
  /** Reads the current answer. Never shows a system prompt. */
  state(name: PermissionName): Promise<PermissionState>;
  /** Asks the system. Only ever called from a tap on that permission's own row. */
  request(name: PermissionName): Promise<PermissionState>;
  /** Opens the app's page in system settings, where a denied permission is changed. */
  openSettings(): Promise<void>;
}

// ---------------------------------------------------------------------------
// Battery level. The fog battery check (ui/battery-report.ts) states the
// phone's level as a plain count of points, so it reads the current level
// through this seam where the platform exposes one. The web implementation
// uses the Battery Status API, which Chromium based web views expose and
// other browsers may not; where it is absent, levelPoints resolves null
// and the caller falls back to the traveler typing the level from the
// phone's own battery screen. Nothing here estimates or simulates a level.
export interface BatteryService {
  /** The current battery level in points (0 to 100), or null where the
   *  platform does not expose a level. */
  levelPoints(): Promise<number | null>;
}

// The subset of navigator.getBattery the web implementation reads,
// injected so tests need no browser.
export interface BatteryPort {
  getBattery?: () => Promise<{ level: number }>;
}

function browserBatteryPort(): BatteryPort {
  const port: BatteryPort = {};
  if (typeof navigator !== 'undefined') {
    const nav = navigator as unknown as {
      getBattery?: () => Promise<{ level: number }>;
    };
    if (typeof nav.getBattery === 'function') port.getBattery = () => nav.getBattery!();
  }
  return port;
}

export class WebBatteryService implements BatteryService {
  private readonly port: BatteryPort;

  constructor(port?: BatteryPort) {
    this.port = port ?? browserBatteryPort();
  }

  async levelPoints(): Promise<number | null> {
    const getBattery = this.port.getBattery;
    if (typeof getBattery !== 'function') return null;
    try {
      const battery = await getBattery();
      if (typeof battery.level !== 'number' || Number.isNaN(battery.level)) return null;
      return Math.round(battery.level * 100);
    } catch {
      // Denied or unavailable: not an error; the caller uses typed levels.
      return null;
    }
  }
}

// ---------------------------------------------------------------------------
// Scanner port (F10, C5). A document scanner, a barcode / QR scanner, and a
// live text reader, all processing on the device. No image leaves the device
// and no frame is kept after the call returns.

export interface ScannerPort {
  scanDocument(): Promise<{ image: Blob; corners?: number[] } | null>;
  scanCode(): Promise<{ format: string; text: string } | null>;
}

export interface LiveTextPort {
  readFrame(image: Blob): Promise<{
    text: string;
    boxes: { text: string; x: number; y: number; w: number; h: number }[];
  }>;
}

// ---------------------------------------------------------------------------
// Motion sensor port (F12, sensors and system surfaces). Orientation
// delivers the device orientation readings the tilt sheen needs; faceDown
// derives a boolean from the same stream. stepsToday is the step count
// since local midnight from the device's own pedometer.
// ---------------------------------------------------------------------------

/** The device orientation readings the tilt sheen needs. */
export interface OrientationReading {
  /** Compass direction the device faces, in degrees (0 to 360), or null. */
  alpha: number | null;
  /** Front to back tilt in degrees (-180 to 180), or null. */
  beta: number | null;
  /** Left to right tilt in degrees (-90 to 90), or null. */
  gamma: number | null;
  /** True when the readings are relative to the Earth's frame. */
  absolute: boolean;
}

export interface MotionPort {
  /** Subscribe to device orientation changes. Returns an unsubscribe function. */
  orientation(cb: (reading: OrientationReading) => void): () => void;
  /** The number of steps since local midnight, or null where unavailable. */
  stepsToday(): Promise<number | null>;
  /** Subscribe to face down state changes. Returns an unsubscribe function. */
  faceDown(cb: (down: boolean) => void): () => void;
}

// ---------------------------------------------------------------------------
// Wallet pass port (F12). Adds an already formed pass to the system wallet.
// A .pkpass Blob for Apple Wallet, or a signed Google Wallet JWT string.
// ---------------------------------------------------------------------------

export interface WalletPassPort {
  /** Add a formed pass. Resolves true only when the system accepted it. */
  add(pkpassOrJwt: Blob | string): Promise<boolean>;
}

// ---------------------------------------------------------------------------
// Quick action port (F12). Registers shortcut actions and delivers taps.
// Android quick settings tile, iOS home screen quick actions and Siri
// shortcuts.
// ---------------------------------------------------------------------------

export interface QuickActionPort {
  /** Replace the offered action set. An empty array clears all actions. */
  register(actions: { id: string; title: string }[]): void;
  /** Subscribe to action taps. Returns an unsubscribe function. */
  onAction(cb: (id: string) => void): () => void;
}

// ---------------------------------------------------------------------------
// NFC port (F12). Tap to share and tap to read, one NDEF text record.
// ---------------------------------------------------------------------------

export interface NfcPort {
  /** Write a plain text NDEF record to a tapped target. True only on success. */
  shareText(text: string): Promise<boolean>;
  /** Read one NDEF text record from a tapped target, or null. */
  readText(): Promise<string | null>;
}

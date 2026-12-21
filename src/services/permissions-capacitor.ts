// CapacitorPermissionsPort: the native half of the permissions center (F2 / C10).
// Reads the plugins main already installs and answers honestly for names
// no installed plugin can speak for. state() never prompts.
import { Capacitor, registerPlugin, WebPlugin } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { LocalNotifications } from '@capacitor/local-notifications';
import type {
  PermissionName,
  PermissionState,
  PermissionsPort,
} from './capabilities';
import { setPermissionsPort } from './permissions';

// ---------------------------------------------------------------------------
// Injected plugin ports (the repo's pattern: real defaults, fakes in tests)
// ---------------------------------------------------------------------------

export interface GeolocationPluginPort {
  checkPermissions(): Promise<{ location: string; coarseLocation: string }>;
  requestPermissions(options?: {
    permissions: string[];
  }): Promise<{ location: string; coarseLocation: string }>;
}

export interface LocalNotificationsPluginPort {
  checkPermissions(): Promise<{ display: string }>;
  requestPermissions(): Promise<{ display: string }>;
}

export type MotionConstructor = {
  requestPermission?: () => Promise<'granted' | 'denied'>;
};

export interface MotionPort {
  /** Return the DeviceMotionEvent constructor, or undefined when absent. */
  constructor(): MotionConstructor | undefined;
}

// ---------------------------------------------------------------------------
// OpenSettings native plugin bridge
// ---------------------------------------------------------------------------

export interface OpenSettingsPlugin {
  open(): Promise<void>;
}

class OpenSettingsWeb extends WebPlugin implements OpenSettingsPlugin {
  async open(): Promise<void> {
    // A browser has no settings deep link; resolve silently.
  }
}

export const OpenSettings = registerPlugin<OpenSettingsPlugin>(
  'OpenSettings',
  { web: () => new OpenSettingsWeb() as any },
);

// ---------------------------------------------------------------------------
// Default port factories (resolve the real plugins)
// ---------------------------------------------------------------------------

function defaultGeolocationPort(): GeolocationPluginPort {
  return {
    checkPermissions: () => Geolocation.checkPermissions(),
    requestPermissions: (opts) =>
      Geolocation.requestPermissions(opts as any),
  };
}

function defaultLocalNotificationsPort(): LocalNotificationsPluginPort {
  return {
    checkPermissions: () => LocalNotifications.checkPermissions(),
    requestPermissions: () => LocalNotifications.requestPermissions(),
  };
}

function defaultMotionPort(): MotionPort {
  return {
    constructor: () =>
      (globalThis as { DeviceMotionEvent?: MotionConstructor })
        .DeviceMotionEvent,
  };
}

function defaultOpenSettingsPort(): OpenSettingsPlugin {
  return OpenSettings;
}

// ---------------------------------------------------------------------------
// CapacitorPermissionsPort
// ---------------------------------------------------------------------------

export class CapacitorPermissionsPort implements PermissionsPort {
  private motionAnswer: PermissionState | null = null;

  private readonly geo: GeolocationPluginPort;
  private readonly notif: LocalNotificationsPluginPort;
  private readonly motion: MotionPort;
  private readonly settings: OpenSettingsPlugin;

  constructor(opts?: {
    geo?: GeolocationPluginPort;
    notif?: LocalNotificationsPluginPort;
    motion?: MotionPort;
    settings?: OpenSettingsPlugin;
  }) {
    this.geo = opts?.geo ?? defaultGeolocationPort();
    this.notif = opts?.notif ?? defaultLocalNotificationsPort();
    this.motion = opts?.motion ?? defaultMotionPort();
    this.settings = opts?.settings ?? defaultOpenSettingsPort();
  }

  // ---- state: never prompts ------------------------------------------------

  async state(name: PermissionName): Promise<PermissionState> {
    switch (name) {
      case 'location':
        return this.locationState();
      case 'notifications':
        return this.notificationsState();
      case 'motion':
        return this.motionState();
      case 'camera':
      case 'photos':
      case 'contacts':
      case 'calendar':
        return 'unavailable';
    }
  }

  // ---- request: may prompt for names that have a plugin --------------------

  async request(name: PermissionName): Promise<PermissionState> {
    switch (name) {
      case 'location':
        return this.locationRequest();
      case 'notifications':
        return this.notificationsRequest();
      case 'motion':
        return this.motionRequest();
      case 'camera':
      case 'photos':
      case 'contacts':
      case 'calendar':
        // No plugin installed; honest answer, no prompt, no call.
        return 'unavailable';
    }
  }

  // ---- openSettings --------------------------------------------------------

  async openSettings(): Promise<void> {
    await this.settings.open();
  }

  // ---- location (over @capacitor/geolocation) ------------------------------

  private async locationState(): Promise<PermissionState> {
    const s = await this.geo.checkPermissions();
    return this.mapLocation(s);
  }

  private async locationRequest(): Promise<PermissionState> {
    await this.geo.requestPermissions({ permissions: ['location', 'coarseLocation'] });
    const s = await this.geo.checkPermissions();
    return this.mapLocation(s);
  }

  private mapLocation(s: { location: string; coarseLocation: string }): PermissionState {
    if (s.location === 'granted') return 'granted';
    if (s.location === 'prompt' || s.location === 'prompt-with-rationale') {
      // coarseLocation granted while fine is still prompt means limited
      if (s.coarseLocation === 'granted') return 'limited';
      return 'prompt';
    }
    if (s.location === 'denied') {
      // coarseLocation granted while fine denied means limited
      if (s.coarseLocation === 'granted') return 'limited';
      return 'denied';
    }
    // Fallback for any unexpected value
    if (s.coarseLocation === 'granted') return 'limited';
    return 'unavailable';
  }

  // ---- notifications (over @capacitor/local-notifications) -----------------

  private async notificationsState(): Promise<PermissionState> {
    const s = await this.notif.checkPermissions();
    return this.mapDisplay(s.display);
  }

  private async notificationsRequest(): Promise<PermissionState> {
    await this.notif.requestPermissions();
    const s = await this.notif.checkPermissions();
    return this.mapDisplay(s.display);
  }

  private mapDisplay(display: string): PermissionState {
    if (display === 'granted') return 'granted';
    if (display === 'denied') return 'denied';
    return 'prompt';
  }

  // ---- motion (DeviceMotionEvent route, no plugin) -------------------------

  private motionState(): PermissionState {
    const ctor = this.motion.constructor();
    if (!ctor) return 'unavailable';
    if (typeof ctor.requestPermission !== 'function') return 'granted';
    return this.motionAnswer ?? 'prompt';
  }

  private async motionRequest(): Promise<PermissionState> {
    const ctor = this.motion.constructor();
    if (!ctor) return 'unavailable';
    if (typeof ctor.requestPermission !== 'function') return 'granted';
    try {
      const result = await ctor.requestPermission!();
      this.motionAnswer = result === 'granted' ? 'granted' : 'denied';
    } catch {
      this.motionAnswer = 'denied';
    }
    return this.motionAnswer;
  }
}

// ---------------------------------------------------------------------------
// Installer: swaps in the Capacitor port on native, does nothing off native.
// ---------------------------------------------------------------------------

export function installNativePermissionsPort(): void {
  if (Capacitor.isNativePlatform()) {
    setPermissionsPort(new CapacitorPermissionsPort());
  }
}

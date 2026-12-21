// PermissionsPort implementations. The web one reads the Permissions API where the browser has it
// and says 'unavailable' where it does not; native builds swap in a Capacitor one. `state` never prompts.
import type { PermissionName, PermissionState, PermissionsPort } from './capabilities';

const WEB_NAMES: Partial<Record<PermissionName, string>> = {
  camera: 'camera',
  microphone: 'microphone',
  location: 'geolocation',
  notifications: 'notifications',
};

type MotionCtor = { requestPermission?: () => Promise<'granted' | 'denied'> };

export class WebPermissionsPort implements PermissionsPort {
  private motion: PermissionState | null = null;

  async state(name: PermissionName): Promise<PermissionState> {
    if (name === 'motion') {
      const ctor = (globalThis as { DeviceMotionEvent?: MotionCtor }).DeviceMotionEvent;
      if (!ctor) return 'unavailable';
      if (typeof ctor.requestPermission !== 'function') return 'granted';
      return this.motion ?? 'prompt';
    }
    const web = WEB_NAMES[name];
    const perms = (globalThis as { navigator?: Navigator }).navigator?.permissions;
    if (!web || !perms?.query) return 'unavailable';
    try {
      const r = await perms.query({ name: web as PermissionName as never });
      return r.state === 'granted' ? 'granted' : r.state === 'denied' ? 'denied' : 'prompt';
    } catch {
      return 'unavailable';
    }
  }

  async request(name: PermissionName): Promise<PermissionState> {
    if (name === 'motion') {
      const ctor = (globalThis as { DeviceMotionEvent?: MotionCtor }).DeviceMotionEvent;
      if (ctor?.requestPermission) {
        try {
          this.motion = (await ctor.requestPermission()) === 'granted' ? 'granted' : 'denied';
        } catch {
          this.motion = 'denied';
        }
        return this.motion;
      }
      return this.state(name);
    }
    if (name === 'notifications' && typeof Notification !== 'undefined') {
      try {
        const r = await Notification.requestPermission();
        return r === 'granted' ? 'granted' : r === 'denied' ? 'denied' : 'prompt';
      } catch {
        return 'unavailable';
      }
    }
    return this.state(name);
  }

  async openSettings(): Promise<void> {
    // A browser has no settings deep link; the row explains where to change it.
  }
}

/** A scripted port for tests. `request` moves prompt to the answer set for that name. */
export class FakePermissionsPort implements PermissionsPort {
  requests: PermissionName[] = [];
  settingsOpened = 0;
  constructor(
    public states: Partial<Record<PermissionName, PermissionState>> = {},
    public answers: Partial<Record<PermissionName, PermissionState>> = {},
  ) {}
  async state(name: PermissionName): Promise<PermissionState> {
    return this.states[name] ?? 'prompt';
  }
  async request(name: PermissionName): Promise<PermissionState> {
    this.requests.push(name);
    const next = this.answers[name] ?? 'granted';
    this.states[name] = next;
    return next;
  }
  async openSettings(): Promise<void> {
    this.settingsOpened += 1;
  }
}

let port: PermissionsPort = new WebPermissionsPort();
export function getPermissionsPort(): PermissionsPort { return port; }
export function setPermissionsPort(p: PermissionsPort): void { port = p; }

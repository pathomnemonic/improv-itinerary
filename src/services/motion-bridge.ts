// Motion sensor bridge (F12, sensors and system surfaces): device
// orientation, step count, and face down detection. Three
// implementations: a web answer, a fake for tests, and a native
// bridge behind an app local Capacitor plugin in the watch-bridge.ts
// shape.
//
// - The native half is a Capacitor plugin named MotionBridge. It
//   streams orientation events and reads the pedometer step count.
//   The native code lives in ios/App/App/MotionBridgePlugin.swift
//   and android/.../MotionBridgePlugin.kt.
// - On the web, orientation uses the platform DeviceOrientationEvent
//   where available. stepsToday resolves null (no web pedometer).
// - faceDown is derived from the orientation stream in this module,
//   not in native code, so both routes feed it.
//
// The iOS motion permission: asked through an injected seam at the
// moment the web layer first subscribes to orientation, never at app
// start, never on import, and never from stepsToday alone. When the
// permissions port (F2) lands, swapping the seam's default is the
// one follow up.

import { registerPlugin, WebPlugin } from '@capacitor/core';
import type { MotionPort, OrientationReading } from './capabilities';

// ---------------------------------------------------------------------------
// Face down threshold. The screen is considered face down when beta
// is between 150 and 180 or between -180 and -150 (held flat, screen
// pointing at the ground). This is a deliberately wide band so a
// wobbly hold still triggers.
// ---------------------------------------------------------------------------
export const FACE_DOWN_BETA_MIN = 150;

export function isFaceDown(reading: OrientationReading): boolean {
  const beta = reading.beta;
  if (beta === null) return false;
  return Math.abs(beta) >= FACE_DOWN_BETA_MIN;
}

// ---------------------------------------------------------------------------
// Motion permission seam. Default uses the platform's own
// DeviceMotionEvent.requestPermission route. When F2 lands, the
// caller replaces this with the permissions port.
// ---------------------------------------------------------------------------
export interface MotionPermissionSeam {
  request(): Promise<'granted' | 'denied'>;
}

function defaultMotionPermission(): MotionPermissionSeam {
  return {
    async request(): Promise<'granted' | 'denied'> {
      const DME = (globalThis as unknown as {
        DeviceMotionEvent?: {
          requestPermission?: () => Promise<string>;
        };
      }).DeviceMotionEvent;
      if (DME && typeof DME.requestPermission === 'function') {
        try {
          const result = await DME.requestPermission();
          return result === 'granted' ? 'granted' : 'denied';
        } catch {
          return 'denied';
        }
      }
      // Platforms that do not gate motion behind a permission.
      return 'granted';
    },
  };
}

// ---------------------------------------------------------------------------
// Native plugin interface (Capacitor shape).
// ---------------------------------------------------------------------------
interface MotionBridgePlugin {
  startOrientation(): Promise<void>;
  stopOrientation(): Promise<void>;
  stepsToday(): Promise<{ steps: number | null }>;
  addListener(
    eventName: 'orientation',
    handler: (data: { alpha: number | null; beta: number | null; gamma: number | null; absolute: boolean }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

class MotionBridgeWeb extends WebPlugin implements MotionBridgePlugin {
  startOrientation(): Promise<void> {
    return Promise.resolve();
  }
  stopOrientation(): Promise<void> {
    return Promise.resolve();
  }
  stepsToday(): Promise<{ steps: number | null }> {
    return Promise.resolve({ steps: null });
  }
}

const MotionBridge = registerPlugin<MotionBridgePlugin>('MotionBridge', {
  web: () => new MotionBridgeWeb(),
});

// ---------------------------------------------------------------------------
// Detect which platform we are on.
// ---------------------------------------------------------------------------
function isNativePlatform(): boolean {
  const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return typeof cap?.isNativePlatform === 'function' && cap.isNativePlatform();
}

// ---------------------------------------------------------------------------
// Web implementation.
// ---------------------------------------------------------------------------
export class WebMotionPort implements MotionPort {
  private permissionSeam: MotionPermissionSeam;
  private permissionRequested = false;
  private permissionResult: 'granted' | 'denied' | null = null;

  constructor(permissionSeam?: MotionPermissionSeam) {
    this.permissionSeam = permissionSeam ?? defaultMotionPermission();
  }

  private async ensurePermission(): Promise<boolean> {
    if (this.permissionResult === 'granted') return true;
    if (this.permissionResult === 'denied') return false;
    if (!this.permissionRequested) {
      this.permissionRequested = true;
      this.permissionResult = await this.permissionSeam.request();
    }
    return this.permissionResult === 'granted';
  }

  orientation(cb: (reading: OrientationReading) => void): () => void {
    let removed = false;
    const handler = (e: DeviceOrientationEvent) => {
      if (removed) return;
      cb({
        alpha: e.alpha ?? null,
        beta: e.beta ?? null,
        gamma: e.gamma ?? null,
        absolute: e.absolute,
      });
    };
    // Ask permission then attach. The permission is asked once across
    // all orientation and faceDown subscriptions, at the first
    // subscription (settlement repair: as delivered, the no source
    // early return below ran first, so on a platform with no
    // DeviceOrientationEvent the seam was never asked and gate G4's
    // "asked exactly once at the first subscription" did not hold;
    // the ask now comes first and the source check gates only the
    // attach, so a sourceless platform asks once and never fires).
    void this.ensurePermission().then((granted) => {
      if (!granted || removed) return;
      if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return;
      window.addEventListener('deviceorientation', handler);
    });
    return () => {
      removed = true;
      if (typeof window !== 'undefined') {
        window.removeEventListener('deviceorientation', handler);
      }
    };
  }

  async stepsToday(): Promise<number | null> {
    // The web has no pedometer. Never asks for motion permission.
    return null;
  }

  faceDown(cb: (down: boolean) => void): () => void {
    let last: boolean | null = null;
    const unsub = this.orientation((reading) => {
      const down = isFaceDown(reading);
      if (down !== last) {
        last = down;
        cb(down);
      }
    });
    return unsub;
  }
}

// ---------------------------------------------------------------------------
// Native implementation (behind the Capacitor plugin).
// ---------------------------------------------------------------------------
export class NativeMotionPort implements MotionPort {
  private permissionSeam: MotionPermissionSeam;
  private permissionRequested = false;
  private permissionResult: 'granted' | 'denied' | null = null;

  constructor(permissionSeam?: MotionPermissionSeam) {
    this.permissionSeam = permissionSeam ?? defaultMotionPermission();
  }

  private async ensurePermission(): Promise<boolean> {
    if (this.permissionResult === 'granted') return true;
    if (this.permissionResult === 'denied') return false;
    if (!this.permissionRequested) {
      this.permissionRequested = true;
      this.permissionResult = await this.permissionSeam.request();
    }
    return this.permissionResult === 'granted';
  }

  orientation(cb: (reading: OrientationReading) => void): () => void {
    let removed = false;
    let listenerHandle: { remove: () => Promise<void> } | null = null;

    void (async () => {
      const granted = await this.ensurePermission();
      if (!granted || removed) return;
      try {
        listenerHandle = await MotionBridge.addListener('orientation', (data) => {
          if (removed) return;
          cb({
            alpha: data.alpha ?? null,
            beta: data.beta ?? null,
            gamma: data.gamma ?? null,
            absolute: data.absolute,
          });
        });
        await MotionBridge.startOrientation();
      } catch {
        // Plugin absent or errored: subscription never fires.
      }
    })();

    return () => {
      removed = true;
      if (listenerHandle) {
        void listenerHandle.remove().catch(() => {});
      }
      void MotionBridge.stopOrientation().catch(() => {});
    };
  }

  async stepsToday(): Promise<number | null> {
    // stepsToday never asks for the motion permission (point 5).
    try {
      const result = await MotionBridge.stepsToday();
      if (result.steps === null || result.steps === undefined) return null;
      if (typeof result.steps !== 'number' || !Number.isFinite(result.steps)) return null;
      return result.steps;
    } catch {
      // Plugin absent, refused, or errored: null, never 0.
      return null;
    }
  }

  faceDown(cb: (down: boolean) => void): () => void {
    let last: boolean | null = null;
    const unsub = this.orientation((reading) => {
      const down = isFaceDown(reading);
      if (down !== last) {
        last = down;
        cb(down);
      }
    });
    return unsub;
  }
}

// ---------------------------------------------------------------------------
// Fake implementation (scripted answers for tests).
// ---------------------------------------------------------------------------
export class FakeMotionPort implements MotionPort {
  /** Scripted step count. Set before calling stepsToday. */
  scriptedSteps: number | null = null;
  /** Scripted orientation events. Push readings and they fire. */
  private orientationListeners: Set<(reading: OrientationReading) => void> = new Set();
  /** Scripted face down listeners. */
  private faceDownListeners: Set<(down: boolean) => void> = new Set();

  orientation(cb: (reading: OrientationReading) => void): () => void {
    this.orientationListeners.add(cb);
    return () => {
      this.orientationListeners.delete(cb);
    };
  }

  /** Push a scripted orientation reading to all current subscribers. */
  emitOrientation(reading: OrientationReading): void {
    for (const cb of this.orientationListeners) {
      cb(reading);
    }
    // Also derive faceDown for faceDown subscribers.
    const down = isFaceDown(reading);
    for (const cb of this.faceDownListeners) {
      cb(down);
    }
  }

  async stepsToday(): Promise<number | null> {
    return this.scriptedSteps;
  }

  faceDown(cb: (down: boolean) => void): () => void {
    this.faceDownListeners.add(cb);
    return () => {
      this.faceDownListeners.delete(cb);
    };
  }
}

// ---------------------------------------------------------------------------
// Factory: returns the right implementation for the platform.
// ---------------------------------------------------------------------------
export function createMotionPort(permissionSeam?: MotionPermissionSeam): MotionPort {
  if (isNativePlatform()) return new NativeMotionPort(permissionSeam);
  return new WebMotionPort(permissionSeam);
}

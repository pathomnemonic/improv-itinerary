// Production bridge: connects the landed background-recording.ts
// interfaces to the vendored @capacitor-community/background-geolocation
// fork. Android only; iOS and web report unavailable, so the landed
// foreground fallback applies there exactly as it does without this
// module.
//
// The queue is the single inlet for background fixes: the watcher
// callback is a signal only and never writes a track. The module
// writes no records and contains no network call. Its one piece of
// state, the watcher id, is module level on purpose: the Today
// wiring builds a fresh bridges object per render and per action,
// and a watcher started by one instance must be stoppable and
// recognisable by the next.

import { Capacitor, registerPlugin } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import type {
  BackgroundGeolocationBridge,
  NativeQueueBridge,
  BatteryBridge,
  RecordingMode,
} from './background-recording';

// The fork's extended interface: upstream plus the three fork methods.
interface BackgroundGeolocationPluginExtended {
  addWatcher(
    options: {
      backgroundMessage?: string;
      backgroundTitle?: string;
      requestPermissions?: boolean;
      stale?: boolean;
      distanceFilter?: number;
    },
    callback: (position?: unknown, error?: unknown) => void,
  ): Promise<string>;
  removeWatcher(options: { id: string }): Promise<void>;
  openSettings(): Promise<void>;
  drainQueuedLocations(): Promise<{ fixes: Array<{ latitude: number; longitude: number; accuracy: number | null; time: number }> }>;
  checkBackgroundPermission(): Promise<{ granted: boolean }>;
  requestBackgroundPermission(): Promise<{ granted: boolean }>;
}

// Static import of registerPlugin, following src/services/wallpaper.ts.
const plugin = registerPlugin<BackgroundGeolocationPluginExtended>('BackgroundGeolocation');

const MODE_DISTANCE_FILTER: Record<RecordingMode, number> = {
  light: 100,
  balanced: 25,
  detailed: 0,
};

// Module level on purpose (see the header): shared by every bridges
// object this factory returns.
let watcherId: string | null = null;

export interface ProductionBridges {
  bridge: BackgroundGeolocationBridge;
  queue: NativeQueueBridge;
  battery: BatteryBridge;
  /** Whether a watcher started through this bridge is running. */
  hasWatcher(): boolean;
}

export function createProductionBridges(opts?: {
  onFixesWaiting?: () => void;
}): ProductionBridges {
  const bridge: BackgroundGeolocationBridge = {
    isAvailable(): boolean {
      try {
        return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
      } catch {
        return false;
      }
    },

    async start(config) {
      // Idempotent: a watcher is already running, so a re arm from a
      // later Today render must not add a second one. The mode
      // change path stops first, so it still gets the new filter.
      if (watcherId !== null) return;
      const id = await plugin.addWatcher(
        {
          backgroundTitle: config.notificationTitle,
          backgroundMessage: config.notificationText,
          requestPermissions: false,
          stale: false,
          distanceFilter: MODE_DISTANCE_FILTER[config.mode],
        },
        (position, error) => {
          // The watcher callback is a signal only: when it fires with
          // a position, invoke the optional onFixesWaiting callback.
          // The queue is the single inlet for background fixes.
          if (position && !error) {
            opts?.onFixesWaiting?.();
          }
        },
      );
      watcherId = id;
    },

    async stop() {
      if (watcherId !== null) {
        const id = watcherId;
        watcherId = null;
        try {
          await plugin.removeWatcher({ id });
        } catch {
          // Safe to call when nothing is started.
        }
      }
    },

    async hasFinePermission(): Promise<boolean> {
      try {
        const result = await Geolocation.checkPermissions();
        return result.location === 'granted';
      } catch {
        return false;
      }
    },

    async requestFinePermission(): Promise<boolean> {
      try {
        const result = await Geolocation.requestPermissions({ permissions: ['location'] });
        return result.location === 'granted';
      } catch {
        return false;
      }
    },

    async hasBackgroundPermission(): Promise<boolean> {
      try {
        const result = await plugin.checkBackgroundPermission();
        return result.granted === true;
      } catch {
        return false;
      }
    },

    async requestBackgroundPermission(): Promise<boolean> {
      try {
        const result = await plugin.requestBackgroundPermission();
        return result.granted === true;
      } catch {
        return false;
      }
    },
  };

  const queue: NativeQueueBridge = {
    async drain() {
      try {
        const result = await plugin.drainQueuedLocations();
        return (result.fixes || []).map((f) => ({
          lat: f.latitude,
          lng: f.longitude,
          accuracyM: f.accuracy === null || f.accuracy === undefined ? undefined as unknown as number : f.accuracy,
          t: f.time,
        }));
      } catch {
        // A drain that cannot read the queue must never break a Today render.
        return [];
      }
    },
  };

  const battery: BatteryBridge = {
    async level(): Promise<number | null> {
      try {
        const nav = globalThis.navigator as { getBattery?: () => Promise<{ level: number }> } | undefined;
        if (!nav?.getBattery) return null;
        const b = await nav.getBattery();
        return b.level;
      } catch {
        return null;
      }
    },
  };

  return {
    bridge,
    queue,
    battery,
    hasWatcher: () => watcherId !== null,
  };
}

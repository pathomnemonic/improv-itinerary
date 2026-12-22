// Quick action bridge (F12, sensors and system surfaces): registers
// shortcut actions and delivers taps. Android quick settings tile,
// iOS home screen quick actions and Siri shortcuts.
//
// - On Android the native half manages a TileService whose tap
//   delivers the FIRST registered action's id.
// - On iOS the native half sets dynamic home screen shortcuts and
//   donates Siri shortcuts under each action's title.
// - On web, register is accepted and onAction never fires.
//
// register([]) clears all surfaces so nothing stale is offered.

import { registerPlugin, WebPlugin } from '@capacitor/core';
import type { QuickActionPort } from './capabilities';

// ---------------------------------------------------------------------------
// Native plugin interface (Capacitor shape).
// ---------------------------------------------------------------------------
interface QuickActionBridgePlugin {
  register(options: { actions: { id: string; title: string }[] }): Promise<void>;
  addListener(
    eventName: 'quickAction',
    handler: (data: { actionId: string }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

class QuickActionBridgeWeb extends WebPlugin implements QuickActionBridgePlugin {
  register(): Promise<void> {
    return Promise.resolve();
  }
}

const QuickActionBridge = registerPlugin<QuickActionBridgePlugin>('QuickActionBridge', {
  web: () => new QuickActionBridgeWeb(),
});

// ---------------------------------------------------------------------------
// Detect platform.
// ---------------------------------------------------------------------------
function isNativePlatform(): boolean {
  const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return typeof cap?.isNativePlatform === 'function' && cap.isNativePlatform();
}

// ---------------------------------------------------------------------------
// Web implementation.
// ---------------------------------------------------------------------------
export class WebQuickActionPort implements QuickActionPort {
  register(_actions: { id: string; title: string }[]): void {
    // Accepted; no surface to show it on (platform limit, not a defect).
  }

  onAction(_cb: (id: string) => void): () => void {
    // No surface exists on web; the callback never fires.
    return () => {};
  }
}

// ---------------------------------------------------------------------------
// Native implementation.
// ---------------------------------------------------------------------------
export class NativeQuickActionPort implements QuickActionPort {
  register(actions: { id: string; title: string }[]): void {
    void QuickActionBridge.register({ actions }).catch(() => {
      // Best effort: no plugin or error.
    });
  }

  onAction(cb: (id: string) => void): () => void {
    let removed = false;
    let listenerHandle: { remove: () => Promise<void> } | null = null;

    void QuickActionBridge.addListener('quickAction', (data) => {
      if (removed) return;
      if (data.actionId) cb(data.actionId);
    })
      .then((handle) => {
        if (removed) {
          void handle.remove().catch(() => {});
        } else {
          listenerHandle = handle;
        }
      })
      .catch(() => {
        // Plugin absent: callback never fires.
      });

    return () => {
      removed = true;
      if (listenerHandle) {
        void listenerHandle.remove().catch(() => {});
      }
    };
  }
}

// ---------------------------------------------------------------------------
// Fake implementation (scripted answers for tests).
// ---------------------------------------------------------------------------
export class FakeQuickActionPort implements QuickActionPort {
  /** The currently registered action set, for test assertions. */
  registeredActions: { id: string; title: string }[] = [];
  /** Listeners receiving action taps. */
  private listeners: Set<(id: string) => void> = new Set();

  register(actions: { id: string; title: string }[]): void {
    this.registeredActions = [...actions];
  }

  onAction(cb: (id: string) => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  /** Simulate a tap on an action (for tests). */
  emitAction(id: string): void {
    for (const cb of this.listeners) {
      cb(id);
    }
  }
}

// ---------------------------------------------------------------------------
// Factory.
// ---------------------------------------------------------------------------
export function createQuickActionPort(): QuickActionPort {
  if (isNativePlatform()) return new NativeQuickActionPort();
  return new WebQuickActionPort();
}

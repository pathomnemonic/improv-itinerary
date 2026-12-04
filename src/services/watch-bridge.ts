// The watch data bridge (watch companion, fleet slice 1): the app
// hands the plan built by core/watch.ts to the native layer, which
// relays it to the wrist, and clears it when the traveler signs out.
// Modeled on widget-bridge.ts.
//
// - The native half is a Capacitor plugin named WatchBridge. It
//   receives the plan JSON and sends it with
//   WCSession.updateApplicationContext (iOS) or the Data Layer
//   (Wear OS). NO NATIVE CODE EXISTS YET (slices 2 and 3 of
//   docs/watch-companion.md section 7): until it does, the
//   registered plugin is unimplemented on a device, the publish
//   rejects, and that is reported in the result, never thrown.
// - On the web the plugin is a stub that reports not written.
// - A localStorage copy is written on every platform as the
//   fallback readers and tests use.
//
// The plan JSON is exactly JSON.stringify(plan) of the
// buildWatchPlan output: nothing is added, dropped or reshaped.
// A null plan (no zone, no trip today or later) sends nothing and
// leaves whatever was last sent in place; the watch's own
// freshness bounds retire it. Signing out is the explicit clear.
// Every write is best effort: a watch payload must never break a
// render, so failures come back in the result.

import { registerPlugin, WebPlugin } from '@capacitor/core';
import { WATCH_PLAN_VERSION, type WatchPlan } from '../core/watch';

export const WATCH_PLAN_STORAGE_KEY = 'improv-itinerary.watch-plan';

export interface WatchPlanWriter {
  write(json: string): Promise<void>;
  clear(): Promise<void>;
}

export interface WatchPublishResult {
  /** True only when the writer accepted the payload. */
  written: boolean;
  /** The JSON handed to the writer, or null when nothing was sent. */
  json: string | null;
  /** Why nothing was written, when something should have been. */
  error?: string;
}

export interface WatchClearResult {
  cleared: boolean;
  error?: string;
}

// The app target's half of the bridge (native, not yet built).
interface WatchBridgePlugin {
  publish(options: { json: string }): Promise<{ written: boolean }>;
  clear(): Promise<void>;
}

class WatchBridgeWeb extends WebPlugin implements WatchBridgePlugin {
  publish(): Promise<{ written: boolean }> {
    return Promise.resolve({ written: false });
  }
  clear(): Promise<void> {
    return Promise.resolve();
  }
}

const WatchBridge = registerPlugin<WatchBridgePlugin>('WatchBridge', {
  web: () => new WatchBridgeWeb(),
});

function storage(): Storage | undefined {
  return (globalThis as { localStorage?: Storage }).localStorage;
}

/** The app's writer: localStorage (best effort), then the native
 *  plugin. Native errors propagate so the caller can report them. */
export const appWatchWriter: WatchPlanWriter = {
  async write(json: string): Promise<void> {
    try {
      storage()?.setItem(WATCH_PLAN_STORAGE_KEY, json);
    } catch {
      // Best effort, per the header.
    }
    await WatchBridge.publish({ json });
  },
  async clear(): Promise<void> {
    try {
      storage()?.removeItem(WATCH_PLAN_STORAGE_KEY);
    } catch {
      // Best effort, per the header.
    }
    await WatchBridge.clear();
  },
};

function describe(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** Send the plan to the watch. A null plan writes nothing. Never
 *  throws; a failure is returned in `error`. */
export async function publishWatchPlan(
  plan: WatchPlan | null,
  writer: WatchPlanWriter = appWatchWriter,
): Promise<WatchPublishResult> {
  if (!plan) return { written: false, json: null };
  const json = JSON.stringify(plan);
  try {
    await writer.write(json);
    return { written: true, json };
  } catch (e) {
    return { written: false, json, error: describe(e) };
  }
}

/** Remove the plan from the phone copy and (through the native
 *  bridge) the watch. Called on sign out, so a previous account's
 *  trip never lingers on the wrist. Never throws. */
export async function clearWatchPlan(
  writer: WatchPlanWriter = appWatchWriter,
): Promise<WatchClearResult> {
  try {
    await writer.clear();
    return { cleared: true };
  } catch (e) {
    return { cleared: false, error: describe(e) };
  }
}

/** Read back the last published plan from the localStorage copy
 *  (the fallback and the tests). Null when absent or unreadable. */
export function readPublishedWatchPlan(): WatchPlan | null {
  try {
    const raw = storage()?.getItem(WATCH_PLAN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WatchPlan;
    return parsed.version === WATCH_PLAN_VERSION ? parsed : null;
  } catch {
    return null;
  }
}

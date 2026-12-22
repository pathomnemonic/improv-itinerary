// The watch data bridge (watch companion, fleet slice 1): the app
// hands the plan built by core/watch.ts to the native layer, which
// relays it to the wrist, and clears it when the traveler signs out.
// Modeled on widget-bridge.ts.
//
// - The native half is a Capacitor plugin named WatchBridge. It
//   receives the plan JSON and sends it with
//   WCSession.updateApplicationContext (iOS) or the Data Layer
//   (Wear OS). The native code is in ios/App/App/WatchBridgePlugin.swift
//   and android/.../WatchBridgePlugin.kt.
// - On the web the plugin is a stub that reports not written and
//   not reachable.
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
//
// The follow channel (spec section 4): a second, separate message
// carrying the navigation follow state. Published when it changes,
// cleared with the plan. The haptic words are sent as event
// messages so the wrist can play them.

import { registerPlugin, WebPlugin } from '@capacitor/core';
import { WATCH_PLAN_VERSION, type WatchPlan } from '../core/watch';
import type { Follow } from '../core/navigation';
import type { HapticName } from '../core/haptic-language';
import { getErrorLog } from './error-log';

// Watch failures never break a render, but they are not silent: they land in
// the on device error log, where Settings can show them. (The shape is
// widget-bridge.ts's noteFailure.)
function noteFailure(what: string, error: unknown): void {
  try {
    getErrorLog().record('error', error, 'watch ' + what);
  } catch {
    // Logging a failure must never become one.
  }
}

export const WATCH_PLAN_STORAGE_KEY = 'improv-itinerary.watch-plan';
export const WATCH_FOLLOW_STORAGE_KEY = 'improv-itinerary.watch-follow';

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

// The app target's half of the bridge (native plugins on each platform).
interface WatchBridgePlugin {
  publish(options: { json: string }): Promise<{ written: boolean }>;
  clear(): Promise<void>;
  publishFollow(options: { json: string }): Promise<{ written: boolean }>;
  clearFollow(): Promise<void>;
  sendHaptic(options: { name: string }): Promise<void>;
  isReachable(): Promise<{ reachable: boolean }>;
}

class WatchBridgeWeb extends WebPlugin implements WatchBridgePlugin {
  publish(): Promise<{ written: boolean }> {
    return Promise.resolve({ written: false });
  }
  clear(): Promise<void> {
    return Promise.resolve();
  }
  publishFollow(): Promise<{ written: boolean }> {
    return Promise.resolve({ written: false });
  }
  clearFollow(): Promise<void> {
    return Promise.resolve();
  }
  sendHaptic(): Promise<void> {
    return Promise.resolve();
  }
  isReachable(): Promise<{ reachable: boolean }> {
    return Promise.resolve({ reachable: false });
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
    // Clearing the plan clears the follow state too (gate G9):
    // the follow channel never outlives the plan it belongs to.
    // clearFollow never throws. (Settlement repair: as delivered,
    // the plan clear left the follow copy and the Android follow
    // path standing.)
    await clearFollow();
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

// ---------------------------------------------------------------------------
// Follow state channel (spec section 4).
// ---------------------------------------------------------------------------

/** Publish the navigation follow state to the watch. Best effort. */
export async function publishFollow(follow: Follow): Promise<{ written: boolean }> {
  const json = JSON.stringify(follow);
  try {
    storage()?.setItem(WATCH_FOLLOW_STORAGE_KEY, json);
  } catch {
    // Best effort.
  }
  try {
    return await WatchBridge.publishFollow({ json });
  } catch (e) {
    noteFailure('publish follow', e);
    return { written: false };
  }
}

/** Clear the follow state from the watch. Best effort. */
export async function clearFollow(): Promise<void> {
  try {
    storage()?.removeItem(WATCH_FOLLOW_STORAGE_KEY);
  } catch {
    // Best effort.
  }
  try {
    await WatchBridge.clearFollow();
  } catch (e) {
    noteFailure('clear follow', e);
  }
}

/** Read back the last published follow state (tests). */
export function readPublishedFollow(): Follow | null {
  try {
    const raw = storage()?.getItem(WATCH_FOLLOW_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Follow;
  } catch {
    return null;
  }
}

/** Send a haptic word to the watch so the wrist can play it. */
export async function sendWatchHaptic(name: HapticName): Promise<void> {
  try {
    await WatchBridge.sendHaptic({ name });
  } catch (e) {
    // Best effort: no watch paired, or no native bridge.
    noteFailure('haptic', e);
  }
}

/** Ask the native side whether a paired watch is currently reachable. */
export async function isWatchReachable(): Promise<boolean> {
  try {
    const result = await WatchBridge.isReachable();
    return result.reachable;
  } catch (e) {
    noteFailure('reachable', e);
    return false;
  }
}

// The widget data bridge (product layer, item 1): the app writes
// the glance payload (core/glance.ts) to the places the glance
// surfaces read it from, and clears it from all of them when the
// traveler signs out.
//
// - The web glance page (#/glance) computes live from the repo and
//   needs nothing from here.
// - The Android app widget runs inside the app's own process and
//   reads glance.json from the app's internal files directory,
//   which is exactly where the Capacitor Filesystem Data directory
//   writes. The native side is
//   android/.../GlanceWidgetProvider.kt.
// - The iOS WidgetKit widget reads glance.json from the App Group
//   container (group.com.improvitinerary.app). The Filesystem Data
//   directory on iOS is the app's own sandbox, not the group
//   container, so the iOS copy is written by the app target's
//   WidgetBridge plugin (ios/App/App/WidgetBridgePlugin.swift),
//   which receives the payload JSON below, writes it into the
//   group container, and asks WidgetCenter to reload timelines.
//   Until the App Group entitlement lands on the app target (a
//   native build time step, see ios/App/GlanceWidget/README.md),
//   that write reports not written and the widget shows its
//   placeholder rather than stale data.
//
// Refresh, honestly: publishing nudges both widgets immediately
// through the WidgetBridge plugin (Android: the plugin rewrites
// the file and broadcasts APPWIDGET_UPDATE to the provider; iOS:
// the plugin rewrites the group file and reloads timelines). The
// widgets also re-read on their own cadence (Android's 30 minute
// update period, iOS's timeline policy) and gate what they read
// on the glance's own date, so a payload the app never gets to
// refresh still cannot pose as a later day's plan.
// That date is a plain calendar date the payload carries; it holds no
// time zone, so the widgets compare it with the device's own date and a
// traveler whose phone has not switched zones may see the change of day a
// few hours early or late. The promise is the date gate, not zone
// accuracy (ruling R62-1; widen it only if the payload gains a zone).
//
// The localStorage copy is written on every platform: it is the
// fallback the web surface and the tests read, and it costs
// nothing. Every write is best effort throughout: a widget payload
// must never break a render.

import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { registerPlugin, WebPlugin } from '@capacitor/core';
import { glancePayload, type Glance, type GlancePayload } from '../core/glance';
import { getErrorLog } from './error-log';

// Widget failures never break a render, but they are not silent: they land in
// the on device error log, where Settings can show them.
function noteFailure(what: string, error: unknown): void {
  try {
    getErrorLog().record('error', error, 'widget ' + what);
  } catch {
    // Logging a failure must never become one.
  }
}

// Bumped by every clear. A publish that began before a clear checks it when
// its writes land and takes its own copies back, so a sign out is not undone
// by a write that was already in flight.
let clearGeneration = 0;

export const GLANCE_STORAGE_KEY = 'improv-itinerary.glance';
export const GLANCE_FILE_NAME = 'glance.json';

export interface GlanceWriter {
  write(payload: GlancePayload): Promise<void>;
  clear?(): Promise<void>;
}

// The app target's half of the bridge (Android:
// WidgetBridgePlugin.kt, iOS: WidgetBridgePlugin.swift). The web
// implementation does nothing: there is no native widget to nudge
// or to hold a shared file.
interface WidgetBridgePlugin {
  publish(options: { json: string }): Promise<{ written: boolean }>;
  clear(): Promise<void>;
}

class WidgetBridgeWeb extends WebPlugin implements WidgetBridgePlugin {
  publish(): Promise<{ written: boolean }> {
    return Promise.resolve({ written: false });
  }
  clear(): Promise<void> {
    return Promise.resolve();
  }
}

const WidgetBridge = registerPlugin<WidgetBridgePlugin>('WidgetBridge', {
  web: () => new WidgetBridgeWeb(),
});

function localStorageWriter(payload: GlancePayload): void {
  try {
    const store = (globalThis as { localStorage?: Storage }).localStorage;
    store?.setItem(GLANCE_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Best effort, per the header.
  }
}

function localStorageClearer(): void {
  try {
    const store = (globalThis as { localStorage?: Storage }).localStorage;
    store?.removeItem(GLANCE_STORAGE_KEY);
  } catch {
    // Best effort, per the header.
  }
}

async function filesystemWriter(payload: GlancePayload): Promise<void> {
  try {
    await Filesystem.writeFile({
      path: GLANCE_FILE_NAME,
      data: JSON.stringify(payload),
      directory: Directory.Data,
      encoding: Encoding.UTF8,
    });
  } catch {
    // Web and unsigned native builds have no Data directory file
    // the widget can read; the localStorage copy still landed.
  }
}

async function filesystemClearer(): Promise<void> {
  try {
    await Filesystem.deleteFile({
      path: GLANCE_FILE_NAME,
      directory: Directory.Data,
    });
  } catch {
    // Nothing to delete, or no Data directory on this platform.
  }
}

async function nativePublish(payload: GlancePayload): Promise<void> {
  try {
    const result = await WidgetBridge.publish({ json: JSON.stringify(payload) });
    // written false is the normal web answer and the iOS answer before the App
    // Group entitlement lands; it is a result, not a failure.
    void result;
  } catch (e) {
    // No native bridge on this platform is normal; a bridge that throws is not.
    const message = e instanceof Error ? e.message : String(e);
    if (!/not implemented|unimplemented|not available/i.test(message)) noteFailure('publish', e);
  }
}

async function nativeClear(): Promise<void> {
  try {
    await WidgetBridge.clear();
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (!/not implemented|unimplemented|not available/i.test(message)) noteFailure('clear', e);
  }
}

/** The app's writer: localStorage always, the native file where
 *  the platform offers one, and the native nudge so the widgets
 *  re-read now instead of at their next cadence tick. */
export const appGlanceWriter: GlanceWriter = {
  async write(payload: GlancePayload): Promise<void> {
    const generation = clearGeneration;
    localStorageWriter(payload);
    // The file and the native nudge are independent: both are in flight at once.
    await Promise.all([filesystemWriter(payload), nativePublish(payload)]);
    if (generation !== clearGeneration) await this.clear?.();
  },
  async clear(): Promise<void> {
    clearGeneration += 1;
    localStorageClearer();
    await Promise.all([filesystemClearer(), nativeClear()]);
  },
};

export async function publishGlance(
  glance: Glance | null,
  writer: GlanceWriter = appGlanceWriter,
  nowISO: string = new Date().toISOString(),
): Promise<GlancePayload> {
  const payload = glancePayload(glance, nowISO);
  try {
    await writer.write(payload);
  } catch (e) {
    // The payload is returned either way; publishing is advisory.
    noteFailure('publish', e);
  }
  return payload;
}

/** Remove the published glance from every surface that holds it:
 *  the localStorage copy, the shared file, and (through the
 *  native bridge) the widgets' own copies and faces. Called on
 *  sign out, so a previous account's trip never lingers on the
 *  home screen. Best effort throughout, like the publish side. */
export async function clearGlance(
  writer: GlanceWriter = appGlanceWriter,
): Promise<void> {
  try {
    if (writer.clear) {
      await writer.clear();
    } else {
      // A writer without a clear of its own still gets the storage copies and
      // the native copy removed.
      clearGeneration += 1;
      localStorageClearer();
      await Promise.all([filesystemClearer(), nativeClear()]);
    }
  } catch (e) {
    // Clearing is advisory too; a failed clear must not break
    // the sign out it rides along with.
    noteFailure('clear', e);
  }
}

/** Read back the last published payload (the web fallback and the
 *  tests). Null when nothing was ever published or it is unreadable. */
export function readPublishedGlance(): GlancePayload | null {
  try {
    const store = (globalThis as { localStorage?: Storage }).localStorage;
    const raw = store?.getItem(GLANCE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GlancePayload> | null;
    if (!parsed || parsed.version !== 1) return null;
    if (typeof parsed.generatedAtISO !== 'string') return null;
    if (parsed.glance !== null && (typeof parsed.glance !== 'object' || parsed.glance === undefined)) return null;
    return parsed as GlancePayload;
  } catch {
    return null;
  }
}

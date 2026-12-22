// Wallpaper bridge: the TypeScript side of the Capacitor wallpaper
// plugin. On Android, calls the native plugin to rasterize and set
// the lock screen wallpaper. On iOS and web, resolves silently.

import { registerPlugin } from '@capacitor/core';
import type { Lifeline } from '../core/lifeline';
import { renderLifelineSvg, type LifelineDimensions } from '../core/lifeline-svg';
import { getErrorLog } from './error-log';

interface WallpaperPluginApi {
  setLockScreen(options: { svg: string; width: number; height: number }): Promise<void>;
  cacheSvg(options: { svg: string; width: number; height: number }): Promise<void>;
  enableDaily(options: Record<string, never>): Promise<void>;
  disableDaily(options: Record<string, never>): Promise<void>;
}

// The plugin is an app local Capacitor plugin registered in
// MainActivity on Android only. On iOS and web the proxy's methods
// reject (no native plugin, no web implementation), and the catches
// in the functions below turn that into the silent no-op the design
// specifies. (Landing repair, disclosed in the settlement: the
// delivery obtained registerPlugin via require('@capacitor/core'),
// which neither typechecks (TS2347) nor exists in the Vite browser
// bundle at runtime, so the bridge would have no-opped on Android
// too. This is the shipped pattern, as in ondevice-ai.ts.)
const plugin = registerPlugin<WallpaperPluginApi>('Wallpaper');

export interface WallpaperResult {
  ok: boolean;
  message: string;
}

/**
 * Set the device's lock screen wallpaper to the given Lifeline.
 * On Android: rasterizes the SVG and calls WallpaperManager, then
 * caches the SVG for the daily background worker.
 * On iOS/web: resolves silently (no-op).
 *
 * Returns a result describing what happened.
 */
export async function setWallpaper(
  lifeline: Lifeline,
  dimensions?: LifelineDimensions,
): Promise<WallpaperResult> {
  if (!plugin) return { ok: false, message: 'Wallpaper setting is not available on this device.' };
  // One dpr for both the SVG and the bitmap size, so they cannot disagree.
  const given = dimensions ?? { width: 1080, height: 1920, dpr: 1 };
  const dims = { ...given, dpr: given.dpr ?? 1 };
  const svg = renderLifelineSvg(lifeline, dims);
  const width = dims.width * dims.dpr;
  const height = dims.height * dims.dpr;
  try {
    await plugin.setLockScreen({ svg, width, height });
    // Cache the SVG for the background worker so it can set the
    // wallpaper daily without spinning up the app's WebView bundle.
    // Best-effort: the foreground set above stands regardless, but a
    // cache failure is recorded in the error log, not swallowed: the
    // daily worker reads exactly this cache, so a silent failure
    // would leave it refreshing from a stale SVG, or from nothing,
    // with no trace anywhere.
    await plugin.cacheSvg({ svg, width, height }).catch((e: unknown) => {
      try {
        getErrorLog().record('error', e, 'wallpaper cache');
      } catch {
        // Logging a failure must never become one.
      }
    });
    return { ok: true, message: 'Lock screen wallpaper set.' };
  } catch (e) {
    const reason = e instanceof Error ? e.message : 'unknown error';
    return { ok: false, message: 'Could not set the wallpaper: ' + reason + '.' };
  }
}

/**
 * Enable automatic daily wallpaper updates via WorkManager.
 * On non-Android platforms: resolves silently.
 */
export async function enableAutoWallpaper(): Promise<void> {
  try {
    await plugin.enableDaily({});
  } catch {
    // Not available; silent.
  }
}

/**
 * Disable automatic daily wallpaper updates.
 * On non-Android platforms: resolves silently.
 */
export async function disableAutoWallpaper(): Promise<void> {
  try {
    await plugin.disableDaily({});
  } catch {
    // Not available; silent.
  }
}

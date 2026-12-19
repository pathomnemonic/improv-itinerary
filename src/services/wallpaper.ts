// Wallpaper bridge: the TypeScript side of the Capacitor wallpaper
// plugin. On Android, calls the native plugin to rasterize and set
// the lock screen wallpaper. On iOS and web, resolves silently.

import { registerPlugin } from '@capacitor/core';
import type { Lifeline } from '../core/lifeline';
import { renderLifelineSvg, type LifelineDimensions } from '../core/lifeline-svg';

interface WallpaperPluginApi {
  setLockScreen(options: { svg: string; width: number; height: number }): Promise<void>;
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

/**
 * Set the device's lock screen wallpaper to the given Lifeline.
 * On Android: rasterizes the SVG and calls WallpaperManager.
 * On iOS/web: resolves silently (no-op).
 */
export async function setWallpaper(
  lifeline: Lifeline,
  dimensions?: LifelineDimensions,
): Promise<void> {
  if (!plugin) return;
  const dims = dimensions ?? { width: 1080, height: 1920, dpr: 1 };
  const svg = renderLifelineSvg(lifeline, dims);
  try {
    await plugin.setLockScreen({
      svg,
      width: dims.width * (dims.dpr ?? 1),
      height: dims.height * (dims.dpr ?? 1),
    });
  } catch {
    // Plugin not available on this platform; silent no-op.
  }
}

/**
 * Enable automatic daily wallpaper updates via WorkManager.
 * On non-Android platforms: resolves silently.
 */
export async function enableAutoWallpaper(): Promise<void> {
  if (!plugin) return;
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
  if (!plugin) return;
  try {
    await plugin.disableDaily({});
  } catch {
    // Not available; silent.
  }
}

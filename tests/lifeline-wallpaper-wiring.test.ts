// Source-reading gates for the Lifeline wallpaper slice (design
// section 6, gates 6 and 7), plus the cross-language pins the landing
// settlement records: the plugin name and method names the TypeScript
// bridge calls must match the Kotlin plugin exactly, and the plugin
// must be registered in MainActivity. (Gate scaffolding composed at
// landing: the delivery asserted gates 6 and 7 in its hand back but
// shipped no test for them; disclosed in the settlement.)
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const appSrc = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');
const bridgeSrc = readFileSync(resolve(__dirname, '../src/services/wallpaper.ts'), 'utf-8');
const pluginSrc = readFileSync(
  resolve(__dirname, '../android/app/src/main/java/com/improvitinerary/app/WallpaperPlugin.kt'),
  'utf-8',
);
const workerSrc = readFileSync(
  resolve(__dirname, '../android/app/src/main/java/com/improvitinerary/app/WallpaperWorker.kt'),
  'utf-8',
);
const mainActivitySrc = readFileSync(
  resolve(__dirname, '../android/app/src/main/java/com/improvitinerary/app/MainActivity.java'),
  'utf-8',
);

describe('lifeline wallpaper wiring (design gates 6 and 7)', () => {
  it('6. the wallpaper button exists in app.ts', () => {
    expect(appSrc).toContain('data-action="set-wallpaper"');
  });

  it('7. the daily toggle exists in app.ts', () => {
    expect(appSrc).toContain('data-action="wallpaper-daily"');
  });

  it('the bridge registers the plugin name the Kotlin plugin declares', () => {
    expect(bridgeSrc).toContain("registerPlugin<WallpaperPluginApi>('Wallpaper')");
    expect(pluginSrc).toContain('@CapacitorPlugin(name = "Wallpaper")');
  });

  it('every method the bridge calls exists on the Kotlin plugin', () => {
    for (const method of ['setLockScreen', 'enableDaily', 'disableDaily']) {
      expect(bridgeSrc).toContain(method);
      expect(pluginSrc).toContain('fun ' + method + '(call: PluginCall)');
    }
  });

  it('the plugin sets the lock screen (FLAG_LOCK), not the home screen', () => {
    expect(pluginSrc).toContain('WallpaperManager.FLAG_LOCK');
  });

  it('the plugin is registered in MainActivity', () => {
    expect(mainActivitySrc).toContain('registerPlugin(WallpaperPlugin.class);');
  });

  it('FV-26b: the wallpaper controls are platform gated to Android', () => {
    // The wallpaper controls block must be inside a platform check.
    // Find the region around the wallpaper controls and assert the
    // Android gate is present.
    const setWallpaperIdx = appSrc.indexOf('data-action="set-wallpaper"');
    expect(setWallpaperIdx).toBeGreaterThan(-1);
    // Look backwards from the set-wallpaper literal for the platform gate.
    const regionBefore = appSrc.slice(Math.max(0, setWallpaperIdx - 500), setWallpaperIdx);
    expect(regionBefore).toContain("Capacitor.getPlatform() === 'android'");
  });
});

// Gate for the worker cache contract (delivered with the worker
// completion): the plugin exposes cacheSvg and the worker reads from
// the same cache file name. The delivered gate's import lines are
// merged into this file's existing imports above; its three tests are
// preserved with their assertions unchanged. Three landing pins are
// added at the end for the seams the delivered gate does not cover
// (cacheSvg method parity across the bridge, the shared dimensions
// file name, and the worker's own FLAG_LOCK), disclosed in the
// settlement.
describe('wallpaper worker cache contract', () => {
  it('the plugin and worker share the same cache file name', () => {
    // The worker defines the cache file name as a constant.
    expect(workerSrc).toContain('SVG_CACHE_FILE');
    expect(workerSrc).toContain('lifeline-wallpaper-cache.svg');
    // The plugin writes to the same file via WallpaperWorker.SVG_CACHE_FILE.
    expect(pluginSrc).toContain('WallpaperWorker.SVG_CACHE_FILE');
  });

  it('the bridge calls cacheSvg after setLockScreen', () => {
    expect(bridgeSrc).toContain('cacheSvg');
    // The cacheSvg call comes after setLockScreen in the setWallpaper function.
    const setIdx = bridgeSrc.indexOf('setLockScreen');
    const cacheIdx = bridgeSrc.indexOf('cacheSvg');
    expect(setIdx).toBeGreaterThan(-1);
    expect(cacheIdx).toBeGreaterThan(setIdx);
  });

  it('the worker returns retry, not success, when the cache file is absent', () => {
    // The worker must return Result.retry() when the file doesn't exist.
    expect(workerSrc).toContain('Result.retry()');
    // The worker must never return Result.success() without having set the wallpaper.
    // It returns success only after the rasterize-and-set callback reports true.
    expect(workerSrc).toContain('if (success) Result.success() else Result.retry()');
  });

  it('landing pin: cacheSvg exists on both sides of the bridge under the same name', () => {
    expect(bridgeSrc).toContain('cacheSvg(options:');
    expect(pluginSrc).toContain('fun cacheSvg(call: PluginCall)');
  });

  it('landing pin: the plugin and the worker use the same dimensions file name', () => {
    expect(pluginSrc).toContain('"lifeline-wallpaper-dims.txt"');
    expect(workerSrc).toContain('"lifeline-wallpaper-dims.txt"');
  });

  it('landing pin: the worker sets the lock screen (FLAG_LOCK), not the home screen', () => {
    expect(workerSrc).toContain('WallpaperManager.FLAG_LOCK');
  });
});

describe('lifeline preview and wallpaper outcome (G-E9)', () => {
  const lifelineSrc = readFileSync(resolve(__dirname, '../src/ui/lifeline.ts'), 'utf-8');
  const wallpaperSrc = readFileSync(resolve(__dirname, '../src/services/wallpaper.ts'), 'utf-8');

  it('the lifeline card renders an inline preview of the SVG', () => {
    expect(lifelineSrc).toContain('lifeline__preview');
    expect(lifelineSrc).toContain('state.lifeline.svg');
    // The preview div is created before the download buttons.
    const previewIdx = lifelineSrc.indexOf('lifeline__preview');
    const downloadIdx = lifelineSrc.indexOf('lifeline__download');
    expect(previewIdx).toBeLessThan(downloadIdx);
  });

  it('a wallpaper set attempt surfaces its outcome line', () => {
    expect(appSrc).toContain('lifeline-wallpaper__outcome');
    expect(appSrc).toContain('result.message');
  });

  it('the wallpaper service returns a result with ok and message', () => {
    expect(wallpaperSrc).toContain('WallpaperResult');
    expect(wallpaperSrc).toContain('ok: true');
    expect(wallpaperSrc).toContain('ok: false');
    expect(wallpaperSrc).toContain('message:');
  });
});

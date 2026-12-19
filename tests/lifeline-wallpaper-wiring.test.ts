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
});

// Settlement gates for the fog fork re commission: source level pins
// on the app.ts wiring the delivery described, following the repo's
// source reading gate pattern. The delivery's own gates asserted the
// quickbar and Today behaviour only through mocks of the landed
// helpers; these pins are what fail if the wiring is absent, moved,
// or quietly unwired. Every pin here fails on the pre build tree.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const appSrc = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');
const bridgeSrc = readFileSync(resolve(__dirname, '../src/services/background-geolocation-native.ts'), 'utf-8');
const pluginDir = resolve(__dirname, '../plugins/background-geolocation/android/src/main/java/com/equimaps/capacitor_background_geolocation');
const serviceSrc = readFileSync(resolve(pluginDir, 'BackgroundGeolocationService.java'), 'utf-8');
const queueSrc = readFileSync(resolve(pluginDir, 'LocationQueue.java'), 'utf-8');
const pluginSrc = readFileSync(resolve(pluginDir, 'BackgroundGeolocation.java'), 'utf-8');

function region(from: string, to: string): string {
  const a = appSrc.indexOf(from);
  const b = appSrc.indexOf(to, a);
  expect(a).toBeGreaterThan(-1);
  expect(b).toBeGreaterThan(a);
  return appSrc.slice(a, b);
}

describe('R6. Quickbar wiring (source pins)', () => {
  it('the enable button renders only behind the availability check', () => {
    const quick = region('Background recording controls (fog fork build)', "data-action=\"low-power\"");
    expect(quick).toContain("if (!prodBridges.bridge.isAvailable()) return '';");
    expect(quick).toContain("if (!trackEnabled) return '';");
    expect(quick).toContain('data-action="track-background-enable"');
    expect(quick).toContain('data-action="track-background-mode"');
    expect(quick).toContain('data-action="track-background-pause"');
    expect(quick).toContain('data-action="track-background-resume"');
    expect(quick).toContain('data-action="track-background-off"');
    expect(quick).toContain('stateLabel(st)');
    // The landed foreground toggle still comes first in the quickbar.
    expect(appSrc.indexOf('data-action="track-recording"')).toBeLessThan(
      appSrc.indexOf('data-action="track-background-enable"'),
    );
  });

  it('the low battery mount point renders only for a recording record', () => {
    const mount = region("Fog fork: the low battery offer's mount point", "'<main>'");
    expect(mount).toContain("backgroundRecord.state === 'Recording'");
    expect(mount).toContain("backgroundRecord.state === 'Stationary'");
  });
});

describe('R5 and R6. Action handlers (source pins)', () => {
  it('the enable handler runs the landed consent flow against the real trip record', () => {
    const enable = region("action === 'track-background-enable'", "action === 'track-background-mode'");
    expect(enable).toContain('runConsentFlow(');
    expect(enable).toContain('createDisclosureSheet()');
    expect(enable).toContain('createProductionBridges()');
    expect(enable).toContain('this.repo.getTrip(tripId)');
    expect(enable).toContain('backgroundStateRecordId(tripId)');
    expect(enable).toContain("state: windowPos === 'inside' ? 'Recording' : 'Scheduled'");
  });

  it('the enable handler shows the one plain fallback line on a decline', () => {
    const enable = region("action === 'track-background-enable'", "action === 'track-background-mode'");
    expect(enable).toContain('consent.foregroundFallback');
    expect(enable).toContain(
      "flashNotice('Background recording is off. Recording stays on while Today is open.')",
    );
  });

  it('a failed start after a grant writes Permission needed and says so', () => {
    const enable = region("action === 'track-background-enable'", "action === 'track-background-mode'");
    expect(enable).toContain("bgRecord.state = 'Permission needed';");
    expect(enable).toContain(
      "flashNotice('Background recording could not start. Try again from the recording control.')",
    );
  });

  it('the mode handler restarts the watcher stop then start while recording', () => {
    const mode = region("action === 'track-background-mode'", "action === 'track-background-pause'");
    expect(mode).toContain('bgRecord.mode = newMode;');
    expect(mode.indexOf('bridge.stop()')).toBeGreaterThan(-1);
    expect(mode.indexOf('bridge.stop()')).toBeLessThan(mode.indexOf('bridge.start({'));
  });

  it('pause persists Paused and stops; resume restarts inside the window; off removes only the record', () => {
    const pause = region("action === 'track-background-pause'", "action === 'track-background-resume'");
    expect(pause).toContain("bgRecord.state = 'Paused';");
    expect(pause).toContain('bridge.stop()');
    const resume = region("action === 'track-background-resume'", "action === 'track-background-off'");
    expect(resume).toContain('bgRecord.paused = false;');
    expect(resume).toContain('bridge.start({');
    const off = region("action === 'track-background-off'", "action === 'clear-track'");
    expect(off).toContain("remove('settings', backgroundStateRecordId(tripId))");
    expect(off).not.toContain('day-track');
    expect(off).not.toContain('track-recording:');
  });

  it('no handler or wiring uses the assumed loadTrip, and no dynamic day track import crept in', () => {
    expect(appSrc).not.toContain('loadTrip');
    expect(appSrc).not.toContain("await import('../core/day-track')");
  });
});

describe('R7 and R8. Today wiring (source pins)', () => {
  it('the drain and stall work sits inside the Recording or Stationary guard', () => {
    const guardIdx = appSrc.indexOf("if (bgState === 'Recording' || bgState === 'Stationary')");
    const drainIdx = appSrc.indexOf('drainNativeQueue(');
    const stallIdx = appSrc.indexOf('checkForStall(backgroundRecord)');
    expect(guardIdx).toBeGreaterThan(-1);
    expect(drainIdx).toBeGreaterThan(guardIdx);
    expect(stallIdx).toBeGreaterThan(drainIdx);
  });

  it('no bridge call is made for a trip with no record or a Finished one', () => {
    const wiring = region('Fog fork: background recording on this render', 'Low battery offer: fills');
    // The whole block is behind the record's presence, and the only
    // start call sits behind hasWatcher inside the state guard.
    expect(wiring).toContain('if (backgroundRecord && previewDate === null)');
    expect(wiring).toContain('if (!prodBridges.hasWatcher())');
  });

  it('the record write back carries the drain counters and the stall outcome', () => {
    const wiring = region('Fog fork: background recording on this render', 'Low battery offer: fills');
    expect(wiring).toContain('backgroundRecord.fixesTaken += drained;');
    expect(wiring).toContain('backgroundRecord.lastFixAt = new Date(latestFixT).toISOString();');
    expect(wiring).toContain("backgroundRecord.state = 'Interrupted';");
    expect(wiring).toContain("backgroundRecord.state = 'Finished';");
    expect(wiring).toContain("put('settings', { ...backgroundRecord })");
  });

  it('the low battery offer is rendered from the landed check, with tap only actions', () => {
    const offer = region('Low battery offer: fills', '// Load the day');
    expect(offer).toContain('checkLowBattery(prodBridges.battery)');
    expect(offer).toContain('data-action="track-background-mode"');
    expect(offer).toContain('data-mode="light"');
    expect(offer).toContain('data-action="track-background-pause"');
  });
});

describe('R2. Native queue contract (source pins)', () => {
  it('LocationQueue is synchronized, stamps the fix time, and deletes the file on drain', () => {
    expect(queueSrc).toContain('static synchronized void append');
    expect(queueSrc).toContain('static synchronized List<JSONObject> drain');
    expect(queueSrc).toContain('location.getTime()');
    expect(queueSrc).toContain('"background-geolocation-queue.jsonl"');
    expect(queueSrc).toContain('file.delete()');
    expect(queueSrc).toContain('context.getFilesDir()');
  });

  it('the service appends before it broadcasts, and only inside the plugin package', () => {
    expect(serviceSrc.indexOf('LocationQueue.append')).toBeGreaterThan(-1);
    expect(serviceSrc.indexOf('LocationQueue.append')).toBeLessThan(serviceSrc.indexOf('sendBroadcast'));
    expect(serviceSrc).toContain('package com.equimaps.capacitor_background_geolocation;');
  });

  it('the plugin class carries the alias and the three fork methods', () => {
    expect(pluginSrc).toContain('alias = "backgroundLocation"');
    expect(pluginSrc).toContain('Manifest.permission.ACCESS_BACKGROUND_LOCATION');
    expect(pluginSrc).toContain('public void drainQueuedLocations(PluginCall call)');
    expect(pluginSrc).toContain('public void checkBackgroundPermission(PluginCall call)');
    expect(pluginSrc).toContain('public void requestBackgroundPermission(PluginCall call)');
    expect(pluginSrc).toContain('requestPermissionForAlias(');
    expect(pluginSrc).toContain('"backgroundPermissionCallback"');
  });
});

describe('R4. Bridge fences (source pins)', () => {
  it('the bridge registers the plugin by its real name with a static import', () => {
    expect(bridgeSrc).toContain("registerPlugin<BackgroundGeolocationPluginExtended>('BackgroundGeolocation')");
    expect(bridgeSrc).not.toContain('require(');
  });

  it('start is idempotent and the watcher id is module level', () => {
    expect(bridgeSrc).toContain('let watcherId: string | null = null;');
    expect(bridgeSrc).toContain('if (watcherId !== null) return;');
    // The module level declaration sits outside the factory.
    expect(bridgeSrc.indexOf('let watcherId')).toBeLessThan(bridgeSrc.indexOf('export function createProductionBridges'));
  });

  it('no network call exists in the bridge', () => {
    expect(bridgeSrc).not.toContain('fetch(');
  });
});

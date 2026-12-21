// Settlement gates for the fog fork re commission: the production
// bridge (src/services/background-geolocation-native.ts) exercised
// for real against mocked Capacitor modules. These pin gate R4
// (watcher bridge), the production half of R3 (queue drain mapping),
// the permission halves of R5, and R9's battery bridge. The delivery's
// own gate file asserted R4 and R7 only against the null bridge,
// which cannot fail; these replace that coverage with the real thing.

import { describe, it, expect, vi, beforeEach } from 'vitest';

const platform = vi.hoisted(() => ({ current: 'android', native: true }));
const plugin = vi.hoisted(() => ({
  addWatcher: vi.fn(),
  removeWatcher: vi.fn(),
  openSettings: vi.fn(),
  drainQueuedLocations: vi.fn(),
  checkBackgroundPermission: vi.fn(),
  requestBackgroundPermission: vi.fn(),
}));
const geo = vi.hoisted(() => ({
  checkPermissions: vi.fn(),
  requestPermissions: vi.fn(),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => platform.native,
    getPlatform: () => platform.current,
  },
  registerPlugin: () => plugin,
}));
vi.mock('@capacitor/geolocation', () => ({ Geolocation: geo }));

import { createProductionBridges } from '../src/services/background-geolocation-native';

const CONFIG = {
  tripName: 'Test Trip',
  notificationTitle: 'Recording Test Trip',
  notificationText: 'Your route is being recorded.',
};

beforeEach(async () => {
  // The watcher id is module level: stop any watcher a prior test
  // left running, then reset the mocks and the platform.
  await createProductionBridges().bridge.stop();
  vi.clearAllMocks();
  platform.current = 'android';
  platform.native = true;
  plugin.addWatcher.mockResolvedValue('watcher-1');
  plugin.removeWatcher.mockResolvedValue(undefined);
});

describe('R4. Watcher bridge (production, mocked plugin)', () => {
  it('isAvailable is true on native Android, false on web and on iOS', () => {
    const { bridge } = createProductionBridges();
    expect(bridge.isAvailable()).toBe(true);
    platform.current = 'web';
    platform.native = false;
    expect(bridge.isAvailable()).toBe(false);
    platform.current = 'ios';
    platform.native = true;
    expect(bridge.isAvailable()).toBe(false);
  });

  it('start calls addWatcher with the notification copy, no permission request, and the mode filter', async () => {
    const { bridge } = createProductionBridges();
    await bridge.start({ mode: 'balanced', ...CONFIG });
    expect(plugin.addWatcher).toHaveBeenCalledTimes(1);
    const options = plugin.addWatcher.mock.calls[0][0];
    expect(options).toEqual({
      backgroundTitle: 'Recording Test Trip',
      backgroundMessage: 'Your route is being recorded.',
      requestPermissions: false,
      stale: false,
      distanceFilter: 25,
    });
  });

  it('the mode filters are Light 100, Balanced 25, Detailed 0', async () => {
    const { bridge } = createProductionBridges();
    await bridge.start({ mode: 'light', ...CONFIG });
    expect(plugin.addWatcher.mock.calls[0][0].distanceFilter).toBe(100);
    await bridge.stop();
    await bridge.start({ mode: 'detailed', ...CONFIG });
    expect(plugin.addWatcher.mock.calls[1][0].distanceFilter).toBe(0);
  });

  it('start is idempotent: a second start adds no watcher', async () => {
    const { bridge } = createProductionBridges();
    await bridge.start({ mode: 'balanced', ...CONFIG });
    await bridge.start({ mode: 'balanced', ...CONFIG });
    expect(plugin.addWatcher).toHaveBeenCalledTimes(1);
  });

  it('a watcher started by one bridges object is stopped by another', async () => {
    const first = createProductionBridges();
    await first.bridge.start({ mode: 'balanced', ...CONFIG });
    expect(first.hasWatcher()).toBe(true);
    const second = createProductionBridges();
    expect(second.hasWatcher()).toBe(true);
    await second.bridge.stop();
    expect(plugin.removeWatcher).toHaveBeenCalledTimes(1);
    expect(plugin.removeWatcher).toHaveBeenCalledWith({ id: 'watcher-1' });
    expect(first.hasWatcher()).toBe(false);
  });

  it('stop with nothing started calls nothing', async () => {
    const { bridge } = createProductionBridges();
    await bridge.stop();
    expect(plugin.removeWatcher).not.toHaveBeenCalled();
  });

  it('the watcher callback is a signal only: it fires onFixesWaiting and writes nothing', async () => {
    const onFixesWaiting = vi.fn();
    const { bridge } = createProductionBridges({ onFixesWaiting });
    await bridge.start({ mode: 'balanced', ...CONFIG });
    const callback = plugin.addWatcher.mock.calls[0][1];
    callback({ coords: { latitude: 1, longitude: 2 } }, undefined);
    expect(onFixesWaiting).toHaveBeenCalledTimes(1);
    callback(undefined, new Error('no fix'));
    expect(onFixesWaiting).toHaveBeenCalledTimes(1);
  });

  it('a rejected addWatcher rejects start and leaves no watcher', async () => {
    plugin.addWatcher.mockRejectedValue(new Error('service not bound'));
    const bridges = createProductionBridges();
    await expect(bridges.bridge.start({ mode: 'balanced', ...CONFIG })).rejects.toThrow('service not bound');
    expect(bridges.hasWatcher()).toBe(false);
  });
});

describe('R3. Queue drain mapping (production bridge)', () => {
  it('maps plugin fixes to {lat, lng, accuracyM, t} in order, null accuracy as undefined', async () => {
    plugin.drainQueuedLocations.mockResolvedValue({
      fixes: [
        { latitude: 38.72, longitude: -9.14, accuracy: 10, time: 1000 },
        { latitude: 38.73, longitude: -9.13, accuracy: null, time: 2000 },
      ],
    });
    const { queue } = createProductionBridges();
    const fixes = await queue.drain();
    expect(fixes).toHaveLength(2);
    expect(fixes[0]).toEqual({ lat: 38.72, lng: -9.14, accuracyM: 10, t: 1000 });
    expect(fixes[1].lat).toBe(38.73);
    expect(fixes[1].accuracyM).toBeUndefined();
    expect(fixes[1].t).toBe(2000);
  });

  it('a rejected drain resolves empty rather than throwing', async () => {
    plugin.drainQueuedLocations.mockRejectedValue(new Error('gone'));
    const { queue } = createProductionBridges();
    await expect(queue.drain()).resolves.toEqual([]);
  });
});

describe('R5. Permission halves (production bridge)', () => {
  it('fine permission reads the location field, granted only when exactly granted', async () => {
    const { bridge } = createProductionBridges();
    geo.checkPermissions.mockResolvedValue({ location: 'granted', coarseLocation: 'granted' });
    await expect(bridge.hasFinePermission()).resolves.toBe(true);
    geo.checkPermissions.mockResolvedValue({ location: 'prompt', coarseLocation: 'granted' });
    await expect(bridge.hasFinePermission()).resolves.toBe(false);
    geo.requestPermissions.mockResolvedValue({ location: 'granted', coarseLocation: 'granted' });
    await expect(bridge.requestFinePermission()).resolves.toBe(true);
    expect(geo.requestPermissions).toHaveBeenCalledWith({ permissions: ['location'] });
  });

  it('background permission goes through the fork methods, and a rejection reads as false', async () => {
    const { bridge } = createProductionBridges();
    plugin.checkBackgroundPermission.mockResolvedValue({ granted: true });
    await expect(bridge.hasBackgroundPermission()).resolves.toBe(true);
    plugin.requestBackgroundPermission.mockResolvedValue({ granted: false });
    await expect(bridge.requestBackgroundPermission()).resolves.toBe(false);
    plugin.checkBackgroundPermission.mockRejectedValue(new Error('no method'));
    await expect(bridge.hasBackgroundPermission()).resolves.toBe(false);
  });
});

describe('R9. Battery bridge', () => {
  it('reads navigator.getBattery where it exists and returns null where it does not', async () => {
    const { battery } = createProductionBridges();
    const original = (globalThis as { navigator?: unknown }).navigator;
    try {
      Object.defineProperty(globalThis, 'navigator', {
        value: { getBattery: async () => ({ level: 0.42 }) },
        configurable: true,
      });
      await expect(battery.level()).resolves.toBe(0.42);
      Object.defineProperty(globalThis, 'navigator', {
        value: {},
        configurable: true,
      });
      await expect(battery.level()).resolves.toBeNull();
    } finally {
      Object.defineProperty(globalThis, 'navigator', {
        value: original,
        configurable: true,
      });
    }
  });
});

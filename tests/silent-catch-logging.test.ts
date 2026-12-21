// Silent catch logging gates (broken features audit, Dec 21, 2026,
// Findings 6 and 7): a failure the traveler cannot see must still
// leave its reason in the on device error log. Before this fix,
// CapacitorLocateService.currentPosition swallowed every error into
// a bare null, and CapacitorNotifyService swallowed its action type
// registration, its action listener registration, and its snooze
// reschedule failures into catch(() => undefined), so a broken
// plugin left no trace anywhere. These tests force each failure
// and assert the log was written; the traveler facing behavior
// (null position, no crash) is unchanged.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@capacitor/core', () => ({
  WebPlugin: class {},
  registerPlugin: () => ({}),
  Capacitor: {
    isNativePlatform: () => true,
    getPlatform: () => 'android',
  },
}));

vi.mock('@capacitor/geolocation', () => ({
  Geolocation: {
    checkPermissions: async () => ({ location: 'granted', coarseLocation: 'granted' }),
    requestPermissions: async () => ({ location: 'granted', coarseLocation: 'granted' }),
    getCurrentPosition: async () => {
      throw new Error('position unavailable (fictional)');
    },
  },
}));

vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    registerActionTypes: async () => {
      throw new Error('registration failed (fictional)');
    },
    addListener: async () => {
      throw new Error('listener failed (fictional)');
    },
    checkPermissions: async () => ({ display: 'granted' }),
    requestPermissions: async () => ({ display: 'granted' }),
    schedule: async () => undefined,
    getPending: async () => ({ notifications: [] }),
  },
}));

import { CapacitorLocateService } from '../src/services/locate-capacitor';
import { CapacitorNotifyService } from '../src/services/notify-capacitor';
import { ErrorLog } from '../src/services/error-log';

const stubLinks = {
  placeUrl: (_q: string) => 'https://example.com/place',
  directionsUrl: (_q: string) => 'https://example.com/directions',
};
const stubFallback = { notify: async () => undefined };

let recordSpy: ReturnType<typeof vi.spyOn>;
let contexts: string[];

beforeEach(() => {
  contexts = [];
  recordSpy = vi
    .spyOn(ErrorLog.prototype, 'record')
    .mockImplementation((_kind: unknown, _err: unknown, context: unknown) => {
      contexts.push(String(context));
      return undefined as never;
    });
});

afterEach(() => {
  recordSpy.mockRestore();
});

describe('silent catches keep their reason in the error log', () => {
  it('Finding 6: a geolocation failure returns null and is logged', async () => {
    const svc = new CapacitorLocateService(stubLinks, () => false);
    const pos = await svc.currentPosition();
    expect(pos).toBeNull();
    expect(contexts).toContain('locate currentPosition');
  });

  it('Finding 7: action type registration failure is logged', async () => {
    new CapacitorNotifyService(stubFallback, () => true);
    await new Promise((r) => setTimeout(r, 0));
    expect(contexts).toContain('notify register action types');
  });

  it('Finding 7: action listener registration failure is logged', async () => {
    new CapacitorNotifyService(stubFallback, () => true);
    await new Promise((r) => setTimeout(r, 0));
    expect(contexts).toContain('notify action listener');
  });
});

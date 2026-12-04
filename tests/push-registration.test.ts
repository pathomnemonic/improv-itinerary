// Push registration wait bound (Dec 3, 2026, pass 3 slice 23):
// registerPush used to await the plugin's first registration event
// with no bound, so a build whose plugin never reports registration
// or registrationError (some Android builds swallow it silently)
// hung the caller forever. These tests drive the plugin through
// mocks: no event ever fires, an event fires, and an error fires.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const handlers = vi.hoisted(() => new Map<string, (arg: never) => void>());

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => true,
    getPlatform: () => 'android',
  },
}));

vi.mock('@capacitor/app', () => ({
  App: {
    addListener: vi.fn(async () => ({ remove: async () => undefined })),
  },
}));

vi.mock('@capacitor/push-notifications', () => ({
  PushNotifications: {
    checkPermissions: async () => ({ receive: 'granted' }),
    requestPermissions: async () => ({ receive: 'granted' }),
    addListener: async (event: string, cb: (arg: never) => void) => {
      handlers.set(event, cb);
      return { remove: async () => undefined };
    },
    register: async () => undefined,
    createChannel: async () => undefined,
  },
}));

import { REGISTRATION_TIMEOUT_MS, registerPush } from '../src/services/push-share/push';

const options = {
  getUserId: async () => 'user-1',
  writeToken: async () => undefined,
};

describe('registerPush wait bound', () => {
  beforeEach(() => {
    handlers.clear();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('answers null when the plugin never reports registration or an error', async () => {
    const pending = registerPush('improv', options);
    // Let the call reach its wait, then run the clock out: without
    // the bound this promise never settles and the test would hang
    // rather than fail, which is exactly the production shape.
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(REGISTRATION_TIMEOUT_MS + 1);
    await expect(pending).resolves.toBeNull();
  });

  it('resolves with the token when registration reports one inside the bound', async () => {
    const pending = registerPush('improv', options);
    await vi.advanceTimersByTimeAsync(0);
    handlers.get('registration')?.({ value: 'token-abc' } as never);
    await expect(pending).resolves.toEqual({
      token: 'token-abc',
      platform: 'android',
      provider: 'fcm',
    });
  });

  it('answers null when registration reports an error', async () => {
    const pending = registerPush('improv', options);
    await vi.advanceTimersByTimeAsync(0);
    handlers.get('registrationError')?.({} as never);
    await expect(pending).resolves.toBeNull();
  });
});

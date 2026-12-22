// Audit spot fixes 15: the fix on the spot items from the whole
// tree audit settlement for slice 70 (settlements/audit-slice-70
// -settlement-2026-12-22.md). One section per item:
//   S70-1 companionDisplayName's removed companion fallback
//         carries a short id suffix, so two removed companions
//         render as distinguishable parties.
//   S70-2 pro-upgrade.ts names Android on Android native instead
//         of pointing at the iOS app; web and iOS unchanged.
//   S70-3 the trip deletion commit clears the trip's Now mode
//         overrides and its safety check in state, commit only.
//   S70-4 point home's watchPosition error line reads the error
//         code: only PERMISSION_DENIED says the permission is
//         off; every other code says the location could not be
//         found right now.
//   S70-5 holdWakeLock re acquires on visibilitychange after the
//         platform drops the lock on a hide, and its teardown
//         removes the listener.
// S70-6 (usingOfflineTiles' unreadable onLine) is NOT in this
// landing: stopped on a premise conflict, recorded in full in
// the landing record and relayed as R70-2. Its pins were written
// and did discriminate while the item was applied; this file
// carries no S70-6 pins.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

let platform = 'web';
let nativePlatform = false;

vi.mock('@capacitor/core', () => ({
  WebPlugin: class {},
  registerPlugin: () =>
    new Proxy(
      {},
      {
        get: (_target, prop) => {
          if (prop === 'then' || typeof prop === 'symbol') return undefined;
          return async () => undefined;
        },
      },
    ),
  Capacitor: {
    isNativePlatform: () => nativePlatform,
    getPlatform: () => platform,
  },
}));

import { companionDisplayName } from '../src/ui/money-view';
import type { Companion } from '../src/core/types';
import { OWNER_COMPANION_ID } from '../src/core/votes';
import { proUpgradeHtml } from '../src/ui/pro-upgrade';
import type { ProController } from '../src/services/pro-controller';
import { clearModeOverridesForTrip, modeOverrideFor, setModeOverride } from '../src/ui/now-screen';
import {
  clearSafetyStateForTrip,
  readSafetyState,
  recordSafetyCheckIn,
  writeSafetyConfig,
} from '../src/ui/push-settings';
import { holdWakeLock } from '../src/ui/modal';
import { mountPointHome } from '../src/ui/point-home';
import { FakeElement, installFakeDocument } from './fake-dom';

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(k: string): string | null {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.map.set(k, v);
  }
  removeItem(k: string): void {
    this.map.delete(k);
  }
}

const g = globalThis as { localStorage?: Storage };

function installStorage(): void {
  g.localStorage = new MemoryStorage() as unknown as Storage;
}

function setNavigator(value: unknown): void {
  Object.defineProperty(globalThis, 'navigator', { value, configurable: true, writable: true });
}

// ----------------------------------------------------------------
// S70-1: the removed companion fallback.

describe('S70-1: removed companions render as distinguishable parties', () => {
  const companions: Companion[] = [
    { id: 'comp-aaaa1111', tripId: 'trip-1', name: 'Ruth', createdBy: 'owner' },
  ];

  it('keeps the saved name and the owner label (preservation)', () => {
    expect(companionDisplayName(companions, 'comp-aaaa1111')).toBe('Ruth');
    expect(companionDisplayName(companions, OWNER_COMPANION_ID)).toBe('You');
  });

  it('suffixes the fallback with the last four of the id', () => {
    expect(companionDisplayName(companions, 'gone-0000wxyz')).toBe('A companion (wxyz)');
    expect(companionDisplayName(companions, 'gone-0000pqrs')).toBe('A companion (pqrs)');
    expect(companionDisplayName(companions, 'gone-0000wxyz')).not.toBe(
      companionDisplayName(companions, 'gone-0000pqrs'),
    );
  });
});

// ----------------------------------------------------------------
// S70-2: the Pro upgrade note on Android native.

describe('S70-2: the Pro upgrade note names the traveler’s own platform', () => {
  const controller = {
    state: { active: false, signedIn: true, until: null, plan: null, source: null },
    status: 'idle',
    products: [],
    notice: null,
  } as unknown as ProController;

  beforeEach(() => {
    platform = 'web';
    nativePlatform = false;
  });

  it('tells an Android native traveler subscriptions are not yet available on Android', () => {
    platform = 'android';
    nativePlatform = true;
    const html = proUpgradeHtml(controller);
    expect(html).toContain('Subscriptions are not yet available on Android.');
    expect(html).not.toContain('Subscriptions are available on the iOS app.');
  });

  it('keeps the iOS line on the web (preservation)', () => {
    const html = proUpgradeHtml(controller);
    expect(html).toContain('Subscriptions are available on the iOS app.');
    expect(html).not.toContain('Subscriptions are not yet available on Android.');
  });

  it('keeps the iOS product branch on iOS native (preservation)', () => {
    platform = 'ios';
    nativePlatform = true;
    const html = proUpgradeHtml(controller);
    expect(html).not.toContain('Subscriptions are not yet available on Android.');
    expect(html).not.toContain('Subscriptions are available on the iOS app.');
  });
});

// ----------------------------------------------------------------
// S70-3: the deletion commit clears the Now overrides and the
// safety state for the trip.

describe('S70-3: clearing a trip’s Now overrides and safety state', () => {
  beforeEach(() => {
    installStorage();
  });

  afterEach(() => {
    delete g.localStorage;
  });

  it('drops only the deleted trip’s mode overrides', () => {
    setModeOverride('trip-1', 'day-1', 'rest');
    setModeOverride('trip-12', 'day-1', 'go');
    setModeOverride('trip-2', 'day-9', 'go');
    clearModeOverridesForTrip('trip-1');
    expect(modeOverrideFor('trip-1', 'day-1')).toBeNull();
    expect(modeOverrideFor('trip-12', 'day-1')).toBe('go');
    expect(modeOverrideFor('trip-2', 'day-9')).toBe('go');
  });

  it('drops only the deleted trip’s safety state', () => {
    writeSafetyConfig('trip-1', {
      enabled: true,
      buddyUserId: 'user-buddy',
      dueTimes: ['21:00'],
      graceMin: 45,
    });
    recordSafetyCheckIn('trip-1', '2027-05-15T21:05:00.000Z');
    writeSafetyConfig('trip-2', {
      enabled: true,
      buddyUserId: 'user-other',
      dueTimes: ['08:30'],
      graceMin: 30,
    });
    clearSafetyStateForTrip('trip-1');
    const cleared = readSafetyState('trip-1');
    expect(cleared.config.enabled).toBe(false);
    expect(cleared.config.buddyUserId).toBeNull();
    expect(cleared.lastCheckInISO).toBeNull();
    const kept = readSafetyState('trip-2');
    expect(kept.config.buddyUserId).toBe('user-other');
  });

  it('app.ts calls both in the deletion commit, after removeDiscoverSelection', () => {
    const src = readFileSync(new URL('../src/ui/app.ts', import.meta.url), 'utf8');
    expect(src).toContain('clearModeOverridesForTrip,');
    expect(src).toContain('clearSafetyStateForTrip,');
    const at = src.indexOf('removeDiscoverSelection(tripId);');
    expect(at).toBeGreaterThan(-1);
    const after = src.slice(at, at + 700);
    expect(after).toContain('clearModeOverridesForTrip(tripId);');
    expect(after).toContain('clearSafetyStateForTrip(tripId);');
  });
});

// ----------------------------------------------------------------
// S70-4: the point home error line reads the error code.

describe('S70-4: point home names the real cause of a failed fix', () => {
  const realNavigator = (globalThis as { navigator?: unknown }).navigator;

  function mountAndFail(code: number): string {
    installFakeDocument();
    (globalThis as { window?: unknown }).window = {
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    (globalThis as { DeviceOrientationEvent?: unknown }).DeviceOrientationEvent = class {};
    let errorCb: ((e: { code: number }) => void) | null = null;
    setNavigator({
      geolocation: {
        watchPosition: (_ok: unknown, err: (e: { code: number }) => void) => {
          errorCb = err;
          return 7;
        },
        clearWatch: () => {},
      },
    });
    const host = new FakeElement('div');
    mountPointHome(host as unknown as HTMLElement, {
      name: 'Casa Test',
      coords: { lat: 1, lng: 2 },
    });
    const wrap = host.children[0];
    const btn = wrap.children[0];
    btn.dispatch('click', { target: btn });
    expect(errorCb).not.toBeNull();
    errorCb!({ code });
    return wrap.children[2].textContent;
  }

  afterEach(() => {
    setNavigator(realNavigator);
    delete (globalThis as { window?: unknown }).window;
    delete (globalThis as { DeviceOrientationEvent?: unknown }).DeviceOrientationEvent;
  });

  it('keeps the permission line for PERMISSION_DENIED (preservation)', () => {
    expect(mountAndFail(1)).toBe(
      'Location is off for this app, so it cannot say which way. You can still open the address in Maps.',
    );
  });

  it('does not blame the permission for POSITION_UNAVAILABLE or TIMEOUT', () => {
    expect(mountAndFail(2)).toBe(
      'Your location could not be found right now, so it cannot say which way. You can still open the address in Maps.',
    );
    expect(mountAndFail(3)).toBe(
      'Your location could not be found right now, so it cannot say which way. You can still open the address in Maps.',
    );
  });
});

// ----------------------------------------------------------------
// S70-5: holdWakeLock re acquires after a hide.

describe('S70-5: holdWakeLock takes the lock back when the page returns', () => {
  const realNavigator = (globalThis as { navigator?: unknown }).navigator;
  const realDocument = (globalThis as { document?: unknown }).document;

  interface FakeSentinel {
    released: boolean;
    release: () => Promise<void>;
    addEventListener: (type: 'release', fn: () => void) => void;
    drop: () => void;
  }

  function makeSentinel(): FakeSentinel {
    const listeners: (() => void)[] = [];
    const sentinel: FakeSentinel = {
      released: false,
      release: async () => {
        sentinel.released = true;
      },
      addEventListener: (_type, fn) => {
        listeners.push(fn);
      },
      drop: () => {
        sentinel.released = true;
        for (const fn of listeners) fn();
      },
    };
    return sentinel;
  }

  async function flush(): Promise<void> {
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
  }

  afterEach(() => {
    setNavigator(realNavigator);
    (globalThis as { document?: unknown }).document = realDocument;
  });

  it('re acquires on visible after a platform drop, and stops after teardown', async () => {
    const sentinels: FakeSentinel[] = [];
    setNavigator({
      wakeLock: {
        request: async () => {
          const s = makeSentinel();
          sentinels.push(s);
          return s;
        },
      },
    });
    const docListeners = new Map<string, Set<() => void>>();
    const fakeDoc = {
      visibilityState: 'visible',
      addEventListener: (type: string, fn: () => void) => {
        let set = docListeners.get(type);
        if (!set) {
          set = new Set();
          docListeners.set(type, set);
        }
        set.add(fn);
      },
      removeEventListener: (type: string, fn: () => void) => {
        docListeners.get(type)?.delete(fn);
      },
    };
    (globalThis as { document?: unknown }).document = fakeDoc;
    const fireVisibility = (): void => {
      for (const fn of [...(docListeners.get('visibilitychange') ?? [])]) fn();
    };

    const release = holdWakeLock();
    await flush();
    expect(sentinels).toHaveLength(1);

    // The platform drops the lock when the page hides.
    sentinels[0].drop();
    fakeDoc.visibilityState = 'hidden';
    fireVisibility();
    await flush();
    expect(sentinels).toHaveLength(1);

    // The page returns: the lock is taken back.
    fakeDoc.visibilityState = 'visible';
    fireVisibility();
    await flush();
    expect(sentinels).toHaveLength(2);

    // A further visibility cycle while the lock is held asks for
    // no second lock.
    fireVisibility();
    await flush();
    expect(sentinels).toHaveLength(2);

    // Teardown releases the held lock and removes the listener:
    // a later return asks for nothing.
    release();
    expect(sentinels[1].released).toBe(true);
    sentinels[1].drop();
    fireVisibility();
    await flush();
    expect(sentinels).toHaveLength(2);
  });
});

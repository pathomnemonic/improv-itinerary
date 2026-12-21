import { describe, it, expect } from 'vitest';
import type {
  PermissionName,
  PermissionState,
  PermissionsPort,
} from '../src/services/capabilities';
import {
  CapacitorPermissionsPort,
  type GeolocationPluginPort,
  type LocalNotificationsPluginPort,
  type MotionConstructor,
  type MotionPort,
  type OpenSettingsPlugin,
} from '../src/services/permissions-capacitor';

// ---------------------------------------------------------------------------
// Helpers: fake plugin ports
// ---------------------------------------------------------------------------

function fakeGeo(
  location: string = 'prompt',
  coarseLocation: string = 'prompt',
  afterRequest?: { location: string; coarseLocation: string },
): GeolocationPluginPort & { requestCalls: number } {
  const fake = {
    requestCalls: 0,
    checkPermissions: async () => ({
      location: afterRequest && fake.requestCalls > 0 ? afterRequest.location : location,
      coarseLocation:
        afterRequest && fake.requestCalls > 0
          ? afterRequest.coarseLocation
          : coarseLocation,
    }),
    requestPermissions: async () => {
      fake.requestCalls++;
      const loc = afterRequest ? afterRequest.location : location;
      const coarse = afterRequest ? afterRequest.coarseLocation : coarseLocation;
      return { location: loc, coarseLocation: coarse };
    },
  };
  return fake;
}

function fakeNotif(
  display: string = 'prompt',
  afterRequest?: string,
): LocalNotificationsPluginPort & { requestCalls: number } {
  const fake = {
    requestCalls: 0,
    checkPermissions: async () => ({
      display: afterRequest && fake.requestCalls > 0 ? afterRequest : display,
    }),
    requestPermissions: async () => {
      fake.requestCalls++;
      return { display: afterRequest ?? display };
    },
  };
  return fake;
}

function fakeMotion(ctor: MotionConstructor | undefined): MotionPort & { requestCalls: number } {
  return {
    requestCalls: 0,
    constructor: () => ctor,
  };
}

function fakeSettings(): OpenSettingsPlugin & { calls: number } {
  return {
    calls: 0,
    async open() {
      this.calls++;
    },
  };
}

function makePort(opts: {
  geo?: GeolocationPluginPort;
  notif?: LocalNotificationsPluginPort;
  motion?: MotionPort;
  settings?: OpenSettingsPlugin;
}): CapacitorPermissionsPort {
  return new CapacitorPermissionsPort(opts);
}

// ---------------------------------------------------------------------------
// G1. Type satisfaction
// ---------------------------------------------------------------------------

describe('G1: type satisfaction', () => {
  it('CapacitorPermissionsPort is assignable to PermissionsPort', () => {
    const port: PermissionsPort = new CapacitorPermissionsPort({
      geo: fakeGeo(),
      notif: fakeNotif(),
      motion: fakeMotion(undefined),
      settings: fakeSettings(),
    });
    // The assignment above is the compile time proof; at runtime confirm the shape.
    expect(typeof port.state).toBe('function');
    expect(typeof port.request).toBe('function');
    expect(typeof port.openSettings).toBe('function');
  });
});

// ---------------------------------------------------------------------------
// G2. Location mapping
// ---------------------------------------------------------------------------

describe('G2: location mapping', () => {
  it('location granted maps to granted', async () => {
    const port = makePort({ geo: fakeGeo('granted', 'granted'), notif: fakeNotif(), motion: fakeMotion(undefined), settings: fakeSettings() });
    expect(await port.state('location')).toBe('granted');
  });

  it('location prompt maps to prompt', async () => {
    const port = makePort({ geo: fakeGeo('prompt', 'prompt'), notif: fakeNotif(), motion: fakeMotion(undefined), settings: fakeSettings() });
    expect(await port.state('location')).toBe('prompt');
  });

  it('location denied maps to denied', async () => {
    const port = makePort({ geo: fakeGeo('denied', 'denied'), notif: fakeNotif(), motion: fakeMotion(undefined), settings: fakeSettings() });
    expect(await port.state('location')).toBe('denied');
  });

  it('coarse only (fine not granted, coarse granted) maps to limited', async () => {
    const port = makePort({ geo: fakeGeo('denied', 'granted'), notif: fakeNotif(), motion: fakeMotion(undefined), settings: fakeSettings() });
    expect(await port.state('location')).toBe('limited');
  });

  it('coarse only with fine prompt maps to limited', async () => {
    const port = makePort({ geo: fakeGeo('prompt', 'granted'), notif: fakeNotif(), motion: fakeMotion(undefined), settings: fakeSettings() });
    expect(await port.state('location')).toBe('limited');
  });

  it('request returns the post-ask read of the same mapping', async () => {
    const geo = fakeGeo('prompt', 'prompt', { location: 'granted', coarseLocation: 'granted' });
    const port = makePort({ geo, notif: fakeNotif(), motion: fakeMotion(undefined), settings: fakeSettings() });
    expect(await port.request('location')).toBe('granted');
    expect(geo.requestCalls).toBe(1);
  });

  it('request with coarse only result returns limited', async () => {
    const geo = fakeGeo('prompt', 'prompt', { location: 'denied', coarseLocation: 'granted' });
    const port = makePort({ geo, notif: fakeNotif(), motion: fakeMotion(undefined), settings: fakeSettings() });
    expect(await port.request('location')).toBe('limited');
  });
});

// ---------------------------------------------------------------------------
// G3. Notifications mapping
// ---------------------------------------------------------------------------

describe('G3: notifications mapping', () => {
  it('display granted maps to granted', async () => {
    const port = makePort({ geo: fakeGeo(), notif: fakeNotif('granted'), motion: fakeMotion(undefined), settings: fakeSettings() });
    expect(await port.state('notifications')).toBe('granted');
  });

  it('display prompt maps to prompt', async () => {
    const port = makePort({ geo: fakeGeo(), notif: fakeNotif('prompt'), motion: fakeMotion(undefined), settings: fakeSettings() });
    expect(await port.state('notifications')).toBe('prompt');
  });

  it('display denied maps to denied', async () => {
    const port = makePort({ geo: fakeGeo(), notif: fakeNotif('denied'), motion: fakeMotion(undefined), settings: fakeSettings() });
    expect(await port.state('notifications')).toBe('denied');
  });

  it('request returns the post-ask state', async () => {
    const notif = fakeNotif('prompt', 'granted');
    const port = makePort({ geo: fakeGeo(), notif, motion: fakeMotion(undefined), settings: fakeSettings() });
    expect(await port.request('notifications')).toBe('granted');
    expect(notif.requestCalls).toBe(1);
  });

  it('request denied returns denied', async () => {
    const notif = fakeNotif('prompt', 'denied');
    const port = makePort({ geo: fakeGeo(), notif, motion: fakeMotion(undefined), settings: fakeSettings() });
    expect(await port.request('notifications')).toBe('denied');
  });
});

// ---------------------------------------------------------------------------
// G4. State never prompts
// ---------------------------------------------------------------------------

describe('G4: state never prompts', () => {
  it('state() makes zero calls to any request route for all seven names', async () => {
    const geo = fakeGeo('prompt', 'prompt');
    const notif = fakeNotif('prompt');
    const motionCtor: MotionConstructor = {
      requestPermission: async () => 'granted',
    };
    const motion: MotionPort & { requestCalls: number } = {
      requestCalls: 0,
      constructor: () => motionCtor,
    };
    const settings = fakeSettings();
    const port = makePort({ geo, notif, motion, settings });

    const names: PermissionName[] = [
      'camera',
      'location',
      'notifications',
      'photos',
      'contacts',
      'motion',
      'calendar',
    ];

    for (const name of names) {
      await port.state(name);
    }

    expect(geo.requestCalls).toBe(0);
    expect(notif.requestCalls).toBe(0);
    // Motion's requestPermission should not have been called via state
    // We can verify by checking the motionAnswer would still be prompt
    expect(await port.state('motion')).toBe('prompt');
  });
});

// ---------------------------------------------------------------------------
// G5. Unavailable honesty
// ---------------------------------------------------------------------------

describe('G5: unavailable honesty', () => {
  const unavailableNames: PermissionName[] = ['camera', 'photos', 'contacts', 'calendar'];

  it('state resolves unavailable for uninstalled plugin names', async () => {
    const geo = fakeGeo();
    const notif = fakeNotif();
    const port = makePort({ geo, notif, motion: fakeMotion(undefined), settings: fakeSettings() });
    for (const name of unavailableNames) {
      expect(await port.state(name)).toBe('unavailable');
    }
  });

  it('request resolves unavailable and makes no plugin call', async () => {
    const geo = fakeGeo();
    const notif = fakeNotif();
    const port = makePort({ geo, notif, motion: fakeMotion(undefined), settings: fakeSettings() });
    for (const name of unavailableNames) {
      expect(await port.request(name)).toBe('unavailable');
    }
    // No plugin calls were made
    expect(geo.requestCalls).toBe(0);
    expect(notif.requestCalls).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// G6. Motion
// ---------------------------------------------------------------------------

describe('G6: motion', () => {
  it('no constructor answers unavailable', async () => {
    const port = makePort({ geo: fakeGeo(), notif: fakeNotif(), motion: fakeMotion(undefined), settings: fakeSettings() });
    expect(await port.state('motion')).toBe('unavailable');
    expect(await port.request('motion')).toBe('unavailable');
  });

  it('constructor without requestPermission answers granted', async () => {
    const ctor: MotionConstructor = {};
    const port = makePort({ geo: fakeGeo(), notif: fakeNotif(), motion: fakeMotion(ctor), settings: fakeSettings() });
    expect(await port.state('motion')).toBe('granted');
    expect(await port.request('motion')).toBe('granted');
  });

  it('constructor with requestPermission: prompt before request, then remembered', async () => {
    let answer: 'granted' | 'denied' = 'granted';
    const ctor: MotionConstructor = {
      requestPermission: async () => answer,
    };
    const port = makePort({ geo: fakeGeo(), notif: fakeNotif(), motion: fakeMotion(ctor), settings: fakeSettings() });

    // Before any request, state is prompt
    expect(await port.state('motion')).toBe('prompt');

    // After request, the answer is remembered
    expect(await port.request('motion')).toBe('granted');

    // Later state returns the remembered answer, not prompt
    expect(await port.state('motion')).toBe('granted');
  });

  it('denied answer is remembered', async () => {
    const ctor: MotionConstructor = {
      requestPermission: async () => 'denied',
    };
    const port = makePort({ geo: fakeGeo(), notif: fakeNotif(), motion: fakeMotion(ctor), settings: fakeSettings() });

    expect(await port.request('motion')).toBe('denied');
    expect(await port.state('motion')).toBe('denied');
  });
});

// ---------------------------------------------------------------------------
// G7. openSettings
// ---------------------------------------------------------------------------

describe('G7: openSettings', () => {
  it('calls the plugin open method', async () => {
    const settings = fakeSettings();
    const port = makePort({ geo: fakeGeo(), notif: fakeNotif(), motion: fakeMotion(undefined), settings });
    await port.openSettings();
    expect(settings.calls).toBe(1);
  });

  it('web stub resolves without error', async () => {
    // The OpenSettingsWeb class is used internally; simulate it here
    const webStub: OpenSettingsPlugin = { open: async () => {} };
    const port = makePort({ geo: fakeGeo(), notif: fakeNotif(), motion: fakeMotion(undefined), settings: webStub });
    await expect(port.openSettings()).resolves.toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// G8 (partial). Full suite pass and scan-personal are run externally.
// No user-facing strings are added by this build, so no-unbuilt-copy passes.
// ---------------------------------------------------------------------------

describe('G8: no unbuilt copy in new code', () => {
  it('the new file exports no user-facing strings containing "coming soon"', async () => {
    // This is a structural assertion: the module has no exported string
    // constants; all user-facing copy lives in the design branch's
    // permissions.ts registry, not in this Capacitor implementation.
    const mod = await import('../src/services/permissions-capacitor');
    const exported = Object.values(mod as Record<string, unknown>).filter(
      (v): v is string => typeof v === 'string',
    );
    for (const s of exported) {
      expect(s.toLowerCase()).not.toContain('coming soon');
    }
  });
});

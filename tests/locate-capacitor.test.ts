// Precise location gate (Dec 17, 2026, Defect 4 remainder):
// CapacitorLocateService requests fine and coarse location together
// after showing a plain in app explanation, uses high accuracy when
// fine is granted, and falls back to an approximate fix when only
// coarse is granted. These tests cover the manifest declaration, the
// runtime permission request (order and content), the high accuracy
// path, the approximate fallback, the denied early exit, and the
// already granted fast path. The mock pattern follows
// tests/push-registration.test.ts for Capacitor plugins; the manifest
// gate follows tests/notification-icon.test.ts for disk reads.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// ---------------------------------------------------------------------------
// Scriptable Geolocation mock. checkPermissions returns a different answer
// depending on how many times it has been called so the pre-request and
// post-request phases can differ within one test.
// ---------------------------------------------------------------------------

const checkPermissionsResults = vi.hoisted(
  () => [] as Array<{ location: string; coarseLocation: string }>,
);
let checkPermissionsCallIndex = 0;

const mockGetCurrentPosition = vi.hoisted(() => vi.fn());
const mockRequestPermissions = vi.hoisted(() => vi.fn());
const mockCheckPermissions = vi.hoisted(() => vi.fn());

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => true,
    getPlatform: () => 'android',
  },
  // The toast now draws the mascot, which reaches the profile service and the Capacitor plugin base.
  WebPlugin: class {},
  registerPlugin: () => ({}),
}));

vi.mock('@capacitor/geolocation', () => ({
  Geolocation: {
    checkPermissions: (...args: unknown[]) => mockCheckPermissions(...args),
    requestPermissions: (...args: unknown[]) => mockRequestPermissions(...args),
    getCurrentPosition: (...args: unknown[]) => mockGetCurrentPosition(...args),
  },
}));

// Import the service and its exports AFTER the mocks are in place.
import {
  CapacitorLocateService,
  LOCATION_EXPLANATION,
} from '../src/services/locate-capacitor';
import type { CurrentPosition } from '../src/services/locate-capacitor';

// Stub links object so MapsLinkLocateService is never constructed.
const stubLinks = {
  placeUrl: (_q: string) => 'https://example.com/place',
  directionsUrl: (_q: string) => 'https://example.com/directions',
};

// Fictional position returned by the mock plugin.
const FAKE_TIMESTAMP = 1_700_000_000_000;
const FAKE_POSITION = {
  coords: {
    latitude: 32.2319,
    longitude: -110.9501,
    accuracy: 12.5,
    altitude: null,
    altitudeAccuracy: null,
    heading: null,
    speed: null,
  },
  timestamp: FAKE_TIMESTAMP,
};

// ---------------------------------------------------------------------------
// 1. Manifest gate (disk read pattern)
// ---------------------------------------------------------------------------

describe('Location manifest gate', () => {
  const manifestPath = resolve(
    __dirname,
    '..',
    'android',
    'app',
    'src',
    'main',
    'AndroidManifest.xml',
  );
  const manifestText = readFileSync(manifestPath, 'utf-8');

  it('AndroidManifest.xml declares ACCESS_FINE_LOCATION', () => {
    expect(manifestText).toContain(
      'android.permission.ACCESS_FINE_LOCATION',
    );
  });

  it('AndroidManifest.xml declares ACCESS_COARSE_LOCATION', () => {
    expect(manifestText).toContain(
      'android.permission.ACCESS_COARSE_LOCATION',
    );
  });
});

// ---------------------------------------------------------------------------
// 2–6. Runtime gates (vi.mock pattern)
// ---------------------------------------------------------------------------

describe('CapacitorLocateService permission and position gates', () => {
  let showExplanation: ReturnType<typeof vi.fn>;
  let service: CapacitorLocateService;

  // Tracks global invocation order across all mocks and spies so we can
  // assert that showExplanation is called BEFORE requestPermissions.
  let callOrder: string[];

  beforeEach(() => {
    callOrder = [];
    checkPermissionsCallIndex = 0;
    checkPermissionsResults.length = 0;

    showExplanation = vi.fn(async (_msg: string) => {
      callOrder.push('showExplanation');
    });

    mockCheckPermissions.mockReset();
    mockCheckPermissions.mockImplementation(async () => {
      const result =
        checkPermissionsResults[checkPermissionsCallIndex] ??
        checkPermissionsResults[checkPermissionsResults.length - 1];
      checkPermissionsCallIndex++;
      return result;
    });

    mockRequestPermissions.mockReset();
    mockRequestPermissions.mockImplementation(async () => {
      callOrder.push('requestPermissions');
      // After the request, the next checkPermissions call will use the
      // next entry in checkPermissionsResults (set up per test).
      return checkPermissionsResults[checkPermissionsResults.length - 1];
    });

    mockGetCurrentPosition.mockReset();
    mockGetCurrentPosition.mockImplementation(async () => FAKE_POSITION);

    service = new CapacitorLocateService(
      stubLinks,
      () => true,
      showExplanation as (message: string) => Promise<void>,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ---- Gate 2: Runtime request gate ----

  it('requests both location and coarseLocation after showing the explanation exactly once, in that order', async () => {
    // Pre-request: neither granted nor denied (prompt state).
    checkPermissionsResults.push(
      { location: 'prompt', coarseLocation: 'prompt' },
    );
    // Post-request: fine granted (the happy path after the prompt).
    checkPermissionsResults.push(
      { location: 'granted', coarseLocation: 'granted' },
    );

    await service.currentPosition();

    // showExplanation called exactly once with the right text.
    expect(showExplanation).toHaveBeenCalledTimes(1);
    expect(showExplanation).toHaveBeenCalledWith(LOCATION_EXPLANATION);

    // requestPermissions called with both channels.
    expect(mockRequestPermissions).toHaveBeenCalledTimes(1);
    const reqArg = mockRequestPermissions.mock.calls[0][0] as {
      permissions: string[];
    };
    expect(reqArg.permissions).toContain('location');
    expect(reqArg.permissions).toContain('coarseLocation');

    // Order: explanation shown BEFORE the system permission request.
    const explanationIndex = callOrder.indexOf('showExplanation');
    const requestIndex = callOrder.indexOf('requestPermissions');
    expect(explanationIndex).toBeGreaterThanOrEqual(0);
    expect(requestIndex).toBeGreaterThanOrEqual(0);
    expect(explanationIndex).toBeLessThan(requestIndex);
  });

  // ---- Gate 3: High accuracy gate, fine granted ----

  it('uses enableHighAccuracy true when fine location is granted and passes the fix through', async () => {
    // Pre-request: prompt.
    checkPermissionsResults.push(
      { location: 'prompt', coarseLocation: 'prompt' },
    );
    // Post-request and post-hasFinePermission check: fine granted.
    checkPermissionsResults.push(
      { location: 'granted', coarseLocation: 'granted' },
    );

    const fix = await service.currentPosition();

    expect(mockGetCurrentPosition).toHaveBeenCalledTimes(1);
    const posArg = mockGetCurrentPosition.mock.calls[0][0] as {
      enableHighAccuracy: boolean;
    };
    expect(posArg.enableHighAccuracy).toBe(true);

    // The returned fix is populated from the mocked position.
    expect(fix).not.toBeNull();
    const f = fix as CurrentPosition;
    expect(f.lat).toBe(FAKE_POSITION.coords.latitude);
    expect(f.lng).toBe(FAKE_POSITION.coords.longitude);
    expect(f.accuracyM).toBe(FAKE_POSITION.coords.accuracy);
    expect(f.atISO).toBe(new Date(FAKE_TIMESTAMP).toISOString());
  });

  // ---- Gate 4: Approximate fallback gate ----

  it('uses enableHighAccuracy false when only coarse location is granted and still returns a fix', async () => {
    // Pre-request: prompt.
    checkPermissionsResults.push(
      { location: 'prompt', coarseLocation: 'prompt' },
    );
    // Post-request: only coarse granted. requestPermissions returns this,
    // AND the subsequent hasFinePermission check sees location not granted.
    checkPermissionsResults.push(
      { location: 'prompt-with-rationale', coarseLocation: 'granted' },
    );

    const fix = await service.currentPosition();

    expect(mockGetCurrentPosition).toHaveBeenCalledTimes(1);
    const posArg = mockGetCurrentPosition.mock.calls[0][0] as {
      enableHighAccuracy: boolean;
    };
    expect(posArg.enableHighAccuracy).toBe(false);

    // A fix is still returned, not null.
    expect(fix).not.toBeNull();
    const f = fix as CurrentPosition;
    expect(f.lat).toBe(FAKE_POSITION.coords.latitude);
    expect(f.lng).toBe(FAKE_POSITION.coords.longitude);
    expect(f.accuracyM).toBe(FAKE_POSITION.coords.accuracy);
    expect(f.atISO).toBe(new Date(FAKE_TIMESTAMP).toISOString());
  });

  // ---- Gate 5: Denied gate ----

  it('resolves null and skips explanation, request, and position when both channels are denied', async () => {
    // Both denied up front.
    checkPermissionsResults.push(
      { location: 'denied', coarseLocation: 'denied' },
    );

    const fix = await service.currentPosition();

    expect(fix).toBeNull();
    expect(showExplanation).not.toHaveBeenCalled();
    expect(mockRequestPermissions).not.toHaveBeenCalled();
    expect(mockGetCurrentPosition).not.toHaveBeenCalled();
  });

  // ---- Gate 6: Already granted gate (fine) ----

  it('skips explanation and request when fine location is already granted and uses high accuracy', async () => {
    // Already granted: location granted up front.
    checkPermissionsResults.push(
      { location: 'granted', coarseLocation: 'granted' },
    );

    const fix = await service.currentPosition();

    expect(showExplanation).not.toHaveBeenCalled();
    expect(mockRequestPermissions).not.toHaveBeenCalled();

    expect(mockGetCurrentPosition).toHaveBeenCalledTimes(1);
    const posArg = mockGetCurrentPosition.mock.calls[0][0] as {
      enableHighAccuracy: boolean;
    };
    expect(posArg.enableHighAccuracy).toBe(true);

    expect(fix).not.toBeNull();
  });

  // ---- Gate 6 variant: Already granted, coarse only ----

  it('skips explanation and request when only coarse is already granted and uses low accuracy', async () => {
    // Already granted: only coarseLocation granted up front.
    // First checkPermissions in ensurePermission sees coarse granted
    // so it returns true immediately. Then hasFinePermission calls
    // checkPermissions again: location is not granted, so useFine is false.
    checkPermissionsResults.push(
      { location: 'prompt', coarseLocation: 'granted' },
    );

    const fix = await service.currentPosition();

    expect(showExplanation).not.toHaveBeenCalled();
    expect(mockRequestPermissions).not.toHaveBeenCalled();

    expect(mockGetCurrentPosition).toHaveBeenCalledTimes(1);
    const posArg = mockGetCurrentPosition.mock.calls[0][0] as {
      enableHighAccuracy: boolean;
    };
    expect(posArg.enableHighAccuracy).toBe(false);

    expect(fix).not.toBeNull();
  });
});

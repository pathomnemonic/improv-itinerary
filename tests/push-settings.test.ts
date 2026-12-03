// Device local safety check in storage (ui/push-settings.ts):
// round trips, cleaning of bad input, and honest defaults when
// storage is absent or corrupt.
import { afterEach, describe, expect, it } from 'vitest';
import {
  SAFETY_SETTINGS_KEY,
  readSafetyState,
  recordSafetyCheckIn,
  writeSafetyConfig,
} from '../src/ui/push-settings';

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
let store: MemoryStorage;

function install(): void {
  store = new MemoryStorage();
  g.localStorage = store as unknown as Storage;
}

afterEach(() => {
  delete g.localStorage;
});

describe('safety settings storage', () => {
  it('defaults to unconfigured', () => {
    install();
    const state = readSafetyState('trip_1');
    expect(state.config.enabled).toBe(false);
    expect(state.config.buddyUserId).toBeNull();
    expect(state.lastCheckInISO).toBeNull();
  });

  it('round trips a config and a check in, per trip', () => {
    install();
    writeSafetyConfig('trip_1', {
      enabled: true,
      buddyUserId: 'user-buddy',
      dueTimes: ['21:00', '08:30'],
      graceMin: 45,
    });
    recordSafetyCheckIn('trip_1', '2027-05-15T21:05:00.000Z');
    const state = readSafetyState('trip_1');
    expect(state.config).toEqual({
      enabled: true,
      buddyUserId: 'user-buddy',
      dueTimes: ['21:00', '08:30'],
      graceMin: 45,
    });
    expect(state.lastCheckInISO).toBe('2027-05-15T21:05:00.000Z');
    // Another trip is untouched.
    expect(readSafetyState('trip_2').config.enabled).toBe(false);
  });

  it('cleans invalid due times and clamps grace', () => {
    install();
    writeSafetyConfig('trip_1', {
      enabled: true,
      buddyUserId: 'user-buddy',
      dueTimes: ['25:00', '9:00', '21:00'],
      graceMin: 99999,
    });
    const state = readSafetyState('trip_1');
    expect(state.config.dueTimes).toEqual(['21:00']);
    expect(state.config.graceMin).toBe(720);
  });

  it('corrupt storage falls back to defaults', () => {
    install();
    store.setItem(SAFETY_SETTINGS_KEY, '{not json');
    const state = readSafetyState('trip_1');
    expect(state.config.enabled).toBe(false);
  });
});

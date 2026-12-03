import { afterEach, describe, expect, it } from 'vitest';
import { join } from 'node:path';
import {
  IDB_QUARANTINE_KEY,
  MemoryStore,
  SqliteStore,
} from '../src/services/store';
import type { CollectionName } from '../src/services/store';
import { Repo } from '../src/services/repo';
import {
  MemorySyncState,
  SupabaseStore,
} from '../src/services/supabase-store';
import {
  ACCOUNT_SYNC_SETTING_ID,
  AccountSyncController,
  SyncGateStore,
} from '../src/services/account-sync';
import type {
  AuthListener,
  AuthService,
  AuthUser,
} from '../src/services/auth';
import type { DayRecapRecord } from '../src/core/types';

// Pinning tests for the slice 15 verified plain defects (code pass
// round 1, slice 15 record, 2026-12-01): claim 12 (concurrent
// setEnabled calls), claim 10 (getRecap ignoring the trip), and
// claim 11's signal half (the silent SqliteStore init fallback).
// Claim 5's residual is pinned in sync-lifecycle-fixes.test.ts,
// beside the harness that produces a quarantined entry.

const locateWasm = (file: string) =>
  join(process.cwd(), 'node_modules', 'sql.js', 'dist', file);

const tick = () => new Promise((resolve) => setTimeout(resolve, 10));

// ---------------------------------------------------------------------
// Claim 12: concurrent setEnabled calls complete out of order.
// ---------------------------------------------------------------------

const USER: AuthUser = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'traveller@example.com',
  displayName: null,
  avatarUrl: null,
  provider: 'email',
};

class FakeAuthService implements AuthService {
  private user: AuthUser | null = null;
  private listeners = new Set<AuthListener>();

  async init(): Promise<void> {}

  currentUser(): AuthUser | null {
    return this.user;
  }

  async signInWithMagicLink(): Promise<void> {}
  async signInWithPassword(): Promise<void> {}
  async signUpWithPassword(): Promise<void> {}
  async signInWithGoogle(): Promise<void> {}
  async signInWithApple(): Promise<void> {}
  async handleAuthRedirect(): Promise<boolean> {
    return false;
  }

  async signOut(): Promise<void> {
    this.setUser(null);
  }

  onAuthStateChange(listener: AuthListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  setUser(user: AuthUser | null): void {
    this.user = user;
    for (const l of this.listeners) l(user);
  }
}

/** A MemoryStore whose first account sync setting write is held
 *  until the test releases it, so two overlapping setEnabled calls
 *  interleave exactly the way the claim describes: the first call
 *  suspends at its persist while the second runs ahead of it. */
class HeldFirstSettingPutStore extends MemoryStore {
  private armed = true;
  private releaseHeld: (() => void) | null = null;

  async put<T extends { id: string }>(collection: CollectionName, record: T): Promise<void> {
    if (this.armed && collection === 'settings' && record.id === ACCOUNT_SYNC_SETTING_ID) {
      this.armed = false;
      await new Promise<void>((resolve) => {
        this.releaseHeld = resolve;
      });
    }
    return super.put(collection, record);
  }

  releaseHeldPut(): void {
    this.releaseHeld?.();
  }
}

/** A MemoryStore whose first account sync setting write fails. */
class FailingFirstSettingPutStore extends MemoryStore {
  private armed = true;

  async put<T extends { id: string }>(collection: CollectionName, record: T): Promise<void> {
    if (this.armed && collection === 'settings' && record.id === ACCOUNT_SYNC_SETTING_ID) {
      this.armed = false;
      throw new Error('fake storage failure');
    }
    return super.put(collection, record);
  }
}

interface ToggleHarness {
  local: MemoryStore;
  remote: SupabaseStore;
  controller: AccountSyncController;
}

async function toggleSetup(local: MemoryStore): Promise<ToggleHarness> {
  await local.init();
  const auth = new FakeAuthService();
  const remote = new SupabaseStore({
    local,
    client: null,
    auth,
    persistence: new MemorySyncState(),
    debounceMs: 0,
    retryMs: 5,
  });
  const gate = new SyncGateStore(local, remote, auth);
  const controller = new AccountSyncController({ local, gate, remote, auth });
  await controller.init();
  return { local, remote, controller };
}

async function persistedEnabled(local: MemoryStore): Promise<boolean | undefined> {
  const setting = await local.get<{ id: string; enabled: boolean }>(
    'settings',
    ACCOUNT_SYNC_SETTING_ID,
  );
  return setting?.enabled;
}

describe('slice 15, claim 12: overlapping setEnabled calls', () => {
  it('ends in the last call state (off) in the setting, the gate, and the engine', async () => {
    const local = new HeldFirstSettingPutStore();
    const h = await toggleSetup(local);

    const on = h.controller.setEnabled(true);
    const off = h.controller.setEnabled(false);
    await tick();
    local.releaseHeldPut();
    await Promise.all([on, off]);

    expect(h.controller.isEnabled()).toBe(false);
    expect(h.remote.isSyncEnabled()).toBe(false);
    expect(await persistedEnabled(local)).toBe(false);
  });

  it('ends in the last call state (on) in the setting, the gate, and the engine', async () => {
    const local = new HeldFirstSettingPutStore();
    const h = await toggleSetup(local);

    const off = h.controller.setEnabled(false);
    const on = h.controller.setEnabled(true);
    await tick();
    local.releaseHeldPut();
    await Promise.all([off, on]);

    expect(h.controller.isEnabled()).toBe(true);
    expect(h.remote.isSyncEnabled()).toBe(true);
    expect(await persistedEnabled(local)).toBe(true);
  });

  it('a failed toggle does not wedge the calls behind it', async () => {
    const local = new FailingFirstSettingPutStore();
    const h = await toggleSetup(local);

    await expect(h.controller.setEnabled(true)).rejects.toThrow('fake storage failure');
    await h.controller.setEnabled(true);

    expect(h.controller.isEnabled()).toBe(true);
    expect(h.remote.isSyncEnabled()).toBe(true);
    expect(await persistedEnabled(local)).toBe(true);
  });
});

// ---------------------------------------------------------------------
// Claim 10: getRecap matches the trip as well as the day.
// ---------------------------------------------------------------------

describe('slice 15, claim 10: recaps are scoped by trip and day', () => {
  async function recapSetup(): Promise<Repo> {
    const store = new MemoryStore();
    await store.init();
    return new Repo(store);
  }

  it('two trips holding the same day id keep separate recaps', async () => {
    const repo = await recapSetup();
    const one = await repo.setRecapJournalLine(
      'trip_1',
      'day_shared',
      'Trip one line.',
      'traveler',
      '2027-05-10T21:00:00Z',
    );
    const two = await repo.setRecapJournalLine(
      'trip_2',
      'day_shared',
      'Trip two line.',
      'traveler',
      '2027-05-10T21:05:00Z',
    );

    expect(two.id).not.toBe(one.id);
    expect((await repo.getRecap('trip_1', 'day_shared'))?.journalLine).toBe('Trip one line.');
    expect((await repo.getRecap('trip_2', 'day_shared'))?.journalLine).toBe('Trip two line.');
    expect(await repo.listRecaps('trip_1')).toHaveLength(1);
    expect(await repo.listRecaps('trip_2')).toHaveLength(1);
    // A trip with no recap for the day reads as none, not as a
    // neighbour's record.
    expect(await repo.getRecap('trip_3', 'day_shared')).toBeNull();
  });

  it('the photo setter preserves its own trip journal line and leaves the other trip alone', async () => {
    const repo = await recapSetup();
    await repo.setRecapJournalLine('trip_1', 'day_shared', 'Trip one line.', 'traveler', '2027-05-10T21:00:00Z');
    await repo.setRecapJournalLine('trip_2', 'day_shared', 'Trip two line.', 'traveler', '2027-05-10T21:05:00Z');

    await repo.setRecapPhoto('trip_2', 'day_shared', 'photo_b', 'traveler', '2027-05-10T21:10:00Z');

    const one = await repo.getRecap('trip_1', 'day_shared');
    expect(one?.journalLine).toBe('Trip one line.');
    expect(one?.photoId).toBeNull();
    const two = await repo.getRecap('trip_2', 'day_shared');
    expect(two?.journalLine).toBe('Trip two line.');
    expect(two?.photoId).toBe('photo_b');
  });

  it('saveRecap upserts within its own trip only', async () => {
    const repo = await recapSetup();
    const base: DayRecapRecord = {
      id: 'recap_trip_1',
      tripId: 'trip_1',
      dayId: 'day_shared',
      journalLine: 'Trip one line.',
      photoId: null,
      createdBy: 'traveler',
      createdAtISO: '2027-05-10T21:00:00Z',
      updatedAtISO: '2027-05-10T21:00:00Z',
    };
    await repo.saveRecap(base);
    const other = await repo.saveRecap({
      ...base,
      id: 'recap_trip_2',
      tripId: 'trip_2',
      journalLine: 'Trip two line.',
    });
    // No cross trip id adoption: the second save kept its own id
    // instead of replacing the first trip's record under its id.
    expect(other.id).toBe('recap_trip_2');
    const one = await repo.getRecap('trip_1', 'day_shared');
    expect(one?.id).toBe('recap_trip_1');
    expect(one?.journalLine).toBe('Trip one line.');
    expect(await repo.listRecaps('trip_1')).toHaveLength(1);
    expect(await repo.listRecaps('trip_2')).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------
// Claim 11, signal half: the SqliteStore init fallback quarantines
// the unreadable bytes and reports itself through recoveryInfo().
// The never brick empty start is unchanged.
// ---------------------------------------------------------------------

class FakeReq {
  result: unknown = null;
  error: unknown = null;
  onsuccess: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onupgradeneeded: (() => void) | null = null;
}

interface FakeIdb {
  held: Map<string, Uint8Array>;
}

function installFakeIdb(): FakeIdb {
  const held = new Map<string, Uint8Array>();
  const db = {
    createObjectStore: () => ({}),
    transaction: () => {
      const tx: {
        oncomplete: (() => void) | null;
        onerror: (() => void) | null;
        onabort: (() => void) | null;
        error: unknown;
        objectStore: () => unknown;
      } = {
        oncomplete: null,
        onerror: null,
        onabort: null,
        error: null,
        objectStore: () => ({
          get: (key: string) => {
            const req = new FakeReq();
            queueMicrotask(() => {
              req.result = held.get(key);
              req.onsuccess?.();
            });
            return req;
          },
          put: (value: Uint8Array, key: string) => {
            const req = new FakeReq();
            queueMicrotask(() => {
              held.set(key, value);
              req.onsuccess?.();
              queueMicrotask(() => tx.oncomplete?.());
            });
            return req;
          },
        }),
      };
      return tx;
    },
  };
  (globalThis as { indexedDB?: unknown }).indexedDB = {
    open: () => {
      const req = new FakeReq();
      queueMicrotask(() => {
        req.result = db;
        req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
  };
  return { held };
}

afterEach(() => {
  delete (globalThis as { indexedDB?: unknown }).indexedDB;
});

describe('slice 15, claim 11: SqliteStore init fallback signal', () => {
  it('quarantines unreadable bytes, reports the fallback, and still starts empty and usable', async () => {
    const idb = installFakeIdb();
    const corrupt = new Uint8Array([0xde, 0xad, 0xbe, 0xef, 0x01, 0x02, 0x03]);
    idb.held.set('sqlite-db', corrupt);

    const store = new SqliteStore({ locateWasm });
    await store.init();

    // The signal: the fallback is recorded, with the byte count.
    const info = store.recoveryInfo();
    expect(info).not.toBeNull();
    expect(info?.byteLength).toBe(corrupt.byteLength);
    expect(Number.isNaN(Date.parse(info!.quarantinedAtISO))).toBe(false);

    // The evidence: the exact bytes survive under the quarantine
    // key, and the main key now holds the fresh database instead.
    expect(idb.held.get(IDB_QUARANTINE_KEY)).toEqual(corrupt);
    const main = idb.held.get('sqlite-db');
    expect(main).toBeDefined();
    expect(main).not.toEqual(corrupt);
    expect(new TextDecoder().decode(main!.subarray(0, 15))).toBe('SQLite format 3');

    // The never brick rule itself is untouched: the store works.
    await store.put('settings', { id: 'after-recovery', enabled: true });
    expect((await store.get<{ id: string; enabled: boolean }>('settings', 'after-recovery'))?.enabled).toBe(true);
  });

  it('reports no recovery on a first run with nothing persisted', async () => {
    installFakeIdb();
    const store = new SqliteStore({ locateWasm });
    await store.init();
    expect(store.recoveryInfo()).toBeNull();
  });

  it('reports no recovery when the persisted bytes load cleanly', async () => {
    const idb = installFakeIdb();
    const first = new SqliteStore({ locateWasm });
    await first.init();
    await first.put('settings', { id: 'kept', enabled: true });
    expect(idb.held.get('sqlite-db')).toBeDefined();

    const second = new SqliteStore({ locateWasm });
    await second.init();
    expect(second.recoveryInfo()).toBeNull();
    expect(idb.held.has(IDB_QUARANTINE_KEY)).toBe(false);
    expect((await second.get<{ id: string; enabled: boolean }>('settings', 'kept'))?.enabled).toBe(true);
  });
});

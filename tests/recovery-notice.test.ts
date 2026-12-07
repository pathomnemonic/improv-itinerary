import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The local node_modules lacks @capacitor/haptics (a pre-existing
// environment gap: every App importing suite, including
// tests/app-shell-defects.test.ts, fails at import without this).
// The stub only stands in for the native haptics plugin, which the
// recovery notice paths never call.
vi.mock('@capacitor/haptics', () => ({
  Haptics: { impact: async () => undefined },
  ImpactStyle: { Light: 'LIGHT', Medium: 'MEDIUM', Heavy: 'HEAVY' },
}));
import { join } from 'node:path';
import { App } from '../src/ui/app';
import { Repo } from '../src/services/repo';
import {
  IDB_QUARANTINE_KEY,
  MemoryStore,
  SqliteStore,
  type SqliteRecoveryInfo,
} from '../src/services/store';
import type { Trip } from '../src/core/types';
import type { ParseService } from '../src/services/parse';
import type { LocateService, NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';

// Tests for the recoveryInfo() caller fix (spec 2.4): the signal in
// SqliteStore existed with no caller; main.ts now reads it once
// after store.init() and passes it to the App, which renders the
// recovery notice on the trips home and in Settings. Cases 1 and 3
// to 6 construct the shell the way main.ts does (the recovery value
// comes from a store's recoveryInfo() or stands in for one, exactly
// as the constructor receives it); case 2 runs the full arc through
// real SqliteStores over a fake IndexedDB; case 5 pins the
// recording fix for a storage open failure.

const locateWasm = (file: string) =>
  join(process.cwd(), 'node_modules', 'sql.js', 'dist', file);

class StubRoot {
  innerHTML = '';
  querySelector(): null {
    return null;
  }
  querySelectorAll(): unknown[] {
    return [];
  }
}

type AppInternals = {
  renderHome(): Promise<void>;
  renderSettings(): Promise<void>;
  handleAction(data: Record<string, string>, el: unknown): Promise<void>;
};

const TRIP: Trip = {
  id: 'trip_recovery_1',
  title: 'Recovery Notice Trip',
  startDate: '2027-05-14',
  endDate: '2027-05-16',
  destinations: ['Lisbon'],
  createdBy: 'user_1',
  createdAtISO: '2026-12-03T00:00:00Z',
};

function makeApp(
  root: StubRoot,
  repo: Repo,
  recovery: SqliteRecoveryInfo | null,
): AppInternals {
  const app = new App(
    root as unknown as HTMLElement,
    repo,
    {} as unknown as ParseService,
    {} as unknown as LocateService,
    { notify: async () => undefined } as unknown as NotifyService,
    {} as unknown as VaultService,
    null,
    null,
    null,
    null,
    undefined,
    recovery,
  );
  return app as unknown as AppInternals;
}

async function memoryRepoWithTrip(): Promise<Repo> {
  const store = new MemoryStore();
  await store.init();
  const repo = new Repo(store);
  await repo.saveTrip(TRIP);
  return repo;
}

// ---------------------------------------------------------------------
// Fake IndexedDB harnesses, in the shapes of tests/slice-15-fixes
// .test.ts (plain) and tests/sync-apply-guards.test.ts (shared map,
// optional write failure).
// ---------------------------------------------------------------------

class FakeReq {
  result: unknown = null;
  error: unknown = null;
  onsuccess: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onupgradeneeded: (() => void) | null = null;
}

function installFakeIdb(held: Map<string, Uint8Array>, failPuts: boolean): void {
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
              if (failPuts) {
                tx.error = new Error('fake quota failure');
                tx.onabort?.();
                return;
              }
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
}

function installOpenFailingIdb(): void {
  (globalThis as { indexedDB?: unknown }).indexedDB = {
    open: () => {
      const req = new FakeReq();
      queueMicrotask(() => {
        req.error = new Error('fake open failure');
        req.onerror?.();
      });
      return req;
    },
  };
}

beforeEach(() => {
  (globalThis as { location?: unknown }).location = { hash: '#/' };
  (globalThis as { window?: unknown }).window = {
    scrollTo: () => undefined,
    addEventListener: () => undefined,
  };
});

afterEach(() => {
  delete (globalThis as { indexedDB?: unknown }).indexedDB;
  delete (globalThis as { location?: unknown }).location;
  delete (globalThis as { window?: unknown }).window;
});

const UNREADABLE: SqliteRecoveryInfo = {
  reason: 'unreadable-bytes',
  quarantinedAtISO: '2026-12-03T09:15:00.000Z',
  byteLength: 7,
};

describe('recovery notice caller fix (spec 2.4)', () => {
  it('case 1: caller wiring renders the card on trips home with time and byte count; null renders no card', async () => {
    // A real store over corrupt bytes, so the value handed to the
    // shell is exactly what main.ts reads from recoveryInfo().
    const held = new Map<string, Uint8Array>();
    installFakeIdb(held, false);
    held.set('sqlite-db', new Uint8Array([0xde, 0xad, 0xbe, 0xef, 0x01, 0x02, 0x03]));
    const store = new SqliteStore({ locateWasm });
    await store.init();
    const recovery = store.recoveryInfo();
    expect(recovery?.reason).toBe('unreadable-bytes');

    const repo = new Repo(store);
    await repo.saveTrip(TRIP);
    const root = new StubRoot();
    const app = makeApp(root, repo, recovery);
    await app.renderHome();
    expect(root.innerHTML).toContain('recovery-notice');
    expect(root.innerHTML).toContain('Your saved trips could not be read.');
    expect(root.innerHTML).toContain(new Date(recovery!.quarantinedAtISO).toLocaleString());
    expect(root.innerHTML).toContain('7 bytes');

    // NEGATIVE CONTROL: the same construction with recoveryInfo()
    // returning null renders no card on either surface.
    const cleanRepo = await memoryRepoWithTrip();
    const cleanRoot = new StubRoot();
    const cleanApp = makeApp(cleanRoot, cleanRepo, null);
    await cleanApp.renderHome();
    expect(cleanRoot.innerHTML).not.toContain('recovery-notice');
    await cleanApp.renderSettings();
    expect(cleanRoot.innerHTML).not.toContain('recovery-notice');
  });

  it('case 2: end to end corrupt store arc renders the card and the next start is clean', async () => {
    const held = new Map<string, Uint8Array>();
    installFakeIdb(held, false);

    // (a) First store inits clean and a fictional trip is written.
    const first = new SqliteStore({ locateWasm });
    await first.init();
    const firstRepo = new Repo(first);
    await firstRepo.saveTrip(TRIP);
    expect(held.get('sqlite-db')).toBeDefined();

    // (b) The persisted bytes are corrupted.
    const garbage = new Uint8Array([0x01, 0x02, 0x03, 0x04, 0x05]);
    held.set('sqlite-db', garbage);

    // (c) Second store over the same fake IDB: empty, signal set,
    // quarantine holds the garbage exactly.
    const second = new SqliteStore({ locateWasm });
    await second.init();
    expect(await second.all('trips')).toEqual([]);
    const info = second.recoveryInfo();
    expect(info?.reason).toBe('unreadable-bytes');
    expect(info?.byteLength).toBe(garbage.byteLength);
    expect(held.get(IDB_QUARANTINE_KEY)).toEqual(garbage);

    // (d) Boot the shell with that record: the card renders.
    const secondRepo = new Repo(second);
    const root = new StubRoot();
    const app = makeApp(root, secondRepo, info);
    await app.renderSettings();
    expect(root.innerHTML).toContain('recovery-notice');
    expect(root.innerHTML).toContain('Your saved trips could not be read.');

    // (e) Same session, a new fictional trip through the shell's
    // repo; a third store finds it persisted and reports no
    // recovery.
    const newTrip: Trip = { ...TRIP, id: 'trip_recovery_2', title: 'Written After Recovery' };
    await secondRepo.saveTrip(newTrip);
    await app.renderHome();
    expect(root.innerHTML).toContain('recovery-notice');
    const third = new SqliteStore({ locateWasm });
    await third.init();
    expect(third.recoveryInfo()).toBeNull();
    const trips = await third.all<Trip>('trips');
    expect(trips.map((t) => t.id)).toContain('trip_recovery_2');
  });

  it('case 3: dismissal clears the home card for the session and the Settings copy remains', async () => {
    const repo = await memoryRepoWithTrip();
    const root = new StubRoot();
    const app = makeApp(root, repo, UNREADABLE);
    await app.renderHome();
    expect(root.innerHTML).toContain('recovery-notice');

    (globalThis as { location: { hash: string } }).location.hash = '#/settings';
    await app.handleAction({ action: 'recovery-dismiss' }, null);

    await app.renderHome();
    expect(root.innerHTML).not.toContain('recovery-notice');
    await app.renderSettings();
    expect(root.innerHTML).toContain('recovery-notice');
    expect(root.innerHTML).toContain('Your saved trips could not be read.');
  });

  it('case 4: persist-failed variant renders its copy with no restore action and records stay readable', async () => {
    const held = new Map<string, Uint8Array>();
    installFakeIdb(held, false);
    const first = new SqliteStore({ locateWasm });
    await first.init();
    await first.put('settings', { id: 'kept', enabled: true });

    // Every write now aborts, the G7 shape of a full disk.
    installFakeIdb(held, true);
    const second = new SqliteStore({ locateWasm });
    await second.init();
    const info = second.recoveryInfo();
    expect(info?.reason).toBe('persist-failed');
    expect(
      (await second.get<{ id: string; enabled: boolean }>('settings', 'kept'))?.enabled,
    ).toBe(true);

    const repo = await memoryRepoWithTrip();
    const root = new StubRoot();
    const app = makeApp(root, repo, info);
    await app.renderHome();
    expect(root.innerHTML).toContain('recovery-notice');
    expect(root.innerHTML).toContain('Your trips are safe, but saving ran into a problem.');
    expect(root.innerHTML).toContain('out of storage');
    expect(root.innerHTML).toContain('data-action="recovery-dismiss"');
    expect(root.innerHTML).not.toContain('Restore from a backup file');
  });

  it('case 5: IndexedDB open failure records unreadable-bytes with byteLength 0 and starts empty and usable', async () => {
    installOpenFailingIdb();
    const store = new SqliteStore({ locateWasm });
    await store.init();
    const info = store.recoveryInfo();
    expect(info).not.toBeNull();
    expect(info?.reason).toBe('unreadable-bytes');
    expect(info?.byteLength).toBe(0);
    // The never brick rule: the store still answers reads.
    expect(await store.all('trips')).toEqual([]);
    expect(await store.get('trips', 'anything')).toBeNull();
  });

  it('case 6: sync honesty: the recovery paragraph is the conditional wording when sync is off', async () => {
    const repo = await memoryRepoWithTrip();
    const root = new StubRoot();
    // No account is passed to the shell: sync is off, the default
    // local stand-in, so the card must not promise a restore.
    const app = makeApp(root, repo, UNREADABLE);
    await app.renderHome();
    expect(root.innerHTML).toContain(
      'If you were signed in with sync on, your synced trips will come back on their own.',
    );
    expect(root.innerHTML).toContain(
      'Trips and details that only lived on this device cannot be brought back from inside the app yet.',
    );
    expect(root.innerHTML).not.toContain('Your synced trips will come back on their own.');
    // A forward path is named, per spec 2.3.
    expect(root.innerHTML).toContain('Restore from a backup file');
    expect(root.innerHTML).not.toContain('Backup restore is not available yet');
  });
});

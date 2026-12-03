// Data loss torture tests (owner approved item 8, Nov 30, 2026).
//
// These tests attack the app's real persistence path: SqliteStore
// (sql.js) whose whole database is exported to IndexedDB after every
// write (src/services/store.ts), the Repo over it, the sync store's
// outbox persistence (src/services/supabase-store.ts), and the export
// builders (src/core/editions.ts). Scenarios:
//
//   1. Offline mid edit, then reload.
//   2. Killed mid save (the IndexedDB transaction never commits).
//   3. Low storage / quota failure, including quota at first save.
//   4. Corrupted or truncated persisted bytes on the next launch.
//   5. Export, wipe, restore drill with a full diff.
//
// All data is fictional. There is NO user facing trip backup or
// restore feature in the app: the exports are editions, share text,
// calendar files and infographics, none of which can be reimported.
// Scenario 5 therefore drills the drill that exists at the store
// level (serialize every collection, wipe, restore, diff) and says
// so, rather than pretending a product feature was exercised.
//
// The fake IndexedDB below follows tests/tired-traveler.test.ts and
// adds failure injection: quota errors, transactions that never
// commit (a process killed mid save), and open failures.

import { afterEach, describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { COLLECTIONS, MemoryStore, SqliteStore } from '../src/services/store';
import type { Store } from '../src/services/store';
import { Repo } from '../src/services/repo';
import {
  LocalStorageSyncState,
  MemorySyncState,
  SupabaseStore,
} from '../src/services/supabase-store';
import type { AuthService, AuthUser } from '../src/services/auth';
import { buildFamilyEdition } from '../src/core/editions';
import type { Day, Item, Trip } from '../src/core/types';

const locateWasm = (file: string) =>
  join(process.cwd(), 'node_modules', 'sql.js', 'dist', file);

// ---------------------------------------------------------------------
// Fictional fixture trip (invented city, invented references).
// ---------------------------------------------------------------------

const trip: Trip = {
  id: 'trip_torture',
  title: 'Fictional fjords by ferry',
  startDate: '2027-08-10',
  endDate: '2027-08-12',
  destinations: ['Fjordby', 'Nesvik'],
  createdBy: 'tester',
  createdAtISO: '2027-01-05T00:00:00.000Z',
};

const day1: Day = { id: 'day_torture_1', tripId: trip.id, date: '2027-08-10', title: 'Fjordby', note: '' };
const day2: Day = { id: 'day_torture_2', tripId: trip.id, date: '2027-08-11', title: 'Nesvik', note: 'Slow morning' };

function item(over: Partial<Item> & { id: string }): Item {
  return {
    tripId: trip.id,
    dayId: day1.id,
    kind: 'anchor',
    title: 'Item ' + over.id,
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'tester',
    visibility: 'private',
    createdAtISO: '2027-01-05T00:00:00.000Z',
    ...over,
  };
}

const ferry = item({
  id: 'item_torture_ferry',
  kind: 'booking',
  title: 'Morning ferry to Nesvik',
  startMin: 540,
  endMin: 660,
  sortOrder: 1,
  booking: {
    subtype: 'transport',
    provider: 'Fictional Ferries',
    reference: 'FF-TORTURE-1',
    address: 'Kaien 1, Fjordby',
    cutoffs: [],
    fromCity: 'Fjordby',
    toCity: 'Nesvik',
  },
});
const dinner = item({
  id: 'item_torture_dinner',
  title: 'Dinner at the Fictional Smokehouse',
  startMin: 1140,
  endMin: 1260,
  sortOrder: 2,
});

// ---------------------------------------------------------------------
// Fake IndexedDB with failure injection.
// ---------------------------------------------------------------------

class FakeReq {
  result: unknown = null;
  error: unknown = null;
  onsuccess: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onupgradeneeded: (() => void) | null = null;
}

interface FakeIdbControls {
  bytes: () => Uint8Array | null;
  setBytes: (b: Uint8Array | null) => void;
  failPuts: boolean;
  hangPuts: boolean;
  failOpen: boolean;
}

function installFakeIdb(): FakeIdbControls {
  const held = new Map<string, Uint8Array>();
  const ctl: FakeIdbControls = {
    bytes: () => held.get('sqlite-db') ?? null,
    setBytes: (b) => {
      if (b) held.set('sqlite-db', b);
      else held.delete('sqlite-db');
    },
    failPuts: false,
    hangPuts: false,
    failOpen: false,
  };
  const db = {
    createObjectStore: () => ({}),
    transaction: () => {
      const tx: {
        oncomplete: (() => void) | null;
        onerror: (() => void) | null;
        error: unknown;
        objectStore: () => unknown;
      } = {
        oncomplete: null,
        onerror: null,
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
            // Killed mid save: the transaction never commits and the
            // request never settles, exactly like a dead process.
            if (ctl.hangPuts) return req;
            queueMicrotask(() => {
              if (ctl.failPuts) {
                const err = new Error('QuotaExceededError: fake storage is full');
                err.name = 'QuotaExceededError';
                tx.error = err;
                req.error = err;
                req.onerror?.();
                tx.onerror?.();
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
        if (ctl.failOpen) {
          req.error = new Error('fake IndexedDB open failure');
          req.onerror?.();
          return;
        }
        req.result = db;
        req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
  };
  return ctl;
}

afterEach(() => {
  delete (globalThis as { indexedDB?: unknown }).indexedDB;
  delete (globalThis as { localStorage?: unknown }).localStorage;
});

async function freshSqlite(): Promise<SqliteStore> {
  const store = new SqliteStore({ locateWasm });
  await store.init();
  return store;
}

async function seedTrip(repo: Repo): Promise<void> {
  await repo.saveTrip(trip);
  await repo.saveDay(day1);
  await repo.saveDay(day2);
  await repo.saveItem(ferry);
  await repo.saveItem(dinner);
}

// ---------------------------------------------------------------------
// 1. Offline mid edit, then reload. The local store is the whole story
//    while offline: every Repo write is persisted synchronously into
//    the exported SQLite bytes, so a reload (a brand new store over
//    the same IndexedDB bytes) must see the edit.
// ---------------------------------------------------------------------

describe('torture: offline mid edit then reload', () => {
  it('an edit saved offline is the edit found after a restart', async () => {
    installFakeIdb();
    const repo1 = new Repo(await freshSqlite());
    await seedTrip(repo1);

    // Mid trip edit, no network involved anywhere in this path.
    const edited = { ...ferry, title: 'Earlier ferry to Nesvik', startMin: 480 };
    await repo1.saveItem(edited);

    const repo2 = new Repo(await freshSqlite());
    expect(await repo2.getTrip(trip.id)).toEqual(trip);
    expect((await repo2.listDays(trip.id)).map((d) => d.id)).toEqual([day1.id, day2.id]);
    const items = await repo2.listTripItems(trip.id);
    expect(items).toHaveLength(2);
    const ferryAfter = items.find((i) => i.id === ferry.id)!;
    expect(ferryAfter.title).toBe('Earlier ferry to Nesvik');
    expect(ferryAfter.startMin).toBe(480);
    expect(ferryAfter.booking?.reference).toBe('FF-TORTURE-1');
  });

  it('sync outbox entries written offline survive a reload', async () => {
    // A signed in store with no client connection: writes are tracked
    // into the outbox and the outbox is persisted on every write. A
    // reload must find the same pending count, or offline edits would
    // silently never sync.
    const local = new MemoryStore();
    await local.init();
    const persistence = new MemorySyncState();
    const user: AuthUser = {
      id: 'user-torture', email: 'fictional@example.invalid',
      displayName: null, avatarUrl: null, provider: null,
    };
    const auth: AuthService = {
      init: async () => undefined,
      currentUser: () => user,
      signInWithMagicLink: async () => undefined,
      signInWithPassword: async () => undefined,
      signUpWithPassword: async () => undefined,
      signInWithGoogle: async () => undefined,
      signInWithApple: async () => undefined,
      handleAuthRedirect: async () => false,
      signOut: async () => undefined,
      onAuthStateChange: () => () => undefined,
    };
    const first = new SupabaseStore({ local, client: null, auth, persistence, debounceMs: 0 });
    await first.init();
    const repo = new Repo(first);
    await repo.saveTrip(trip);
    await repo.saveDay(day1);
    await repo.saveItem(ferry);
    expect(first.pendingOutboxCount()).toBe(3);
    // track() saves fire and forget; let the persisted state land.
    await new Promise((r) => setTimeout(r, 20));

    const second = new SupabaseStore({ local, client: null, auth, persistence, debounceMs: 0 });
    await second.init();
    expect(second.pendingOutboxCount()).toBe(3);
  });
});

// ---------------------------------------------------------------------
// 2. Killed mid save. The in flight write is lost (its transaction
//    never committed), but everything committed before it must load
//    intact: a torn final write must never poison the database.
// ---------------------------------------------------------------------

describe('torture: killed mid save', () => {
  it('a save killed before its transaction commits loses only itself', async () => {
    const ctl = installFakeIdb();
    const store = await freshSqlite();
    const repo = new Repo(store);
    await seedTrip(repo);

    ctl.hangPuts = true;
    // The doomed write: started, never awaited to completion, the
    // process "dies" here.
    void store
      .put('items', item({ id: 'item_torture_inflight', title: 'Never landed' }))
      .catch(() => undefined);
    await new Promise((r) => setTimeout(r, 50));
    ctl.hangPuts = false;

    const repo2 = new Repo(await freshSqlite());
    expect(await repo2.getTrip(trip.id)).toEqual(trip);
    const items = await repo2.listTripItems(trip.id);
    expect(items.map((i) => i.id).sort()).toEqual([dinner.id, ferry.id].sort());
  });
});

// ---------------------------------------------------------------------
// 3. Low storage / quota failure.
// ---------------------------------------------------------------------

describe('torture: quota failure', () => {
  it('a quota rejected save reports failure and earlier data survives', async () => {
    const ctl = installFakeIdb();
    const store = await freshSqlite();
    const repo = new Repo(store);
    await seedTrip(repo);

    ctl.failPuts = true;
    // The write must surface the failure, never report success.
    await expect(repo.saveItem(item({ id: 'item_torture_quota', title: 'Too big' }))).rejects.toThrow(
      /QuotaExceededError/,
    );
    ctl.failPuts = false;

    // Committed data is untouched by the failed write.
    const repo2 = new Repo(await freshSqlite());
    expect(await repo2.getTrip(trip.id)).toEqual(trip);
    expect((await repo2.listTripItems(trip.id)).map((i) => i.id).sort()).toEqual(
      [dinner.id, ferry.id].sort(),
    );

    // Current behavior, pinned: the rejected record stays in the live
    // store's memory and the next successful save flushes it too. If
    // this ever changes, the change should be deliberate.
    await repo.saveItem(item({ id: 'item_torture_after', title: 'After quota' }));
    const repo3 = new Repo(await freshSqlite());
    expect((await repo3.listTripItems(trip.id)).map((i) => i.id)).toContain('item_torture_quota');
  });

  it('quota failure on the very first save does not brick startup', async () => {
    const ctl = installFakeIdb();
    ctl.failPuts = true;
    // init() persists an empty database; a full disk at that moment
    // must not make the app unstartable.
    const store = new SqliteStore({ locateWasm });
    await expect(store.init()).resolves.toBeUndefined();
    ctl.failPuts = false;
    const repo = new Repo(store);
    await repo.saveTrip(trip);
    const repo2 = new Repo(await freshSqlite());
    expect(await repo2.getTrip(trip.id)).toEqual(trip);
  });

  it('sync state persistence degrades without throwing when storage refuses', async () => {
    // LocalStorageSyncState is documented best effort: a throwing
    // localStorage (quota, private mode) must not break the caller.
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError: fake localStorage full');
      },
      removeItem: () => undefined,
    };
    const persistence = new LocalStorageSyncState();
    await expect(
      persistence.save({
        meta: {}, outbox: {}, cursors: {} as never, quarantined: {}, tripVisibility: {},
        lastPulledAt: {}, idMap: {}, accountId: null, lastAccountId: null,
        partitions: {}, detachedLocal: {}, lostDeletions: {}, deferred: {},
      }),
    ).resolves.toBeUndefined();

    // Corrupt persisted sync state reads back as no state: the outbox
    // is lost (a finding, see the run report) but nothing crashes.
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: () => '{not json',
      setItem: () => undefined,
      removeItem: () => undefined,
    };
    await expect(persistence.load()).resolves.toBeNull();
  });
});

// ---------------------------------------------------------------------
// 4. Corrupted or truncated persisted bytes. Before the fix in
//    store.ts, init() rejected here ("file is not a database" /
//    "database disk image is malformed") and main.ts awaits init()
//    with no catch, so one bad byte export locked the traveler out
//    of the app entirely. The bytes SQLite cannot read hold no
//    recoverable records; the store must start empty and usable.
// ---------------------------------------------------------------------

describe('torture: corrupted persisted bytes', () => {
  it('garbage bytes: the store still opens, empty and usable', async () => {
    const ctl = installFakeIdb();
    const repo = new Repo(await freshSqlite());
    await seedTrip(repo);
    expect(ctl.bytes()).not.toBeNull();

    ctl.setBytes(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]));
    const store2 = new SqliteStore({ locateWasm });
    await expect(store2.init()).resolves.toBeUndefined();
    expect(await store2.all('trips')).toEqual([]);

    // Usable: a new write persists and survives the next restart.
    const repo2 = new Repo(store2);
    await repo2.saveTrip(trip);
    const repo3 = new Repo(await freshSqlite());
    expect(await repo3.getTrip(trip.id)).toEqual(trip);
  });

  it('truncated bytes: the store still opens, empty and usable', async () => {
    const ctl = installFakeIdb();
    const repo = new Repo(await freshSqlite());
    await seedTrip(repo);
    const good = ctl.bytes()!;
    ctl.setBytes(good.slice(0, Math.floor(good.length / 2)));

    const store2 = new SqliteStore({ locateWasm });
    await expect(store2.init()).resolves.toBeUndefined();
    expect(await store2.all('trips')).toEqual([]);
    const repo2 = new Repo(store2);
    await repo2.saveTrip(trip);
    const repo3 = new Repo(await freshSqlite());
    expect(await repo3.getTrip(trip.id)).toEqual(trip);
  });

  it('an IndexedDB open failure at load does not brick startup', async () => {
    const ctl = installFakeIdb();
    const repo = new Repo(await freshSqlite());
    await seedTrip(repo);

    ctl.failOpen = true;
    const store2 = new SqliteStore({ locateWasm });
    await expect(store2.init()).resolves.toBeUndefined();
    ctl.failOpen = false;
    // The fallback store works in memory for the session.
    const repo2 = new Repo(store2);
    await repo2.saveTrip({ ...trip, id: 'trip_torture_session', title: 'Session only' });
    expect((await repo2.getTrip('trip_torture_session'))?.title).toBe('Session only');
  });
});

// ---------------------------------------------------------------------
// Regression: MemoryStore used to drop writes made before init()
// silently (its maps did not exist yet), while SqliteStore throws in
// the same situation. A persistence engine must never accept a write
// and lose it without a word.
// ---------------------------------------------------------------------

describe('torture: MemoryStore write before init', () => {
  it('a record put before init is still there after init', async () => {
    const store = new MemoryStore();
    await store.put('trips', trip);
    await store.init();
    expect(await store.get<Trip>('trips', trip.id)).toEqual(trip);
  });
});

// ---------------------------------------------------------------------
// 5. Export, wipe, restore drill. The export is a JSON serialization
//    of every collection (the only complete serialization the store
//    layer supports; the product exports are partial editions). The
//    restored trip must equal the exported trip exactly, and the real
//    family edition builder must produce identical output from the
//    restored data.
// ---------------------------------------------------------------------

async function exportAll(store: Store): Promise<Record<string, unknown[]>> {
  const out: Record<string, unknown[]> = {};
  for (const collection of COLLECTIONS) {
    const rows = await store.all<{ id: string }>(collection);
    out[collection] = [...rows].sort((a, b) => a.id.localeCompare(b.id));
  }
  return out;
}

describe('torture: export, wipe, restore drill', () => {
  it('the restored trip equals the exported trip, across every collection', async () => {
    installFakeIdb();
    const store = await freshSqlite();
    const repo = new Repo(store);
    await seedTrip(repo);
    await repo.saveBranch({
      id: 'branch_torture', tripId: trip.id, dayId: day1.id, itemId: ferry.id,
      label: 'If the ferry is cancelled', options: [], createdBy: 'tester',
      createdAtISO: '2027-01-05T00:00:00.000Z',
    } as never);
    await repo.saveCheck({
      id: 'check_torture', tripId: trip.id, title: 'Print ferry tickets',
      deadline: '2027-08-09', done: false, createdBy: 'tester',
      createdAtISO: '2027-01-05T00:00:00.000Z',
    } as never);
    await repo.saveCompanion({ id: 'companion_torture', tripId: trip.id, name: 'Fictional Friend' } as never);
    await repo.saveVote({
      id: 'vote_torture', tripId: trip.id, subjectKind: 'item', subjectId: ferry.id,
      companionId: 'companion_torture', choice: 'yes', atISO: '2027-01-06T00:00:00.000Z',
    } as never);
    await repo.saveCostSplit({
      id: 'split_torture', tripId: trip.id, itemId: dinner.id, companionIds: ['companion_torture'],
      settledCompanionIds: [],
    } as never);
    await repo.saveEmergencyContact({
      id: 'contact_torture', tripId: trip.id, name: 'Fictional Cousin', phone: '+00 000 0000',
      email: '', relationship: 'cousin', notes: '',
    } as never);
    await repo.ensurePackingList(trip.id, 'tester');
    await repo.setRecapJournalLine(trip.id, day1.id, 'Fictional journal line.', 'tester', '2027-08-10T22:00:00.000Z');
    await repo.logEvent(trip.id, ferry.id, 'created', 'Fictional event');
    await repo.dismissJitCard(trip.id, 'torture-card');
    await repo.recordFieldConfirmation({
      tripId: trip.id, itemId: ferry.id, field: 'time', confirmedBy: 'tester',
      confirmedAtISO: '2027-01-06T00:00:00.000Z',
    });
    await store.put('shareLinks', {
      id: 'share_torture', tripId: trip.id, token: 'fictional-token', revoked: false,
      createdBy: 'tester', createdAtISO: '2027-01-05T00:00:00.000Z',
    } as never);

    const days = await repo.listDays(trip.id);
    const items = await repo.listTripItems(trip.id);
    const checks = await repo.listChecks(trip.id);
    const editionBefore = buildFamilyEdition({
      trip, days, items, checks, generatedAtISO: '2027-08-01T00:00:00.000Z',
    });

    // EXPORT: one JSON document holding every collection.
    const exported = await exportAll(store);
    const exportText = JSON.stringify(exported);
    const parsed = JSON.parse(exportText) as Record<string, { id: string }[]>;
    // The export actually contains the trip (not an empty shell).
    expect(parsed.trips.map((t) => t.id)).toEqual([trip.id]);
    expect(parsed.items.length).toBeGreaterThanOrEqual(2);
    expect(parsed.packingItems.length).toBeGreaterThan(0);

    // WIPE: remove every row, then restart over the same bytes and
    // prove the store is genuinely empty, not just filtered.
    for (const collection of COLLECTIONS) {
      for (const row of exported[collection] as { id: string }[]) {
        await store.remove(collection, row.id);
      }
    }
    const wipedStore = await freshSqlite();
    const wipedExport = await exportAll(wipedStore);
    for (const collection of COLLECTIONS) {
      expect(wipedExport[collection], collection + ' after wipe').toEqual([]);
    }

    // RESTORE: put every exported row back, restart, export again.
    for (const collection of COLLECTIONS) {
      for (const row of parsed[collection]) {
        await wipedStore.put(collection, row as { id: string });
      }
    }
    const restoredStore = await freshSqlite();
    const restoredExport = await exportAll(restoredStore);
    expect(restoredExport).toEqual(exported);

    // And the real export builder sees the same trip as before.
    const repoR = new Repo(restoredStore);
    const editionAfter = buildFamilyEdition({
      trip: (await repoR.getTrip(trip.id))!,
      days: await repoR.listDays(trip.id),
      items: await repoR.listTripItems(trip.id),
      checks: await repoR.listChecks(trip.id),
      generatedAtISO: '2027-08-01T00:00:00.000Z',
    });
    expect(editionAfter).toEqual(editionBefore);
  });
});

// The store capability behind one owned interface. The repository layer and
// the UI only ever see this shape, so the backing engine is a replaceable
// part: MemoryStore for tests, SqliteStore (sql.js, SQLite in the browser)
// for the app. Persistence of the SQLite database rides on IndexedDB, which
// holds the exported database bytes; the query engine is SQLite itself.

import initSqlJs from 'sql.js';
import type { Database } from 'sql.js';

export type CollectionName =
  | 'trips'
  | 'days'
  | 'items'
  | 'branches'
  | 'checks'
  | 'shareLinks'
  | 'events'
  | 'photos'
  | 'settings'
  | 'companions'
  | 'votes'
  | 'costSplits'
  | 'annotations'
  | 'expenses'
  | 'emergencyContacts'
  | 'packingItems'
  | 'guideNotes'
  | 'recaps'
  | 'undoEntries'
  | 'fieldConfirmations';

export const COLLECTIONS: CollectionName[] = [
  'trips',
  'days',
  'items',
  'branches',
  'checks',
  'shareLinks',
  'events',
  'photos',
  'settings',
  'companions',
  'votes',
  'costSplits',
  'annotations',
  'expenses',
  'emergencyContacts',
  'packingItems',
  'guideNotes',
  'recaps',
  'undoEntries',
  'fieldConfirmations',
];

export interface Store {
  init(): Promise<void>;
  put<T extends { id: string }>(collection: CollectionName, record: T): Promise<void>;
  get<T extends { id: string }>(collection: CollectionName, id: string): Promise<T | null>;
  all<T extends { id: string }>(collection: CollectionName): Promise<T[]>;
  // Filtered read (slice 06, Bug 6): only the records belonging to one
  // trip. SqliteStore serves it with WHERE trip_id = ? over the column
  // put() already writes, so trip scoped Repo lists stop deserializing
  // whole collections. A trip record itself matches its own id.
  allByTrip<T extends { id: string }>(collection: CollectionName, tripId: string): Promise<T[]>;
  remove(collection: CollectionName, id: string): Promise<void>;
}

// Runtime counterpart to the CollectionName type (slice 06, Bug 7):
// SqliteStore concatenates collection names into SQL, so a caller that
// ever casts an unsanitized string past the type level must be stopped
// here, at the entry points, before the name reaches a statement.
function assertCollection(collection: CollectionName): void {
  if (!COLLECTIONS.includes(collection)) {
    throw new Error('Unknown collection: ' + String(collection));
  }
}

function tripIdOf(record: { id: string }): string {
  const r = record as unknown as Record<string, unknown>;
  if (typeof r.tripId === 'string') return r.tripId;
  return record.id;
}

export class MemoryStore implements Store {
  private data = new Map<CollectionName, Map<string, unknown>>();
  private initialized = false;

  constructor() {
    // The maps exist from construction, not from init(): a write that
    // lands before init() must never be silently dropped (the torture
    // suite caught put() before init() losing the record without a
    // word, where SqliteStore throws in the same situation).
    for (const c of COLLECTIONS) this.data.set(c, new Map());
  }

  async init(): Promise<void> {
    // Idempotent: the sync store inits the local engine it wraps, and a
    // second init must not wipe data written through the first.
    if (this.initialized) return;
    this.initialized = true;
    for (const c of COLLECTIONS) {
      if (!this.data.has(c)) this.data.set(c, new Map());
    }
  }

  async put<T extends { id: string }>(collection: CollectionName, record: T): Promise<void> {
    this.data.get(collection)?.set(record.id, JSON.parse(JSON.stringify(record)));
  }

  async get<T extends { id: string }>(collection: CollectionName, id: string): Promise<T | null> {
    const found = this.data.get(collection)?.get(id);
    return found ? (JSON.parse(JSON.stringify(found)) as T) : null;
  }

  async all<T extends { id: string }>(collection: CollectionName): Promise<T[]> {
    const rows = Array.from(this.data.get(collection)?.values() ?? []);
    return JSON.parse(JSON.stringify(rows)) as T[];
  }

  async allByTrip<T extends { id: string }>(collection: CollectionName, tripId: string): Promise<T[]> {
    assertCollection(collection);
    const rows = (await this.all<T>(collection)).filter((r) => tripIdOf(r) === tripId);
    return rows;
  }

  async remove(collection: CollectionName, id: string): Promise<void> {
    this.data.get(collection)?.delete(id);
  }
}

const IDB_NAME = 'daybench';
const IDB_STORE = 'kv';
const IDB_KEY = 'sqlite-db';
// Where init sets unreadable persisted bytes aside instead of
// overwriting them (slice 15, claim 11). Nothing reads this key in
// the app; it exists so the bytes survive for possible recovery.
export const IDB_QUARANTINE_KEY = 'sqlite-db-corrupt';

function idbOpen(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(IDB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbLoadBytes(): Promise<Uint8Array | null> {
  if (typeof indexedDB === 'undefined') return null;
  const db = await idbOpen();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
    req.onsuccess = () => {
      const value = req.result as Uint8Array | undefined;
      resolve(value ? new Uint8Array(value) : null);
    };
    req.onerror = () => reject(req.error);
  });
}

async function idbSaveBytes(bytes: Uint8Array): Promise<void> {
  return idbPutValue(IDB_KEY, bytes);
}

async function idbPutValue(key: string, value: Uint8Array): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await idbOpen();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    // An aborted transaction (the usual shape of a quota failure)
    // fires onabort, not onerror, in some browsers; without this the
    // save promise would never settle and the write would hang.
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

export interface SqliteStoreOptions {
  // Browser: a function returning the wasm asset URL.
  // Node tests: a function returning the wasm file path on disk.
  locateWasm?: (file: string) => string;
  persist?: boolean; // default true in the browser, set false in tests
  // Injectable for tests (boot resilience, Item 1): override the
  // WASM engine loader so a test can force a load failure.
  initSqlJs?: (options: {
    locateFile: (file: string) => string;
  }) => Promise<Awaited<ReturnType<typeof initSqlJs>>>;
}

/** What init did when the persisted database could not simply be
 *  opened and used (slice 15, claim 11, and the completion
 *  addendum's G7 residual): the signal the app shell can read and
 *  show. Two different events share this record, and the reason
 *  says which: 'unreadable-bytes' means the store started empty
 *  and the persisted bytes were set aside under the quarantine key
 *  instead of being overwritten; 'persist-failed' means the bytes
 *  opened fine but writing the opened database back failed, in
 *  which case the readable database stays active and nothing was
 *  quarantined; 'engine-load-failed' means the SQLite WASM engine
 *  could not be loaded at all and the store is running in memory
 *  with no persistence for this session. */
export interface SqliteRecoveryInfo {
  /** Which fallback happened. */
  reason: 'unreadable-bytes' | 'persist-failed' | 'engine-load-failed';
  /** ISO time the fallback happened (for 'unreadable-bytes', when
   *  the bytes were set aside). */
  quarantinedAtISO: string;
  /** For 'unreadable-bytes', how many bytes were set aside. For
   *  'persist-failed', the size of the persisted database that
   *  stayed active (0 when there was nothing persisted yet). For
   *  'engine-load-failed', always 0. */
  byteLength: number;
}

export class SqliteStore implements Store {
  private db: Database | null = null;
  private options: SqliteStoreOptions;
  private recovery: SqliteRecoveryInfo | null = null;
  // When true, the store is running on a plain in-memory map because
  // the WASM engine could not be loaded. The MemoryStore-equivalent
  // fallback below uses this flag.
  private memoryFallback = false;
  private memStore: MemoryStore | null = null;

  constructor(options: SqliteStoreOptions = {}) {
    this.options = options;
  }

  /** Non null only when init hit one of the fallbacks the
   *  SqliteRecoveryInfo reason names; null on a clean start,
   *  including a first run with nothing persisted yet. */
  recoveryInfo(): SqliteRecoveryInfo | null {
    return this.recovery;
  }

  async init(): Promise<void> {
    // Idempotent, for the same reason as MemoryStore: the sync store
    // inits the local engine it wraps. Persisted bytes are reloaded only
    // on the first init.
    if (this.db) return;
    if (this.memoryFallback) return;

    // Boot resilience Item 1: the WASM load is wrapped so a failure
    // degrades the store to an in-memory session instead of rejecting
    // init and taking boot down. The error is recorded by the caller
    // (main.ts or the test) through the error log with the step named.
    let SQL: Awaited<ReturnType<typeof initSqlJs>>;
    const loader = this.options.initSqlJs ?? initSqlJs;
    try {
      SQL = await loader({
        locateFile: (file: string) =>
          this.options.locateWasm ? this.options.locateWasm(file) : file,
      });
    } catch {
      // The WASM engine could not be loaded. Fall back to a
      // MemoryStore for this session. The recovery signal tells the
      // app what happened so it can show the traveler an honest
      // message on the trips home and in Settings.
      this.memoryFallback = true;
      this.memStore = new MemoryStore();
      await this.memStore.init();
      this.recovery = {
        reason: 'engine-load-failed',
        quarantinedAtISO: new Date().toISOString(),
        byteLength: 0,
      };
      return;
    }

    // Startup must never be bricked by the persistence layer (data
    // loss torture suite): bytes SQLite cannot read hold no records
    // SQLite could recover, an IndexedDB that refuses to open is the
    // same situation one level down, and a full disk must not fail
    // the persist below. The store starts usable, in memory,
    // instead of rejecting an init() that main.ts awaits with no
    // fallback: empty when the bytes could not be read, and with
    // the readable database itself when only the write back failed.
    let saved: Uint8Array | null = null;
    // A load failure is not a clean first run: "nothing persisted"
    // (saved stays null, no failure) must stay distinguishable from
    // "storage refused to open" (the catch below), because only the
    // second one is a recovery event the traveler must be told
    // about (recoveryInfo caller fix, spec 2.2).
    let loadFailed = false;
    if (this.options.persist !== false) {
      try {
        saved = await idbLoadBytes();
      } catch {
        loadFailed = true;
        saved = null;
      }
    }
    const createTables = (db: Database): void => {
      for (const c of COLLECTIONS) {
        db.run(
          'CREATE TABLE IF NOT EXISTS ' +
            c +
            ' (id TEXT PRIMARY KEY, trip_id TEXT, payload TEXT NOT NULL)',
        );
      }
    };
    // Opening the saved bytes and writing the opened database back
    // are separate steps with separate failure handling (completion
    // addendum, G7 residual). The single try this replaces conflated
    // them: a persist failure after a successful open took the
    // corruption path and discarded a readable database.
    let opened: Database | null = null;
    try {
      opened = saved ? new SQL.Database(saved) : new SQL.Database();
      createTables(opened);
    } catch {
      opened = null;
    }
    if (opened) {
      this.db = opened;
      try {
        await this.persist();
      } catch {
        // The database read fine; only the write back failed (the
        // usual shape of a full disk). It stays active for this
        // session, later writes surface the failure, and the
        // recovery record names the real event instead of
        // misreporting the bytes as unreadable. When the load
        // itself failed, the load failure is the primary event and
        // stands instead: storage that refused to open will
        // usually refuse the write back too, and that must not
        // mask the unreadable start as a mere persist failure.
        if (!loadFailed) {
          this.recovery = {
            reason: 'persist-failed',
            quarantinedAtISO: new Date().toISOString(),
            byteLength: saved?.byteLength ?? 0,
          };
        }
      }
      if (loadFailed && !this.recovery) {
        // Storage refused to open, so the fresh database above is
        // a fallback, not a first run: record it as unreadable
        // bytes of length 0 (no bytes were ever read, so there is
        // nothing to quarantine).
        this.recovery = {
          reason: 'unreadable-bytes',
          quarantinedAtISO: new Date().toISOString(),
          byteLength: 0,
        };
      }
      return;
    }
    // The empty start below stays exactly as it is; what changes
    // is the silence around it (slice 15, claim 11). When there
    // were persisted bytes, they are set aside under the
    // quarantine key before the fresh database's persist can
    // overwrite them, and the fallback is recorded for
    // recoveryInfo(). Both steps are best effort: a storage layer
    // too broken to hold the quarantine must still not brick
    // startup.
    if (saved) {
      this.recovery = {
        reason: 'unreadable-bytes',
        quarantinedAtISO: new Date().toISOString(),
        byteLength: saved.byteLength,
      };
      if (this.options.persist !== false) {
        try {
          await idbPutValue(IDB_QUARANTINE_KEY, saved);
        } catch {
          // The signal above still stands; the bytes are lost
          // only when storage refuses the quarantine write too.
        }
      }
    } else if (loadFailed) {
      // No bytes were read, so there is nothing to quarantine:
      // record the fallback and skip the quarantine write.
      this.recovery = {
        reason: 'unreadable-bytes',
        quarantinedAtISO: new Date().toISOString(),
        byteLength: 0,
      };
    }
    this.db = new SQL.Database();
    createTables(this.db);
    try {
      await this.persist();
    } catch {
      // Still unusable storage (for example a full disk): run in
      // memory for this session; later writes surface the failure.
    }
  }

  private async persist(): Promise<void> {
    if (!this.db || this.options.persist === false) return;
    await idbSaveBytes(this.db.export());
  }

  async put<T extends { id: string }>(collection: CollectionName, record: T): Promise<void> {
    if (this.memoryFallback && this.memStore) return this.memStore.put(collection, record);
    if (!this.db) throw new Error('Store is not initialized');
    assertCollection(collection);
    this.db.run('INSERT OR REPLACE INTO ' + collection + ' (id, trip_id, payload) VALUES (?, ?, ?)', [
      record.id,
      tripIdOf(record),
      JSON.stringify(record),
    ]);
    await this.persist();
  }

  async get<T extends { id: string }>(collection: CollectionName, id: string): Promise<T | null> {
    if (this.memoryFallback && this.memStore) return this.memStore.get(collection, id);
    if (!this.db) throw new Error('Store is not initialized');
    assertCollection(collection);
    const rows = this.db.exec('SELECT payload FROM ' + collection + ' WHERE id = ?', [id]);
    if (!rows.length || !rows[0].values.length) return null;
    return JSON.parse(String(rows[0].values[0][0])) as T;
  }

  async all<T extends { id: string }>(collection: CollectionName): Promise<T[]> {
    if (this.memoryFallback && this.memStore) return this.memStore.all(collection);
    if (!this.db) throw new Error('Store is not initialized');
    assertCollection(collection);
    const rows = this.db.exec('SELECT payload FROM ' + collection);
    if (!rows.length) return [];
    return rows[0].values.map((v) => JSON.parse(String(v[0])) as T);
  }

  async allByTrip<T extends { id: string }>(collection: CollectionName, tripId: string): Promise<T[]> {
    if (this.memoryFallback && this.memStore) return this.memStore.allByTrip(collection, tripId);
    if (!this.db) throw new Error('Store is not initialized');
    assertCollection(collection);
    const rows = this.db.exec('SELECT payload FROM ' + collection + ' WHERE trip_id = ?', [tripId]);
    if (!rows.length) return [];
    return rows[0].values.map((v) => JSON.parse(String(v[0])) as T);
  }

  async remove(collection: CollectionName, id: string): Promise<void> {
    if (this.memoryFallback && this.memStore) return this.memStore.remove(collection, id);
    if (!this.db) throw new Error('Store is not initialized');
    assertCollection(collection);
    this.db.run('DELETE FROM ' + collection + ' WHERE id = ?', [id]);
    await this.persist();
  }
}

import { afterEach, describe, expect, it } from 'vitest';
import { join } from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  IDB_QUARANTINE_KEY,
  MemoryStore,
  SqliteStore,
} from '../src/services/store';
import type { CollectionName } from '../src/services/store';
import {
  MAX_PULL_PAGES,
  MemorySyncState,
  SupabaseStore,
} from '../src/services/supabase-store';
import type {
  AuthListener,
  AuthService,
  AuthUser,
} from '../src/services/auth';
import { toRemoteId } from '../src/services/id-map';
import type { Item, Trip } from '../src/core/types';

// Pinning tests for the slice 15 completion addendum fixes
// (2026-12-01): G4 (applyRemote rechecks after its awaits), the G7
// residual (SqliteStore.init separates a persist failure from
// unreadable bytes), C6/G16 (the visibility reconcile never infers
// loss from a truncated listing), and the C5 residual
// (pullCollection is an iterative loop with a page cap and a cursor
// advance guard).

const locateWasm = (file: string) =>
  join(process.cwd(), 'node_modules', 'sql.js', 'dist', file);

const tick = (ms = 10) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------------------------------------------------------------------
// Fakes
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

interface FakeRow {
  id: string;
  trip_id: string;
  payload: Record<string, unknown> | null;
  updated_at: string;
  updated_by: string | null;
  deleted: boolean;
  synced_at: string;
}

type FakeResult = { data: FakeRow[] | null; error: null };

class FakeQuery implements PromiseLike<FakeResult> {
  private inFilter: string[] | null = null;
  private cursor: { syncedAt: string; id: string } | null = null;
  private limitN = Number.POSITIVE_INFINITY;

  constructor(
    private readonly client: FakeSupabaseClient,
    private readonly table: string,
  ) {}

  select(): this {
    return this;
  }

  in(_column: string, values: string[]): this {
    this.inFilter = values;
    return this;
  }

  order(): this {
    return this;
  }

  limit(n: number): this {
    this.limitN = n;
    return this;
  }

  or(expression: string): this {
    const m = /synced_at\.gt\.([^,]+),and\(synced_at\.eq\.([^,]+),id\.gt\.([^)]*)\)/.exec(expression);
    if (m) this.cursor = { syncedAt: m[1], id: m[3] };
    return this;
  }

  upsert(
    body: Omit<FakeRow, 'synced_at'>,
  ): Promise<{ error: null }> {
    return this.client.doUpsert(this.table, body);
  }

  private execute(): FakeResult {
    const count = (this.client.selectCounts.get(this.table) ?? 0) + 1;
    this.client.selectCounts.set(this.table, count);
    const generated = this.client.pullGenerator?.(this.table, count);
    let rows: FakeRow[];
    if (generated) {
      rows = generated;
    } else {
      rows = this.client.visibleRows(this.table);
      if (this.inFilter) rows = rows.filter((r) => this.inFilter!.includes(r.id));
      if (this.cursor) {
        const { syncedAt, id } = this.cursor;
        rows = rows.filter(
          (r) => r.synced_at > syncedAt || (r.synced_at === syncedAt && r.id > id),
        );
      }
      rows = [...rows].sort(
        (a, b) => a.synced_at.localeCompare(b.synced_at) || a.id.localeCompare(b.id),
      );
    }
    const data = rows.slice(0, this.limitN).map((r) => ({ ...r }));
    return { data, error: null };
  }

  then<TResult1 = FakeResult, TResult2 = never>(
    onfulfilled?: ((value: FakeResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.execute()).then(onfulfilled, onrejected);
  }
}

class FakeSupabaseClient {
  selectCounts = new Map<string, number>();
  /** When set, only rows belonging to these trip envelope ids are
   *  returned by selects, as RLS would for a non member. */
  visibleTrips: Set<string> | null = null;
  /** Overrides the stored rows for a pull query (pathological
   *  server behaviours); return null to fall through to the rows. */
  pullGenerator: ((table: string, call: number) => FakeRow[] | null) | null = null;

  private tables = new Map<string, Map<string, FakeRow>>();
  private clock = 0;

  from(table: string): FakeQuery {
    return new FakeQuery(this, table);
  }

  rows(table: string): FakeRow[] {
    return [...(this.tables.get(table)?.values() ?? [])];
  }

  row(table: string, id: string): FakeRow | undefined {
    return this.tables.get(table)?.get(id);
  }

  visibleRows(table: string): FakeRow[] {
    const rows = this.rows(table);
    if (!this.visibleTrips) return rows;
    if (table === 'trips') return rows.filter((r) => this.visibleTrips!.has(r.id));
    return rows.filter((r) => this.visibleTrips!.has(r.trip_id));
  }

  async doUpsert(
    table: string,
    body: Omit<FakeRow, 'synced_at'>,
  ): Promise<{ error: null }> {
    let t = this.tables.get(table);
    if (!t) {
      t = new Map();
      this.tables.set(table, t);
    }
    t.set(body.id, { ...body, synced_at: this.nextSyncedAt() });
    return { error: null };
  }

  /** Plant a row directly, as another writer would. */
  seedRow(table: string, row: Omit<FakeRow, 'synced_at'>): void {
    let t = this.tables.get(table);
    if (!t) {
      t = new Map();
      this.tables.set(table, t);
    }
    t.set(row.id, { ...row, synced_at: this.nextSyncedAt() });
  }

  /** Rewrite a stored row (a peer's edit) with a fresh synced_at so
   *  the next pull sees it. */
  replaceRow(table: string, id: string, patch: Partial<FakeRow>): void {
    const row = this.row(table, id);
    if (!row) throw new Error('no such row');
    Object.assign(row, patch, { synced_at: this.nextSyncedAt() });
  }

  private nextSyncedAt(): string {
    this.clock++;
    return new Date(Date.UTC(2027, 0, 1) + this.clock * 1000).toISOString();
  }
}

// ---------------------------------------------------------------------

interface Device {
  local: MemoryStore;
  auth: FakeAuthService;
  remote: SupabaseStore;
  persistence: MemorySyncState;
}

async function makeDevice(
  client: FakeSupabaseClient,
  local: MemoryStore = new MemoryStore(),
): Promise<Device> {
  await local.init();
  const auth = new FakeAuthService();
  const persistence = new MemorySyncState();
  const remote = new SupabaseStore({
    local,
    client: client as unknown as SupabaseClient,
    auth,
    persistence,
    // A long debounce: local writes during a held pull must not
    // start a run of their own; every run below is driven by hand.
    debounceMs: 60_000,
    retryMs: 5,
  });
  return { local, auth, remote, persistence };
}

function makeTrip(id = 'trip_abc', title = 'Lisbon long weekend'): Trip {
  return {
    id,
    title,
    startDate: '2027-03-12',
    endDate: '2027-03-15',
    destinations: ['Lisbon'],
    createdBy: 'maya',
    createdAtISO: '2026-11-28T00:00:00Z',
  };
}

function makeItem(id = 'item_1', title = 'Alfama walk'): Item {
  return {
    id,
    tripId: 'trip_abc',
    dayId: 'day_1',
    kind: 'anchor',
    title,
    notes: '',
    startMin: 600,
    endMin: 720,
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
    createdBy: 'maya',
    createdAtISO: '2026-11-28T00:00:00Z',
    visibility: 'shared',
  };
}

/** A local store whose next get of one record is held until the
 *  test releases it, so a pull can be suspended inside applyRemote
 *  exactly where the claim needs it. */
class HeldGetStore extends MemoryStore {
  private armed = false;
  private releaseHeld: (() => void) | null = null;
  private heldWaiters: Array<() => void> = [];

  armGet(collection: CollectionName, id: string): void {
    this.armed = true;
    this.heldCollection = collection;
    this.heldId = id;
  }

  private heldCollection: CollectionName | null = null;
  private heldId: string | null = null;

  whenHeld(): Promise<void> {
    return new Promise((resolve) => this.heldWaiters.push(resolve));
  }

  releaseHeldGet(): void {
    this.releaseHeld?.();
  }

  async get<T extends { id: string }>(collection: CollectionName, id: string): Promise<T | null> {
    if (this.armed && collection === this.heldCollection && id === this.heldId) {
      this.armed = false;
      const held = new Promise<void>((resolve) => {
        this.releaseHeld = resolve;
      });
      for (const waiter of this.heldWaiters.splice(0)) waiter();
      await held;
    }
    return super.get(collection, id);
  }
}

/** A local store whose next put of one record lands its mutation
 *  and then holds the promise open, modelling SqliteStore's shape
 *  (the write runs, the persist is what takes time). */
class HeldPutStore extends MemoryStore {
  private armed = false;
  private releaseHeld: (() => void) | null = null;
  private heldWaiters: Array<() => void> = [];
  private heldCollection: CollectionName | null = null;
  private heldId: string | null = null;

  armPut(collection: CollectionName, id: string): void {
    this.armed = true;
    this.heldCollection = collection;
    this.heldId = id;
  }

  whenHeld(): Promise<void> {
    return new Promise((resolve) => this.heldWaiters.push(resolve));
  }

  releaseHeldPut(): void {
    this.releaseHeld?.();
  }

  async put<T extends { id: string }>(collection: CollectionName, record: T): Promise<void> {
    await super.put(collection, record);
    if (this.armed && collection === this.heldCollection && record.id === this.heldId) {
      this.armed = false;
      const held = new Promise<void>((resolve) => {
        this.releaseHeld = resolve;
      });
      for (const waiter of this.heldWaiters.splice(0)) waiter();
      await held;
    }
  }
}

// ---------------------------------------------------------------------
// G4: applyRemote rechecks after its awaits.
// ---------------------------------------------------------------------

describe('addendum G4: a local edit landing mid apply is not overwritten', () => {
  it('an edit during the equal stamp read restarts the decision and survives', async () => {
    const client = new FakeSupabaseClient();
    const local = new HeldGetStore();
    const d = await makeDevice(client, local);
    d.auth.setUser(USER);
    await d.remote.init();
    await d.remote.put('trips', makeTrip());
    await d.remote.put('items', makeItem());
    await d.remote.syncNow();
    const state = await d.persistence.load();
    const localStamp = state!.meta['items:item_1'].updatedAt;

    // A peer's version of the same record at the SAME stamp (the
    // tiebreak case), with a payload that sorts after the edit the
    // traveler is about to make, so the unfixed code would fall
    // through the tiebreak and apply it over the edit.
    client.replaceRow('items', toRemoteId('item_1'), {
      payload: makeItem('item_1', 'Zebra crossing tour') as unknown as Record<string, unknown>,
      updated_at: localStamp,
    });

    local.armGet('items', 'item_1');
    const run = d.remote.syncNow();
    await local.whenHeld();
    // The traveler's edit lands while the apply is suspended.
    await d.remote.put('items', makeItem('item_1', 'Aardvark alley walk'));
    local.releaseHeldGet();
    await run;

    expect((await d.local.get<Item>('items', 'item_1'))?.title).toBe('Aardvark alley walk');
    // The edit is still queued under its own stamp, and a later run
    // delivers it.
    const after = await d.persistence.load();
    expect(after!.outbox['items:item_1']).toBeDefined();
    expect(after!.meta['items:item_1'].updatedAt).not.toBe(localStamp);
    await d.remote.syncNow();
    expect(client.row('items', toRemoteId('item_1'))?.payload?.title).toBe(
      'Aardvark alley walk',
    );
    await d.remote.close();
  });

  it('an edit during the apply write keeps its meta and its queue entry', async () => {
    const client = new FakeSupabaseClient();
    const local = new HeldPutStore();
    const d = await makeDevice(client, local);
    d.auth.setUser(USER);
    await d.remote.init();
    await d.remote.put('trips', makeTrip());
    await d.remote.put('items', makeItem());
    await d.remote.syncNow();

    // A peer's newer version: the apply takes the plain fall
    // through path and suspends in its local write.
    const peerStamp = new Date(Date.now() + 3600_000).toISOString();
    client.replaceRow('items', toRemoteId('item_1'), {
      payload: makeItem('item_1', 'Peer rewrite') as unknown as Record<string, unknown>,
      updated_at: peerStamp,
    });

    local.armPut('items', 'item_1');
    const run = d.remote.syncNow();
    await local.whenHeld();
    await d.remote.put('items', makeItem('item_1', 'Edited mid pull'));
    const editStamp = (await d.persistence.load())!.meta['items:item_1'].updatedAt;
    local.releaseHeldPut();
    await run;

    const state = await d.persistence.load();
    // The meta is the edit's, not the pulled stamp the unfixed code
    // wrote unconditionally over it.
    expect(state!.meta['items:item_1'].updatedAt).toBe(editStamp);
    expect(state!.meta['items:item_1'].updatedAt).not.toBe(peerStamp);
    expect(state!.outbox['items:item_1']).toBeDefined();
    expect((await d.local.get<Item>('items', 'item_1'))?.title).toBe('Edited mid pull');
    await d.remote.syncNow();
    expect(client.row('items', toRemoteId('item_1'))?.payload?.title).toBe(
      'Edited mid pull',
    );
    await d.remote.close();
  });
});

// ---------------------------------------------------------------------
// C6/G16: the visibility reconcile never infers loss from a
// truncated listing.
// ---------------------------------------------------------------------

describe('addendum C6/G16: reconcileTripVisibility and the 1000 trip limit', () => {
  async function memberDevice(): Promise<{ client: FakeSupabaseClient; d: Device }> {
    const client = new FakeSupabaseClient();
    const d = await makeDevice(client);
    d.auth.setUser(USER);
    await d.remote.init();
    await d.remote.put('trips', makeTrip());
    await d.remote.syncNow();
    const state = await d.persistence.load();
    expect(state!.tripVisibility['trip_abc']).toBe('member');
    return { client, d };
  }

  function seedOtherTrips(client: FakeSupabaseClient, count: number): Set<string> {
    const visible = new Set<string>();
    for (let i = 0; i < count; i += 1) {
      const id = 'trip_other_' + i;
      const remoteId = toRemoteId(id);
      visible.add(remoteId);
      client.seedRow('trips', {
        id: remoteId,
        trip_id: remoteId,
        payload: makeTrip(id, 'Other trip ' + i) as unknown as Record<string, unknown>,
        updated_at: '2026-11-28T00:00:00.000Z',
        updated_by: null,
        deleted: false,
      });
    }
    return visible;
  }

  it('a listing at the limit leaves a missing member trip alone', async () => {
    const { client, d } = await memberDevice();
    // 1001 trips the account can see, not including trip_abc: the
    // reconcile's one page comes back full, so trip_abc's absence
    // from it is a pagination artifact, not a loss.
    client.visibleTrips = seedOtherTrips(client, 1001);
    await d.remote.syncNow();

    const state = await d.persistence.load();
    expect(state!.tripVisibility['trip_abc']).toBe('member');
    // And the trip still syncs: a write under it is tracked and
    // pushed, where a 'lost' trip's write would stay local only.
    await d.remote.put('items', makeItem('item_late', 'Still shared'));
    await d.remote.syncNow();
    expect(client.row('items', toRemoteId('item_late'))).toBeDefined();
    await d.remote.close();
  });

  it('a listing under the limit still marks a missing member trip lost', async () => {
    const { client, d } = await memberDevice();
    client.visibleTrips = seedOtherTrips(client, 999);
    await d.remote.syncNow();

    const state = await d.persistence.load();
    expect(state!.tripVisibility['trip_abc']).toBe('lost');
    await d.remote.put('items', makeItem('item_late', 'Never shared'));
    await d.remote.syncNow();
    expect(client.row('items', toRemoteId('item_late'))).toBeUndefined();
    await d.remote.close();
  });
});

// ---------------------------------------------------------------------
// C5 residual: pullCollection iterates with a page cap and a cursor
// advance guard.
// ---------------------------------------------------------------------

function pullRows(prefix: string, count: number, syncedBase: number): FakeRow[] {
  const rows: FakeRow[] = [];
  for (let i = 0; i < count; i += 1) {
    const id = prefix + '_' + i;
    rows.push({
      id: toRemoteId(id),
      trip_id: toRemoteId('trip_abc'),
      payload: makeItem(id, 'Pulled ' + i) as unknown as Record<string, unknown>,
      updated_at: '2026-11-28T00:00:00.000Z',
      updated_by: null,
      deleted: false,
      synced_at: new Date(Date.UTC(2027, 0, 1) + (syncedBase + i) * 1000).toISOString(),
    });
  }
  return rows;
}

describe('addendum C5: pullCollection paging bounds', () => {
  async function pullDevice(client: FakeSupabaseClient): Promise<Device> {
    const d = await makeDevice(client);
    d.auth.setUser(USER);
    await d.remote.init();
    return d;
  }

  it('pages through a multi page collection and lands every row', async () => {
    const client = new FakeSupabaseClient();
    const d = await pullDevice(client);
    for (let i = 0; i < 1200; i += 1) {
      const id = 'item_p' + i;
      client.seedRow('items', {
        id: toRemoteId(id),
        trip_id: toRemoteId('trip_abc'),
        payload: makeItem(id, 'Pulled ' + i) as unknown as Record<string, unknown>,
        updated_at: '2026-11-28T00:00:00.000Z',
        updated_by: null,
        deleted: false,
      });
    }
    const statuses: string[] = [];
    d.remote.onSyncStatusChange((s) => statuses.push(s));
    await d.remote.syncNow();

    expect(await d.local.all<Item>('items')).toHaveLength(1200);
    expect(statuses[statuses.length - 1]).toBe('idle');
    await d.remote.close();
  });

  it('a server that ignores the cursor ends the pull in an error, not a loop', async () => {
    const client = new FakeSupabaseClient();
    const d = await pullDevice(client);
    const stuck = pullRows('item_s', 500, 0);
    client.pullGenerator = (table) => (table === 'items' ? stuck.map((r) => ({ ...r })) : null);
    const statuses: string[] = [];
    d.remote.onSyncStatusChange((s) => statuses.push(s));
    const selectsBefore = client.selectCounts.get('items') ?? 0;
    await d.remote.syncNow();

    // Page one applied; page two returned the same rows, the
    // cursor did not advance, and the pull stopped there.
    expect(await d.local.all<Item>('items')).toHaveLength(500);
    expect((client.selectCounts.get('items') ?? 0) - selectsBefore).toBe(2);
    expect(statuses[statuses.length - 1]).toBe('error');
    await d.remote.close();
  });

  // 200 pages of 500 real applies each is slow by construction;
  // the cap, not the clock, is what ends the pull.
  it('a server that answers full pages forever stops at the page cap', async () => {
    const client = new FakeSupabaseClient();
    const d = await pullDevice(client);
    // The same 500 records, re stamped with ever newer synced_at
    // values on every read: the cursor advances each page, so only
    // the cap can end the pull.
    client.pullGenerator = (table, call) =>
      table === 'items' ? pullRows('item_e', 500, call * 1000) : null;
    const statuses: string[] = [];
    d.remote.onSyncStatusChange((s) => statuses.push(s));
    const selectsBefore = client.selectCounts.get('items') ?? 0;
    await d.remote.syncNow();

    expect((client.selectCounts.get('items') ?? 0) - selectsBefore).toBe(MAX_PULL_PAGES);
    expect(await d.local.all<Item>('items')).toHaveLength(500);
    expect(statuses[statuses.length - 1]).toBe('error');
    await d.remote.close();
  }, 60_000);
});

// ---------------------------------------------------------------------
// G7 residual: a persist failure during SqliteStore.init keeps the
// readable database and is reported as what it is.
// ---------------------------------------------------------------------

class FakeReq {
  result: unknown = null;
  error: unknown = null;
  onsuccess: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onupgradeneeded: (() => void) | null = null;
}

/** A fake IndexedDB over a shared byte map; with failPuts set,
 *  every write transaction aborts, the shape of a full disk. Reads
 *  keep working. */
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

afterEach(() => {
  delete (globalThis as { indexedDB?: unknown }).indexedDB;
});

describe('addendum G7: SqliteStore init persist failure', () => {
  it('keeps the readable database active and reports persist-failed', async () => {
    const held = new Map<string, Uint8Array>();
    installFakeIdb(held, false);
    const first = new SqliteStore({ locateWasm });
    await first.init();
    await first.put('settings', { id: 'kept', enabled: true });
    const persisted = held.get('sqlite-db');
    expect(persisted).toBeDefined();

    // Same stored bytes, but now every write aborts.
    installFakeIdb(held, true);
    const second = new SqliteStore({ locateWasm });
    await second.init();

    const info = second.recoveryInfo();
    expect(info).not.toBeNull();
    expect(info?.reason).toBe('persist-failed');
    expect(info?.byteLength).toBe(persisted!.byteLength);
    // The readable database stayed active: the record is still
    // there, nothing was quarantined, and the stored bytes were
    // not replaced by an empty database.
    expect((await second.get<{ id: string; enabled: boolean }>('settings', 'kept'))?.enabled).toBe(true);
    expect(held.has(IDB_QUARANTINE_KEY)).toBe(false);
    expect(held.get('sqlite-db')).toEqual(persisted);
  });

  it('unreadable bytes still take the quarantine path and say so', async () => {
    const held = new Map<string, Uint8Array>();
    const corrupt = new Uint8Array([0xde, 0xad, 0xbe, 0xef, 0x01, 0x02, 0x03]);
    held.set('sqlite-db', corrupt);
    installFakeIdb(held, false);
    const store = new SqliteStore({ locateWasm });
    await store.init();

    const info = store.recoveryInfo();
    expect(info?.reason).toBe('unreadable-bytes');
    expect(info?.byteLength).toBe(corrupt.byteLength);
    expect(held.get(IDB_QUARANTINE_KEY)).toEqual(corrupt);
    await store.put('settings', { id: 'after-recovery', enabled: true });
    expect((await store.get<{ id: string; enabled: boolean }>('settings', 'after-recovery'))?.enabled).toBe(true);
  });
});

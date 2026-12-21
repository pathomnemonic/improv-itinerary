import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import {
  MemorySyncState,
  SupabaseStore,
} from '../src/services/supabase-store';
import {
  AccountSyncController,
  SyncGateStore,
} from '../src/services/account-sync';
import type {
  AuthListener,
  AuthService,
  AuthUser,
} from '../src/services/auth';
import { isCanonicalUuid, toRemoteId } from '../src/services/id-map';
import type { Day, Item, Trip } from '../src/core/types';

// ---------------------------------------------------------------------
// Fake transport: an in memory stand in for the Supabase client. Every
// from() call is counted as one network call, so the toggle off test can
// prove that zero network calls happen. Rows carry a server maintained
// synced_at, bumped on every upsert, like the schema trigger.
// ---------------------------------------------------------------------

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
    options?: { ignoreDuplicates?: boolean },
  ): Promise<{ error: null }> {
    this.client.applyUpsert(this.table, body, options?.ignoreDuplicates === true);
    return Promise.resolve({ error: null });
  }

  private execute(): FakeResult {
    let rows = this.client.rows(this.table);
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
    return { data: rows.slice(0, this.limitN), error: null };
  }

  then<TResult1 = FakeResult, TResult2 = never>(
    onfulfilled?: ((value: FakeResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.execute()).then(onfulfilled, onrejected);
  }
}

class FakeSupabaseClient {
  calls = 0;
  private tables = new Map<string, Map<string, FakeRow>>();
  private clock = 0;

  from(table: string): FakeQuery {
    this.calls++;
    return new FakeQuery(this, table);
  }

  rows(table: string): FakeRow[] {
    return [...(this.tables.get(table)?.values() ?? [])];
  }

  row(table: string, id: string): FakeRow | undefined {
    return this.tables.get(table)?.get(id);
  }

  applyUpsert(table: string, body: Omit<FakeRow, 'synced_at'>, ignoreDuplicates: boolean): void {
    let t = this.tables.get(table);
    if (!t) {
      t = new Map();
      this.tables.set(table, t);
    }
    if (ignoreDuplicates && t.has(body.id)) return;
    t.set(body.id, { ...body, synced_at: this.nextSyncedAt() });
  }

  /** Simulate a write from another device: new payload, newer stamp. */
  remoteEdit(table: string, id: string, payload: Record<string, unknown>): void {
    const row = this.row(table, id);
    if (!row) throw new Error('no such row');
    row.payload = payload;
    row.updated_at = new Date(Date.now() + 3600_000).toISOString();
    row.synced_at = this.nextSyncedAt();
  }

  remoteDelete(table: string, id: string): void {
    const row = this.row(table, id);
    if (!row) throw new Error('no such row');
    row.deleted = true;
    row.payload = { id: (row.payload as { id: string }).id };
    row.updated_at = new Date(Date.now() + 3600_000).toISOString();
    row.synced_at = this.nextSyncedAt();
  }

  private nextSyncedAt(): string {
    this.clock++;
    return new Date(Date.UTC(2027, 0, 1) + this.clock * 1000).toISOString();
  }
}

// ---------------------------------------------------------------------
// Fake auth: no network, the test drives the user directly.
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

  async signInWithMagicLink(email: string): Promise<void> {
    if (!email.trim()) throw new Error('Email is required');
    this.setUser(USER);
  }

  async signInWithPassword(): Promise<void> {}
  async signUpWithPassword(): Promise<void> {}
  async signInWithApple(): Promise<void> {}
  async handleAuthRedirect(): Promise<boolean> { return false; }
  async signInWithGoogle(): Promise<void> {
    this.setUser(USER);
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

// ---------------------------------------------------------------------

interface Harness {
  local: MemoryStore;
  client: FakeSupabaseClient;
  auth: FakeAuthService;
  remote: SupabaseStore;
  gate: SyncGateStore;
  controller: AccountSyncController;
  repo: Repo;
}

async function setup(): Promise<Harness> {
  const local = new MemoryStore();
  await local.init();
  const client = new FakeSupabaseClient();
  const auth = new FakeAuthService();
  const remote = new SupabaseStore({
    local,
    client: client as unknown as SupabaseClient,
    auth,
    persistence: new MemorySyncState(),
    debounceMs: 0,
    retryMs: 5,
  });
  const gate = new SyncGateStore(local, remote, auth);
  const controller = new AccountSyncController({ local, gate, remote, auth });
  await controller.init();
  return { local, client, auth, remote, gate, controller, repo: new Repo(gate) };
}

function makeTrip(): Trip {
  return {
    id: 'trip_abc',
    title: 'Lisbon long weekend',
    startDate: '2027-03-12',
    endDate: '2027-03-15',
    destinations: ['Lisbon'],
    createdBy: 'maya',
    createdAtISO: '2026-11-28T00:00:00Z',
  };
}

function makeDay(): Day {
  return { id: 'day_1', tripId: 'trip_abc', date: '2027-03-12', title: '', note: '' };
}

function makeItem(): Item {
  return {
    id: 'item_1',
    tripId: 'trip_abc',
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Alfama walk',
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

const tick = () => new Promise((resolve) => setTimeout(resolve, 10));

describe('id map (the sync boundary seam)', () => {
  it('is deterministic, UUID shaped, and version 5', () => {
    const a = toRemoteId('trip_abc');
    expect(a).toBe(toRemoteId('trip_abc'));
    expect(isCanonicalUuid(a)).toBe(true);
    expect(a.charAt(14)).toBe('5');
  });

  it('maps distinct legacy ids to distinct UUIDs', () => {
    const ids = ['trip_abc', 'day_1', 'item_1', 'evt_9', 'check_42', 'link_7'];
    const mapped = ids.map(toRemoteId);
    expect(new Set(mapped).size).toBe(ids.length);
  });

  it('passes canonical UUIDs through unchanged, lowercased', () => {
    const uuid = 'A0EEBC99-9C0B-4EF8-BB6D-6BB9BD380A11';
    expect(toRemoteId(uuid)).toBe(uuid.toLowerCase());
  });
});

describe('account sync toggle off', () => {
  it('makes zero network calls and tracks nothing, even signed in', async () => {
    const h = await setup();
    h.auth.setUser(USER);
    expect(h.controller.isEnabled()).toBe(false);
    await h.repo.saveTrip(makeTrip());
    await h.repo.saveDay(makeDay());
    await h.repo.saveItem(makeItem());
    await h.controller.syncNow();
    await tick();
    expect(h.client.calls).toBe(0);
    expect(h.remote.pendingOutboxCount()).toBe(0);
    // Local behaviour is exactly as before the wiring existed.
    expect((await h.repo.getTrip('trip_abc'))?.title).toBe('Lisbon long weekend');
    expect((await h.repo.listTripItems('trip_abc')).map((i) => i.id)).toEqual(['item_1']);
  });
});

describe('account sync toggle on', () => {
  it('pushes through the outbox with envelope UUIDs and verbatim payloads, then pulls remote changes', async () => {
    const h = await setup();
    h.auth.setUser(USER);
    await h.controller.setEnabled(true);
    await h.repo.saveTrip(makeTrip());
    await h.repo.saveDay(makeDay());
    await h.repo.saveItem(makeItem());
    expect(h.remote.pendingOutboxCount()).toBeGreaterThan(0);

    await h.remote.syncNow();
    expect(h.remote.pendingOutboxCount()).toBe(0);
    expect(h.client.calls).toBeGreaterThan(0);

    const tripRow = h.client.row('trips', toRemoteId('trip_abc'));
    expect(tripRow).toBeDefined();
    expect(isCanonicalUuid(tripRow!.id)).toBe(true);
    expect(tripRow!.trip_id).toBe(tripRow!.id);
    expect((tripRow!.payload as { id: string }).id).toBe('trip_abc');
    expect(tripRow!.updated_by).toBe(USER.id);
    expect(tripRow!.deleted).toBe(false);

    const itemRow = h.client.row('items', toRemoteId('item_1'));
    expect(itemRow).toBeDefined();
    expect(itemRow!.trip_id).toBe(toRemoteId('trip_abc'));
    expect((itemRow!.payload as { title: string }).title).toBe('Alfama walk');

    // A remote edit lands locally on the next pull.
    h.client.remoteEdit('items', toRemoteId('item_1'), {
      ...makeItem(),
      title: 'Alfama walk, moved by rain',
    });
    await h.remote.syncNow();
    const items = await h.repo.listTripItems('trip_abc');
    expect(items.map((i) => i.title)).toEqual(['Alfama walk, moved by rain']);

    // A remote tombstone removes the local record.
    h.client.remoteDelete('items', toRemoteId('item_1'));
    await h.remote.syncNow();
    expect(await h.repo.listTripItems('trip_abc')).toEqual([]);
  });

  it('pushes a local delete as a tombstone row', async () => {
    const h = await setup();
    h.auth.setUser(USER);
    await h.controller.setEnabled(true);
    await h.repo.saveTrip(makeTrip());
    await h.repo.saveDay(makeDay());
    await h.repo.saveItem(makeItem());
    await h.remote.syncNow();
    // Remove through the syncing store, as the repo does for checks.
    await h.remote.remove('items', 'item_1');
    await h.remote.syncNow();
    const row = h.client.row('items', toRemoteId('item_1'));
    expect(row?.deleted).toBe(true);
    expect((row!.payload as { id: string }).id).toBe('item_1');
    expect(row!.trip_id).toBe(toRemoteId('trip_abc'));
  });

  it('sign out stops sync: later writes stay local and make no calls', async () => {
    const h = await setup();
    h.auth.setUser(USER);
    await h.controller.setEnabled(true);
    await h.repo.saveTrip(makeTrip());
    await h.remote.syncNow();
    expect(h.client.calls).toBeGreaterThan(0);

    await h.controller.signOut();
    expect(h.controller.currentUser()).toBeNull();
    expect(h.gate.isSyncing()).toBe(false);
    await tick();
    const callsAfterSignOut = h.client.calls;

    await h.repo.saveDay(makeDay());
    await h.repo.saveItem(makeItem());
    await h.controller.syncNow();
    await h.remote.syncNow();
    await tick();
    expect(h.client.calls).toBe(callsAfterSignOut);
    // The writes are safe locally, ready to adopt on the next sign in.
    expect((await h.repo.listTripItems('trip_abc')).map((i) => i.id)).toEqual(['item_1']);
  });

  it('persists the toggle in the local settings collection', async () => {
    const h = await setup();
    await h.controller.setEnabled(true);
    const gate2 = new SyncGateStore(h.local, h.remote, h.auth);
    const controller2 = new AccountSyncController({
      local: h.local,
      gate: gate2,
      remote: h.remote,
      auth: h.auth,
    });
    await controller2.init();
    expect(controller2.isEnabled()).toBe(true);
    await controller2.setEnabled(false);
    expect(controller2.isEnabled()).toBe(false);
  });
});

describe('a failed sync store start falls back to local only (debug pass M12)', () => {
  it('turns the gate off again when remote.init throws', async () => {
    const local = new MemoryStore();
    await local.init();
    await local.put('settings', { id: 'account-sync', enabled: true });
    let syncEnabled: boolean | null = null;
    const remote = {
      setSyncEnabled: (v: boolean) => {
        syncEnabled = v;
      },
      init: async () => {
        throw new Error('idb aborted');
      },
    } as unknown as SupabaseStore;
    const auth = { init: async () => undefined, currentUser: () => null } as unknown as AuthService;
    const gate = new SyncGateStore(local, remote, auth);
    const controller = new AccountSyncController({ local, gate, remote, auth });
    await expect(controller.init()).rejects.toThrow('idb aborted');
    expect(controller.isEnabled()).toBe(false);
    expect(syncEnabled).toBe(false);
  });
});

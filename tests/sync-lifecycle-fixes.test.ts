import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { MemoryStore } from '../src/services/store';
import type { CollectionName, Store } from '../src/services/store';
import {
  MemorySyncState,
  SupabaseStore,
} from '../src/services/supabase-store';
import type { SyncState } from '../src/services/supabase-store';
import {
  AccountSyncController,
  SyncGateStore,
} from '../src/services/account-sync';
import type {
  AuthListener,
  AuthService,
  AuthUser,
} from '../src/services/auth';
import { toRemoteId } from '../src/services/id-map';
import type { Check, Day, Item, Trip } from '../src/core/types';

// ---------------------------------------------------------------------
// Regression tests for the sync lifecycle audit fixes (Nov 30, 2026).
// Each test names the audit finding it covers. The fake transport is
// the account-sync.test.ts fake extended with the server behaviours
// the audit findings depend on: an envelope identity guard (an upsert
// may not change a row's trip_id), per row upsert failures, RLS style
// trip visibility filtering, an upsert gate for in flight races, and
// a select hook for preflight races.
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
type FakeError = { message: string; code?: string };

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
  ): Promise<{ error: FakeError | null }> {
    return this.client.doUpsert(this.table, body, options?.ignoreDuplicates === true);
  }

  private execute(): FakeResult {
    let rows = this.client.visibleRows(this.table);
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
    // Snapshot semantics: the caller keeps the copies it was given,
    // even if a hook now changes the server's rows.
    const data = rows.slice(0, this.limitN).map((r) => ({ ...r }));
    this.client.noteSelect(this.table);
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
  calls = 0;
  /** Remote ids whose upserts fail with the given error. */
  failures = new Map<string, FakeError>();
  /** When set, only rows belonging to these trip envelope ids are
   *  returned by selects, as RLS would for a non member. */
  visibleTrips: Set<string> | null = null;
  /** Fired synchronously when an upsert starts (before any gate). */
  onUpsertStart: ((table: string, body: Omit<FakeRow, 'synced_at'>) => void) | null = null;
  /** Fired after each select's rows have been snapshotted. */
  onSelect: ((table: string, count: number) => void) | null = null;

  private tables = new Map<string, Map<string, FakeRow>>();
  private clock = 0;
  private selectCounts = new Map<string, number>();
  private gateFor: string | null = null;
  private gatePromise: Promise<void> | null = null;
  private gateRelease: (() => void) | null = null;
  private gateWaiters: Array<() => void> = [];

  from(table: string): FakeQuery {
    this.calls++;
    return new FakeQuery(this, table);
  }

  /** Membership commands: the fake accepts and echoes the row. */
  async rpc(
    _fn: string,
    args: Record<string, unknown>,
  ): Promise<{ data: { trip_id: string; user_id: string; role: string }; error: null }> {
    this.calls++;
    return {
      data: {
        trip_id: args.p_trip_id as string,
        user_id: '11111111-1111-4111-8111-111111111111',
        role: 'editor',
      },
      error: null,
    };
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

  noteSelect(table: string): void {
    const count = (this.selectCounts.get(table) ?? 0) + 1;
    this.selectCounts.set(table, count);
    this.onSelect?.(table, count);
  }

  /** Hold the upsert of one remote id open until releaseGate(). */
  armGate(remoteId: string): void {
    this.gateFor = remoteId;
    this.gatePromise = new Promise((resolve) => {
      this.gateRelease = resolve;
    });
  }

  whenGateEntered(): Promise<void> {
    return new Promise((resolve) => this.gateWaiters.push(resolve));
  }

  releaseGate(): void {
    this.gateRelease?.();
    this.gatePromise = null;
    this.gateFor = null;
  }

  async doUpsert(
    table: string,
    body: Omit<FakeRow, 'synced_at'>,
    ignoreDuplicates: boolean,
  ): Promise<{ error: FakeError | null }> {
    this.onUpsertStart?.(table, body);
    if (this.gatePromise && body.id === this.gateFor) {
      for (const waiter of this.gateWaiters.splice(0)) waiter();
      await this.gatePromise;
    }
    const failure = this.failures.get(body.id);
    if (failure) return { error: failure };
    let t = this.tables.get(table);
    if (!t) {
      t = new Map();
      this.tables.set(table, t);
    }
    const existing = t.get(body.id);
    // The schema's envelope guard: an update may not change id or
    // trip_id. A tombstone built with the wrong trip_id is rejected.
    if (existing && existing.trip_id !== body.trip_id) {
      return {
        error: { message: 'envelope trip_id may not change', code: '42501' },
      };
    }
    if (ignoreDuplicates && existing) return { error: null };
    t.set(body.id, { ...body, synced_at: this.nextSyncedAt() });
    return { error: null };
  }

  /** Plant a row directly, as another writer or a legacy state would. */
  seedRow(table: string, row: Omit<FakeRow, 'synced_at'>): void {
    let t = this.tables.get(table);
    if (!t) {
      t = new Map();
      this.tables.set(table, t);
    }
    t.set(row.id, { ...row, synced_at: this.nextSyncedAt() });
  }

  /** Simulate a write from another device: new payload, newer stamp. */
  remoteEdit(table: string, id: string, payload: Record<string, unknown>): void {
    const row = this.row(table, id);
    if (!row) throw new Error('no such row');
    row.payload = payload;
    row.updated_at = new Date(Date.now() + 3600_000).toISOString();
    row.synced_at = this.nextSyncedAt();
  }

  private nextSyncedAt(): string {
    this.clock++;
    return new Date(Date.UTC(2027, 0, 1) + this.clock * 1000).toISOString();
  }
}

// ---------------------------------------------------------------------

const USER_A: AuthUser = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'a@example.com',
  displayName: null,
  avatarUrl: null,
  provider: 'email',
};

const USER_B: AuthUser = {
  id: '22222222-2222-4222-8222-222222222222',
  email: 'b@example.com',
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
    this.setUser(USER_A);
  }

  async signInWithPassword(): Promise<void> {}
  async signUpWithPassword(): Promise<void> {}
  async signInWithApple(): Promise<void> {}
  async handleAuthRedirect(): Promise<boolean> { return false; }
  async signInWithGoogle(): Promise<void> {
    this.setUser(USER_A);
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

interface Device {
  local: MemoryStore;
  auth: FakeAuthService;
  remote: SupabaseStore;
  persistence: MemorySyncState;
}

async function makeDevice(
  client: FakeSupabaseClient,
  options: {
    local?: MemoryStore;
    persistence?: MemorySyncState;
    retryMs?: number;
    debounceMs?: number;
  } = {},
): Promise<Device> {
  const local = options.local ?? new MemoryStore();
  await local.init();
  const auth = new FakeAuthService();
  const persistence = options.persistence ?? new MemorySyncState();
  const remote = new SupabaseStore({
    local,
    client: client as unknown as SupabaseClient,
    auth,
    persistence,
    debounceMs: options.debounceMs ?? 0,
    retryMs: options.retryMs ?? 5,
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

function makeDay(id = 'day_1', tripId = 'trip_abc'): Day {
  return { id, tripId, date: '2027-03-12', title: '', note: '' };
}

function makeItem(id = 'item_1', title = 'Alfama walk', tripId = 'trip_abc'): Item {
  return {
    id,
    tripId,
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

function makeCheck(id = 'check_1', tripId = 'trip_abc'): Check {
  return {
    id,
    tripId,
    dayId: 'day_1',
    itemId: null,
    title: 'Book the airport taxi',
    deadline: '2027-03-01',
    done: false,
    createdBy: 'maya',
    createdAtISO: '2026-11-28T00:00:00Z',
  } as Check;
}

const tick = (ms = 10) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------------------------------------------------------------------

describe('finding 3: an edit made while its record is being pushed survives', () => {
  it('keeps the newer edit queued and pushes it on the next run', async () => {
    const client = new FakeSupabaseClient();
    const d = await makeDevice(client);
    d.auth.setUser(USER_A);
    await d.remote.init();
    await d.remote.put('trips', makeTrip());
    await d.remote.put('days', makeDay());
    await d.remote.put('items', makeItem());
    await d.remote.syncNow();
    expect(client.row('items', toRemoteId('item_1'))).toBeDefined();

    // Hold the next push of the item open, edit the item mid flight.
    client.armGate(toRemoteId('item_1'));
    await d.remote.put('items', makeItem('item_1', 'Alfama walk, first edit'));
    const run = d.remote.syncNow();
    await client.whenGateEntered();
    await d.remote.put('items', makeItem('item_1', 'Alfama walk, second edit'));
    client.releaseGate();
    await run;
    await tick(20);

    // The second edit was not discarded with the first one's entry:
    // it was queued behind it and pushed by the follow up run.
    expect(d.remote.pendingOutboxCount()).toBe(0);
    const row = client.row('items', toRemoteId('item_1'));
    expect((row!.payload as { title: string }).title).toBe('Alfama walk, second edit');
    expect((await d.local.get<Item>('items', 'item_1'))?.title).toBe(
      'Alfama walk, second edit',
    );
  });

  it('keeps a delete made while its record is being pushed', async () => {
    const client = new FakeSupabaseClient();
    const d = await makeDevice(client);
    d.auth.setUser(USER_A);
    await d.remote.init();
    await d.remote.put('trips', makeTrip());
    await d.remote.put('days', makeDay());
    await d.remote.put('items', makeItem());
    await d.remote.syncNow();

    client.armGate(toRemoteId('item_1'));
    await d.remote.put('items', makeItem('item_1', 'Alfama walk, edited'));
    const run = d.remote.syncNow();
    await client.whenGateEntered();
    await d.remote.remove('items', 'item_1');
    client.releaseGate();
    await run;
    await tick(20);

    // The tombstone queued behind the in flight edit was pushed too.
    expect(d.remote.pendingOutboxCount()).toBe(0);
    expect(client.row('items', toRemoteId('item_1'))!.deleted).toBe(true);
  });
});

describe('finding 4: deleting a peer created child record builds a correct tombstone', () => {
  it('carries the trip envelope id, not the record’s own', async () => {
    const client = new FakeSupabaseClient();
    const peer = await makeDevice(client);
    peer.auth.setUser(USER_B);
    await peer.remote.init();
    await peer.remote.put('trips', makeTrip());
    await peer.remote.put('days', makeDay());
    await peer.remote.put('items', makeItem());
    await peer.remote.syncNow();

    const d = await makeDevice(client);
    d.auth.setUser(USER_A);
    await d.remote.init();
    // The item arrived purely by pull; it was never edited locally.
    expect((await d.local.get<Item>('items', 'item_1'))?.title).toBe('Alfama walk');

    await d.remote.remove('items', 'item_1');
    await d.remote.syncNow();
    const row = client.row('items', toRemoteId('item_1'));
    expect(row!.deleted).toBe(true);
    expect(row!.trip_id).toBe(toRemoteId('trip_abc'));
    expect(d.remote.pendingOutboxCount()).toBe(0);
  });
});

describe('finding 5: one permanent failure is isolated and quarantined', () => {
  it('pushes the rest, still pulls, and reports the quarantine', async () => {
    const client = new FakeSupabaseClient();
    // A long retry delay keeps scheduled retries from firing mid test;
    // every run below is driven explicitly.
    const d = await makeDevice(client, { retryMs: 60_000 });
    d.auth.setUser(USER_A);
    await d.remote.init();
    await d.remote.put('trips', makeTrip());
    await d.remote.put('days', makeDay());
    await d.remote.put('items', makeItem('item_bad', 'Doomed item'));
    await d.remote.put('items', makeItem('item_good', 'Good item'));
    client.failures.set(toRemoteId('item_bad'), {
      message: 'insert violates foreign key constraint',
      code: '23503',
    });

    await d.remote.syncNow();
    // The good item behind the bad one was still pushed.
    expect(client.row('items', toRemoteId('item_good'))).toBeDefined();
    expect(client.row('items', toRemoteId('item_bad'))).toBeUndefined();

    // Two more runs exhaust the bad entry's attempts: quarantine.
    await d.remote.syncNow();
    await d.remote.syncNow();
    expect(d.remote.pendingOutboxCount()).toBe(0);
    expect(d.remote.quarantinedOutboxCount()).toBe(1);
    expect(d.remote.quarantinedEntries()[0].id).toBe('item_bad');
    // The status reports the stuck record honestly.
    expect(d.remote.currentStatus()).toBe('error');

    // The pull still flows while a record is quarantined.
    client.remoteEdit('items', toRemoteId('item_good'), {
      ...makeItem('item_good', 'Good item, moved by rain'),
    });
    await d.remote.syncNow();
    expect((await d.local.get<Item>('items', 'item_good'))?.title).toBe(
      'Good item, moved by rain',
    );

    // Editing the quarantined record clears the quarantine and, once
    // the server accepts writes again, the new write lands.
    client.failures.delete(toRemoteId('item_bad'));
    await d.remote.put('items', makeItem('item_bad', 'Doomed item, fixed'));
    expect(d.remote.quarantinedOutboxCount()).toBe(0);
    await d.remote.syncNow();
    expect((client.row('items', toRemoteId('item_bad'))!.payload as { title: string }).title).toBe(
      'Doomed item, fixed',
    );
    expect(d.remote.currentStatus()).toBe('idle');
  });

  it('hands out copies from quarantinedEntries, never live state (slice 15, claim 5 residual)', async () => {
    const client = new FakeSupabaseClient();
    const d = await makeDevice(client, { retryMs: 60_000 });
    d.auth.setUser(USER_A);
    await d.remote.init();
    await d.remote.put('trips', makeTrip());
    await d.remote.put('days', makeDay());
    await d.remote.put('items', makeItem('item_bad', 'Doomed item'));
    client.failures.set(toRemoteId('item_bad'), {
      message: 'insert violates foreign key constraint',
      code: '23503',
    });
    await d.remote.syncNow();
    await d.remote.syncNow();
    await d.remote.syncNow();
    expect(d.remote.quarantinedOutboxCount()).toBe(1);

    const entries = d.remote.quarantinedEntries();
    expect(entries).toHaveLength(1);
    const originalReason = entries[0].reason;
    // Mutating the returned entry must not reach the store's state.
    entries[0].id = 'item_tampered';
    entries[0].reason = 'tampered';

    const again = d.remote.quarantinedEntries();
    expect(again[0]).not.toBe(entries[0]);
    expect(again[0].id).toBe('item_bad');
    expect(again[0].reason).toBe(originalReason);
    expect(d.remote.quarantinedOutboxCount()).toBe(1);
  });

  it('never quarantines on transient (network style) failures', async () => {
    const client = new FakeSupabaseClient();
    const d = await makeDevice(client);
    d.auth.setUser(USER_A);
    await d.remote.init();
    await d.remote.put('trips', makeTrip());
    await d.remote.put('items', makeItem('item_flaky', 'Flaky item'));
    client.failures.set(toRemoteId('item_flaky'), { message: 'fetch failed' });
    for (let i = 0; i < 4; i++) await d.remote.syncNow();
    expect(d.remote.quarantinedOutboxCount()).toBe(0);
    expect(d.remote.pendingOutboxCount()).toBe(1);
    client.failures.delete(toRemoteId('item_flaky'));
    await d.remote.syncNow();
    expect(client.row('items', toRemoteId('item_flaky'))).toBeDefined();
  });
});

// ---------------------------------------------------------------------

describe('finding 6: turning sync off stops the initialized engine in session', () => {
  it('makes no further network calls on any trigger after setEnabled(false)', async () => {
    const client = new FakeSupabaseClient();
    const local = new MemoryStore();
    await local.init();
    const auth = new FakeAuthService();
    const remote = new SupabaseStore({
      local,
      client: client as unknown as SupabaseClient,
      auth,
      persistence: new MemorySyncState(),
      debounceMs: 0,
      retryMs: 50,
    });
    const gate = new SyncGateStore(local, remote, auth);
    const controller = new AccountSyncController({ local, gate, remote, auth });
    await controller.init();
    auth.setUser(USER_A);
    await controller.setEnabled(true);
    await gate.put('trips', makeTrip());
    await remote.syncNow();
    expect(client.calls).toBeGreaterThan(0);

    // Queue a failing write so a retry timer is pending, then turn
    // sync off before it fires.
    client.failures.set(toRemoteId('item_1'), { message: 'fetch failed' });
    await gate.put('items', makeItem());
    await remote.syncNow();
    expect(remote.currentStatus()).toBe('error');

    await controller.setEnabled(false);
    const callsAfterOff = client.calls;

    // Every trigger the audit lists: a direct sync request, an auth
    // event, a debounced write through the (now local) gate, and the
    // pending retry timer's window passing.
    await remote.syncNow();
    auth.setUser(USER_A);
    await gate.put('days', makeDay());
    await tick(150);
    expect(client.calls).toBe(callsAfterOff);

    // Turning it back on resumes normal operation.
    await controller.setEnabled(true);
    client.failures.delete(toRemoteId('item_1'));
    await remote.syncNow();
    expect(client.row('items', toRemoteId('item_1'))).toBeDefined();
  });
});

describe('finding 1: account switching does not commingle sync state', () => {
  it('a second account neither inherits nor uploads the first account’s work', async () => {
    const client = new FakeSupabaseClient();
    const d = await makeDevice(client);
    d.auth.setUser(USER_A);
    await d.remote.init();
    // A's pending, never synced trip (tracked through the sync store).
    await d.remote.put('trips', makeTrip('trip_pending', 'A pending trip'));
    // A local only trip, written straight to the local engine, as the
    // gate does while the toggle is off: no meta, no outbox entry.
    await d.local.put('trips', makeTrip('trip_local', 'A local trip'));
    expect(client.rows('trips')).toEqual([]);

    // A signs out; B signs in on the same device and syncs.
    d.auth.setUser(null);
    await tick();
    d.auth.setUser(USER_B);
    await tick();
    await d.remote.syncNow();
    expect(client.rows('trips')).toEqual([]);
    expect(d.remote.pendingOutboxCount()).toBe(0);

    // B signs out; A returns. A's own work is adopted and pushed,
    // under A's id.
    d.auth.setUser(null);
    await tick();
    d.auth.setUser(USER_A);
    await tick();
    await d.remote.syncNow();
    const pending = client.row('trips', toRemoteId('trip_pending'));
    const localOnly = client.row('trips', toRemoteId('trip_local'));
    expect(pending).toBeDefined();
    expect(localOnly).toBeDefined();
    expect(pending!.updated_by).toBe(USER_A.id);
    expect(localOnly!.updated_by).toBe(USER_A.id);
  });
});

describe('finding 2: pull cursors are scoped per account', () => {
  it('a row written before another account’s cursor is not skipped after a switch', async () => {
    const client = new FakeSupabaseClient();
    // B's trip lands on the server first (earlier synced_at).
    const peerB = await makeDevice(client);
    peerB.auth.setUser(USER_B);
    await peerB.remote.init();
    await peerB.remote.put('trips', makeTrip('trip_b', 'B trip'));
    await peerB.remote.syncNow();
    // Then A's trip (later synced_at).
    const peerA = await makeDevice(client);
    peerA.auth.setUser(USER_A);
    await peerA.remote.init();
    await peerA.remote.put('trips', makeTrip('trip_a', 'A trip'));
    await peerA.remote.syncNow();

    // One device: A signs in and syncs. RLS returns only A's trip to
    // A, but its synced_at is later than B's row, so the shared
    // cursor ends past the B row. Then B signs in on the same device.
    const d = await makeDevice(client);
    d.auth.setUser(USER_A);
    client.visibleTrips = new Set([toRemoteId('trip_a')]);
    await d.remote.init();
    await d.remote.syncNow();
    expect(await d.local.get<Trip>('trips', 'trip_a')).not.toBeNull();
    expect(await d.local.get<Trip>('trips', 'trip_b')).toBeNull();
    d.auth.setUser(null);
    await tick();
    client.visibleTrips = new Set([toRemoteId('trip_a'), toRemoteId('trip_b')]);
    d.auth.setUser(USER_B);
    await tick();
    await d.remote.syncNow();
    // B's own partition starts from a fresh cursor: the B row written
    // before A's cursor position is delivered, not skipped forever.
    expect((await d.local.get<Trip>('trips', 'trip_b'))?.title).toBe('B trip');
  });
});

describe('findings 2 and 8: losing and regaining trip membership', () => {
  it('stops tracking a lost trip, never pushes its edits, and re reads it on regain', async () => {
    const client = new FakeSupabaseClient();
    const peer = await makeDevice(client);
    peer.auth.setUser(USER_B);
    await peer.remote.init();
    await peer.remote.put('trips', makeTrip('trip_x', 'Trip X'));
    await peer.remote.put('items', makeItem('item_x', 'X item', 'trip_x'));
    await peer.remote.put('trips', makeTrip('trip_y', 'Trip Y'));
    await peer.remote.put('items', makeItem('item_y', 'Y item', 'trip_y'));
    await peer.remote.syncNow();

    const d = await makeDevice(client);
    d.auth.setUser(USER_A);
    await d.remote.init();
    await d.remote.syncNow();
    expect(await d.local.get<Trip>('trips', 'trip_x')).not.toBeNull();
    expect(d.remote.lostMembershipTripIds()).toEqual([]);

    // Membership to X is revoked server side; meanwhile a peer edits
    // both trips' items (X first, then Y, so the shared collection
    // cursor ends past the X edit).
    client.visibleTrips = new Set([toRemoteId('trip_y')]);
    client.remoteEdit('items', toRemoteId('item_x'), {
      ...makeItem('item_x', 'X item, edited during the gap', 'trip_x'),
    });
    client.remoteEdit('items', toRemoteId('item_y'), {
      ...makeItem('item_y', 'Y item, edited meanwhile', 'trip_y'),
    });
    await d.remote.syncNow();
    expect((await d.local.get<Item>('items', 'item_y'))?.title).toBe(
      'Y item, edited meanwhile',
    );
    expect(d.remote.lostMembershipTripIds()).toEqual(['trip_x']);

    // An edit to the lost trip stays local: it is never pushed.
    await d.remote.put('items', makeItem('item_x', 'X item, edited while lost', 'trip_x'));
    await d.remote.syncNow();
    expect(
      (client.row('items', toRemoteId('item_x'))!.payload as { title: string }).title,
    ).toBe('X item, edited during the gap');

    // Membership is restored: the gap edit is delivered by a re read,
    // and the trip is tracked again.
    client.visibleTrips = new Set([toRemoteId('trip_x'), toRemoteId('trip_y')]);
    await d.remote.syncNow();
    expect(d.remote.lostMembershipTripIds()).toEqual([]);
    expect((await d.local.get<Item>('items', 'item_x'))?.title).toBe(
      'X item, edited during the gap',
    );
  });

  it('leaveTrip stops tracking the trip immediately', async () => {
    const client = new FakeSupabaseClient();
    const d = await makeDevice(client);
    d.auth.setUser(USER_A);
    await d.remote.init();
    await d.remote.put('trips', makeTrip());
    await d.remote.put('items', makeItem());
    await d.remote.syncNow();
    expect(d.remote.lostMembershipTripIds()).toEqual([]);

    // Queue an unsynced edit, then leave: the command succeeds (the
    // fake's rpc below), and the local lifecycle follows at once.
    await d.remote.put('items', makeItem('item_1', 'Alfama walk, unsynced edit'));
    expect(d.remote.pendingOutboxCount()).toBe(1);
    const left = await d.remote.leaveTrip('trip_abc');
    expect(left.tripId).toBe('trip_abc');
    expect(d.remote.lostMembershipTripIds()).toEqual(['trip_abc']);
    // The queued edit was dropped, not pushed.
    expect(d.remote.pendingOutboxCount()).toBe(0);

    await d.remote.put('items', makeItem('item_1', 'Alfama walk, after leaving'));
    await d.remote.syncNow();
    expect(
      (client.row('items', toRemoteId('item_1'))!.payload as { title: string }).title,
    ).toBe('Alfama walk');
  });
});

describe('finding 9: an exact timestamp tie compares payloads', () => {
  it('applies a peer payload that differs at the same stamp', async () => {
    const client = new FakeSupabaseClient();
    const peer = await makeDevice(client);
    peer.auth.setUser(USER_B);
    await peer.remote.init();
    await peer.remote.put('trips', makeTrip());
    await peer.remote.put('items', makeItem('item_1', 'Alfama walk'));
    await peer.remote.syncNow();
    const baseStamp = client.row('items', toRemoteId('item_1'))!.updated_at;

    const d = await makeDevice(client);
    d.auth.setUser(USER_A);
    await d.remote.init();
    await d.remote.syncNow();
    expect((await d.local.get<Item>('items', 'item_1'))?.title).toBe('Alfama walk');

    // A peer write at exactly the same stamp, with a payload that
    // wins the deterministic tiebreak, must not be read as an echo.
    client.seedRow('items', {
      id: toRemoteId('item_1'),
      trip_id: toRemoteId('trip_abc'),
      payload: { ...makeItem('item_1', 'Zephyr walk') },
      updated_at: baseStamp,
      updated_by: USER_B.id,
      deleted: false,
    });
    await d.remote.syncNow();
    expect((await d.local.get<Item>('items', 'item_1'))?.title).toBe('Zephyr walk');

    // And the mirror: a same stamp payload that loses the tiebreak
    // does not displace the local winner; the local winner is re
    // pushed so the server converges on it.
    client.seedRow('items', {
      id: toRemoteId('item_1'),
      trip_id: toRemoteId('trip_abc'),
      payload: { ...makeItem('item_1', 'Aardvark walk') },
      updated_at: baseStamp,
      updated_by: USER_B.id,
      deleted: false,
    });
    await d.remote.syncNow();
    await d.remote.syncNow();
    expect((await d.local.get<Item>('items', 'item_1'))?.title).toBe('Zephyr walk');
    expect(
      (client.row('items', toRemoteId('item_1'))!.payload as { title: string }).title,
    ).toBe('Zephyr walk');
  });
});

describe('finding 14: a sync run stays bound to the account that started it', () => {
  it('aborts when the account changes mid run', async () => {
    const client = new FakeSupabaseClient();
    // A long debounce keeps every run in this test explicitly driven.
    const d = await makeDevice(client, { debounceMs: 60_000 });
    d.auth.setUser(USER_A);
    await d.remote.init();
    await d.remote.put('trips', makeTrip());
    await d.remote.put('days', makeDay());
    await d.remote.put('items', makeItem());

    // The account switches while the first (trips) upsert is landing.
    client.onUpsertStart = (table) => {
      if (table === 'trips') d.auth.setUser(USER_B);
    };
    await d.remote.syncNow();
    await tick(20);
    // The trips write that was already in flight landed, but the run
    // did not continue into days and items under the new session.
    expect(client.row('trips', toRemoteId('trip_abc'))).toBeDefined();
    expect(client.row('days', toRemoteId('day_1'))).toBeUndefined();
    expect(client.row('items', toRemoteId('item_1'))).toBeUndefined();
  });
});

describe('finding 10: a stale tombstone is rechecked before it is pushed', () => {
  it('a newer peer edit that lands after the batch preflight retires the delete', async () => {
    const client = new FakeSupabaseClient();
    const peer = await makeDevice(client);
    peer.auth.setUser(USER_B);
    await peer.remote.init();
    await peer.remote.put('trips', makeTrip());
    await peer.remote.put('items', makeItem('item_1', 'Alfama walk'));
    await peer.remote.syncNow();

    const d = await makeDevice(client);
    d.auth.setUser(USER_A);
    await d.remote.init();
    await d.remote.syncNow();
    await d.remote.remove('items', 'item_1');

    // After this device's batch preflight snapshot is taken (the
    // first items select), a peer edit lands with a newer stamp.
    let itemsSelects = 0;
    client.onSelect = (table) => {
      if (table !== 'items') return;
      itemsSelects++;
      if (itemsSelects === 1) {
        client.remoteEdit('items', toRemoteId('item_1'), {
          ...makeItem('item_1', 'Alfama walk, saved by a peer'),
        });
      }
    };
    await d.remote.syncNow();
    const row = client.row('items', toRemoteId('item_1'));
    expect(row!.deleted).toBe(false);
    expect((row!.payload as { title: string }).title).toBe('Alfama walk, saved by a peer');
    // And the peer's version is what this device converges on.
    expect((await d.local.get<Item>('items', 'item_1'))?.title).toBe(
      'Alfama walk, saved by a peer',
    );
  });
});

describe('finding 11: adopted snapshots do not overwrite newer server work', () => {
  it('the server version wins over an adopted local snapshot; unseen records still upload', async () => {
    const client = new FakeSupabaseClient();
    // A peer already has this trip and item on the server.
    const peer = await makeDevice(client);
    peer.auth.setUser(USER_B);
    await peer.remote.init();
    await peer.remote.put('trips', makeTrip('trip_abc', 'Server title'));
    await peer.remote.put('items', makeItem('item_1', 'Server item'));
    await peer.remote.syncNow();

    // This device holds an older local snapshot of the same records,
    // created before any sign in, plus one record the server has
    // never seen.
    const local = new MemoryStore();
    await local.init();
    await local.put('trips', makeTrip('trip_abc', 'Stale local title'));
    await local.put('items', makeItem('item_1', 'Stale local item'));
    await local.put('trips', makeTrip('trip_new', 'Brand new trip'));

    const d = await makeDevice(client, { local });
    d.auth.setUser(USER_A);
    await d.remote.init();
    await d.remote.syncNow();

    expect(
      (client.row('trips', toRemoteId('trip_abc'))!.payload as { title: string }).title,
    ).toBe('Server title');
    expect((await d.local.get<Trip>('trips', 'trip_abc'))?.title).toBe('Server title');
    expect((await d.local.get<Item>('items', 'item_1'))?.title).toBe('Server item');
    expect(client.row('trips', toRemoteId('trip_new'))).toBeDefined();
  });
});

describe('finding 18: pull failures are isolated per row and per collection', () => {
  class FlakyStore implements Store {
    failPutIds = new Set<string>();
    constructor(private readonly inner: MemoryStore) {}
    async init(): Promise<void> {
      return this.inner.init();
    }
    async put<T extends { id: string }>(collection: CollectionName, record: T): Promise<void> {
      if (this.failPutIds.has(record.id)) throw new Error('local write failed');
      return this.inner.put(collection, record);
    }
    async get<T extends { id: string }>(collection: CollectionName, id: string): Promise<T | null> {
      return this.inner.get(collection, id);
    }
    async all<T extends { id: string }>(collection: CollectionName): Promise<T[]> {
      return this.inner.all(collection);
    }
    async allByTrip<T extends { id: string }>(collection: CollectionName, tripId: string): Promise<T[]> {
      return this.inner.allByTrip(collection, tripId);
    }
    async remove(collection: CollectionName, id: string): Promise<void> {
      return this.inner.remove(collection, id);
    }
  }

  it('one failing row blocks only its collection, and is retried next run', async () => {
    const client = new FakeSupabaseClient();
    const peer = await makeDevice(client);
    peer.auth.setUser(USER_B);
    await peer.remote.init();
    await peer.remote.put('trips', makeTrip());
    await peer.remote.put('items', makeItem('item_bad', 'Bad row'));
    await peer.remote.put('items', makeItem('item_good', 'Good row'));
    await peer.remote.put('checks', makeCheck());
    await peer.remote.syncNow();

    const inner = new MemoryStore();
    await inner.init();
    const flaky = new FlakyStore(inner);
    flaky.failPutIds.add('item_bad');
    const auth = new FakeAuthService();
    const remote = new SupabaseStore({
      local: flaky,
      client: client as unknown as SupabaseClient,
      auth,
      persistence: new MemorySyncState(),
      debounceMs: 0,
      retryMs: 60_000,
    });
    auth.setUser(USER_A);
    await remote.init();
    await remote.syncNow();

    // The failing items row did not stop the checks collection.
    expect(await inner.get<Check>('checks', 'check_1')).not.toBeNull();
    expect(remote.currentStatus()).toBe('error');
    // The cursor stayed behind the bad row: the good row behind it
    // in the same collection has not been applied yet.
    expect(await inner.get<Item>('items', 'item_good')).toBeNull();

    flaky.failPutIds.clear();
    await remote.syncNow();
    expect((await inner.get<Item>('items', 'item_bad'))?.title).toBe('Bad row');
    expect((await inner.get<Item>('items', 'item_good'))?.title).toBe('Good row');
  });

  it('an unresolvable tombstone is deferred, then applied once the id is known', async () => {
    const client = new FakeSupabaseClient();
    // A legacy style tombstone: payload carries nothing, so the
    // local id can only come from the reverse id map.
    client.seedRow('items', {
      id: toRemoteId('item_ghost'),
      trip_id: toRemoteId('trip_abc'),
      payload: null,
      updated_at: new Date(Date.now() + 7200_000).toISOString(),
      updated_by: USER_B.id,
      deleted: true,
    });

    // This device holds the record with sync meta from before the id
    // seam (meta exists, the reverse map does not).
    const local = new MemoryStore();
    await local.init();
    await local.put('items', makeItem('item_ghost', 'Ghost item'));
    const persistence = new MemorySyncState();
    const legacy = {
      meta: {
        'items:item_ghost': {
          updatedAt: '2026-01-01T00:00:00.000Z',
          deleted: false,
          tripId: 'trip_abc',
        },
      },
      outbox: {},
      cursors: {
        trips: { syncedAt: null, id: null },
        days: { syncedAt: null, id: null },
        branches: { syncedAt: null, id: null },
        items: { syncedAt: null, id: null },
        checks: { syncedAt: null, id: null },
        events: { syncedAt: null, id: null },
      },
      lastPulledAt: {},
      idMap: {},
    } as unknown as SyncState;
    await persistence.save(legacy);

    const d = await makeDevice(client, { local, persistence });
    d.auth.setUser(USER_A);
    await d.remote.init();
    await d.remote.syncNow();
    // Unresolvable for now: the record survives, the row is deferred
    // instead of being skipped past the cursor and forgotten.
    expect(await d.local.get<Item>('items', 'item_ghost')).not.toBeNull();

    // The device edits the record locally, which is what teaches it
    // the id mapping (track records the reverse map). The edit's own
    // push is retired by the newer tombstone, and the deferred
    // tombstone, retried on the pull, then applies: the delete was
    // always the newest write.
    await d.remote.put('items', makeItem('item_ghost', 'Ghost item, edited locally'));
    await d.remote.syncNow();
    expect(await d.local.get<Item>('items', 'item_ghost')).toBeNull();
  });
});

// ---------------------------------------------------------------------
// Code review pass 3, slice 18 (services: sync and store). Three
// verified major findings, one test each:
//   finding 13: a record deleted while its trip's membership was
//     lost resurrected on regain, because the delete was never
//     tracked and the re read delivered the server's copy.
//   finding 5: a far future stamp from a glitched peer ratcheted
//     the store's hybrid clock, so every stamp the device issued
//     afterwards sat in the future and won last write wins against
//     every other device until real time caught up.
//   finding 14: two unparseable stamps compared equal (both mapped
//     to epoch 0), so an undatable server tombstone could displace
//     a local record through the equal stamp tiebreak.
// ---------------------------------------------------------------------

describe('pass 3 slice 18, finding 13: a deletion made while lost is replayed on regain', () => {
  it('tombstones the record on regain instead of resurrecting it', async () => {
    const client = new FakeSupabaseClient();
    const peer = await makeDevice(client);
    peer.auth.setUser(USER_B);
    await peer.remote.init();
    await peer.remote.put('trips', makeTrip('trip_x', 'Trip X'));
    await peer.remote.put('items', makeItem('item_x', 'X item', 'trip_x'));
    await peer.remote.put('trips', makeTrip('trip_y', 'Trip Y'));
    await peer.remote.put('items', makeItem('item_y', 'Y item', 'trip_y'));
    await peer.remote.syncNow();

    const d = await makeDevice(client);
    d.auth.setUser(USER_A);
    await d.remote.init();
    await d.remote.syncNow();
    expect(await d.local.get<Item>('items', 'item_x')).not.toBeNull();

    // Membership to X is revoked server side.
    client.visibleTrips = new Set([toRemoteId('trip_y')]);
    await d.remote.syncNow();
    expect(d.remote.lostMembershipTripIds()).toEqual(['trip_x']);

    // The traveler deletes the item while the trip is lost. The
    // delete is local only, and the server row stays live.
    await d.remote.remove('items', 'item_x');
    expect(await d.local.get<Item>('items', 'item_x')).toBeNull();
    await d.remote.syncNow();
    expect(client.row('items', toRemoteId('item_x'))!.deleted).toBe(false);

    // Membership is restored: the journaled deletion replays as a
    // tombstone instead of the re read resurrecting the record.
    client.visibleTrips = new Set([toRemoteId('trip_x'), toRemoteId('trip_y')]);
    await d.remote.syncNow();
    expect(d.remote.lostMembershipTripIds()).toEqual([]);
    expect(await d.local.get<Item>('items', 'item_x')).toBeNull();
    // The tombstone was queued during the regain run's pull, after
    // its push phase; the follow up run the replay schedules (the
    // test debounce is 0) flushes it.
    await tick(30);
    expect(client.row('items', toRemoteId('item_x'))!.deleted).toBe(true);
  });

  it('a record written again during the loss cancels its journaled deletion', async () => {
    const client = new FakeSupabaseClient();
    const peer = await makeDevice(client);
    peer.auth.setUser(USER_B);
    await peer.remote.init();
    await peer.remote.put('trips', makeTrip('trip_x', 'Trip X'));
    await peer.remote.put('items', makeItem('item_x', 'X item', 'trip_x'));
    await peer.remote.put('trips', makeTrip('trip_y', 'Trip Y'));
    await peer.remote.put('items', makeItem('item_y', 'Y item', 'trip_y'));
    await peer.remote.syncNow();

    const d = await makeDevice(client);
    d.auth.setUser(USER_A);
    await d.remote.init();
    await d.remote.syncNow();

    client.visibleTrips = new Set([toRemoteId('trip_y')]);
    await d.remote.syncNow();
    expect(d.remote.lostMembershipTripIds()).toEqual(['trip_x']);

    await d.remote.remove('items', 'item_x');
    await d.remote.put('items', makeItem('item_x', 'X item, restored while lost', 'trip_x'));

    client.visibleTrips = new Set([toRemoteId('trip_x'), toRemoteId('trip_y')]);
    await d.remote.syncNow();
    // No tombstone was replayed for the restored record: the server
    // row is still live.
    expect(client.row('items', toRemoteId('item_x'))!.deleted).toBe(false);
    expect(await d.local.get<Item>('items', 'item_x')).not.toBeNull();
  });
});

describe('pass 3 slice 18, finding 5: a far future stamp does not poison the clock', () => {
  it('keeps issuing near now stamps after pulling a glitched peer row', async () => {
    const client = new FakeSupabaseClient();
    client.seedRow('trips', {
      id: toRemoteId('trip_glitch'),
      trip_id: toRemoteId('trip_glitch'),
      payload: { ...makeTrip('trip_glitch', 'Glitch trip') },
      updated_at: '2100-01-01T00:00:00.000Z',
      updated_by: USER_B.id,
      deleted: false,
    });
    const d = await makeDevice(client);
    d.auth.setUser(USER_A);
    await d.remote.init();
    await d.remote.syncNow();
    expect(await d.local.get<Trip>('trips', 'trip_glitch')).not.toBeNull();

    await d.remote.put('trips', makeTrip('trip_mine', 'My trip'));
    await d.remote.syncNow();
    const row = client.row('trips', toRemoteId('trip_mine'));
    expect(row).toBeDefined();
    expect(Date.parse(row!.updated_at)).toBeLessThan(Date.now() + 2 * 3600_000);
  });
});

describe('pass 3 slice 18, finding 14: unparseable stamps order against nothing', () => {
  it('an undatable server tombstone does not displace a local record', async () => {
    const client = new FakeSupabaseClient();
    const d = await makeDevice(client);
    d.auth.setUser(USER_A);
    await d.remote.init();
    await d.remote.put('trips', makeTrip());
    await d.remote.put('items', makeItem());
    await d.remote.syncNow();
    expect(await d.local.get<Item>('items', 'item_1')).not.toBeNull();

    // Corrupt the local meta stamp (a damaged persisted state), and
    // replace the server row with a tombstone whose stamp is just
    // as undatable. Neither side can be ordered, so the local
    // record must stand.
    const state = await d.persistence.load();
    state!.meta['items:item_1'].updatedAt = 'not-a-date';
    client.seedRow('items', {
      id: toRemoteId('item_1'),
      trip_id: toRemoteId('trip_abc'),
      payload: null,
      updated_at: 'also-not-a-date',
      updated_by: USER_B.id,
      deleted: true,
    });
    await d.remote.syncNow();
    expect(await d.local.get<Item>('items', 'item_1')).not.toBeNull();
  });
});

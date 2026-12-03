import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import {
  MemorySyncState,
  SYNC_JOURNAL_PREFIX,
  SupabaseStore,
} from '../src/services/supabase-store';
import type { SyncJournalEntry } from '../src/services/supabase-store';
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
import type { Day, Item, Trip } from '../src/core/types';

// ---------------------------------------------------------------------
// Regression tests for the slice 15 completion fixes (Dec 1, 2026):
// G2 (the dirty adoption hole: writes routed to the local store while
// sync is off or signed out never uploaded, deletions included, and
// toggling sync back on ran no adoption at all), G10 (remove()
// discarded the trip id it computed), G20 (pausing did not stop an
// in flight run), and G24 (any coded push failure counted toward
// quarantine, including the envelope guard's retryable stale write
// rejection). The fake transport is the sync-lifecycle-fixes fake:
// an envelope identity guard, per row upsert failures, and an upsert
// gate for in flight races.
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
  calls = 0;
  /** Remote ids whose upserts fail with the given error. */
  failures = new Map<string, FakeError>();

  private tables = new Map<string, Map<string, FakeRow>>();
  private clock = 0;
  private gateFor: string | null = null;
  private gatePromise: Promise<void> | null = null;
  private gateRelease: (() => void) | null = null;
  private gateWaiters: Array<() => void> = [];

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

  /** Simulate a delete from another device: tombstone, newer stamp. */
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

interface Device {
  local: MemoryStore;
  auth: FakeAuthService;
  remote: SupabaseStore;
}

async function makeDevice(
  client: FakeSupabaseClient,
  options: { retryMs?: number; debounceMs?: number } = {},
): Promise<Device> {
  const local = new MemoryStore();
  await local.init();
  const auth = new FakeAuthService();
  const remote = new SupabaseStore({
    local,
    client: client as unknown as SupabaseClient,
    auth,
    persistence: new MemorySyncState(),
    debounceMs: options.debounceMs ?? 0,
    retryMs: options.retryMs ?? 5,
  });
  return { local, auth, remote };
}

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

/** Sign in, turn sync on, and land one trip with two items on the
 *  server, the state every G2 scenario starts from. */
async function syncedHarness(): Promise<Harness> {
  const h = await setup();
  h.auth.setUser(USER);
  await h.controller.setEnabled(true);
  await h.repo.saveTrip(makeTrip());
  await h.repo.saveDay(makeDay());
  await h.repo.saveItem(makeItem());
  await h.repo.saveItem(makeItem('item_2', 'Fado night'));
  await h.remote.syncNow();
  expect(h.client.row('items', toRemoteId('item_1'))?.payload?.title).toBe('Alfama walk');
  expect(h.client.row('items', toRemoteId('item_2'))?.payload?.title).toBe('Fado night');
  return h;
}

async function journalEntries(local: MemoryStore): Promise<SyncJournalEntry[]> {
  const settings = await local.all<SyncJournalEntry>('settings');
  return settings.filter((r) => r.id.startsWith(SYNC_JOURNAL_PREFIX));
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

const tick = (ms = 10) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------------------------------------------------------------------

describe('G2: changes made while the gate routes to local are adopted', () => {
  it('uploads an edit made while the toggle was off when the toggle returns', async () => {
    const h = await syncedHarness();
    await h.controller.setEnabled(false);

    await h.repo.saveItem({ ...makeItem(), title: 'Alfama walk, revised' });
    // The edit is local only so far, and the journal holds it.
    expect(h.client.row('items', toRemoteId('item_1'))?.payload?.title).toBe('Alfama walk');
    expect(await journalEntries(h.local)).toHaveLength(1);

    await h.controller.setEnabled(true);
    expect(h.client.row('items', toRemoteId('item_1'))?.payload?.title).toBe(
      'Alfama walk, revised',
    );
    expect(await journalEntries(h.local)).toHaveLength(0);
    expect(h.remote.pendingOutboxCount()).toBe(0);
  });

  it('uploads a deletion made while the toggle was off as a tombstone', async () => {
    const h = await syncedHarness();
    await h.controller.setEnabled(false);

    await h.gate.remove('items', 'item_1');
    expect(await h.local.get('items', 'item_1')).toBeNull();
    expect(h.client.row('items', toRemoteId('item_1'))?.deleted).toBe(false);

    await h.controller.setEnabled(true);
    const row = h.client.row('items', toRemoteId('item_1'));
    expect(row?.deleted).toBe(true);
    expect(row?.trip_id).toBe(toRemoteId('trip_abc'));
    expect(row?.payload).toEqual({ id: 'item_1' });
    expect(await journalEntries(h.local)).toHaveLength(0);
  });

  it('adopts edits and deletions made while signed out on the next sign in', async () => {
    const h = await syncedHarness();
    await h.auth.signOut();
    await tick();

    await h.repo.saveItem({ ...makeItem(), title: 'Edited while signed out' });
    await h.gate.remove('items', 'item_2');
    expect(h.client.row('items', toRemoteId('item_1'))?.payload?.title).toBe('Alfama walk');
    expect(h.client.row('items', toRemoteId('item_2'))?.deleted).toBe(false);
    expect(await journalEntries(h.local)).toHaveLength(2);

    h.auth.setUser(USER);
    await tick();
    await h.remote.syncNow();
    expect(h.client.row('items', toRemoteId('item_1'))?.payload?.title).toBe(
      'Edited while signed out',
    );
    expect(h.client.row('items', toRemoteId('item_2'))?.deleted).toBe(true);
    expect(await journalEntries(h.local)).toHaveLength(0);
  });

  it('never resurrects a record the server later deletes', async () => {
    const h = await syncedHarness();
    await h.controller.setEnabled(false);
    await h.repo.saveItem({ ...makeItem(), title: 'Alfama walk, revised' });
    await h.controller.setEnabled(true);
    expect(await journalEntries(h.local)).toHaveLength(0);

    // Another device deletes the item; the delete lands locally.
    h.client.remoteDelete('items', toRemoteId('item_1'));
    await h.remote.syncNow();
    expect(await h.local.get('items', 'item_1')).toBeNull();

    // A later toggle cycle must not bring it back: the journal entry
    // was consumed by the first adoption, so nothing re tracks it.
    await h.controller.setEnabled(false);
    await h.controller.setEnabled(true);
    await h.remote.syncNow();
    expect(await h.local.get('items', 'item_1')).toBeNull();
    expect(h.client.row('items', toRemoteId('item_1'))?.deleted).toBe(true);
    expect(h.remote.pendingOutboxCount()).toBe(0);
  });

  it('still adopts records created while the toggle was off', async () => {
    const h = await setup();
    h.auth.setUser(USER);
    await h.repo.saveTrip(makeTrip());
    await h.repo.saveDay(makeDay());
    await h.repo.saveItem(makeItem());
    expect(h.client.calls).toBe(0);

    await h.controller.setEnabled(true);
    expect(h.client.row('trips', toRemoteId('trip_abc'))?.payload?.title).toBe(
      'Lisbon long weekend',
    );
    expect(h.client.row('items', toRemoteId('item_1'))?.payload?.title).toBe('Alfama walk');
    expect(await journalEntries(h.local)).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------

describe('G10: a tombstone carries the trip id remove() computed', () => {
  it('files a meta-less local record under its trip, not under itself', async () => {
    const client = new FakeSupabaseClient();
    const d = await makeDevice(client);
    d.auth.setUser(USER);
    await d.remote.init();
    await d.remote.put('trips', makeTrip());
    await d.remote.syncNow();

    // A record that exists only locally (written before sync, or by
    // a legacy path): no meta, so the old code tracked its tombstone
    // with no trip id and the envelope fell back to the record's own
    // id as trip_id.
    await d.local.put('items', makeItem());
    await d.remote.remove('items', 'item_1');
    await d.remote.syncNow();

    const row = client.row('items', toRemoteId('item_1'));
    expect(row?.deleted).toBe(true);
    expect(row?.trip_id).toBe(toRemoteId('trip_abc'));
    expect(await d.local.get('items', 'item_1')).toBeNull();
  });
});

// ---------------------------------------------------------------------

describe('G20: pausing stops an in flight run', () => {
  it('aborts at the next checkpoint and flushes the rest on unpause', async () => {
    const client = new FakeSupabaseClient();
    const d = await makeDevice(client, { debounceMs: 60_000, retryMs: 60_000 });
    d.auth.setUser(USER);
    await d.remote.init();
    await d.remote.put('trips', makeTrip());
    await d.remote.put('days', makeDay());
    await d.remote.put('items', makeItem());
    await d.remote.syncNow();
    expect(client.row('items', toRemoteId('item_1'))?.payload?.title).toBe('Alfama walk');

    // Queue a day edit and an item edit. Days sync before items, so
    // gating the day upsert holds the run with the item still queued
    // behind the next currency checkpoint.
    await d.remote.put('days', { ...makeDay(), title: 'Day, revised' });
    await d.remote.put('items', { ...makeItem(), title: 'Item, revised' });
    client.armGate(toRemoteId('day_1'));
    const run = d.remote.syncNow();
    await client.whenGateEntered();
    d.remote.setSyncPaused(true);
    client.releaseGate();
    await run;

    // The day push, already past its checkpoint, landed. The item
    // push never started: the run aborted, quietly, still queued.
    expect(client.row('days', toRemoteId('day_1'))?.payload?.title).toBe('Day, revised');
    expect(client.row('items', toRemoteId('item_1'))?.payload?.title).toBe('Alfama walk');
    expect(d.remote.pendingOutboxCount()).toBe(1);
    expect(d.remote.currentStatus()).toBe('idle');

    d.remote.setSyncPaused(false);
    await d.remote.syncNow();
    expect(client.row('items', toRemoteId('item_1'))?.payload?.title).toBe('Item, revised');
    expect(d.remote.pendingOutboxCount()).toBe(0);
  });
});

// ---------------------------------------------------------------------

describe('G24: retryable coded failures never count toward quarantine', () => {
  async function failingItem(client: FakeSupabaseClient, failure: FakeError) {
    const d = await makeDevice(client, { retryMs: 60_000 });
    d.auth.setUser(USER);
    await d.remote.init();
    await d.remote.put('trips', makeTrip());
    await d.remote.put('items', makeItem());
    await d.remote.syncNow();
    await d.remote.put('items', { ...makeItem(), title: 'Item, revised' });
    client.failures.set(toRemoteId('item_1'), failure);
    return d;
  }

  it('never quarantines on the envelope guard stale write rejection (40001)', async () => {
    const client = new FakeSupabaseClient();
    const d = await failingItem(client, {
      message: 'stale write: a newer version of this record already exists',
      code: '40001',
    });
    for (let i = 0; i < 4; i++) await d.remote.syncNow();
    expect(d.remote.quarantinedEntries()).toHaveLength(0);
    expect(d.remote.pendingOutboxCount()).toBe(1);

    client.failures.delete(toRemoteId('item_1'));
    await d.remote.syncNow();
    expect(client.row('items', toRemoteId('item_1'))?.payload?.title).toBe('Item, revised');
    expect(d.remote.pendingOutboxCount()).toBe(0);
  });

  it('never quarantines on a deadlock (40P01)', async () => {
    const client = new FakeSupabaseClient();
    const d = await failingItem(client, { message: 'deadlock detected', code: '40P01' });
    for (let i = 0; i < 4; i++) await d.remote.syncNow();
    expect(d.remote.quarantinedEntries()).toHaveLength(0);
    expect(d.remote.pendingOutboxCount()).toBe(1);

    client.failures.delete(toRemoteId('item_1'));
    await d.remote.syncNow();
    expect(client.row('items', toRemoteId('item_1'))?.payload?.title).toBe('Item, revised');
  });

  it('still quarantines on a permanent constraint violation (23503)', async () => {
    const client = new FakeSupabaseClient();
    const d = await failingItem(client, {
      message: 'insert or update on table "items" violates foreign key constraint',
      code: '23503',
    });
    for (let i = 0; i < 3; i++) await d.remote.syncNow();
    expect(d.remote.quarantinedEntries()).toHaveLength(1);
    expect(d.remote.pendingOutboxCount()).toBe(0);
  });
});

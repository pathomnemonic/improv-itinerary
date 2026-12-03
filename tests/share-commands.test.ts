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
import { toRemoteId } from '../src/services/id-map';
import type { ShareLink, Trip } from '../src/core/types';

// ---------------------------------------------------------------------
// Fake transport: an in memory stand in for the Supabase client. The
// from() side mirrors tests/account-sync.test.ts. The rpc() side plays
// the server commands from supabase/schema.sql: create_share_link
// checks nothing here beyond id reuse (membership lives in the SQL,
// verified against the live project), writes the row server side with
// updated_by stamped from the caller, and returns it; revoke_share_
// link tombstones the row (deleted = true) and marks the payload
// revoked, like jsonb_set does. Direct table writes to share_links
// are recorded so tests can prove the envelope path never attempts
// one (the live project no longer grants clients that privilege).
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
  rpcCalls = 0;
  upsertedTables: string[] = [];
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
    this.upsertedTables.push(table);
    let t = this.tables.get(table);
    if (!t) {
      t = new Map();
      this.tables.set(table, t);
    }
    if (ignoreDuplicates && t.has(body.id)) return;
    t.set(body.id, { ...body, synced_at: this.nextSyncedAt() });
  }

  async rpc(
    fn: string,
    args: Record<string, unknown>,
  ): Promise<{ data: FakeRow | null; error: { message: string } | null }> {
    this.calls++;
    this.rpcCalls++;
    let t = this.tables.get('share_links');
    if (!t) {
      t = new Map();
      this.tables.set('share_links', t);
    }
    if (fn === 'create_share_link') {
      const id = args.p_id as string;
      const existing = t.get(id);
      if (existing) {
        if (existing.deleted) {
          return { data: null, error: { message: 'this share link was revoked' } };
        }
        return { data: existing, error: null };
      }
      const row: FakeRow = {
        id,
        trip_id: args.p_trip_id as string,
        payload: args.p_payload as Record<string, unknown>,
        updated_at: this.nextSyncedAt(),
        updated_by: USER.id,
        deleted: false,
        synced_at: this.nextSyncedAt(),
      };
      t.set(id, row);
      return { data: row, error: null };
    }
    if (fn === 'revoke_share_link') {
      const row = t.get(args.p_id as string);
      if (!row) return { data: null, error: { message: 'share link not found' } };
      row.deleted = true;
      row.payload = { ...(row.payload ?? {}), revoked: true };
      row.updated_at = this.nextSyncedAt();
      row.synced_at = this.nextSyncedAt();
      return { data: row, error: null };
    }
    return { data: null, error: { message: 'unknown function ' + fn } };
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

function makeLink(): ShareLink {
  return {
    id: 'link_1',
    tripId: 'trip_abc',
    token: 'a1b2c3d4'.repeat(8),
    createdAtISO: '2026-11-28T00:00:00Z',
    revoked: false,
    createdBy: 'maya',
  };
}

describe('share commands while syncing', () => {
  it('creates through the rpc, stores the returned record, and never touches the envelope path', async () => {
    const h = await setup();
    h.auth.setUser(USER);
    await h.controller.setEnabled(true);
    await h.repo.saveTrip(makeTrip());
    await h.remote.syncNow();
    expect(h.remote.pendingOutboxCount()).toBe(0);

    const link = makeLink();
    const stored = await h.controller.createShareLink(link);
    expect(h.client.rpcCalls).toBe(1);
    expect(stored).toEqual(link);

    // The server row is the envelope form of the returned record.
    const row = h.client.row('share_links', toRemoteId('link_1'));
    expect(row).toBeDefined();
    expect(row!.trip_id).toBe(toRemoteId('trip_abc'));
    expect(row!.updated_by).toBe(USER.id);
    expect(row!.deleted).toBe(false);
    expect((row!.payload as { token: string }).token).toBe(link.token);

    // Stored locally, readable through the repo, and nothing about it
    // ever entered the outbox or a table upsert.
    expect(await h.repo.listShareLinks('trip_abc')).toEqual([link]);
    expect(await h.repo.findShareLink(link.token)).toEqual(link);
    expect(h.remote.pendingOutboxCount()).toBe(0);
    expect(h.client.upsertedTables).not.toContain('share_links');
  });

  it('revokes through the rpc as a server tombstone, and a later sync does not resurrect the link', async () => {
    const h = await setup();
    h.auth.setUser(USER);
    await h.controller.setEnabled(true);
    await h.repo.saveTrip(makeTrip());
    const link = makeLink();
    await h.controller.createShareLink(link);

    const revoked = await h.controller.revokeShareLink(link);
    expect(h.client.rpcCalls).toBe(2);
    expect(revoked).toEqual({ ...link, revoked: true });

    const row = h.client.row('share_links', toRemoteId('link_1'));
    expect(row!.deleted).toBe(true);
    expect((row!.payload as { revoked: boolean }).revoked).toBe(true);

    expect(await h.repo.findShareLink(link.token)).toBeNull();
    expect(await h.repo.listShareLinks('trip_abc')).toEqual([{ ...link, revoked: true }]);

    // A full push and pull afterwards changes nothing about the link:
    // shareLinks is not a synced collection anymore, so no pull can
    // overwrite the revoked record and no push can re-send it.
    await h.remote.syncNow();
    expect(await h.repo.listShareLinks('trip_abc')).toEqual([{ ...link, revoked: true }]);
    expect(h.client.row('share_links', toRemoteId('link_1'))!.deleted).toBe(true);
    expect(h.client.upsertedTables).not.toContain('share_links');
  });

  it('a stale local save of an unrevoked copy cannot resurrect a revoked link', async () => {
    const h = await setup();
    h.auth.setUser(USER);
    await h.controller.setEnabled(true);
    await h.repo.saveTrip(makeTrip());
    await h.remote.syncNow();
    expect(h.remote.pendingOutboxCount()).toBe(0);
    const link = makeLink();
    await h.controller.createShareLink(link);
    await h.controller.revokeShareLink(link);

    // Something on this device writes the pre revocation copy back
    // through the ordinary store path (an old screen, a retry). It is
    // kept local only: no outbox entry, and sync never pushes it, so
    // the server tombstone stands.
    await h.repo.saveShareLink(link);
    expect(h.remote.pendingOutboxCount()).toBe(0);
    await h.remote.syncNow();
    const row = h.client.row('share_links', toRemoteId('link_1'));
    expect(row!.deleted).toBe(true);
    expect((row!.payload as { revoked: boolean }).revoked).toBe(true);
    expect(h.client.upsertedTables).not.toContain('share_links');
  });
});

describe('share commands while not syncing', () => {
  it('sync off: the controller declines and the local behaviour is exactly as before, with zero network calls', async () => {
    const h = await setup();
    h.auth.setUser(USER);
    expect(h.controller.isEnabled()).toBe(false);

    const link = makeLink();
    expect(await h.controller.createShareLink(link)).toBeNull();
    expect(await h.controller.revokeShareLink(link)).toBeNull();
    expect(h.client.calls).toBe(0);
    expect(h.client.rpcCalls).toBe(0);

    // The off path the UI falls back to: plain local records.
    await h.repo.saveShareLink(link);
    expect(await h.repo.findShareLink(link.token)).toEqual(link);
    await h.repo.saveShareLink({ ...link, revoked: true });
    expect(await h.repo.findShareLink(link.token)).toBeNull();
    expect(h.client.calls).toBe(0);
  });

  it('sync on but signed out: the controller declines and makes no rpc calls', async () => {
    const h = await setup();
    await h.controller.setEnabled(true);
    expect(h.controller.isSyncing()).toBe(false);

    const link = makeLink();
    expect(await h.controller.createShareLink(link)).toBeNull();
    expect(await h.controller.revokeShareLink(link)).toBeNull();
    expect(h.client.rpcCalls).toBe(0);
  });
});

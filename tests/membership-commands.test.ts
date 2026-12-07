import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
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
import type { Trip } from '../src/core/types';

// ---------------------------------------------------------------------
// Fake transport: an in memory stand in for the Supabase client. The
// from() side mirrors tests/share-commands.test.ts. The rpc() side
// plays the membership commands from supabase/schema.sql with the
// same checks the SQL carries (owner to add or remove others, own
// membership to leave, the owner can neither be removed nor leave
// nor be added as a target, the target account must exist, and
// email resolves only an existing account), over a trip_members map.
// The SQL text itself is asserted separately below; this fake only
// needs to behave like the commands' contract. Direct table writes
// are recorded so tests can prove the client never attempts one on
// trip_members (the membership migration closes that privilege).
// All users and addresses are fictional.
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

interface FakeMemberRow {
  trip_id: string;
  user_id: string;
  role: string;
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

const ACCOUNTS_BY_EMAIL = new Map<string, string>([
  ['companion@example.com', '22222222-2222-4222-8222-222222222222'],
  ['editor@example.com', '33333333-3333-4333-8333-333333333333'],
]);

// Every account the fake auth.users holds: the caller plus the two
// resolvable by email above. add_trip_member checks membership in
// this set exactly as the SQL checks auth.users.
const ACCOUNT_IDS = new Set<string>([
  '11111111-1111-4111-8111-111111111111',
  ...ACCOUNTS_BY_EMAIL.values(),
]);

class FakeSupabaseClient {
  calls = 0;
  rpcCalls = 0;
  rpcLog: Array<{ fn: string; args: Record<string, unknown> }> = [];
  upsertedTables: string[] = [];
  fromTables: string[] = [];
  members = new Map<string, FakeMemberRow>();
  owners = new Map<string, string>();
  private tables = new Map<string, Map<string, FakeRow>>();
  private clock = 0;

  from(table: string): FakeQuery {
    this.calls++;
    this.fromTables.push(table);
    return new FakeQuery(this, table);
  }

  rows(table: string): FakeRow[] {
    return [...(this.tables.get(table)?.values() ?? [])];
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

  seedMember(tripId: string, userId: string, role: string): void {
    this.members.set(`${tripId}:${userId}`, { trip_id: tripId, user_id: userId, role });
    if (role === 'owner') this.owners.set(tripId, userId);
  }

  member(tripId: string, userId: string): FakeMemberRow | undefined {
    return this.members.get(`${tripId}:${userId}`);
  }

  private callerRole(tripId: string): string | undefined {
    return this.members.get(`${tripId}:${USER.id}`)?.role;
  }

  async rpc(
    fn: string,
    args: Record<string, unknown>,
  ): Promise<{ data: FakeMemberRow | null; error: { message: string } | null }> {
    this.calls++;
    this.rpcCalls++;
    this.rpcLog.push({ fn, args });
    const tripId = args.p_trip_id as string;
    const fail = (message: string) => ({ data: null, error: { message } });

    if (fn === 'add_trip_member' || fn === 'add_trip_member_by_email') {
      if (this.callerRole(tripId) !== 'owner') {
        return fail('only the trip owner can add a member to this trip');
      }
      const role = args.p_role as string;
      if (role !== 'editor' && role !== 'viewer') {
        return fail('membership role must be editor or viewer');
      }
      let userId = args.p_user_id as string;
      if (fn === 'add_trip_member_by_email') {
        const found = ACCOUNTS_BY_EMAIL.get((args.p_email as string).trim().toLowerCase());
        if (!found) return fail('no account exists for that email address');
        userId = found;
      }
      // Same checks, in the same order, as daybench.add_trip_member:
      // the account must exist, and the trip owner cannot be the
      // target (they already hold the owner role).
      if (!ACCOUNT_IDS.has(userId)) {
        return fail('no account exists for that user id');
      }
      if (userId === this.owners.get(tripId)) {
        return fail('the trip owner is already a member with the owner role');
      }
      const row: FakeMemberRow = { trip_id: tripId, user_id: userId, role };
      this.members.set(`${tripId}:${userId}`, row);
      return { data: row, error: null };
    }
    if (fn === 'remove_trip_member') {
      if (this.callerRole(tripId) !== 'owner') {
        return fail('only the trip owner can remove a member from this trip');
      }
      const userId = args.p_user_id as string;
      const row = this.members.get(`${tripId}:${userId}`);
      if (!row) return fail('trip member not found');
      if (row.role === 'owner') return fail('the trip owner cannot be removed from members');
      this.members.delete(`${tripId}:${userId}`);
      return { data: row, error: null };
    }
    if (fn === 'leave_trip') {
      const row = this.members.get(`${tripId}:${USER.id}`);
      if (!row) return fail('only a trip member can leave this trip');
      if (row.role === 'owner') return fail('the trip owner cannot leave the trip');
      this.members.delete(`${tripId}:${USER.id}`);
      return { data: row, error: null };
    }
    return fail('unknown function ' + fn);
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

const OTHER_ID = '22222222-2222-4222-8222-222222222222';
const EDITOR_ID = '33333333-3333-4333-8333-333333333333';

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

/** Syncing harness with the trip pushed and the caller seeded as the
 *  server side trip owner, as the trips_add_owner trigger would. */
async function setupSyncingOwner(): Promise<Harness> {
  const h = await setup();
  h.auth.setUser(USER);
  await h.controller.setEnabled(true);
  await h.repo.saveTrip(makeTrip());
  await h.remote.syncNow();
  expect(h.remote.pendingOutboxCount()).toBe(0);
  h.client.seedMember(toRemoteId('trip_abc'), USER.id, 'owner');
  return h;
}

describe('membership commands while syncing', () => {
  it('adds a member by user id through the rpc, with the exact command shape, and never touches a table directly', async () => {
    const h = await setupSyncingOwner();

    const member = await h.controller.addTripMember('trip_abc', OTHER_ID, 'editor');
    expect(member).toEqual({ tripId: 'trip_abc', userId: OTHER_ID, role: 'editor' });
    expect(h.client.rpcCalls).toBe(1);
    expect(h.client.rpcLog).toEqual([
      {
        fn: 'add_trip_member',
        args: { p_trip_id: toRemoteId('trip_abc'), p_user_id: OTHER_ID, p_role: 'editor' },
      },
    ]);
    expect(h.client.member(toRemoteId('trip_abc'), OTHER_ID)).toEqual({
      trip_id: toRemoteId('trip_abc'),
      user_id: OTHER_ID,
      role: 'editor',
    });

    // Membership is not a local collection: nothing was written
    // locally, nothing entered the outbox, and no direct table write
    // on trip_members was attempted. Companions stay local only and
    // untouched.
    expect(h.remote.pendingOutboxCount()).toBe(0);
    expect(h.client.upsertedTables).not.toContain('trip_members');
    expect(h.client.fromTables).not.toContain('trip_members');
    expect(await h.local.all('companions')).toEqual([]);
  });

  it('defaults the added role to viewer', async () => {
    const h = await setupSyncingOwner();
    const member = await h.remote.addTripMember('trip_abc', OTHER_ID);
    expect(member).toEqual({ tripId: 'trip_abc', userId: OTHER_ID, role: 'viewer' });
    expect(h.client.rpcLog[0].args.p_role).toBe('viewer');
  });

  it('adds a member by email through the rpc, resolving the existing account server side', async () => {
    const h = await setupSyncingOwner();
    const member = await h.controller.addTripMemberByEmail(
      'trip_abc',
      'companion@example.com',
      'viewer',
    );
    expect(member).toEqual({ tripId: 'trip_abc', userId: OTHER_ID, role: 'viewer' });
    expect(h.client.rpcLog).toEqual([
      {
        fn: 'add_trip_member_by_email',
        args: {
          p_trip_id: toRemoteId('trip_abc'),
          p_email: 'companion@example.com',
          p_role: 'viewer',
        },
      },
    ]);
    expect(h.client.member(toRemoteId('trip_abc'), OTHER_ID)).toBeDefined();
    expect(h.remote.pendingOutboxCount()).toBe(0);
  });

  it('removes a member through the rpc and returns the removed row', async () => {
    const h = await setupSyncingOwner();
    await h.controller.addTripMember('trip_abc', OTHER_ID, 'editor');

    const removed = await h.controller.removeTripMember('trip_abc', OTHER_ID);
    expect(removed).toEqual({ tripId: 'trip_abc', userId: OTHER_ID, role: 'editor' });
    expect(h.client.rpcLog[1]).toEqual({
      fn: 'remove_trip_member',
      args: { p_trip_id: toRemoteId('trip_abc'), p_user_id: OTHER_ID },
    });
    expect(h.client.member(toRemoteId('trip_abc'), OTHER_ID)).toBeUndefined();
    expect(h.remote.pendingOutboxCount()).toBe(0);
    expect(h.client.fromTables).not.toContain('trip_members');
  });

  it('leaves a trip through the rpc, removing only the caller', async () => {
    const h = await setupSyncingOwner();
    // A second trip where the caller is a plain editor, not the owner.
    h.client.seedMember(toRemoteId('trip_xyz'), EDITOR_ID, 'owner');
    h.client.seedMember(toRemoteId('trip_xyz'), USER.id, 'editor');

    const left = await h.controller.leaveTrip('trip_xyz');
    expect(left).toEqual({ tripId: 'trip_xyz', userId: USER.id, role: 'editor' });
    expect(h.client.rpcLog).toEqual([
      { fn: 'leave_trip', args: { p_trip_id: toRemoteId('trip_xyz') } },
    ]);
    expect(h.client.member(toRemoteId('trip_xyz'), USER.id)).toBeUndefined();
    expect(h.client.member(toRemoteId('trip_xyz'), EDITOR_ID)).toBeDefined();
    // The caller's own trip membership is untouched.
    expect(h.client.member(toRemoteId('trip_abc'), USER.id)).toBeDefined();
    expect(h.remote.pendingOutboxCount()).toBe(0);
  });
});

describe('membership commands are server first: failure writes nothing', () => {
  it('a caller who is not the owner cannot add, and nothing changes anywhere', async () => {
    const h = await setup();
    h.auth.setUser(USER);
    await h.controller.setEnabled(true);
    await h.repo.saveTrip(makeTrip());
    await h.remote.syncNow();
    // No owner seed: server side the caller is not this trip's owner.
    const upsertsBefore = [...h.client.upsertedTables];

    await expect(h.controller.addTripMember('trip_abc', OTHER_ID, 'editor')).rejects.toThrow(
      'only the trip owner can add a member',
    );
    await expect(
      h.controller.addTripMemberByEmail('trip_abc', 'companion@example.com'),
    ).rejects.toThrow('only the trip owner can add a member');

    expect(h.client.member(toRemoteId('trip_abc'), OTHER_ID)).toBeUndefined();
    expect(h.client.members.size).toBe(0);
    expect(h.remote.pendingOutboxCount()).toBe(0);
    expect(h.client.upsertedTables).toEqual(upsertsBefore);
    expect(h.client.fromTables).not.toContain('trip_members');
    expect(await h.local.all('companions')).toEqual([]);
    expect(await h.repo.listTrips()).toEqual([makeTrip()]);
  });

  it('the owner cannot be removed, cannot leave, and an unknown email adds nobody', async () => {
    const h = await setupSyncingOwner();
    await h.controller.addTripMember('trip_abc', OTHER_ID, 'viewer');
    const membersBefore = new Map(h.client.members);

    await expect(h.controller.removeTripMember('trip_abc', USER.id)).rejects.toThrow(
      'the trip owner cannot be removed',
    );
    await expect(h.controller.leaveTrip('trip_abc')).rejects.toThrow(
      'the trip owner cannot leave',
    );
    await expect(
      h.controller.addTripMemberByEmail('trip_abc', 'nobody@example.com'),
    ).rejects.toThrow('no account exists for that email');

    expect(new Map(h.client.members)).toEqual(membersBefore);
    expect(h.remote.pendingOutboxCount()).toBe(0);
    expect(await h.local.all('companions')).toEqual([]);
  });

  it('adding the owner as target, adding an unknown user, removing a non member, and leaving as a non member all fail and write nothing', async () => {
    const h = await setupSyncingOwner();
    const UNKNOWN_ID = '99999999-9999-4999-8999-999999999999';
    const membersBefore = new Map(h.client.members);

    await expect(h.controller.addTripMember('trip_abc', USER.id, 'editor')).rejects.toThrow(
      'the trip owner is already a member with the owner role',
    );
    await expect(h.controller.addTripMember('trip_abc', UNKNOWN_ID, 'viewer')).rejects.toThrow(
      'no account exists for that user id',
    );
    await expect(h.controller.removeTripMember('trip_abc', OTHER_ID)).rejects.toThrow(
      'trip member not found',
    );
    // trip_xyz was never seeded with the caller as a member.
    await expect(h.controller.leaveTrip('trip_xyz')).rejects.toThrow(
      'only a trip member can leave this trip',
    );

    expect(new Map(h.client.members)).toEqual(membersBefore);
    expect(h.remote.pendingOutboxCount()).toBe(0);
    expect(h.client.fromTables).not.toContain('trip_members');
    expect(await h.local.all('companions')).toEqual([]);
  });

  it('signed out, the store throws before any rpc call', async () => {
    const h = await setup();
    await expect(h.remote.addTripMember('trip_abc', OTHER_ID)).rejects.toThrow(
      'signed in user',
    );
    await expect(h.remote.leaveTrip('trip_abc')).rejects.toThrow('signed in user');
    expect(h.client.rpcCalls).toBe(0);
  });
});

describe('membership commands while not syncing', () => {
  it('sync off: the controller declines every command and makes zero network calls', async () => {
    const h = await setup();
    h.auth.setUser(USER);
    expect(h.controller.isEnabled()).toBe(false);

    expect(await h.controller.addTripMember('trip_abc', OTHER_ID)).toBeNull();
    expect(await h.controller.addTripMemberByEmail('trip_abc', 'companion@example.com')).toBeNull();
    expect(await h.controller.removeTripMember('trip_abc', OTHER_ID)).toBeNull();
    expect(await h.controller.leaveTrip('trip_abc')).toBeNull();
    expect(h.client.calls).toBe(0);
    expect(h.client.rpcCalls).toBe(0);
  });

  it('sync on but signed out: the controller declines and makes no rpc calls', async () => {
    const h = await setup();
    await h.controller.setEnabled(true);
    expect(h.controller.isSyncing()).toBe(false);

    expect(await h.controller.addTripMember('trip_abc', OTHER_ID)).toBeNull();
    expect(await h.controller.leaveTrip('trip_abc')).toBeNull();
    expect(h.client.rpcCalls).toBe(0);
  });
});

// ---------------------------------------------------------------------
// The role and membership checks live in the SQL, not the client.
// These assertions read supabase/schema.sql the way the share command
// tests' live verification did: the command text itself must carry
// the checks, and the migration must close direct client writes on
// trip_members in the same style as the share commands.
// ---------------------------------------------------------------------

const schema = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');

function segment(from: string, to: string): string {
  const start = schema.indexOf(from);
  expect(start, `schema contains ${from}`).toBeGreaterThanOrEqual(0);
  const end = schema.indexOf(to, start);
  expect(end, `schema contains ${to} after ${from}`).toBeGreaterThan(start);
  return schema.slice(start, end);
}

describe('membership commands in supabase/schema.sql', () => {
  const migrationStart = schema.indexOf(
    '-- Migration: server authoritative membership commands',
  );
  expect(migrationStart).toBeGreaterThanOrEqual(0);
  const migration = schema.slice(migrationStart);

  it('records the undo and confirmations migration as applied to the live project', () => {
    expect(migration).toContain('APPLIED Dec 4, 2026 to the live project');
    expect(migration).toContain('as this section only; the file above was not rerun');
  });

  it('defines all four commands as security definer with an empty search path', () => {
    for (const def of [
      'create or replace function daybench.add_trip_member(',
      'create or replace function daybench.add_trip_member_by_email(',
      'create or replace function daybench.remove_trip_member(',
      'create or replace function daybench.leave_trip(',
    ]) {
      expect(migration).toContain(def);
    }
    // The schema file carries later sections (profiles, deletion) after these four,
    // so only the four membership commands are checked here.
    const commands = migration
      .split('create or replace function')
      .slice(1)
      .filter((c) => /^\s*daybench\.(add_trip_member|add_trip_member_by_email|remove_trip_member|leave_trip)\(/.test(c));
    expect(commands).toHaveLength(4);
    for (const command of commands) {
      expect(command).toContain('security definer');
      expect(command).toContain("set search_path = ''");
      expect(command).toContain('(select auth.uid()) is null');
    }
  });

  it('add checks the caller is the trip owner and refuses the owner role and unknown accounts', () => {
    const add = segment(
      'create or replace function daybench.add_trip_member(',
      'create or replace function daybench.add_trip_member_by_email(',
    );
    expect(add).toContain('daybench.is_trip_owner(p_trip_id)');
    expect(add).toContain('only the trip owner can add a member to this trip');
    expect(add).toContain("p_role not in ('editor', 'viewer')");
    expect(add).toContain('from auth.users u where u.id = p_user_id');
    expect(add).toContain('the trip owner is already a member with the owner role');
    // The owner as target guard and the insert itself are pinned,
    // and the owner check runs before the account lookup, mirroring
    // the by email test's check order pin.
    expect(add).toContain('if p_user_id = v_owner then');
    expect(add).toContain('insert into daybench.trip_members');
    expect(add.indexOf('is_trip_owner')).toBeLessThan(add.indexOf('from auth.users'));
  });

  it('add by email checks ownership before resolving the email against auth.users', () => {
    const byEmail = segment(
      'create or replace function daybench.add_trip_member_by_email(',
      'create or replace function daybench.remove_trip_member(',
    );
    const ownerCheck = byEmail.indexOf('daybench.is_trip_owner(p_trip_id)');
    const lookup = byEmail.indexOf('from auth.users u');
    expect(ownerCheck).toBeGreaterThanOrEqual(0);
    expect(lookup).toBeGreaterThan(ownerCheck);
    expect(byEmail).toContain('lower(u.email) = lower(trim(p_email))');
    // Duplicate emails, if they ever exist, resolve deterministically
    // to the earliest created account instead of an arbitrary row.
    expect(byEmail).toContain('order by u.created_at');
    expect(byEmail).toContain('no account exists for that email address');
    expect(byEmail).toContain('return daybench.add_trip_member(p_trip_id, v_user_id, p_role);');
  });

  it('remove checks the caller is the trip owner and refuses to remove the owner', () => {
    const remove = segment(
      'create or replace function daybench.remove_trip_member(',
      'create or replace function daybench.leave_trip(',
    );
    expect(remove).toContain('daybench.is_trip_owner(p_trip_id)');
    expect(remove).toContain('only the trip owner can remove a member from this trip');
    expect(remove).toContain('the trip owner cannot be removed from members');
    expect(remove).toContain('if p_user_id = v_owner then');
    expect(remove).toContain('delete from daybench.trip_members');
    // The delete itself is scoped to exactly this trip and this user,
    // not merely present somewhere in the segment.
    expect(remove).toContain('m.trip_id = p_trip_id and m.user_id = p_user_id');
  });

  it('leave requires the caller own membership row and refuses the owner', () => {
    const leave = segment(
      'create or replace function daybench.leave_trip(',
      '-- Membership is no longer an ordinary client write',
    );
    expect(leave).toContain('m.user_id = (select auth.uid())');
    expect(leave).toContain('only a trip member can leave this trip');
    expect(leave).toContain("v_row.role = 'owner'");
    expect(leave).toContain('the trip owner cannot leave the trip');
    expect(leave).toContain('delete from daybench.trip_members');
    // The DELETE's own where clause (not just the select into above
    // it) is scoped to the caller's own row on this trip.
    const deleteStart = leave.indexOf('delete from daybench.trip_members');
    expect(deleteStart).toBeGreaterThanOrEqual(0);
    const deleteClause = leave.slice(deleteStart);
    expect(deleteClause).toContain('m.trip_id = p_trip_id');
    expect(deleteClause).toContain('m.user_id = (select auth.uid())');
  });

  it('closes direct client writes on trip_members and grants execute on the commands only', () => {
    expect(migration).toContain('drop policy members_insert on daybench.trip_members;');
    expect(migration).toContain('drop policy members_update on daybench.trip_members;');
    expect(migration).toContain('drop policy members_delete on daybench.trip_members;');
    expect(migration).toContain(
      'revoke insert, update, delete on daybench.trip_members from authenticated;',
    );
    // The four commands postdate the base file's blanket execute
    // revoke, so each one's default PUBLIC execute is revoked from
    // public and anon before the authenticated grant.
    for (const revoke of [
      'revoke execute on function daybench.add_trip_member(uuid, uuid, text) from public, anon;',
      'revoke execute on function daybench.add_trip_member_by_email(uuid, text, text) from public, anon;',
      'revoke execute on function daybench.remove_trip_member(uuid, uuid) from public, anon;',
      'revoke execute on function daybench.leave_trip(uuid) from public, anon;',
    ]) {
      expect(migration).toContain(revoke);
      expect(migration.indexOf(revoke)).toBeLessThan(
        migration.indexOf('grant execute on function daybench.add_trip_member('),
      );
    }
    expect(migration).toContain(
      'grant execute on function daybench.add_trip_member(uuid, uuid, text) to authenticated;',
    );
    expect(migration).toContain(
      'grant execute on function daybench.add_trip_member_by_email(uuid, text, text) to authenticated;',
    );
    expect(migration).toContain(
      'grant execute on function daybench.remove_trip_member(uuid, uuid) to authenticated;',
    );
    expect(migration).toContain(
      'grant execute on function daybench.leave_trip(uuid) to authenticated;',
    );
    // Select stays: members may still read membership of readable trips.
    expect(migration).not.toContain('drop policy members_select');
    expect(migration).not.toContain('revoke select on daybench.trip_members');
  });
});

import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { COLLECTIONS, MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import {
  MemorySyncState,
  SupabaseStore,
  type SyncState,
} from '../src/services/supabase-store';
import type {
  AuthListener,
  AuthService,
  AuthUser,
} from '../src/services/auth';
import { toRemoteId } from '../src/services/id-map';
import { isFixtureTripRecord } from '../src/services/fixture-trips';
import { buildDemoFixture } from '../src/data/fixture-demo';
import { buildAndesFixture } from '../src/data/fixture-andes';
import { buildPart1Fixture } from '../src/data/fixture-part1';
import { buildPart2Fixture } from '../src/data/fixture-part2';
import { buildPart3Fixture } from '../src/data/fixture-part3';
import { buildSampleTrips } from '../src/data/fixture-samples';
import { importFixture } from '../src/data/import-fixture';
import type { Item, Trip } from '../src/core/types';

// ---------------------------------------------------------------------
// Regression tests for the fixture sync wedge (Nov 30, 2026).
//
// Fixture trips carry fixed literal ids, identical on every install,
// and toRemoteId is deterministic with no per user salt. Before the
// exclusion in services/fixture-trips.ts, the first account to sync a
// fixture trip owned its remote id; every other account's upsert
// failed the server write check, the outbox entry never cleared, and
// trips being first in SYNC_ORDER wedged that account's whole sync.
//
// The fake transport below emulates the one server behaviour the
// wedge needs: an upsert that would update a row owned by another
// account (different updated_by) fails, like the RLS update policy
// does through can_write_trip. If the exclusion regresses, the
// second account's sync lands in the error state with a stuck
// outbox and these tests fail.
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
  ): Promise<{ error: { message: string } | null }> {
    const error = this.client.applyUpsert(
      this.table,
      body,
      options?.ignoreDuplicates === true,
    );
    return Promise.resolve({ error });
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

  /** Returns an error instead of applying the write when the upsert
   *  would update a row owned by another account: the RLS update
   *  policy failing, which is what wedged the second account. */
  applyUpsert(
    table: string,
    body: Omit<FakeRow, 'synced_at'>,
    ignoreDuplicates: boolean,
  ): { message: string } | null {
    let t = this.tables.get(table);
    if (!t) {
      t = new Map();
      this.tables.set(table, t);
    }
    const existing = t.get(body.id);
    if (existing) {
      if (ignoreDuplicates) return null;
      if (existing.updated_by !== body.updated_by) {
        return { message: 'new row violates row-level security policy' };
      }
    }
    t.set(body.id, { ...body, synced_at: this.nextSyncedAt() });
    return null;
  }

  private nextSyncedAt(): string {
    this.clock++;
    return new Date(Date.UTC(2027, 0, 1) + this.clock * 1000).toISOString();
  }
}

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

  constructor(private readonly account: AuthUser) {}

  async init(): Promise<void> {}

  currentUser(): AuthUser | null {
    return this.user;
  }

  async signInWithMagicLink(): Promise<void> {
    this.setUser(this.account);
  }

  async signInWithPassword(): Promise<void> {}
  async signUpWithPassword(): Promise<void> {}
  async signInWithApple(): Promise<void> {}
  async handleAuthRedirect(): Promise<boolean> { return false; }
  async signInWithGoogle(): Promise<void> {
    this.setUser(this.account);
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

interface Account {
  local: MemoryStore;
  remote: SupabaseStore;
  repo: Repo;
}

async function makeAccount(
  client: FakeSupabaseClient,
  user: AuthUser,
  persistence?: MemorySyncState,
): Promise<Account> {
  const local = new MemoryStore();
  await local.init();
  const auth = new FakeAuthService(user);
  const remote = new SupabaseStore({
    local,
    client: client as unknown as SupabaseClient,
    auth,
    persistence: persistence ?? new MemorySyncState(),
    debounceMs: 0,
    retryMs: 5,
  });
  await remote.init();
  auth.setUser(user);
  return { local, remote, repo: new Repo(remote) };
}

function makeRealTrip(id: string, title: string): Trip {
  return {
    id,
    title,
    startDate: '2027-03-12',
    endDate: '2027-03-15',
    destinations: ['Lisbon'],
    createdBy: 'traveller',
    createdAtISO: '2026-11-28T00:00:00Z',
  };
}

const SYNCED_TABLES = ['trips', 'days', 'branches', 'items', 'checks', 'item_events'];

describe('fixture builders carry the marker', () => {
  it('every bundled fixture trip is marked and recognised', () => {
    const fixtures = [
      buildDemoFixture(),
      buildAndesFixture(),
      buildPart1Fixture(),
      buildPart2Fixture(),
      buildPart3Fixture(),
      ...buildSampleTrips(),
    ];
    for (const fixture of fixtures) {
      expect(fixture.trip.fixture).toBe(true);
      expect(isFixtureTripRecord(fixture.trip)).toBe(true);
    }
  });
});

describe('fixture trips never enter the outbox', () => {
  it('importing every bundled fixture with sync on enqueues nothing and pushes nothing', async () => {
    const client = new FakeSupabaseClient();
    const a = await makeAccount(client, USER_A);
    await importFixture(a.repo, buildDemoFixture());
    await importFixture(a.repo, buildAndesFixture());
    for (const sample of buildSampleTrips()) await importFixture(a.repo, sample);

    expect(a.remote.pendingOutboxCount()).toBe(0);
    await a.remote.syncNow();
    expect(a.remote.currentStatus()).toBe('idle');
    expect(a.remote.pendingOutboxCount()).toBe(0);
    for (const table of SYNCED_TABLES) {
      expect(client.rows(table)).toEqual([]);
    }
    // The fixtures are untouched locally.
    expect((await a.repo.getTrip('trip-lisbon-demo'))?.title).toBe(
      "Maya's long weekend in Lisbon",
    );
    expect((await a.repo.getTrip('trip-andes'))?.title).toBe('Andes and Altiplano');
    expect(await a.repo.getTrip('trip-sample-kyoto-osaka')).not.toBeNull();
  });

  it('a normal user trip still syncs through the same store', async () => {
    const client = new FakeSupabaseClient();
    const a = await makeAccount(client, USER_A);
    await importFixture(a.repo, buildDemoFixture());
    await a.repo.saveTrip(makeRealTrip('trip_abc', 'Real Lisbon trip'));
    expect(a.remote.pendingOutboxCount()).toBe(1);
    await a.remote.syncNow();
    expect(a.remote.currentStatus()).toBe('idle');
    expect(a.remote.pendingOutboxCount()).toBe(0);
    const rows = client.rows('trips');
    expect(rows.map((r) => (r.payload as { id: string }).id)).toEqual(['trip_abc']);
  });

  it('editing and deleting fixture records locally still enqueues nothing', async () => {
    const client = new FakeSupabaseClient();
    const a = await makeAccount(client, USER_A);
    const fixture = buildDemoFixture();
    await importFixture(a.repo, fixture);
    const item = fixture.items[0];
    await a.repo.saveItem({ ...item, title: 'Edited demo item' });
    await a.remote.remove('items', fixture.items[1].id);
    await a.remote.remove('trips', fixture.trip.id);
    expect(a.remote.pendingOutboxCount()).toBe(0);
    await a.remote.syncNow();
    expect(a.remote.currentStatus()).toBe('idle');
    for (const table of SYNCED_TABLES) {
      expect(client.rows(table)).toEqual([]);
    }
  });
});

describe('two accounts, same fixture', () => {
  it('the second account no longer wedges: both sync clean and the server holds no fixture rows', async () => {
    const client = new FakeSupabaseClient();
    const a = await makeAccount(client, USER_A);
    const b = await makeAccount(client, USER_B);

    await importFixture(a.repo, buildDemoFixture());
    await importFixture(b.repo, buildDemoFixture());
    await a.repo.saveTrip(makeRealTrip('trip_real_a', 'A real trip'));
    await b.repo.saveTrip(makeRealTrip('trip_real_b', 'B real trip'));

    await a.remote.syncNow();
    await b.remote.syncNow();

    expect(a.remote.currentStatus()).toBe('idle');
    expect(b.remote.currentStatus()).toBe('idle');
    expect(a.remote.pendingOutboxCount()).toBe(0);
    expect(b.remote.pendingOutboxCount()).toBe(0);
    const tripPayloadIds = client
      .rows('trips')
      .map((r) => (r.payload as { id: string }).id)
      .sort();
    expect(tripPayloadIds).toEqual(['trip_real_a', 'trip_real_b']);
    // B's local fixture is intact and still purely local after an edit.
    expect((await b.repo.getTrip('trip-lisbon-demo'))?.title).toBe(
      "Maya's long weekend in Lisbon",
    );
    const fixture = buildDemoFixture();
    await b.repo.saveItem({ ...fixture.items[0], title: 'B demo edit' });
    await b.remote.syncNow();
    expect(b.remote.currentStatus()).toBe('idle');
    expect(b.remote.pendingOutboxCount()).toBe(0);
    expect(client.rows('items')).toEqual([]);
  });

  it('a fixture row pushed by a pre exclusion client is not pulled into the local copy', async () => {
    const client = new FakeSupabaseClient();
    const b = await makeAccount(client, USER_B);
    const fixture = buildDemoFixture();
    await importFixture(b.repo, fixture);

    // Seed the server as a pre exclusion client of account A left it:
    // the fixture trip and one item, with different content.
    const tripRemoteId = toRemoteId(fixture.trip.id);
    client.applyUpsert(
      'trips',
      {
        id: tripRemoteId,
        trip_id: tripRemoteId,
        payload: {
          ...(fixture.trip as unknown as Record<string, unknown>),
          title: 'Lisbon demo, edited elsewhere',
        },
        updated_at: '2027-03-12T00:00:00.000Z',
        updated_by: USER_A.id,
        deleted: false,
      },
      false,
    );
    const item = fixture.items[0];
    client.applyUpsert(
      'items',
      {
        id: toRemoteId(item.id),
        trip_id: tripRemoteId,
        payload: { ...(item as unknown as Record<string, unknown>), title: 'REMOTE COPY' },
        updated_at: '2027-03-12T00:00:00.000Z',
        updated_by: USER_A.id,
        deleted: false,
      },
      false,
    );

    await b.remote.syncNow();
    expect(b.remote.currentStatus()).toBe('idle');
    expect(b.remote.pendingOutboxCount()).toBe(0);
    expect((await b.repo.getTrip('trip-lisbon-demo'))?.title).toBe(
      "Maya's long weekend in Lisbon",
    );
    const items = await b.repo.listTripItems('trip-lisbon-demo');
    expect(items.map((i: Item) => i.title)).not.toContain('REMOTE COPY');
  });
});

describe('installs wedged by the old behaviour', () => {
  it('init drops fixture outbox entries persisted before the exclusion and keeps real ones', async () => {
    const client = new FakeSupabaseClient();
    const persistence = new MemorySyncState();
    const fixture = buildDemoFixture();
    // The pre exclusion import carried no marker on the trip record.
    const unmarkedTrip = { ...fixture.trip, fixture: undefined };

    const local = new MemoryStore();
    await local.init();
    await local.put('trips', unmarkedTrip);
    for (const day of fixture.days) await local.put('days', day);
    for (const item of fixture.items) await local.put('items', item);
    await local.put('trips', makeRealTrip('trip_abc', 'Real Lisbon trip'));

    const cursors = {} as SyncState['cursors'];
    for (const collection of COLLECTIONS) {
      cursors[collection] = { syncedAt: null, id: null };
    }
    const stamp = '2026-11-30T00:00:00.000Z';
    // The persisted state predates both the fixture exclusion and
    // account partitions, so it deliberately omits the lifecycle
    // fields the SyncState type now requires; init must treat it as
    // a legacy state and attribute it to the first account.
    await persistence.save({
      // Meta travels with the outbox in every state the app itself
      // persists, so the simulated legacy state carries it too.
      meta: {
        'trips:trip-lisbon-demo': { updatedAt: stamp, deleted: false, tripId: 'trip-lisbon-demo' },
        [`items:${fixture.items[0].id}`]: {
          updatedAt: stamp,
          deleted: false,
          tripId: 'trip-lisbon-demo',
        },
        'trips:trip_abc': { updatedAt: stamp, deleted: false, tripId: 'trip_abc' },
      },
      outbox: {
        'trips:trip-lisbon-demo': {
          collection: 'trips',
          id: 'trip-lisbon-demo',
          updatedAt: stamp,
          deleted: false,
          tripId: 'trip-lisbon-demo',
        },
        [`items:${fixture.items[0].id}`]: {
          collection: 'items',
          id: fixture.items[0].id,
          updatedAt: stamp,
          deleted: false,
          tripId: 'trip-lisbon-demo',
        },
        'trips:trip_abc': {
          collection: 'trips',
          id: 'trip_abc',
          updatedAt: stamp,
          deleted: false,
          tripId: 'trip_abc',
        },
      },
      cursors,
      lastPulledAt: {},
      idMap: {},
    } as unknown as SyncState);

    const auth = new FakeAuthService(USER_A);
    const remote = new SupabaseStore({
      local,
      client: client as unknown as SupabaseClient,
      auth,
      persistence,
      debounceMs: 0,
      retryMs: 5,
    });
    await remote.init();
    auth.setUser(USER_A);

    // Only the real trip's entry survives init; the fixture entries
    // that wedged this install are gone, and the real trip pushes.
    expect(remote.pendingOutboxCount()).toBe(1);
    await remote.syncNow();
    expect(remote.currentStatus()).toBe('idle');
    expect(remote.pendingOutboxCount()).toBe(0);
    expect(client.rows('trips').map((r) => (r.payload as { id: string }).id)).toEqual([
      'trip_abc',
    ]);
    expect(client.rows('items')).toEqual([]);
  });
});

describe('a deleted fixture stays deleted through sync', () => {
  type Fixture = ReturnType<typeof buildDemoFixture>;

  async function deleteFixture(store: SupabaseStore, fixture: Fixture): Promise<void> {
    for (const day of fixture.days) await store.remove('days', day.id);
    for (const branch of fixture.branches) await store.remove('branches', branch.id);
    for (const item of fixture.items) await store.remove('items', item.id);
    for (const check of fixture.checks) await store.remove('checks', check.id);
    await store.remove('trips', fixture.trip.id);
  }

  function seedRemoteFixtureCopy(client: FakeSupabaseClient, fixture: Fixture): void {
    const tripRemoteId = toRemoteId(fixture.trip.id);
    client.applyUpsert(
      'trips',
      {
        id: tripRemoteId,
        trip_id: tripRemoteId,
        payload: { ...(fixture.trip as unknown as Record<string, unknown>) },
        updated_at: '2027-03-12T00:00:00.000Z',
        updated_by: USER_A.id,
        deleted: false,
      },
      false,
    );
    const item = fixture.items[0];
    client.applyUpsert(
      'items',
      {
        id: toRemoteId(item.id),
        trip_id: tripRemoteId,
        payload: { ...(item as unknown as Record<string, unknown>) },
        updated_at: '2027-03-12T00:00:00.000Z',
        updated_by: USER_A.id,
        deleted: false,
      },
      false,
    );
  }

  it('syncing against a pre exclusion remote copy does not restore a deleted fixture', async () => {
    const client = new FakeSupabaseClient();
    const b = await makeAccount(client, USER_B);
    const fixture = buildDemoFixture();
    await importFixture(b.repo, fixture);
    await deleteFixture(b.remote, fixture);
    expect(await b.repo.getTrip('trip-lisbon-demo')).toBeNull();

    seedRemoteFixtureCopy(client, fixture);
    await b.remote.syncNow();

    expect(b.remote.currentStatus()).toBe('idle');
    expect(b.remote.pendingOutboxCount()).toBe(0);
    expect(await b.repo.getTrip('trip-lisbon-demo')).toBeNull();
    expect(await b.repo.listTripItems('trip-lisbon-demo')).toEqual([]);
  });

  it('a restart with a fresh sync store over the same data still does not restore it', async () => {
    const client = new FakeSupabaseClient();
    const local = new MemoryStore();
    await local.init();
    const persistence = new MemorySyncState();
    const fixture = buildDemoFixture();

    const auth1 = new FakeAuthService(USER_B);
    const store1 = new SupabaseStore({
      local,
      client: client as unknown as SupabaseClient,
      auth: auth1,
      persistence,
      debounceMs: 0,
      retryMs: 5,
    });
    await store1.init();
    auth1.setUser(USER_B);
    const repo1 = new Repo(store1);
    await importFixture(repo1, fixture);
    await deleteFixture(store1, fixture);
    expect(await repo1.getTrip('trip-lisbon-demo')).toBeNull();
    await store1.close();

    seedRemoteFixtureCopy(client, fixture);

    // The restart: a new SupabaseStore over the same local store and
    // the same persisted sync state. Its fixture id set is rebuilt
    // from scratch, so only the known ids backstop and the marker
    // check on the pulled payload stand between the remote copy and
    // a resurrection.
    const auth2 = new FakeAuthService(USER_B);
    const store2 = new SupabaseStore({
      local,
      client: client as unknown as SupabaseClient,
      auth: auth2,
      persistence,
      debounceMs: 0,
      retryMs: 5,
    });
    await store2.init();
    auth2.setUser(USER_B);
    const repo2 = new Repo(store2);
    await store2.syncNow();

    expect(store2.currentStatus()).toBe('idle');
    expect(await repo2.getTrip('trip-lisbon-demo')).toBeNull();
    expect(await repo2.listTripItems('trip-lisbon-demo')).toEqual([]);
    await store2.close();
  });

  it('the legacy unmarked Southeast Asia fixture stays deleted the same way', async () => {
    const client = new FakeSupabaseClient();
    const b = await makeAccount(client, USER_B);
    // The shape that shipped before the fixture marker existed: the
    // old Southeast Asia demo trip, no marker on the record. Only the
    // KNOWN_FIXTURE_TRIP_IDS backstop names it.
    const legacyTrip: Trip = {
      id: 'trip-se-asia',
      title: 'Southeast Asia and India',
      startDate: '2026-12-27',
      endDate: '2027-01-18',
      destinations: ['Bangkok'],
      createdBy: 'traveller',
      createdAtISO: '2026-11-28T00:00:00Z',
    };
    await b.local.put('trips', legacyTrip);
    await b.remote.remove('trips', 'trip-se-asia');
    expect(await b.repo.getTrip('trip-se-asia')).toBeNull();

    const tripRemoteId = toRemoteId('trip-se-asia');
    client.applyUpsert(
      'trips',
      {
        id: tripRemoteId,
        trip_id: tripRemoteId,
        payload: { ...(legacyTrip as unknown as Record<string, unknown>) },
        updated_at: '2027-03-12T00:00:00.000Z',
        updated_by: USER_A.id,
        deleted: false,
      },
      false,
    );
    await b.remote.syncNow();

    expect(b.remote.currentStatus()).toBe('idle');
    expect(b.remote.pendingOutboxCount()).toBe(0);
    expect(await b.repo.getTrip('trip-se-asia')).toBeNull();
  });
});

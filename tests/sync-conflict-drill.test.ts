import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import { MemorySyncState, SupabaseStore } from '../src/services/supabase-store';
import type { AuthListener, AuthService, AuthUser } from '../src/services/auth';
import { toRemoteId } from '../src/services/id-map';
import type { Day, Item, ItemEvent, Trip } from '../src/core/types';

// ---------------------------------------------------------------------
// Sync conflict drill (owner approved item 12, Nov 30, 2026).
//
// Two independent devices (two MemoryStore + SupabaseStore stacks, own
// sync state, own auth service) share ONE fake server and ONE account.
// Both edit the same fictional trip while "offline" (sync paused, the
// app's own pause switch), then sync in a stated order. The drill
// documents what decision 0001's hybrid last-write-wins actually does:
// which edit wins, whether the loser leaves any trace, and whether
// anything surfaces to the user. Fictional data only.
//
// A controllable clock drives Date.now, because the hybrid stamp is
// Date.now based (SupabaseStore.nextStamp). Each scenario step advances
// the clock one minute unless the scenario is about ties or skew.
// The fake server mirrors tests/account-sync.test.ts: unconditional
// upserts, a server synced_at bumped per write. It does NOT model the
// production envelope_guard trigger (supabase/schema.sql: stale non
// tombstone writes rejected, stamps more than 5 minutes ahead clamped
// to server time, tombstones always accepted); where that changes the
// production reading it is noted in docs/sync-conflict-drill.md.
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
    private readonly server: FakeServer,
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
    this.server.applyUpsert(this.table, body, options?.ignoreDuplicates === true);
    return Promise.resolve({ error: null });
  }

  private execute(): FakeResult {
    let rows = this.server.rows(this.table);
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

class FakeServer {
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

  applyUpsert(table: string, body: Omit<FakeRow, 'synced_at'>, ignoreDuplicates: boolean): void {
    let t = this.tables.get(table);
    if (!t) {
      t = new Map();
      this.tables.set(table, t);
    }
    if (ignoreDuplicates && t.has(body.id)) return;
    t.set(body.id, { ...body, synced_at: this.nextSyncedAt() });
  }

  private nextSyncedAt(): string {
    this.clock++;
    return new Date(Date.UTC(2027, 5, 1) + this.clock * 1000).toISOString();
  }
}

// ---------------------------------------------------------------------

const USER: AuthUser = {
  id: '22222222-2222-4222-8222-222222222222',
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
  async signInWithApple(): Promise<void> {}
  async handleAuthRedirect(): Promise<boolean> {
    return false;
  }
  async signInWithGoogle(): Promise<void> {}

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
// Controllable clock. The base is a fictional future morning; steps
// advance one minute so stamp order equals scenario step order.
// ---------------------------------------------------------------------

const realNow = Date.now;
let fakeNow = Date.UTC(2027, 0, 10, 12, 0, 0);

function stepClock(minutes = 1): void {
  fakeNow += minutes * 60_000;
}

beforeEach(() => {
  fakeNow = Date.UTC(2027, 0, 10, 12, 0, 0);
  Date.now = () => fakeNow;
});

afterEach(() => {
  Date.now = realNow;
});

const tick = (ms = 10) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------------------------------------------------------------------

interface Device {
  store: SupabaseStore;
  repo: Repo;
}

async function makeDevice(server: FakeServer): Promise<Device> {
  const local = new MemoryStore();
  await local.init();
  const auth = new FakeAuthService();
  const store = new SupabaseStore({
    local,
    client: server as unknown as SupabaseClient,
    auth,
    persistence: new MemorySyncState(),
    debounceMs: 0,
    retryMs: 5,
  });
  await store.init();
  auth.setUser(USER);
  await tick();
  return { store, repo: new Repo(store) };
}

/** Run one device's sync to quiescence, then take it offline again. */
async function goOnline(device: Device, rounds = 2): Promise<void> {
  device.store.setSyncPaused(false);
  for (let i = 0; i < rounds; i++) {
    await device.store.syncNow();
    await tick(5);
  }
  device.store.setSyncPaused(true);
}

function offline(device: Device): void {
  device.store.setSyncPaused(true);
}

// ---------------------------------------------------------------------
// Fictional trip: Akureyri long weekend, travellers Ana and Bo.
// ---------------------------------------------------------------------

function makeTrip(): Trip {
  return {
    id: 'trip_drill',
    title: 'Akureyri long weekend',
    startDate: '2027-04-09',
    endDate: '2027-04-12',
    destinations: ['Akureyri'],
    createdBy: 'ana',
    createdAtISO: '2027-01-02T00:00:00Z',
  };
}

function makeDay(): Day {
  return { id: 'day_1', tripId: 'trip_drill', date: '2027-04-09', title: '', note: '' };
}

function makeItem(id: string, title: string, sortOrder: number): Item {
  return {
    id,
    tripId: 'trip_drill',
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
    sortOrder,
    costAmount: null,
    costCurrency: null,
    createdBy: 'ana',
    createdAtISO: '2027-01-02T00:00:00Z',
    visibility: 'shared',
  };
}

interface World {
  server: FakeServer;
  a: Device;
  b: Device;
}

/** Seed the trip on device A, sync, pull it onto device B, then take
 *  both devices offline with identical local copies. */
async function seededWorld(): Promise<World> {
  const server = new FakeServer();
  const a = await makeDevice(server);
  const b = await makeDevice(server);
  stepClock();
  await a.repo.saveTrip(makeTrip());
  stepClock();
  await a.repo.saveDay(makeDay());
  stepClock();
  await a.repo.saveItem(makeItem('item_1', 'Harbor walk', 0));
  stepClock();
  await a.repo.saveItem(makeItem('item_2', 'Whale museum', 1));
  await goOnline(a);
  await goOnline(b);
  // Both devices now hold the same records with the same sync stamps,
  // and each store's hybrid clock sits at the last seed stamp.
  expect((await b.repo.listTripItems('trip_drill')).map((i) => i.id).sort()).toEqual([
    'item_1',
    'item_2',
  ]);
  offline(a);
  offline(b);
  return { server, a, b };
}

async function itemOn(device: Device, id: string): Promise<Item | null> {
  const items = await device.repo.listTripItems('trip_drill');
  return items.find((i) => i.id === id) ?? null;
}

/** Everything a conflict resolution should NOT produce if it surfaced
 *  anything: idle status, empty outbox, empty quarantine. */
function expectNoConflictSurface(device: Device): void {
  expect(device.store.currentStatus()).toBe('idle');
  expect(device.store.pendingOutboxCount()).toBe(0);
  expect(device.store.quarantinedOutboxCount()).toBe(0);
}

// ---------------------------------------------------------------------

describe('sync conflict drill: same item, both devices edit offline', () => {
  it('later stamp wins when the earlier editor syncs first', async () => {
    const { server, a, b } = await seededWorld();
    stepClock();
    await a.repo.saveItem({ ...(await itemOn(a, 'item_1'))!, title: 'Harbor walk at dawn' });
    stepClock();
    await b.repo.saveItem({ ...(await itemOn(b, 'item_1'))!, title: 'Harbor walk at dusk' });

    await goOnline(a);
    await goOnline(b);
    await goOnline(a);

    expect((await itemOn(a, 'item_1'))?.title).toBe('Harbor walk at dusk');
    expect((await itemOn(b, 'item_1'))?.title).toBe('Harbor walk at dusk');
    const row = server.row('items', toRemoteId('item_1'));
    expect((row?.payload as { title: string }).title).toBe('Harbor walk at dusk');
    expectNoConflictSurface(a);
    expectNoConflictSurface(b);
  });

  it('later stamp still wins when the later editor syncs first', async () => {
    const { a, b } = await seededWorld();
    stepClock();
    await a.repo.saveItem({ ...(await itemOn(a, 'item_1'))!, title: 'Harbor walk at dawn' });
    stepClock();
    await b.repo.saveItem({ ...(await itemOn(b, 'item_1'))!, title: 'Harbor walk at dusk' });

    await goOnline(b);
    await goOnline(a);
    await goOnline(b);

    // Sync order does not decide; the stamp does. A's edit was
    // retired at push time and overwritten by the pull in the same run.
    expect((await itemOn(a, 'item_1'))?.title).toBe('Harbor walk at dusk');
    expect((await itemOn(b, 'item_1'))?.title).toBe('Harbor walk at dusk');
    expectNoConflictSurface(a);
    expectNoConflictSurface(b);
  });

  it('disjoint field edits do NOT merge: the later whole record wins and the other field edit is silently lost', async () => {
    const { server, a, b } = await seededWorld();
    stepClock();
    await a.repo.saveItem({ ...(await itemOn(a, 'item_1'))!, title: 'Harbor walk, renamed by Ana' });
    stepClock();
    await b.repo.saveItem({
      ...(await itemOn(b, 'item_1'))!,
      notes: 'Bo: bring the waterproofs',
    });

    await goOnline(a);
    await goOnline(b);
    await goOnline(a);

    // B's record wins whole: its title is the ORIGINAL title, so Ana's
    // rename is gone from both devices and from the server, even
    // though the two edits touched different fields and could have
    // been merged. Nothing anywhere records that it ever existed.
    for (const device of [a, b]) {
      const item = await itemOn(device, 'item_1');
      expect(item?.title).toBe('Harbor walk');
      expect(item?.notes).toBe('Bo: bring the waterproofs');
    }
    const row = server.row('items', toRemoteId('item_1'));
    expect(JSON.stringify(row?.payload)).not.toContain('renamed by Ana');
    expect(JSON.stringify(await a.repo.listTripItems('trip_drill'))).not.toContain(
      'renamed by Ana',
    );
    expectNoConflictSurface(a);
    expectNoConflictSurface(b);
  });

  it('a fast clock wins: a device 4 minutes ahead beats a genuinely later edit', async () => {
    const { a, b } = await seededWorld();
    // Ana's device clock runs 4 minutes fast (inside the production
    // envelope_guard clamp of 5 minutes, so the stamp survives the
    // server as written). Her edit happens FIRST in real order. The
    // shared mock clock is wound to her fast time for her edit only,
    // then restored to true time: Bo's clock never jumped.
    const trueNow = fakeNow;
    fakeNow = trueNow + 4 * 60_000;
    await a.repo.saveItem({ ...(await itemOn(a, 'item_1'))!, title: 'Written by the fast clock' });
    fakeNow = trueNow;
    // Bo edits afterwards, on a correct clock one minute past the
    // scenario base step: later in real time, earlier by stamp.
    stepClock();
    await b.repo.saveItem({ ...(await itemOn(b, 'item_1'))!, title: 'Written later, correct clock' });

    await goOnline(b);
    await goOnline(a);
    await goOnline(b);

    expect((await itemOn(a, 'item_1'))?.title).toBe('Written by the fast clock');
    expect((await itemOn(b, 'item_1'))?.title).toBe('Written by the fast clock');
    expectNoConflictSurface(a);
    expectNoConflictSurface(b);
  });

  it('exact stamp tie, different payloads: the lexicographically larger payload wins on every replica', async () => {
    const { server, a, b } = await seededWorld();
    // Clock frozen: both stores issue lastSeen + 1ms, the same stamp.
    await a.repo.saveItem({ ...(await itemOn(a, 'item_1'))!, title: 'Alpha viewpoint' });
    await b.repo.saveItem({ ...(await itemOn(b, 'item_1'))!, title: 'Zulu viewpoint' });

    // Extra rounds: the tie break needs a re stamp and re push by the
    // winning side before the replicas converge.
    await goOnline(b, 3);
    await goOnline(a, 3);
    await goOnline(b, 3);
    await goOnline(a, 3);

    expect((await itemOn(a, 'item_1'))?.title).toBe('Zulu viewpoint');
    expect((await itemOn(b, 'item_1'))?.title).toBe('Zulu viewpoint');
    const row = server.row('items', toRemoteId('item_1'));
    expect((row?.payload as { title: string }).title).toBe('Zulu viewpoint');
  });

  it('after a loss, the losing device can edit the winning record and sync normally', async () => {
    const { a, b } = await seededWorld();
    stepClock();
    await a.repo.saveItem({ ...(await itemOn(a, 'item_1'))!, title: 'Ana first draft' });
    stepClock();
    await b.repo.saveItem({ ...(await itemOn(b, 'item_1'))!, title: 'Bo second draft' });
    await goOnline(a);
    await goOnline(b);
    await goOnline(a);
    expect((await itemOn(a, 'item_1'))?.title).toBe('Bo second draft');

    stepClock();
    await a.repo.saveItem({ ...(await itemOn(a, 'item_1'))!, notes: 'Ana adds to the winner' });
    await goOnline(a);
    await goOnline(b);

    const item = await itemOn(b, 'item_1');
    expect(item?.title).toBe('Bo second draft');
    expect(item?.notes).toBe('Ana adds to the winner');
    expectNoConflictSurface(a);
    expectNoConflictSurface(b);
  });
});

describe('sync conflict drill: different records', () => {
  it('edits to different items both survive, in either sync order', async () => {
    const { a, b } = await seededWorld();
    stepClock();
    await a.repo.saveItem({ ...(await itemOn(a, 'item_1'))!, title: 'Harbor walk, Ana timing' });
    stepClock();
    await b.repo.saveItem({ ...(await itemOn(b, 'item_2'))!, title: 'Whale museum, Bo timing' });

    await goOnline(b);
    await goOnline(a);
    await goOnline(b);

    for (const device of [a, b]) {
      expect((await itemOn(device, 'item_1'))?.title).toBe('Harbor walk, Ana timing');
      expect((await itemOn(device, 'item_2'))?.title).toBe('Whale museum, Bo timing');
    }
    expectNoConflictSurface(a);
    expectNoConflictSurface(b);
  });

  it('items created independently offline on both devices both survive', async () => {
    const { a, b } = await seededWorld();
    stepClock();
    await a.repo.saveItem(makeItem('item_a_new', 'Northern lights point', 2));
    stepClock();
    await b.repo.saveItem(makeItem('item_b_new', 'Bakery on the high street', 3));

    await goOnline(a);
    await goOnline(b);
    await goOnline(a);

    for (const device of [a, b]) {
      const ids = (await device.repo.listTripItems('trip_drill')).map((i) => i.id).sort();
      expect(ids).toEqual(['item_1', 'item_2', 'item_a_new', 'item_b_new']);
    }
  });

  it('concurrent trip title edits resolve last write wins, like any record', async () => {
    const { a, b } = await seededWorld();
    stepClock();
    await a.repo.saveTrip({ ...(await a.repo.getTrip('trip_drill'))!, title: 'Akureyri in April' });
    stepClock();
    await b.repo.saveTrip({ ...(await b.repo.getTrip('trip_drill'))!, title: 'North Iceland week' });

    await goOnline(a);
    await goOnline(b);
    await goOnline(a);

    expect((await a.repo.getTrip('trip_drill'))?.title).toBe('North Iceland week');
    expect((await b.repo.getTrip('trip_drill'))?.title).toBe('North Iceland week');
  });

  it('append only events from both devices both survive: the log loses nothing', async () => {
    const { server, a, b } = await seededWorld();
    const eventA: ItemEvent = {
      id: 'evt_a_1',
      tripId: 'trip_drill',
      itemId: 'item_1',
      type: 'moved',
      atISO: '2027-04-09T09:00:00Z',
      detail: 'Ana moved the walk earlier',
    };
    const eventB: ItemEvent = {
      id: 'evt_b_1',
      tripId: 'trip_drill',
      itemId: 'item_1',
      type: 'done',
      atISO: '2027-04-09T10:00:00Z',
      detail: 'Bo marked it done',
    };
    stepClock();
    await a.store.put('events', eventA);
    stepClock();
    await b.store.put('events', eventB);

    await goOnline(a);
    await goOnline(b);
    await goOnline(a);

    for (const device of [a, b]) {
      const events = await device.repo.listEvents('trip_drill');
      expect(events.map((e) => e.id).sort()).toEqual(['evt_a_1', 'evt_b_1']);
    }
    expect(server.rows('item_events')).toHaveLength(2);
  });
});

describe('sync conflict drill: delete versus edit', () => {
  it('the later action is a delete: the item is gone everywhere, the edit silently with it', async () => {
    const { server, a, b } = await seededWorld();
    stepClock();
    await a.repo.saveItem({ ...(await itemOn(a, 'item_1'))!, title: 'Edited, then deleted remotely' });
    stepClock();
    await b.store.remove('items', 'item_1');

    await goOnline(a);
    await goOnline(b);
    await goOnline(a);

    expect(await itemOn(a, 'item_1')).toBeNull();
    expect(await itemOn(b, 'item_1')).toBeNull();
    expect(server.row('items', toRemoteId('item_1'))?.deleted).toBe(true);
    expectNoConflictSurface(a);
    expectNoConflictSurface(b);
  });

  it('the later action is an edit: the edit wins and the deleting device gets the item back', async () => {
    const { a, b } = await seededWorld();
    stepClock();
    await a.store.remove('items', 'item_1');
    expect(await itemOn(a, 'item_1')).toBeNull();
    stepClock();
    await b.repo.saveItem({ ...(await itemOn(b, 'item_1'))!, title: 'Kept by the later edit' });

    // Deleter syncs LAST: its older tombstone is retired at push time
    // by the tombstone preflight, and the pull resurrects the item on
    // the device that deleted it. The delete is silently undone.
    await goOnline(b);
    await goOnline(a);
    await goOnline(b);

    expect((await itemOn(a, 'item_1'))?.title).toBe('Kept by the later edit');
    expect((await itemOn(b, 'item_1'))?.title).toBe('Kept by the later edit');
    expectNoConflictSurface(a);
    expectNoConflictSurface(b);
  });

  it('exact stamp tie between a delete and an edit: delete wins (deleter syncs first)', async () => {
    const { a, b } = await seededWorld();
    // Frozen clock: delete and edit carry the identical stamp.
    await a.repo.saveItem({ ...(await itemOn(a, 'item_1'))!, title: 'Edit at the tied stamp' });
    await b.store.remove('items', 'item_1');

    await goOnline(b);
    await goOnline(a);
    await goOnline(b);

    expect(await itemOn(a, 'item_1')).toBeNull();
    expect(await itemOn(b, 'item_1')).toBeNull();
  });

  it('exact stamp tie between a delete and an edit: delete wins (editor syncs first)', async () => {
    const { server, a, b } = await seededWorld();
    await a.repo.saveItem({ ...(await itemOn(a, 'item_1'))!, title: 'Edit at the tied stamp' });
    await b.store.remove('items', 'item_1');

    await goOnline(a);
    await goOnline(b);
    await goOnline(a);

    expect(await itemOn(a, 'item_1')).toBeNull();
    expect(await itemOn(b, 'item_1')).toBeNull();
    expect(server.row('items', toRemoteId('item_1'))?.deleted).toBe(true);
  });

  it('deleting a day on one device does not cascade: an item edited on the other survives, pointing at the gone day', async () => {
    const { a, b } = await seededWorld();
    stepClock();
    await a.repo.removeDay('day_1');
    stepClock();
    await b.repo.saveItem({ ...(await itemOn(b, 'item_1'))!, title: 'Orphaned by the day delete' });

    await goOnline(a);
    await goOnline(b);
    await goOnline(a);

    for (const device of [a, b]) {
      expect(await device.repo.listDays('trip_drill')).toEqual([]);
      const orphan = await itemOn(device, 'item_1');
      expect(orphan?.title).toBe('Orphaned by the day delete');
      expect(orphan?.dayId).toBe('day_1');
    }
  });
});

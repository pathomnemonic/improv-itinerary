import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import { MemorySyncState, SupabaseStore } from '../src/services/supabase-store';
import type { AuthListener, AuthService, AuthUser } from '../src/services/auth';
import { toRemoteId } from '../src/services/id-map';
import type { Item } from '../src/core/types';

// Phase C of docs/sync-columns-plan.md: the client writes typed columns beside the payload.
// Fictional data. The fake server can be told it does not know the new columns (the migration is not
// applied) and answers like PostgREST does: PGRST204.

type Row = Record<string, unknown> & { id: string; synced_at: string };
const ENVELOPE = new Set(['id', 'trip_id', 'payload', 'updated_at', 'updated_by', 'deleted', 'synced_at']);

class Query implements PromiseLike<{ data: Row[] | null; error: null }> {
  private inFilter: string[] | null = null;
  private cursor: { syncedAt: string; id: string } | null = null;
  constructor(private readonly s: Server, private readonly t: string) {}
  select(cols?: string): this { this.s.lastSelect = cols ?? ''; return this; }
  in(_c: string, v: string[]): this { this.inFilter = v; return this; }
  order(): this { return this; }
  limit(): this { return this; }
  or(e: string): this {
    const m = /synced_at\.gt\.([^,]+),and\(synced_at\.eq\.([^,]+),id\.gt\.([^)]*)\)/.exec(e);
    if (m) this.cursor = { syncedAt: m[1], id: m[3] };
    return this;
  }
  upsert(body: Record<string, unknown>) {
    return Promise.resolve(this.s.upsert(this.t, body));
  }
  then<A = { data: Row[] | null; error: null }, B = never>(f?: ((v: { data: Row[] | null; error: null }) => A | PromiseLike<A>) | null, r?: ((e: unknown) => B | PromiseLike<B>) | null) {
    let rows = this.s.rows(this.t);
    if (this.inFilter) rows = rows.filter((x) => this.inFilter!.includes(x.id));
    if (this.cursor) { const c = this.cursor; rows = rows.filter((x) => x.synced_at > c.syncedAt || (x.synced_at === c.syncedAt && x.id > c.id)); }
    rows = [...rows].sort((a, b) => a.synced_at.localeCompare(b.synced_at) || a.id.localeCompare(b.id));
    return Promise.resolve({ data: rows, error: null }).then(f, r);
  }
}

class Server {
  tables = new Map<string, Map<string, Row>>();
  clock = 0;
  columnsKnown = true;
  lastSelect = '';
  pushedBodies: Record<string, unknown>[] = [];
  from(t: string): Query { return new Query(this, t); }
  rows(t: string): Row[] { return [...(this.tables.get(t)?.values() ?? [])]; }
  row(t: string, id: string): Row | undefined { return this.tables.get(t)?.get(id); }
  upsert(t: string, body: Record<string, unknown>): { error: { code: string; message: string } | null } {
    this.pushedBodies.push(body);
    if (!this.columnsKnown) {
      const extra = Object.keys(body).find((k) => !ENVELOPE.has(k));
      if (extra) return { error: { code: 'PGRST204', message: `Could not find the '${extra}' column of '${t}' in the schema cache` } };
    }
    let tab = this.tables.get(t);
    if (!tab) this.tables.set(t, (tab = new Map()));
    this.clock++;
    tab.set(String(body.id), { ...(tab.get(String(body.id)) ?? {}), ...(body as Row), synced_at: new Date(Date.UTC(2027, 5, 1) + this.clock * 1000).toISOString() });
    return { error: null };
  }
}

const USER: AuthUser = { id: '22222222-2222-4222-8222-222222222222', email: 'traveller@example.com', displayName: null, avatarUrl: null, provider: 'email' };
class Auth implements AuthService {
  private user: AuthUser | null = null;
  private ls = new Set<AuthListener>();
  async init() {}
  currentUser() { return this.user; }
  async signInWithMagicLink() {} async signInWithPassword() {} async signUpWithPassword() {}
  async signInWithApple() {} async handleAuthRedirect() { return false; } async signInWithGoogle() {}
  async signOut() { this.setUser(null); }
  onAuthStateChange(l: AuthListener) { this.ls.add(l); return () => this.ls.delete(l); }
  setUser(u: AuthUser | null) { this.user = u; for (const l of this.ls) l(u); }
}

const realNow = Date.now;
let now = Date.UTC(2027, 0, 10, 12, 0, 0);
beforeEach(() => { now = Date.UTC(2027, 0, 10, 12, 0, 0); Date.now = () => now; });
afterEach(() => { Date.now = realNow; });
const step = () => { now += 60_000; };
const tick = (ms = 10) => new Promise((r) => setTimeout(r, ms));

async function device(server: Server, writeColumns: boolean) {
  const local = new MemoryStore();
  await local.init();
  const auth = new Auth();
  const store = new SupabaseStore({ local, client: server as unknown as SupabaseClient, auth, persistence: new MemorySyncState(), debounceMs: 0, retryMs: 5, writeColumns });
  await store.init();
  auth.setUser(USER);
  await tick();
  return { store, repo: new Repo(store) };
}
async function sync(d: { store: SupabaseStore }) { for (let i = 0; i < 3; i++) { await d.store.syncNow(); await tick(5); } }

const trip = { id: 'trip_c', title: 'Coast week', startDate: '2027-04-09', endDate: '2027-04-12', destinations: ['Akureyri'], createdBy: 'ana', createdAtISO: '2027-01-02T00:00:00.000Z' };
const day = { id: 'day_c', tripId: 'trip_c', date: '2027-04-09', title: '', note: '' };
const item = (title: string): Item => ({ id: 'item_c', tripId: 'trip_c', dayId: 'day_c', kind: 'anchor', title, notes: '', startMin: 600, endMin: 720, durationMin: null, leaveByBufferMin: null, conditions: null, booking: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: 0, costAmount: 9.5, costCurrency: 'EUR', createdBy: 'ana', createdAtISO: '2027-01-02T00:00:00.000Z', visibility: 'shared', futureField: { n: 1 } } as Item);

async function seed(d: Awaited<ReturnType<typeof device>>, title = 'Harbor walk') {
  step(); await d.repo.saveTrip(trip);
  step(); await d.repo.saveDay(day);
  step(); await d.repo.saveItem(item(title));
}

describe('phase C dual write', () => {
  it('is off by default: only envelope keys are sent', async () => {
    const server = new Server();
    const a = await device(server, false);
    await seed(a); await sync(a);
    expect(server.pushedBodies.length).toBeGreaterThan(0);
    for (const b of server.pushedBodies) expect(Object.keys(b).every((k) => ENVELOPE.has(k))).toBe(true);
  });

  it('on: writes typed columns, extras and client_id beside the full payload', async () => {
    const server = new Server();
    const a = await device(server, true);
    await seed(a); await sync(a);
    const row = server.row('items', toRemoteId('item_c'))!;
    expect(row.client_id).toBe('item_c');
    expect(row.day_id).toBe(toRemoteId('day_c'));
    expect(row.title).toBe('Harbor walk');
    expect(row.start_min).toBe(600);
    expect(row.cost_amount).toBe(9.5);
    expect(row.extras).toEqual({ futureField: { n: 1 } });
    expect((row.payload as { title: string; dayId: string }).dayId).toBe('day_c');
    expect(server.row('trips', toRemoteId('trip_c'))!.start_date).toBe('2027-04-09');
  });

  it('a second device pulls the same records and the columns agree with the payload', async () => {
    const server = new Server();
    const a = await device(server, true);
    const b = await device(server, true);
    await seed(a); await sync(a); await sync(b);
    const got = (await b.repo.listTripItems('trip_c'))[0];
    expect(got.title).toBe('Harbor walk');
    expect(got.dayId).toBe('day_c');
    expect(b.store.columnAgreement().checked).toBeGreaterThan(0);
    expect(b.store.columnAgreement().mismatched).toBe(0);
    expect(server.lastSelect).toBe('*');
  });

  it('a payload only writer leaves columns stale: payload stays the truth and the mismatch is counted', async () => {
    const server = new Server();
    const a = await device(server, true);
    const old = await device(server, false);
    const b = await device(server, true);
    await seed(a); await sync(a); await sync(old);
    step();
    await old.repo.saveItem({ ...(await old.repo.listTripItems('trip_c'))[0], title: 'Harbor walk at dusk' });
    await sync(old);
    await sync(b);
    expect((await b.repo.listTripItems('trip_c'))[0].title).toBe('Harbor walk at dusk');
    expect(b.store.columnAgreement().mismatched).toBeGreaterThan(0);
  });

  it('server without the columns: falls back to payload only, nothing is lost or quarantined', async () => {
    const server = new Server();
    server.columnsKnown = false;
    const a = await device(server, true);
    await seed(a); await sync(a);
    const row = server.row('items', toRemoteId('item_c'))!;
    expect((row.payload as { title: string }).title).toBe('Harbor walk');
    expect(row.client_id).toBeUndefined();
    expect(a.store.pendingOutboxCount()).toBe(0);
    expect(a.store.quarantinedOutboxCount()).toBe(0);
    const before = server.pushedBodies.length;
    step(); await a.repo.saveItem(item('Harbor walk 2')); await sync(a);
    // after the first refusal the columns are not sent again
    expect(server.pushedBodies.slice(before).every((b) => Object.keys(b).every((k) => ENVELOPE.has(k)))).toBe(true);
  });
});

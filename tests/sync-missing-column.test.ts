import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { MemoryStore } from '../src/services/store';
import { MemorySyncState, SupabaseStore } from '../src/services/supabase-store';
import type { AuthListener, AuthService, AuthUser } from '../src/services/auth';
import type { Trip } from '../src/core/types';

// L8 (debug pass Dec 20): a codec column that ships ahead of its migration
// must degrade to payload only sync, not fail the whole collection.

const USER: AuthUser = { id: '11111111-1111-4111-8111-111111111111', email: 'traveller@example.com', displayName: null, avatarUrl: null, provider: 'email' };

class FakeAuth implements AuthService {
  private user: AuthUser | null = null;
  private listeners = new Set<AuthListener>();
  async init(): Promise<void> {}
  currentUser() { return this.user; }
  async signInWithMagicLink(): Promise<void> {}
  async signInWithPassword(): Promise<void> {}
  async signUpWithPassword(): Promise<void> {}
  async signInWithGoogle(): Promise<void> {}
  async signInWithApple(): Promise<void> {}
  async handleAuthRedirect(): Promise<boolean> { return false; }
  async signOut(): Promise<void> { this.setUser(null); }
  onAuthStateChange(l: AuthListener) { this.listeners.add(l); return () => this.listeners.delete(l); }
  setUser(u: AuthUser | null) { this.user = u; for (const l of this.listeners) l(u); }
}

const MISSING = { code: 'PGRST204', message: "Could not find the 'client_id' column" };

class Query implements PromiseLike<{ data: unknown[]; error: unknown }> {
  private columns = '';
  constructor(private c: Client, private table: string) {}
  select(cols: string) { this.columns = cols; return this; }
  in() { return this; }
  order() { return this; }
  limit() { return this; }
  or() { return this; }
  async upsert(body: Record<string, unknown>) {
    this.c.upserts.push({ table: this.table, body });
    if ('client_id' in body) return { error: MISSING };
    this.c.rows.push({ ...body, synced_at: '2027-01-01T00:00:0' + this.c.rows.length + 'Z' });
    return { error: null };
  }
  then<A, B>(f?: ((v: { data: unknown[]; error: unknown }) => A | PromiseLike<A>) | null, r?: ((e: unknown) => B | PromiseLike<B>) | null) {
    this.c.selects.push(this.columns);
    const result = this.columns.includes('client_id') ? { data: [], error: MISSING } : { data: this.c.rows.filter(() => this.table === 'trips'), error: null };
    return Promise.resolve(result).then(f, r);
  }
}
class Client {
  rows: Record<string, unknown>[] = [];
  selects: string[] = [];
  upserts: Array<{ table: string; body: Record<string, unknown> }> = [];
  from(table: string) { return new Query(this, table); }
}

const trip: Trip = { id: 'trip_abc', title: 'Lisbon long weekend', startDate: '2027-03-12', endDate: '2027-03-15', destinations: ['Lisbon'], createdBy: 'maya', createdAtISO: '2026-11-28T00:00:00Z' };

describe('missing codec column', () => {
  it('a push retries with the envelope only and a pull selects envelope columns afterwards', async () => {
    const client = new Client();
    const local = new MemoryStore();
    await local.init();
    const auth = new FakeAuth();
    const remote = new SupabaseStore({ local, client: client as unknown as SupabaseClient, auth, persistence: new MemorySyncState(), debounceMs: 60_000, retryMs: 5 });
    auth.setUser(USER);
    await remote.init();
    await remote.put('trips', trip);
    await remote.syncNow();
    // the pull named the codec columns once, was refused, and the push then carried the payload only
    expect(client.rows.some((r) => (r.payload as { id?: string } | null)?.id === 'trip_abc')).toBe(true);
    // pulls named the codec columns once, then fell back to the envelope list
    expect(client.selects[0]).toContain('client_id');
    expect(client.upserts.every((u) => !('client_id' in u.body))).toBe(true);
    const last = client.selects[client.selects.length - 1];
    expect(last).not.toContain('client_id');
  });
});

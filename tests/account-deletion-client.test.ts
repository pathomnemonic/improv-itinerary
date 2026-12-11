import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SupabaseAuthService } from '../src/services/auth';

// The client half of "Delete my account": app data first, then the delete-account function, then a local
// sign out. Account deletion is siloed per app, so the outcome says whether the shared sign in went too.

function setup(opts: { providers?: string[]; fn?: { data?: unknown; error?: unknown }; rpcError?: unknown; appleCancel?: boolean; native?: boolean }) {
  const log: string[] = [];
  let invoked: unknown = null;
  const client = {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      getUser: async () => ({ data: { user: { id: 'u1', identities: (opts.providers ?? ['email']).map((p) => ({ provider: p })) } }, error: null }),
      signOut: async (a?: unknown) => {
        log.push('signOut:' + JSON.stringify(a));
        return { error: null };
      },
    },
    rpc: async (name: string) => {
      log.push('rpc:' + name);
      return { error: opts.rpcError ?? null };
    },
    functions: {
      invoke: async (name: string, o: { body: unknown }) => {
        log.push('invoke:' + name);
        invoked = o.body;
        return { data: opts.fn?.data ?? { outcome: 'deleted' }, error: opts.fn?.error ?? null };
      },
    },
  } as unknown as SupabaseClient;
  const svc = new SupabaseAuthService({
    client,
    redirectTo: 'x://y',
    nativeAppleAvailable: () => opts.native ?? false,
    authorizeWithApple: async () => {
      log.push('apple');
      if (opts.appleCancel) throw new Error('cancel');
      return { identityToken: 't', nonce: 'n', authorizationCode: 'FRESH' };
    },
    isAppleCancel: () => !!opts.appleCancel,
  });
  return { svc, log, invoked: () => invoked };
}

describe('account deletion, client side', () => {
  it('deletes app data, calls the function, then signs out locally', async () => {
    const { svc, log, invoked } = setup({});
    expect(await svc.deleteMyAppData()).toBe('deleted');
    expect(log).toEqual(['rpc:delete_my_app_data', 'invoke:delete-account', 'signOut:{"scope":"local"}']);
    expect(invoked()).toEqual({ appleAuthorizationCode: '' });
  });
  it('re-confirms with Apple first and passes the fresh code', async () => {
    const { svc, log, invoked } = setup({ providers: ['apple'], native: true });
    await svc.deleteMyAppData();
    expect(log.slice(0, 2)).toEqual(['apple', 'rpc:delete_my_app_data']);
    expect(invoked()).toEqual({ appleAuthorizationCode: 'FRESH' });
  });
  it('a cancelled Apple confirmation changes nothing', async () => {
    const { svc, log } = setup({ providers: ['apple'], native: true, appleCancel: true });
    await expect(svc.deleteMyAppData()).rejects.toThrow(/Nothing was changed/);
    expect(log).toEqual(['apple']);
  });
  it('reports a kept shared sign in and a kept Apple sign in as they are', async () => {
    expect(await setup({ fn: { data: { outcome: 'kept-shared' } } }).svc.deleteMyAppData()).toBe('kept-shared');
    expect(await setup({ fn: { data: { outcome: 'kept-needs-apple' } } }).svc.deleteMyAppData()).toBe('kept-needs-apple');
  });
  it('fails without signing out when the app data step or the function fails, or the reply is unknown', async () => {
    const a = setup({ rpcError: new Error('no') });
    await expect(a.svc.deleteMyAppData()).rejects.toBeTruthy();
    expect(a.log).toEqual(['rpc:delete_my_app_data']);
    const b = setup({ fn: { error: new Error('503') } });
    await expect(b.svc.deleteMyAppData()).rejects.toBeTruthy();
    expect(b.log.some((l) => l.startsWith('signOut'))).toBe(false);
    const c = setup({ fn: { data: { outcome: 'weird' } } });
    await expect(c.svc.deleteMyAppData()).rejects.toThrow(/did not complete/);
  });
});

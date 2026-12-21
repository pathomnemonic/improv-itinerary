import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decideGrant, type DecideInput } from '../supabase/functions/improv-iap-verify/decide';

// The purchase checks, pinned (debug pass C1, C2, H6). The decision is pure;
// index.ts only fetches from Apple and writes the result.

const NOW = Date.UTC(2027, 0, 10);
const USER = '11111111-2222-3333-4444-555555555555';
const OTHER = '99999999-2222-3333-4444-555555555555';

function input(tx: Record<string, unknown>, over: Partial<DecideInput> = {}): DecideInput {
  return {
    txPayload: {
      bundleId: 'com.improvitinerary.app',
      productId: 'com.improvitinerary.app.pro.monthly',
      originalTransactionId: '2000000123456',
      environment: 'Production',
      expiresDate: NOW + 30 * 86400000,
      appAccountToken: USER,
      ...tx,
    },
    userId: USER,
    productId: 'com.improvitinerary.app.pro.monthly',
    bundleId: 'com.improvitinerary.app',
    nowMs: NOW,
    allowSandbox: true,
    requireAccountToken: true,
    ...over,
  };
}

describe('purchase decision', () => {
  it('grants a live purchase bound to this account, setting the expiry Apple sent', () => {
    const d = decideGrant(input({}));
    expect(d).toMatchObject({
      kind: 'grant',
      plan: 'monthly',
      source: 'apple',
      environment: 'Production',
      originalTransactionId: '2000000123456',
      untilIso: new Date(NOW + 30 * 86400000).toISOString(),
    });
  });

  it('the same transaction decides the same expiry every time (nothing re-extends)', () => {
    expect(decideGrant(input({}))).toEqual(decideGrant(input({})));
  });

  it('a transaction bound to another account is refused (C2)', () => {
    const d = decideGrant(input({ appAccountToken: OTHER }));
    expect(d).toMatchObject({ kind: 'reject', status: 403 });
  });

  it('compares the account token case-insensitively', () => {
    expect(decideGrant(input({ appAccountToken: USER.toUpperCase() })).kind).toBe('grant');
  });

  it('a transaction with no account token is refused by default (C2)', () => {
    const tx = input({});
    delete (tx.txPayload as Record<string, unknown>).appAccountToken;
    expect(decideGrant(tx)).toMatchObject({ kind: 'reject', status: 403 });
  });

  it('a missing token is accepted only when the deployment turns the requirement off', () => {
    const tx = input({}, { requireAccountToken: false });
    delete (tx.txPayload as Record<string, unknown>).appAccountToken;
    expect(decideGrant(tx).kind).toBe('grant');
  });

  it('sandbox is granted while allowed, and labelled so it can be told apart (H6)', () => {
    expect(decideGrant(input({ environment: 'Sandbox' }))).toMatchObject({ kind: 'grant', source: 'apple-sandbox', environment: 'Sandbox' });
  });

  it('sandbox is refused once the deployment stops allowing it (H6)', () => {
    expect(decideGrant(input({ environment: 'Sandbox' }, { allowSandbox: false }))).toMatchObject({ kind: 'reject' });
    expect(decideGrant(input({ environment: 'Production' }, { allowSandbox: false })).kind).toBe('grant');
  });

  it('the wrong app or product is refused', () => {
    expect(decideGrant(input({ bundleId: 'com.other.app' })).kind).toBe('reject');
    expect(decideGrant(input({ productId: 'com.improvitinerary.app.pro.annual' })).kind).toBe('reject');
  });

  it('an expired or revoked purchase grants nothing', () => {
    expect(decideGrant(input({ expiresDate: NOW - 1 }))).toEqual({ kind: 'not_valid', revoked: false });
    expect(decideGrant(input({ revocationDate: NOW - 5 }))).toEqual({ kind: 'not_valid', revoked: true });
  });

  it('an annual product is the annual plan', () => {
    const d = decideGrant(input({ productId: 'com.improvitinerary.app.pro.annual' }, { productId: 'com.improvitinerary.app.pro.annual' }));
    expect(d).toMatchObject({ kind: 'grant', plan: 'annual' });
  });
});

describe('purchase function contract with the database (C1)', () => {
  const fn = readFileSync('supabase/functions/improv-iap-verify/index.ts', 'utf8');
  const sql = readFileSync('supabase/migrations/2026-12-21-iap-purchase-binding.sql', 'utf8');

  const sqlParams = (() => {
    const m = /function daybench\.pro_apply_purchase\(([\s\S]*?)\)\s*returns/.exec(sql);
    return (m ? m[1] : '').split(',').map((p) => p.trim().split(/\s+/)[0]).filter(Boolean);
  })();
  const rpcKeys = (() => {
    const m = /admin\.rpc\('pro_apply_purchase',\s*\{([\s\S]*?)\}\)/.exec(fn);
    return (m ? m[1] : '').split('\n').map((l) => /^\s*(p_\w+):/.exec(l)?.[1]).filter(Boolean) as string[];
  })();

  it('the function calls pro_apply_purchase with exactly the database function parameters', () => {
    expect(sqlParams.length).toBeGreaterThan(5);
    expect([...rpcKeys].sort()).toEqual([...sqlParams].sort());
  });

  it('never calls the old pro_grant with arguments it does not have', () => {
    expect(fn).not.toContain("rpc('pro_grant'");
  });

  it('the database function sets the expiry and never adds days', () => {
    expect(sql).toContain('greatest(e.until, excluded.until)');
    expect(sql).not.toContain('make_interval');
  });

  it('binds each transaction to one account and refuses a second claimant', () => {
    expect(sql).toContain('original_transaction_id text primary key');
    expect(sql).toContain("'bound_elsewhere'");
  });

  it('is callable by the service role only', () => {
    expect(sql).toMatch(/revoke execute on function daybench\.pro_apply_purchase[\s\S]*from public, anon, authenticated/);
    expect(sql).toMatch(/grant execute on function daybench\.pro_apply_purchase[\s\S]*to service_role/);
  });
});

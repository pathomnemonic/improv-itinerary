import { describe, expect, it, beforeEach } from 'vitest';
import { createIap, type IapPlugin } from '../src/services/iap';
import { ProController } from '../src/services/pro-controller';
import { SupabaseProService, PRO_PRODUCT_IDS, SIGNED_OUT_PRO, type ProService, type ProState, type PurchaseResult } from '../src/services/pro';
import { clearEntitlementCache } from '../src/services/pro-entitlement-cache';

// The client half of the purchase fixes: the account id rides with the order
// (C2), a failed verification is told to the traveler (M2), and Restore tries
// every product with a receipt (M1).

const MONTHLY = PRO_PRODUCT_IDS[0];
const ANNUAL = PRO_PRODUCT_IDS[1];
const ACTIVE: ProState = { active: true, signedIn: true, until: '2027-02-01T00:00:00Z', plan: 'annual', source: 'apple' };
const INACTIVE: ProState = { ...SIGNED_OUT_PRO, signedIn: true };

class Fake implements ProService {
  orderedFor: string | undefined | null = null;
  receipts: Record<string, string | null> = { [MONTHLY]: null, [ANNUAL]: null };
  verifies: Record<string, ProState> = {};
  verified: string[] = [];
  failure: string | null = null;
  async myPro(): Promise<ProState> { return this.verifies.__server ?? INACTIVE; }
  async products() { return []; }
  async purchase(_id: string, accountId?: string): Promise<PurchaseResult> { this.orderedFor = accountId; return { ok: true }; }
  async restore(): Promise<PurchaseResult> { return { ok: true }; }
  receipt(id: string) { return this.receipts[id] ?? null; }
  owned() { return false; }
  async verifyAndSync(id: string): Promise<ProState> { this.verified.push(id); return this.verifies[id] ?? INACTIVE; }
  verifyFailure() { return this.failure; }
}

beforeEach(() => clearEntitlementCache());

describe('purchase is bound to the signed-in account (C2)', () => {
  it('passes the account id with the order', async () => {
    const svc = new Fake();
    svc.receipts[MONTHLY] = 'tx-1000'; svc.verifies[MONTHLY] = ACTIVE;
    const ctrl = new ProController(svc, null, () => 'user-1');
    const r = await ctrl.purchase(MONTHLY);
    expect(r.ok).toBe(true);
    expect(svc.orderedFor).toBe('user-1');
  });

  it('takes no payment when nobody is signed in', async () => {
    const svc = new Fake();
    const ctrl = new ProController(svc, null, () => null);
    const r = await ctrl.purchase(MONTHLY);
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/sign in/i);
    expect(svc.orderedFor).toBeNull(); // purchase() was never reached
  });

  it('the store order carries the account id as applicationUsername, unhashed', async () => {
    const seen: { data?: { applicationUsername?: string } }[] = [];
    let finished: ((t: { products: { id: string }[]; finish(): void }) => void) | null = null;
    const plugin = {
      store: {
        obfuscator: undefined as unknown,
        register() {},
        when() { return { approved() { return { finished(fn: typeof finished) { finished = fn; } }; } }; },
        initialize: async () => null,
        get: () => ({ offers: [{ pricingPhases: [] }], getOffer: () => ({ pricingPhases: [] }) }),
        owned: () => false,
        order: async (_o: unknown, data?: { applicationUsername?: string }) => {
          seen.push({ data });
          queueMicrotask(() => finished?.({ products: [{ id: MONTHLY }], finish() {} }));
          return undefined;
        },
        restorePurchases: async () => undefined,
        manageSubscriptions: async () => {},
      },
      ProductType: { PAID_SUBSCRIPTION: 1, NON_CONSUMABLE: 2, CONSUMABLE: 3 },
      Platform: { APPLE_APPSTORE: 'a', GOOGLE_PLAY: 'g' },
    } as unknown as IapPlugin;
    const iap = createIap({ loadPlugin: async () => plugin, platform: 'ios' });
    iap.add([{ id: MONTHLY, kind: 'subscription' }]);
    const r = await iap.order(MONTHLY, 'user-1');
    expect(r.ok).toBe(true);
    expect(seen[0].data).toEqual({ applicationUsername: 'user-1' });
    expect(plugin.store.obfuscator).toBe('disabled');
  });
});

describe('a paid purchase that could not be confirmed is not a success (M2)', () => {
  it('purchase reports the failure and keeps a notice', async () => {
    const svc = new Fake();
    svc.receipts[MONTHLY] = 'tx-1000'; svc.failure = 'Your purchase went through, but we could not confirm it yet.';
    const ctrl = new ProController(svc, null, () => 'user-1');
    const r = await ctrl.purchase(MONTHLY);
    expect(r.ok).toBe(false);
    expect(r.message).toContain('could not confirm');
    expect(ctrl.notice).toContain('could not confirm');
  });

  it('SupabaseProService surfaces an HTTP error the function returned', async () => {
    const svc = new SupabaseProService(
      { rpc: async () => ({ data: null, error: { message: 'x' } }) },
      { invoke: async () => ({ data: null, error: { context: { status: 500 } } }) },
      null,
    );
    await svc.verifyAndSync(MONTHLY, 'tx-1000');
    expect(svc.verifyFailure()).toMatch(/could not confirm/i);
  });

  it('names a purchase that belongs to another account', async () => {
    const svc = new SupabaseProService(
      { rpc: async () => ({ data: null, error: { message: 'x' } }) },
      { invoke: async () => ({ data: null, error: { context: { status: 403 } } }) },
      null,
    );
    await svc.verifyAndSync(MONTHLY, 'tx-1000');
    expect(svc.verifyFailure()).toMatch(/different account/i);
  });

  it('a clean verification leaves no failure', async () => {
    const svc = new SupabaseProService(
      { rpc: async () => ({ data: null, error: { message: 'x' } }) },
      { invoke: async () => ({ data: { ok: true }, error: null }) },
      null,
    );
    await svc.verifyAndSync(MONTHLY, 'tx-1000');
    expect(svc.verifyFailure()).toBeNull();
  });
});

describe('Restore tries every product with a receipt (M1)', () => {
  it('a stale monthly does not hide a live annual', async () => {
    const svc = new Fake();
    svc.receipts[MONTHLY] = 'tx-old'; svc.receipts[ANNUAL] = 'tx-new';
    svc.verifies[MONTHLY] = INACTIVE; svc.verifies[ANNUAL] = ACTIVE;
    const ctrl = new ProController(svc, null, () => 'user-1');
    const r = await ctrl.restore();
    expect(r.ok).toBe(true);
    expect(svc.verified).toEqual([MONTHLY, ANNUAL]);
    expect(ctrl.state.active).toBe(true);
  });

  it('stops once Pro is on', async () => {
    const svc = new Fake();
    svc.receipts[MONTHLY] = 'tx-a'; svc.receipts[ANNUAL] = 'tx-b';
    svc.verifies[MONTHLY] = ACTIVE;
    const ctrl = new ProController(svc, null, () => 'user-1');
    await ctrl.restore();
    expect(svc.verified).toEqual([MONTHLY]);
  });

  it('restore that verifies nothing says so', async () => {
    const svc = new Fake();
    svc.receipts[MONTHLY] = 'tx-a'; svc.failure = 'Your purchase went through, but we could not confirm it yet.';
    const ctrl = new ProController(svc, null, () => 'user-1');
    const r = await ctrl.restore();
    expect(r.ok).toBe(false);
    expect(ctrl.notice).toBeTruthy();
  });

  it('with nothing to restore the result is unchanged', async () => {
    const svc = new Fake();
    const ctrl = new ProController(svc, null, () => 'user-1');
    const r = await ctrl.restore();
    expect(r.ok).toBe(true);
    expect(ctrl.state).toMatchObject({ active: false });
    expect(SIGNED_OUT_PRO.active).toBe(false);
  });
});

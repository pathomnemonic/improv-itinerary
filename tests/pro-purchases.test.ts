import { describe, expect, it, vi } from 'vitest';
import { cadenceOf, planOptions, purchaseFailureKind, renewalNote, storeName, PRO_MONTHLY_ID, PRO_YEARLY_ID, type StoreProduct } from '../src/core/pro-offer';
import { NativePurchaseService, NoPurchaseService, type PurchaseProof, type PurchaseService } from '../src/services/purchases';
import { ProPurchases, verifyViaFunctions, type VerifyReply, type VerifyTransport } from '../src/services/pro-purchases';
import { SIGNED_OUT_PRO, type ProService, type ProState } from '../src/services/pro';

const USER = '8b1f0c3e-5d2a-4c61-9a0e-1b2c3d4e5f60';
const monthly: StoreProduct = { id: PRO_MONTHLY_ID, title: 'Pro monthly', price: 3.99, priceString: '$3.99', currencyCode: 'USD' };
const yearly: StoreProduct = { id: PRO_YEARLY_ID, title: 'Pro yearly', price: 29.99, priceString: '$29.99', currencyCode: 'USD' };
const ON: ProState = { active: true, signedIn: true, until: '2027-01-01T00:00:00Z', plan: 'pro', source: 'apple' };
const OFF: ProState = { active: false, signedIn: true, until: null, plan: null, source: null };

describe('pro offer (pure)', () => {
  it('knows which product is which cadence', () => {
    expect(cadenceOf(PRO_MONTHLY_ID)).toBe('month');
    expect(cadenceOf(PRO_YEARLY_ID)).toBe('year');
    expect(cadenceOf('com.other')).toBeNull();
  });

  it('orders plans monthly then yearly and computes an honest saving from the store prices', () => {
    const plans = planOptions([yearly, monthly]);
    expect(plans.map((p) => p.name)).toEqual(['Monthly', 'Yearly']);
    expect(plans[0].priceString).toBe('$3.99');
    expect(plans[1].saving).toBe('Save 37% against paying monthly');
    expect(plans[1].perMonth).toMatch(/2\.50/);
  });

  it('shows no saving when it is small or the currencies differ, and ignores unknown products', () => {
    expect(planOptions([monthly, { ...yearly, price: 47 }])[1].saving).toBeNull();
    expect(planOptions([monthly, { ...yearly, currencyCode: 'EUR' }])[1].saving).toBeNull();
    expect(planOptions([{ ...monthly, id: 'com.other' }])).toEqual([]);
  });

  it('states the renewal terms per store, with the price and how to cancel', () => {
    const [m] = planOptions([monthly]);
    const apple = renewalNote(m, 'ios');
    expect(apple).toContain('Apple ID');
    expect(apple).toContain('every month at $3.99');
    expect(apple).toContain('at least 24 hours');
    expect(apple).toContain('Cancel any time');
    const play = renewalNote(m, 'android');
    expect(play).toContain('Google Play');
    expect(play).toContain('Subscriptions');
  });

  it('sorts store errors', () => {
    expect(purchaseFailureKind({ code: 'USER_CANCELED' })).toBe('cancelled');
    expect(purchaseFailureKind(new Error('The operation was cancelled by the user (1001)'))).toBe('cancelled');
    expect(purchaseFailureKind({ code: 'PURCHASE_PENDING' })).toBe('pending');
    expect(purchaseFailureKind(new Error('Ask to Buy is pending'))).toBe('pending');
    expect(purchaseFailureKind(new Error('network down'))).toBe('other');
  });

  it('names the store by where it was bought, else by this device', () => {
    expect(storeName('apple', 'web')).toBe('App Store');
    expect(storeName('google', 'ios')).toBe('Google Play');
    expect(storeName('manual', 'ios')).toBeNull();
    expect(storeName(null, 'android')).toBe('Google Play');
  });
});

function fakePlugin(over: Record<string, unknown> = {}) {
  const listeners: Array<(t: unknown) => void> = [];
  const plugin = {
    getProducts: vi.fn(async () => ({
      products: [
        { identifier: PRO_YEARLY_ID, title: 'Y', price: 29.99, priceString: '$29.99', currencyCode: 'USD', planIdentifier: 'yearly', offerToken: 'base', offerId: null },
        { identifier: PRO_YEARLY_ID, title: 'Y promo', price: 9.99, priceString: '$9.99', currencyCode: 'USD', planIdentifier: 'yearly', offerToken: 'promo', offerId: 'promo' },
        { identifier: PRO_MONTHLY_ID, title: 'M', price: 3.99, priceString: '$3.99', currencyCode: 'USD' },
        { identifier: 'com.improvitinerary.app.coins', title: 'C', price: 1, priceString: '$1', currencyCode: 'USD' },
      ],
    })),
    purchaseProduct: vi.fn(async () => ({ transactionId: '2000000111', productIdentifier: PRO_MONTHLY_ID, purchaseToken: 'gp-token' })),
    restorePurchases: vi.fn(async () => undefined),
    getPurchases: vi.fn(async () => ({
      purchases: [
        { transactionId: 'old', productIdentifier: PRO_MONTHLY_ID, isActive: true, expirationDate: '2026-12-20T00:00:00Z' },
        { transactionId: 'new', productIdentifier: PRO_YEARLY_ID, isActive: true, expirationDate: '2027-12-20T00:00:00Z' },
        { transactionId: 'dead', productIdentifier: PRO_MONTHLY_ID, isActive: false },
        { transactionId: 'refunded', productIdentifier: PRO_MONTHLY_ID, isActive: true, revocationDate: '2026-12-01T00:00:00Z' },
        { transactionId: 'other', productIdentifier: 'com.other', isActive: true },
      ],
    })),
    manageSubscriptions: vi.fn(async () => undefined),
    isBillingSupported: vi.fn(async () => ({ isBillingSupported: true })),
    addListener: vi.fn(async (_e: string, fn: (t: unknown) => void) => {
      listeners.push(fn);
      return { remove: vi.fn(async () => undefined) };
    }),
    ...over,
  };
  return { plugin, listeners };
}

describe('NativePurchaseService', () => {
  it('lists only Pro products, preferring the plain base plan, with the store price text', async () => {
    const { plugin } = fakePlugin();
    const svc = new NativePurchaseService(plugin as never, 'android');
    const products = await svc.products();
    expect(products.map((p) => p.id).sort()).toEqual([PRO_MONTHLY_ID, PRO_YEARLY_ID].sort());
    const y = products.find((p) => p.id === PRO_YEARLY_ID)!;
    expect(y.priceString).toBe('$29.99');
    expect(y.offerToken).toBe('base');
    expect(plugin.getProducts).toHaveBeenCalledWith({ productIdentifiers: [PRO_MONTHLY_ID, PRO_YEARLY_ID], productType: 'subs' });
  });

  it('buys with the account id as the store account tag and returns an Apple proof on iOS', async () => {
    const { plugin } = fakePlugin();
    const svc = new NativePurchaseService(plugin as never, 'ios');
    const proof = await svc.purchase(monthly, USER);
    expect(proof).toEqual({ store: 'apple', transactionId: '2000000111' });
    expect(plugin.purchaseProduct).toHaveBeenCalledWith(expect.objectContaining({ productIdentifier: PRO_MONTHLY_ID, productType: 'subs', appAccountToken: USER, autoAcknowledgePurchases: true }));
  });

  it('returns a Google purchase token on Android', async () => {
    const { plugin } = fakePlugin();
    const proof = await new NativePurchaseService(plugin as never, 'android').purchase(monthly, USER);
    expect(proof).toEqual({ store: 'google', purchaseToken: 'gp-token' });
  });

  it('current lists live Pro subscriptions newest first, without lapsed, refunded or other products', async () => {
    const { plugin } = fakePlugin();
    const proofs = await new NativePurchaseService(plugin as never, 'ios').current();
    expect(proofs).toEqual([
      { store: 'apple', transactionId: 'new' },
      { store: 'apple', transactionId: 'old' },
    ]);
  });

  it('restore asks the store to sync first, then lists', async () => {
    const { plugin } = fakePlugin();
    const proofs = await new NativePurchaseService(plugin as never, 'ios').restore();
    expect(plugin.restorePurchases).toHaveBeenCalledOnce();
    expect(proofs).toHaveLength(2);
  });

  it('forwards store updates for Pro products only, and stops when asked', async () => {
    const { plugin, listeners } = fakePlugin();
    const svc = new NativePurchaseService(plugin as never, 'ios');
    const seen: PurchaseProof[] = [];
    const stop = svc.onUpdate((p) => seen.push(p));
    await Promise.resolve();
    await Promise.resolve();
    listeners[0]({ transactionId: 'r1', productIdentifier: PRO_MONTHLY_ID });
    listeners[0]({ transactionId: 'x', productIdentifier: 'com.other' });
    expect(seen).toEqual([{ store: 'apple', transactionId: 'r1' }]);
    stop();
  });

  it('the web service sells nothing and says so', async () => {
    const web = new NoPurchaseService();
    expect(web.available()).toBe(false);
    expect(web.platform()).toBe('web');
    expect(await web.products()).toEqual([]);
    await expect(web.purchase()).rejects.toThrow();
  });
});

function harness(opts: { account?: string | null; proofs?: PurchaseProof[]; restoreProofs?: PurchaseProof[]; replies?: VerifyReply[]; pro?: ProState[]; purchase?: () => Promise<PurchaseProof>; available?: boolean } = {}) {
  const replies = [...(opts.replies ?? [])];
  const verify = vi.fn(async (_b: Record<string, unknown>): Promise<VerifyReply> => replies.shift() ?? { ok: true, status: 'none', until: null });
  const pros = [...(opts.pro ?? [])];
  const myPro = vi.fn(async (): Promise<ProState> => pros.shift() ?? SIGNED_OUT_PRO);
  const updates: Array<(p: PurchaseProof) => void> = [];
  const store: PurchaseService = {
    available: () => opts.available ?? true,
    platform: () => 'ios',
    products: async () => [monthly, yearly, { ...monthly, id: 'com.other' }],
    purchase: opts.purchase ?? (async () => ({ store: 'apple', transactionId: 'tx1' })),
    current: async () => opts.proofs ?? [],
    restore: async () => opts.restoreProofs ?? [],
    manage: async () => undefined,
    onUpdate: (fn) => {
      updates.push(fn);
      return () => undefined;
    },
  };
  let now = 1_000_000;
  const account = opts.account === undefined ? USER : opts.account;
  const transport: VerifyTransport = { verify };
  const pro: ProService = { myPro };
  const p = new ProPurchases({ store, verify: transport, pro, accountId: () => account, now: () => now });
  return { p, verify, myPro, updates, advance: (ms: number) => (now += ms) };
}

describe('ProPurchases.buy', () => {
  it('buys, has the server confirm it, then reads Pro fresh', async () => {
    const h = harness({ replies: [{ ok: true, status: 'active', until: '2027-01-01T00:00:00Z' }], pro: [ON] });
    const r = await h.p.buy(monthly);
    expect(r).toEqual({ kind: 'active', state: ON });
    expect(h.verify).toHaveBeenCalledWith({ store: 'apple', transactionId: 'tx1' });
  });

  it('needs an account before it touches the store', async () => {
    const h = harness({ account: null });
    expect(await h.p.buy(monthly)).toEqual({ kind: 'needs-account' });
    expect(h.verify).not.toHaveBeenCalled();
  });

  it('treats a cancel and an Ask to Buy as neither a failure nor a charge', async () => {
    const cancelled = harness({ purchase: async () => Promise.reject({ code: 'USER_CANCELED' }) });
    expect(await cancelled.p.buy(monthly)).toEqual({ kind: 'cancelled' });
    const pending = harness({ purchase: async () => Promise.reject({ code: 'PURCHASE_PENDING' }) });
    expect(await pending.p.buy(monthly)).toEqual({ kind: 'pending' });
    expect(pending.verify).not.toHaveBeenCalled();
  });

  it('never turns Pro on from the store alone: unconfirmed payments say so and keep Pro off', async () => {
    const h = harness({ replies: [{ ok: false, error: 'store-unavailable' }] });
    expect(await h.p.buy(monthly)).toEqual({ kind: 'paid-unconfirmed', error: 'store-unavailable' });
    const inactive = harness({ replies: [{ ok: true, status: 'active', until: null }], pro: [OFF] });
    expect((await inactive.p.buy(monthly)).kind).toBe('paid-unconfirmed');
  });

  it('reports a subscription that belongs to another account', async () => {
    const h = harness({ replies: [{ ok: false, error: 'other-account' }] });
    expect(await h.p.buy(monthly)).toEqual({ kind: 'other-account' });
  });

  it('reports other store errors in words', async () => {
    const h = harness({ purchase: async () => Promise.reject(new Error('Billing is not set up on this device')) });
    expect(await h.p.buy(monthly)).toEqual({ kind: 'failed', message: 'Billing is not set up on this device' });
  });
});

describe('ProPurchases.restore', () => {
  it('says nothing found when the store holds nothing', async () => {
    expect(await harness({ restoreProofs: [] }).p.restore()).toEqual({ kind: 'nothing' });
  });

  it('confirms the held subscription and reads Pro', async () => {
    const h = harness({ restoreProofs: [{ store: 'apple', transactionId: 'a' }], replies: [{ ok: true, status: 'active', until: 'x' }], pro: [ON] });
    expect(await h.p.restore()).toEqual({ kind: 'active', state: ON });
  });

  it('needs an account, and reports another account or an unconfirmed server', async () => {
    expect(await harness({ account: null }).p.restore()).toEqual({ kind: 'needs-account' });
    const other = harness({ restoreProofs: [{ store: 'apple', transactionId: 'a' }], replies: [{ ok: false, error: 'other-account' }] });
    expect(await other.p.restore()).toEqual({ kind: 'other-account' });
    const down = harness({ restoreProofs: [{ store: 'apple', transactionId: 'a' }], replies: [{ ok: false, error: 'store-unavailable' }] });
    expect(await down.p.restore()).toEqual({ kind: 'unconfirmed', error: 'store-unavailable' });
  });
});

describe('ProPurchases.sync', () => {
  it('sends what the store holds, stops at the first active one, then reads Pro', async () => {
    const h = harness({
      proofs: [{ store: 'apple', transactionId: 'new' }, { store: 'apple', transactionId: 'old' }],
      replies: [{ ok: true, status: 'active', until: 'x' }],
      pro: [ON],
    });
    expect(await h.p.sync(true)).toEqual(ON);
    expect(h.verify).toHaveBeenCalledTimes(1);
    expect(h.verify).toHaveBeenCalledWith({ store: 'apple', transactionId: 'new' });
  });

  it('with nothing held, asks the server to re-check the recorded purchase', async () => {
    const h = harness({ proofs: [], pro: [OFF] });
    await h.p.sync(true);
    expect(h.verify).toHaveBeenCalledWith({ refresh: true });
  });

  it('on the web (no store) still refreshes', async () => {
    const h = harness({ available: false, pro: [ON] });
    await h.p.sync(true);
    expect(h.verify).toHaveBeenCalledWith({ refresh: true });
  });

  it('does nothing when signed out, and is throttled unless forced', async () => {
    expect(await harness({ account: null }).p.sync(true)).toBeNull();
    const h = harness({ pro: [ON, ON, ON] });
    await h.p.sync(false);
    expect(await h.p.sync(false)).toBeNull();
    h.advance(6 * 60_000);
    expect(await h.p.sync(false)).not.toBeNull();
    expect(await h.p.sync(true)).not.toBeNull();
  });

  it('a failed check never removes Pro the server still reports', async () => {
    const h = harness({ proofs: [], replies: [{ ok: false, error: 'network' }], pro: [ON] });
    expect(await h.p.sync(true)).toEqual(ON);
  });
});

describe('ProPurchases.watch', () => {
  it('confirms a store update and reports the new state, only while signed in', async () => {
    const h = harness({ replies: [{ ok: true, status: 'active', until: 'x' }], pro: [ON] });
    const seen: ProState[] = [];
    h.p.watch((s) => seen.push(s));
    h.updates[0]({ store: 'apple', transactionId: 'renewal' });
    await new Promise((r) => setTimeout(r, 0));
    expect(seen).toEqual([ON]);
    expect(h.verify).toHaveBeenCalledWith({ store: 'apple', transactionId: 'renewal' });
    const out = harness({ account: null });
    out.p.watch(() => undefined);
    out.updates[0]({ store: 'apple', transactionId: 'x' });
    await new Promise((r) => setTimeout(r, 0));
    expect(out.verify).not.toHaveBeenCalled();
  });
});

describe('verifyViaFunctions', () => {
  const f = (impl: () => Promise<{ data: unknown; error: unknown }>) => verifyViaFunctions({ invoke: vi.fn(impl) });

  it('reads an ok answer', async () => {
    expect(await f(async () => ({ data: { status: 'active', until: 'x' }, error: null })).verify({})).toEqual({ ok: true, status: 'active', until: 'x' });
  });

  it('reads the error code from a failed response body', async () => {
    const err = { context: { status: 403, json: async () => ({ error: 'other-account' }) } };
    expect(await f(async () => ({ data: null, error: err })).verify({})).toEqual({ ok: false, error: 'other-account' });
    const down = { context: { status: 503, json: async () => ({ error: 'not-configured' }) } };
    expect(await f(async () => ({ data: null, error: down })).verify({})).toEqual({ ok: false, error: 'not-configured' });
  });

  it('maps 401 to signed out, and everything else to a network failure', async () => {
    expect(await f(async () => ({ data: null, error: { context: { status: 401 } } })).verify({})).toEqual({ ok: false, error: 'not-signed-in' });
    expect(await f(async () => ({ data: null, error: new Error('x') })).verify({})).toEqual({ ok: false, error: 'network' });
    expect(await f(async () => Promise.reject(new Error('offline'))).verify({})).toEqual({ ok: false, error: 'network' });
    expect(await f(async () => ({ data: { status: 'weird' }, error: null })).verify({})).toEqual({ ok: false, error: 'network' });
  });
});

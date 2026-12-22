// iap.ts — the one connection to the App Store's in-app purchases for the
// phone app, through capacitor-plugin-cdv-purchase. TypeScript port of the
// house stack's js/iap.js (Dx Dash, Language Dash, Roundsy), adapted for
// Improv Itinerary's two subscription products.
//
// Everything that touches the plugin goes through createIap, which a test
// can drive with a fake plugin. The Stripe web checkout route is out of
// scope for this package (native first).

import { Capacitor } from '@capacitor/core';
import { getErrorLog } from './error-log';

/** How long a purchase may sit with no answer from the store before the product is no longer treated as busy. */
const PENDING_GIVE_UP_MS = 120_000;

export interface ProductDef {
  id: string;
  kind: 'consumable' | 'subscription' | 'nonconsumable';
}

export interface PriceInfo {
  price: string;
  micros: number;
  currency: string;
  period: string;
  trialDays: number;
}

export interface OrderResult {
  ok: boolean;
  cancelled?: boolean;
  error?: string;
}

/** The plugin module shape from capacitor-plugin-cdv-purchase. */
export interface IapPlugin {
  store: {
    register(defs: Array<{ id: string; type: unknown; platform: unknown }>): void;
    when(): {
      approved(fn: (t: IapTransaction) => void): { finished(fn: (t: IapTransaction) => void): void };
    };
    initialize(platforms: unknown[]): Promise<unknown[] | null>;
    get(id: string, platform: unknown): IapProduct | null;
    owned(id: string): boolean;
    findInLocalReceipts?(prod: IapProduct): IapReceipt | null;
    order(offer: unknown, additionalData?: { applicationUsername?: string }): Promise<{ code?: number; message?: string } | undefined>;
    /** 'disabled' passes applicationUsername through unchanged, so Apple's appAccountToken is the account id itself. */
    obfuscator?: unknown;
    restorePurchases(): Promise<{ message?: string } | undefined>;
    manageSubscriptions(): Promise<void>;
  };
  ProductType: { PAID_SUBSCRIPTION: unknown; NON_CONSUMABLE: unknown; CONSUMABLE: unknown };
  Platform: { APPLE_APPSTORE: unknown; GOOGLE_PLAY: unknown };
  ErrorCode?: { PAYMENT_CANCELLED: number };
}

interface IapTransaction {
  products?: Array<{ id: string }>;
  finish(): void;
}

interface IapProduct {
  offers?: IapOffer[];
  getOffer?(): IapOffer | null;
}

interface IapOffer {
  pricingPhases?: Array<{
    price?: string;
    priceMicros?: number;
    currency?: string;
    billingPeriod?: string;
    paymentMode?: string;
    recurrenceMode?: string;
  }>;
}

interface IapReceipt {
  transactionId?: string;
  nativePurchase?: { purchaseToken?: string };
}

export interface IapDeps {
  loadPlugin(): Promise<IapPlugin | null>;
  platform: string;
}

export interface Iap {
  add(list: ProductDef[]): void;
  start(): Promise<boolean>;
  product(id: string): IapProduct | null;
  price(id: string): PriceInfo | null;
  owned(id: string): boolean;
  receipt(id: string): string | null;
  /** accountId binds the purchase to the signed-in account (Apple appAccountToken). */
  order(id: string, accountId?: string): Promise<OrderResult>;
  restore(): Promise<OrderResult>;
  manage(): Promise<boolean>;
  onFinished(fn: (ids: string[]) => void): void;
}

export function createIap(deps: IapDeps): Iap {
  let plugin: IapPlugin | null = null;
  let started: Promise<boolean> | null = null;
  let setup: Promise<IapPlugin | null> | null = null;
  const defs: ProductDef[] = [];
  const waiting: Record<string, ((r: OrderResult) => void) | undefined> = {};
  const listeners: Array<(ids: string[]) => void> = [];

  function platformId(mod: IapPlugin): unknown | null {
    return deps.platform === 'ios' ? mod.Platform.APPLE_APPSTORE : deps.platform === 'android' ? mod.Platform.GOOGLE_PLAY : null;
  }

  function ensureSetup(): Promise<IapPlugin | null> {
    if (setup) return setup;
    setup = Promise.resolve().then(() => deps.loadPlugin()).then((mod) => {
      if (!mod || !mod.store) return null;
      const platform = platformId(mod);
      if (!platform || !defs.length) return null;
      plugin = mod;
      // The account id must reach Apple unchanged (it has to be a UUID, and the
      // server compares it to the signed-in user), so no hashing.
      try { mod.store.obfuscator = 'disabled'; } catch { /* older plugin: nothing to set */ }
      mod.store.register(defs.map((d) => ({
        id: d.id,
        type: d.kind === 'subscription' ? mod.ProductType.PAID_SUBSCRIPTION : d.kind === 'nonconsumable' ? mod.ProductType.NON_CONSUMABLE : mod.ProductType.CONSUMABLE,
        platform,
      })));
      mod.store.when().approved((t) => { t.finish(); }).finished((t) => {
        const ids = (t && t.products ? t.products : []).map((p) => p.id);
        ids.forEach((id) => { const w = waiting[id]; if (w) { delete waiting[id]; w({ ok: true }); } });
        listeners.forEach((fn) => { try { fn(ids); } catch { /* ignore */ } });
      });
      return mod;
    }).catch(() => null);
    setup.then((mod) => { if (!mod) setup = null; });
    return setup;
  }

  function bestOffer(prod: IapProduct): IapOffer | null {
    const offers = prod.offers || [];
    const withTrial = offers.filter((o) => (o.pricingPhases || []).some((p) => p.paymentMode === 'FreeTrial'))[0];
    return withTrial || (prod.getOffer && prod.getOffer()) || offers[0] || null;
  }

  const self: Iap = {
    add(list) {
      if (started) return;
      list.forEach((d) => { if (!defs.some((x) => x.id === d.id)) defs.push(d); });
    },

    start() {
      if (started) return started;
      started = ensureSetup().then((mod) => {
        if (!mod) return false;
        const platform = platformId(mod);
        return mod.store.initialize([platform]).then((errors) => {
          return defs.some((d) => !!self.product(d.id)) || !(errors && errors.length);
        });
      }).catch(() => false);
      started.then((ok) => { if (!ok) started = null; });
      return started;
    },

    product(id) {
      try { return (plugin && plugin.store.get(id, platformId(plugin!))) || null; } catch { return null; }
    },

    price(id) {
      const prod = self.product(id);
      const offer = prod && bestOffer(prod);
      if (!offer || !offer.pricingPhases || !offer.pricingPhases.length) return null;
      const phases = offer.pricingPhases;
      const paid = phases.filter((p) => p.recurrenceMode === 'INFINITE_RECURRING')[0] ||
        phases.filter((p) => p.paymentMode !== 'FreeTrial').pop() || phases[phases.length - 1];
      const trial = phases.filter((p) => p.paymentMode === 'FreeTrial')[0];
      return {
        price: paid.price || '',
        micros: paid.priceMicros || 0,
        currency: paid.currency || '',
        period: paid.billingPeriod || '',
        trialDays: trial ? isoDays(trial.billingPeriod || '') : 0,
      };
    },

    owned(id) {
      try { return !!(plugin && plugin.store.owned(id)); } catch { return false; }
    },

    receipt(id) {
      try {
        const prod = self.product(id);
        if (prod && plugin && typeof plugin.store.findInLocalReceipts !== 'function') {
          // The plugin cannot read local receipts at all: a purchase delay
          // from here is diagnosable only if the absence is recorded, not
          // folded into the same silent null as an empty receipt.
          getErrorLog().record('error', new Error('The store plugin has no findInLocalReceipts; no local receipt can be read for ' + id), 'iap receipt');
        }
        const tr = prod && plugin?.store.findInLocalReceipts ? plugin.store.findInLocalReceipts(prod) : null;
        if (!tr) return null;
        const tok = deps.platform === 'android' ? (tr.nativePurchase && tr.nativePurchase.purchaseToken) : tr.transactionId;
        return typeof tok === 'string' && tok.length >= 6 ? tok : null;
      } catch { return null; }
    },

    order(id, accountId) {
      return self.start().then((ok) => {
        const prod = ok ? self.product(id) : null;
        const offer = prod && bestOffer(prod);
        if (!offer) return { ok: false, error: 'unavailable' };
        if (waiting[id]) return { ok: false, error: 'busy' };
        return new Promise<OrderResult>((resolve) => {
          const giveUp = setTimeout(() => { if (waiting[id] === wrapped) { delete waiting[id]; resolve({ ok: false, error: 'pending' }); } }, PENDING_GIVE_UP_MS);
          const wrapped = (r: OrderResult): void => { clearTimeout(giveUp); resolve(r); };
          waiting[id] = wrapped;
          Promise.resolve(plugin!.store.order(offer, accountId ? { applicationUsername: accountId } : undefined)).then((err) => {
            if (!err) return;
            delete waiting[id]; clearTimeout(giveUp);
            const cancelled = !!(plugin?.ErrorCode && (err as { code?: number }).code === plugin.ErrorCode.PAYMENT_CANCELLED);
            resolve({ ok: false, cancelled, error: cancelled ? 'cancelled' : String((err as { message?: string }).message || 'failed').slice(0, 80) });
          }, () => { delete waiting[id]; clearTimeout(giveUp); resolve({ ok: false, error: 'failed' }); });
        });
      });
    },

    restore() {
      return self.start().then((ok) => {
        if (!ok || !plugin) return { ok: false, error: 'unavailable' };
        return Promise.resolve(plugin.store.restorePurchases()).then(
          (err) => err ? { ok: false, error: String((err as { message?: string }).message || 'failed').slice(0, 80) } : { ok: true },
          () => ({ ok: false, error: 'failed' }),
        );
      });
    },

    manage() {
      return self.start().then((ok) => {
        if (!ok || !plugin) return false;
        return Promise.resolve(plugin.store.manageSubscriptions()).then(() => true, () => false);
      });
    },

    onFinished(fn) { listeners.push(fn); },
  };

  return self;
}

/** Days in an ISO 8601 duration such as P7D, P1W, P1M (a month counted as 30). */
export function isoDays(iso: string): number {
  const m = /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?$/.exec(String(iso || ''));
  if (!m) return 0;
  return (Number(m[1] || 0) * 365) + (Number(m[2] || 0) * 30) + (Number(m[3] || 0) * 7) + Number(m[4] || 0);
}

function getNativePlatform(): string {
  try {
    const p = Capacitor.getPlatform();
    return p === 'ios' ? 'ios' : p === 'android' ? 'android' : '';
  } catch {
    return '';
  }
}

let _iap: Iap | null = null;

/** The app's single store connection. */
export function getIap(): Iap {
  if (!_iap) {
    _iap = createIap({
      // Google Play purchases are not offered yet: the verify function only
      // reads Apple receipts, so a Play purchase would be charged and never
      // unlock Pro. Android reads as no store until Play verification exists.
      platform: getNativePlatform() === 'ios' ? 'ios' : '',
      loadPlugin: () => Capacitor.isNativePlatform() ? import('capacitor-plugin-cdv-purchase') as Promise<IapPlugin> : Promise.resolve(null),
    });
  }
  return _iap;
}

/** Tests: use a fake connection (null restores the real one). */
export function setIapForTest(iap: Iap | null): void { _iap = iap; }

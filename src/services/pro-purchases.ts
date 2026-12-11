// Buying, restoring and keeping Pro in step with the stores. This is the one place that joins the three
// owners of the truth:
//   - the store (services/purchases.ts) says what the traveler bought,
//   - the server (supabase/functions/verify-purchase) asks the store itself and records the entitlement,
//   - get_my_pro() (services/pro.ts) says whether Pro is on, and is the ONLY thing the UI and the
//     parse gate believe.
// Nothing here grants Pro. A purchase only becomes Pro after the server has confirmed it with the store.

import { PRO_PRODUCT_IDS, purchaseFailureKind, type StoreProduct } from '../core/pro-offer';
import type { ProService, ProState } from './pro';
import type { PurchaseProof, PurchaseService } from './purchases';

export type VerifyError =
  | 'other-account'
  | 'not-found'
  | 'wrong-app'
  | 'unknown-product'
  | 'store-unavailable'
  | 'not-configured'
  | 'bad-request'
  | 'not-signed-in'
  | 'network';

export type VerifyReply =
  | { ok: true; status: 'active' | 'inactive' | 'none'; until: string | null }
  | { ok: false; error: VerifyError };

export interface VerifyTransport {
  verify(body: Record<string, unknown>): Promise<VerifyReply>;
}

interface FunctionsLike {
  invoke(name: string, options: { body: Record<string, unknown> }): Promise<{ data: unknown; error: unknown }>;
}

const KNOWN: readonly VerifyError[] = ['other-account', 'not-found', 'wrong-app', 'unknown-product', 'store-unavailable', 'not-configured', 'bad-request'];

/** verify-purchase through the Supabase functions client, with every failure sorted into a VerifyError. */
export function verifyViaFunctions(functions: FunctionsLike): VerifyTransport {
  return {
    async verify(body) {
      try {
        const { data, error } = await functions.invoke('verify-purchase', { body });
        if (error) {
          const ctx = (error as { context?: { json?: () => Promise<unknown>; status?: number } }).context;
          if (ctx?.status === 401) return { ok: false, error: 'not-signed-in' };
          if (ctx && typeof ctx.json === 'function') {
            try {
              const j = (await ctx.json()) as { error?: unknown };
              if (typeof j?.error === 'string' && (KNOWN as readonly string[]).includes(j.error)) {
                return { ok: false, error: j.error as VerifyError };
              }
            } catch {
              // fall through to a plain network failure
            }
          }
          return { ok: false, error: 'network' };
        }
        const d = (typeof data === 'string' ? JSON.parse(data) : data) as { status?: unknown; until?: unknown } | null;
        if (d && (d.status === 'active' || d.status === 'inactive' || d.status === 'none')) {
          return { ok: true, status: d.status, until: typeof d.until === 'string' ? d.until : null };
        }
        return { ok: false, error: 'network' };
      } catch {
        return { ok: false, error: 'network' };
      }
    },
  };
}

export type BuyResult =
  | { kind: 'active'; state: ProState }
  | { kind: 'needs-account' }
  | { kind: 'cancelled' }
  | { kind: 'pending' }
  /** The store took the payment but the server could not confirm yet. Restore or the next launch finishes it. */
  | { kind: 'paid-unconfirmed'; error: VerifyError }
  | { kind: 'other-account' }
  | { kind: 'failed'; message: string };

export type RestoreResult =
  | { kind: 'active'; state: ProState }
  | { kind: 'needs-account' }
  | { kind: 'nothing' }
  | { kind: 'other-account' }
  | { kind: 'unconfirmed'; error: VerifyError }
  | { kind: 'failed'; message: string };

export interface ProPurchasesDeps {
  store: PurchaseService;
  verify: VerifyTransport;
  pro: ProService;
  /** The signed in account's id, or null. It tags every purchase so only this account can claim it. */
  accountId: () => string | null;
  now?: () => number;
}

const SYNC_EVERY_MS = 5 * 60_000;

const bodyOf = (p: PurchaseProof): Record<string, unknown> =>
  p.store === 'apple' ? { store: 'apple', transactionId: p.transactionId } : { store: 'google', purchaseToken: p.purchaseToken };

export class ProPurchases {
  private lastSync = 0;
  private syncing: Promise<ProState | null> | null = null;
  private stopWatch: (() => void) | null = null;

  constructor(private readonly d: ProPurchasesDeps) {}

  /** True where the store can sell Pro (the installed iPhone or Android app). */
  canBuy(): boolean {
    return this.d.store.available();
  }

  platform(): ReturnType<PurchaseService['platform']> {
    return this.d.store.platform();
  }

  async products(): Promise<StoreProduct[]> {
    if (!this.d.store.available()) return [];
    const all = await this.d.store.products();
    return all.filter((p) => PRO_PRODUCT_IDS.includes(p.id));
  }

  /** The store sheet, then the server's confirmation, then the fresh Pro read. */
  async buy(product: StoreProduct): Promise<BuyResult> {
    const id = this.d.accountId();
    if (!id) return { kind: 'needs-account' };
    let proof: PurchaseProof;
    try {
      proof = await this.d.store.purchase(product, id);
    } catch (e) {
      const kind = purchaseFailureKind(e);
      if (kind === 'cancelled') return { kind: 'cancelled' };
      if (kind === 'pending') return { kind: 'pending' };
      return { kind: 'failed', message: e instanceof Error && e.message ? e.message : 'The purchase did not go through.' };
    }
    const reply = await this.d.verify.verify(bodyOf(proof));
    if (!reply.ok) {
      if (reply.error === 'other-account') return { kind: 'other-account' };
      return { kind: 'paid-unconfirmed', error: reply.error };
    }
    const state = await this.d.pro.myPro();
    return state.active ? { kind: 'active', state } : { kind: 'paid-unconfirmed', error: 'store-unavailable' };
  }

  /** What the store says this Apple ID or Google account already bought, confirmed with the server. */
  async restore(): Promise<RestoreResult> {
    const id = this.d.accountId();
    if (!id) return { kind: 'needs-account' };
    let proofs: PurchaseProof[];
    try {
      proofs = await this.d.store.restore();
    } catch (e) {
      return { kind: 'failed', message: e instanceof Error && e.message ? e.message : 'The store could not restore purchases.' };
    }
    if (proofs.length === 0) return { kind: 'nothing' };
    let lastError: VerifyError | null = null;
    for (const proof of proofs) {
      const reply = await this.d.verify.verify(bodyOf(proof));
      if (reply.ok) {
        if (reply.status === 'active') {
          const state = await this.d.pro.myPro();
          if (state.active) return { kind: 'active', state };
        }
      } else {
        lastError = reply.error;
      }
    }
    if (lastError === 'other-account') return { kind: 'other-account' };
    if (lastError) return { kind: 'unconfirmed', error: lastError };
    return { kind: 'nothing' };
  }

  /**
   * Bring this account's Pro in step with the stores: on launch, on sign in, on coming back to the app.
   * Sends what the store holds for this device; with nothing held, asks the server to re-check the
   * purchase it already has (renewals, expiry, refunds). Returns the fresh Pro read, or null when signed
   * out. Failures are quiet: a failed sync must never remove Pro the server still says is active.
   */
  sync(force = false): Promise<ProState | null> {
    if (this.syncing) return this.syncing;
    const now = (this.d.now ?? Date.now)();
    if (!this.d.accountId()) return Promise.resolve(null);
    if (!force && now - this.lastSync < SYNC_EVERY_MS) return Promise.resolve(null);
    this.lastSync = now;
    this.syncing = this.runSync().finally(() => {
      this.syncing = null;
    });
    return this.syncing;
  }

  private async runSync(): Promise<ProState | null> {
    try {
      let proofs: PurchaseProof[] = [];
      if (this.d.store.available()) {
        try {
          proofs = await this.d.store.current();
        } catch {
          proofs = [];
        }
      }
      if (proofs.length === 0) {
        await this.d.verify.verify({ refresh: true });
      } else {
        for (const proof of proofs) {
          const reply = await this.d.verify.verify(bodyOf(proof));
          if (reply.ok && reply.status === 'active') break;
        }
      }
    } catch {
      // keep whatever the server already says
    }
    try {
      return await this.d.pro.myPro();
    } catch {
      return null;
    }
  }

  /** Confirm purchases the store reports while the app is open (renewals, an approved Ask to Buy). */
  watch(onChange: (state: ProState) => void): void {
    this.stopWatch?.();
    this.stopWatch = this.d.store.onUpdate((proof) => {
      if (!this.d.accountId()) return;
      void (async () => {
        const reply = await this.d.verify.verify(bodyOf(proof));
        if (!reply.ok) return;
        const state = await this.d.pro.myPro().catch(() => null);
        if (state) onChange(state);
      })();
    });
  }

  manage(): Promise<void> {
    return this.d.store.manage();
  }
}

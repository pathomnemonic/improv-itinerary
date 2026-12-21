// Pro controller: the single coordination point for the purchase
// lifecycle. Wires ProService (server reads + purchase actions),
// the entitlement cache (fast cold-start reads), and the IAP store
// (product registration, finish listener) into one object the app
// layer holds.
//
// Rules:
// - The client can grant itself nothing. Every purchase and restore
//   is followed by verifyAndSync(), and the resulting server
//   ProState overwrites the local cache.
// - Trips, sync, vault, and everything local stay ungated.

import type { ProService, ProState, PurchaseProduct, PurchaseResult } from './pro';
import { SIGNED_OUT_PRO, PRO_PRODUCT_IDS } from './pro';
import type { Iap } from './iap';
import {
  readEntitlementCache,
  writeEntitlementCache,
  clearEntitlementCache,
} from './pro-entitlement-cache';

export type ProControllerStatus =
  | 'idle'
  | 'loading'
  | 'purchasing'
  | 'restoring';

export class ProController {
  private _state: ProState;
  private _status: ProControllerStatus = 'idle';
  private _products: PurchaseProduct[] = [];
  private _notice: string | null = null;
  private listeners = new Set<() => void>();

  constructor(
    private readonly service: ProService,
    private readonly iap: Iap | null = null,
    /** The signed-in user's id, read when an order is placed. Omitted: no account check (tests, local). */
    private readonly accountId: (() => string | null) | null = null,
  ) {
    // Cold start: read the cache for instant UI; server will overwrite.
    const cached = readEntitlementCache();
    if (cached && cached.active) {
      this._state = {
        active: true,
        signedIn: true,
        until: cached.until,
        plan: cached.plan,
        source: 'cache',
      };
    } else {
      this._state = { ...SIGNED_OUT_PRO };
    }
  }

  get state(): ProState { return this._state; }
  get status(): ProControllerStatus { return this._status; }
  get products(): PurchaseProduct[] { return this._products; }
  /** Plain words for the last purchase or restore that did not end in Pro, or null. */
  get notice(): string | null { return this._notice; }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(): void {
    for (const fn of this.listeners) fn();
  }

  private updateState(next: ProState): void {
    this._state = next;
    writeEntitlementCache({ active: next.active, until: next.until, plan: next.plan });
    this.notify();
  }

  /** Call once at app start. Registers products with the IAP store. */
  async init(): Promise<void> {
    if (this.iap) {
      this.iap.add(PRO_PRODUCT_IDS.map((id) => ({ id, kind: 'subscription' as const })));
      // When a purchase finishes (including deferred Ask to Buy),
      // verify with the server immediately.
      this.iap.onFinished((ids) => {
        for (const id of ids) {
          const token = this.service.receipt(id);
          if (token) {
            void this.service.verifyAndSync(id, token).then((s) => this.updateState(s));
          }
        }
      });
    }
  }

  /** Call on auth state change: sign-in. */
  async onSignIn(_userId: string): Promise<void> {
    await this.refresh();
  }

  /** Call on auth state change: sign-out. */
  async onSignOut(): Promise<void> {
    clearEntitlementCache();
    this._state = { ...SIGNED_OUT_PRO };
    this._products = [];
    this.notify();
  }

  /** Refresh the Pro state from the server. */
  async refresh(): Promise<ProState> {
    this._status = 'loading';
    this.notify();
    try {
      const state = await this.service.myPro();
      this.updateState(state);
      return state;
    } finally {
      this._status = 'idle';
      this.notify();
    }
  }

  /** Load available products from the store. */
  async loadProducts(): Promise<PurchaseProduct[]> {
    this._status = 'loading';
    this.notify();
    try {
      this._products = await this.service.products();
      return this._products;
    } finally {
      this._status = 'idle';
      this.notify();
    }
  }

  /** Purchase a product. On success, verifies with the server. */
  async purchase(productIdentifier: string): Promise<PurchaseResult> {
    this._notice = null;
    // A purchase is bound to the account that makes it, and the server will not
    // grant one without that. Never take a payment we cannot attach to someone.
    const who = this.accountId ? this.accountId() : undefined;
    if (this.accountId && !who) return { ok: false, message: 'Sign in first, then subscribe.' };
    this._status = 'purchasing';
    this.notify();
    try {
      const result = await this.service.purchase(productIdentifier, who ?? undefined);
      if (result.ok) {
        const token = this.service.receipt(productIdentifier);
        if (token) {
          const state = await this.service.verifyAndSync(productIdentifier, token);
          this.updateState(state);
          const failure = this.service.verifyFailure?.() ?? null;
          if (!state.active && failure) {
            this._notice = failure;
            return { ok: false, message: failure };
          }
        } else {
          // No receipt yet; the onFinished listener will catch it.
          await this.refresh();
        }
      }
      return result;
    } finally {
      this._status = 'idle';
      this.notify();
    }
  }

  /** Restore purchases. On success, verifies every owned product with the server. */
  async restore(): Promise<PurchaseResult> {
    this._notice = null;
    this._status = 'restoring';
    this.notify();
    try {
      const result = await this.service.restore();
      if (result.ok) {
        // A stale product (an expired monthly) must not hide a live one (the
        // annual): try each with a receipt and stop only once Pro is on.
        let failure: string | null = null;
        for (const id of PRO_PRODUCT_IDS) {
          const token = this.service.receipt(id);
          if (!token) continue;
          const state = await this.service.verifyAndSync(id, token);
          this.updateState(state);
          if (state.active) { failure = null; break; }
          failure = this.service.verifyFailure?.() ?? failure;
        }
        // If no receipt was found, refresh from server anyway.
        if (!this._state.active) await this.refresh();
        if (!this._state.active && failure) {
          this._notice = failure;
          return { ok: false, message: failure };
        }
      }
      return result;
    } finally {
      this._status = 'idle';
      this.notify();
    }
  }
}

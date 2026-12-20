import type { SupabaseClient } from '@supabase/supabase-js';
import type { Iap } from './iap';

// Pro state, on the fleet pattern (Dx Dash's js/pro.js, copied by
// Language Dash and Essentialist News): the client may only ask one
// question, get_my_pro() in the daybench schema, and it can grant
// itself nothing. pro_grant is service role only, and the
// pro_entitlements table itself is closed to clients entirely.
//
// What Pro gates in this app: only the surface with a real per use
// cost, tier 3 cloud parsing (services/parse.ts). Trips, sync, and
// everything local stay ungated: they cost nothing to run.

export interface ProState {
  active: boolean;
  signedIn: boolean;
  until: string | null;
  plan: string | null;
  source: string | null;
}

/** The answer for a caller with no account at all (or no server). */
export const SIGNED_OUT_PRO: ProState = {
  active: false,
  signedIn: false,
  until: null,
  plan: null,
  source: null,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function strOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/**
 * Shape the get_my_pro() answer into a ProState. Anything malformed
 * degrades to signed out and inactive: a broken answer must never
 * read as Pro.
 */
export function proStateFromRpc(data: unknown): ProState {
  if (!isRecord(data)) return SIGNED_OUT_PRO;
  const signedIn = data.signed_in === true;
  if (data.active !== true) {
    return { active: false, signedIn, until: null, plan: null, source: null };
  }
  return {
    active: true,
    signedIn,
    until: strOrNull(data.until),
    plan: strOrNull(data.plan),
    source: strOrNull(data.source),
  };
}

// ---------------------------------------------------------------------------
// Purchase types
// ---------------------------------------------------------------------------

export interface PurchaseProduct {
  identifier: string;
  priceString: string;
  period: string;
  trialDays: number;
}

export interface PurchaseResult {
  ok: boolean;
  cancelled?: boolean;
  message?: string;
}

export const PRO_PRODUCT_IDS = [
  'com.improvitinerary.app.pro.monthly',
  'com.improvitinerary.app.pro.annual',
] as const;

export type ProProductId = (typeof PRO_PRODUCT_IDS)[number];

// ---------------------------------------------------------------------------
// ProService interface
// ---------------------------------------------------------------------------

export interface ProService {
  /** The caller's own Pro state, asked fresh each call. */
  myPro(): Promise<ProState>;

  /** Fetch available Pro products from the store. */
  products(): Promise<PurchaseProduct[]>;

  /** Purchase a Pro product by identifier. */
  purchase(productIdentifier: string): Promise<PurchaseResult>;

  /** Restore previous purchases. Required by App Review. */
  restore(): Promise<PurchaseResult>;

  /** The transaction id (iOS) for a product, or null. */
  receipt(productIdentifier: string): string | null;

  /** Whether the store says the product is owned locally. */
  owned(productIdentifier: string): boolean;

  /** Send the purchase proof to the server for verification and granting.
   *  Returns the refreshed ProState. The client can grant itself nothing. */
  verifyAndSync(productId: string, token: string): Promise<ProState>;
}

/** The subset of the Supabase client the Pro read uses. */
export interface ProRpcTransport {
  rpc(fn: string, args?: Record<string, unknown>): Promise<{ data: unknown; error: unknown }>;
}

/** Transport for invoking Supabase Edge Functions. */
export interface ProFunctionsTransport {
  invoke(fn: string, options?: { body?: Record<string, unknown> }): Promise<{ data: unknown; error: unknown }>;
}

export class SupabaseProService implements ProService {
  private readonly functions: ProFunctionsTransport | null;
  private readonly iap: Iap | null;

  constructor(
    private readonly transport: ProRpcTransport,
    functions?: ProFunctionsTransport | null,
    iap?: Iap | null,
  ) {
    this.functions = functions ?? null;
    this.iap = iap ?? null;
  }

  async myPro(): Promise<ProState> {
    try {
      const { data, error } = await this.transport.rpc('get_my_pro');
      if (error) return SIGNED_OUT_PRO;
      return proStateFromRpc(data);
    } catch {
      return SIGNED_OUT_PRO;
    }
  }

  async products(): Promise<PurchaseProduct[]> {
    if (!this.iap) return [];
    await this.iap.start();
    const out: PurchaseProduct[] = [];
    for (const id of PRO_PRODUCT_IDS) {
      const p = this.iap.price(id);
      if (p) {
        out.push({ identifier: id, priceString: p.price, period: p.period, trialDays: p.trialDays });
      }
    }
    return out;
  }

  async purchase(productIdentifier: string): Promise<PurchaseResult> {
    if (!this.iap) return { ok: false, message: 'Store not available.' };
    const result = await this.iap.order(productIdentifier);
    if (result.ok) return { ok: true };
    return { ok: false, cancelled: result.cancelled, message: result.error };
  }

  async restore(): Promise<PurchaseResult> {
    if (!this.iap) return { ok: false, message: 'Store not available.' };
    const result = await this.iap.restore();
    if (result.ok) return { ok: true };
    return { ok: false, message: result.error };
  }

  receipt(productIdentifier: string): string | null {
    if (!this.iap) return null;
    return this.iap.receipt(productIdentifier);
  }

  owned(productIdentifier: string): boolean {
    if (!this.iap) return false;
    return this.iap.owned(productIdentifier);
  }

  async verifyAndSync(productId: string, token: string): Promise<ProState> {
    if (!this.functions) return this.myPro();
    try {
      await this.functions.invoke('improv-iap-verify', {
        body: { platform: 'ios', product_id: productId, token },
      });
    } catch {
      // Network failure; fall through to the read.
    }
    return this.myPro();
  }
}

// Used when Supabase is not configured: no account, no Pro, local only.
export class LocalProService implements ProService {
  async myPro(): Promise<ProState> { return SIGNED_OUT_PRO; }
  async products(): Promise<PurchaseProduct[]> { return []; }
  async purchase(): Promise<PurchaseResult> { return { ok: false, message: 'No account configured.' }; }
  async restore(): Promise<PurchaseResult> { return { ok: false, message: 'No account configured.' }; }
  receipt(): string | null { return null; }
  owned(): boolean { return false; }
  async verifyAndSync(): Promise<ProState> { return SIGNED_OUT_PRO; }
}

export function createProService(client: SupabaseClient | null, iap?: Iap | null): ProService {
  if (!client) return new LocalProService();
  const transport = client as unknown as ProRpcTransport;
  const functions = (client as unknown as { functions: ProFunctionsTransport }).functions ?? null;
  return new SupabaseProService(transport, functions, iap ?? null);
}

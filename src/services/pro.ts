import type { SupabaseClient } from '@supabase/supabase-js';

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

export interface ProService {
  /** The caller's own Pro state, asked fresh each call. */
  myPro(): Promise<ProState>;
}

/** The subset of the Supabase client the Pro read uses. */
export interface ProRpcTransport {
  rpc(fn: string, args?: Record<string, unknown>): Promise<{ data: unknown; error: unknown }>;
}

export class SupabaseProService implements ProService {
  constructor(private readonly transport: ProRpcTransport) {}

  async myPro(): Promise<ProState> {
    try {
      const { data, error } = await this.transport.rpc('get_my_pro');
      if (error) return SIGNED_OUT_PRO;
      return proStateFromRpc(data);
    } catch {
      return SIGNED_OUT_PRO;
    }
  }
}

// Used when Supabase is not configured: no account, no Pro, local only.
export class LocalProService implements ProService {
  async myPro(): Promise<ProState> {
    return SIGNED_OUT_PRO;
  }
}

export function createProService(client: SupabaseClient | null): ProService {
  return client
    ? new SupabaseProService(client as unknown as ProRpcTransport)
    : new LocalProService();
}

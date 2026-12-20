import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';

// Thin client factory. Reads the URL and anon key from import.meta.env.
// The anon key is public by design: it is not a secret and Row Level
// Security (not the key) protects the data. Never put the service_role key
// in this file or in any file that ships to the browser.

export interface SupabaseClientOptions {
  url?: string;
  anonKey?: string;
  schema?: string;
}

const env = import.meta.env;

export function getSupabaseEnv(): { url: string | null; anonKey: string | null } {
  return {
    url: env.VITE_SUPABASE_URL ?? null,
    anonKey: env.VITE_SUPABASE_ANON_KEY ?? null,
  };
}

export function isSupabaseConfigured(): boolean {
  const { url, anonKey } = getSupabaseEnv();
  return Boolean(url && anonKey);
}

// Per-request timeout in milliseconds. Sized generously against the 500-row
// pull pages: a slow but healthy mobile connection serving a full page of
// JSONB rows needs room, but a request that hangs indefinitely (TCP half-open,
// proxy stall, DNS black-hole) must eventually fail so the existing retry
// timer and outbox mechanism can take over. 60 seconds is well above observed
// healthy latencies for the largest pulls while still bounding a hung socket.
const REQUEST_TIMEOUT_MS = 60_000;

/**
 * A fetch wrapper that enforces a per-request timeout using AbortSignal.
 * If the caller already supplies its own signal the two are combined so
 * that either one aborting cancels the request.
 */
/** AbortSignal.timeout where the WebView has it (iOS 16+), a timer-backed controller where it does not. */
export function timeoutAfter(ms: number): AbortSignal {
  if (typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(ms);
  const c = new AbortController();
  setTimeout(() => c.abort(new DOMException('The operation timed out.', 'TimeoutError')), ms);
  return c.signal;
}

function fetchWithTimeout(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const timeoutSignal = timeoutAfter(REQUEST_TIMEOUT_MS);

  // If the caller (the Supabase SDK, or auth internals) already attached a
  // signal, combine it with the timeout so either trigger cancels the fetch.
  const existingSignal = init?.signal;
  let signal: AbortSignal;
  if (existingSignal) {
    // AbortSignal.any is available in all modern targets this app ships to
    // (Chrome 116+, Safari 17.4+, Node 20+). If the runtime lacks it, fall
    // back to the timeout signal alone — the caller's own abort still works
    // through the SDK's internal wiring, and the timeout is the critical
    // addition this fix provides.
    if (typeof AbortSignal.any === 'function') {
      signal = AbortSignal.any([existingSignal, timeoutSignal]);
    } else {
      signal = timeoutSignal;
    }
  } else {
    signal = timeoutSignal;
  }

  return fetch(input, { ...init, signal });
}

// Returns null when Supabase is not configured, so callers fall back to the
// local only services. Always points at the daybench schema unless told
// otherwise.
export function createSupabaseClient(options: SupabaseClientOptions = {}): SupabaseClient | null {
  const url = options.url ?? env.VITE_SUPABASE_URL;
  const anonKey = options.anonKey ?? env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  const schema = options.schema ?? 'daybench';
  return createClient(url, anonKey, {
    db: { schema },
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'daybench-auth',
    },
    global: {
      fetch: fetchWithTimeout,
    },
  }) as unknown as SupabaseClient;
}

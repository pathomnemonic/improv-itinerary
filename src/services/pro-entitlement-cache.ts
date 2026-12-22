// Local Pro entitlement cache. Provides a fast synchronous read for UI
// gating so the app does not flash unpro'd state on every cold start.
//
// This is a CACHE, not a source of truth. The server (get_my_pro) is
// authoritative. The cache is written after every successful server
// read and after every successful purchase/restore sync. It is read
// on cold start to avoid a blank flash, then overwritten within
// seconds by the live server state.
//
// Storage: localStorage when available, in-memory fallback when not
// (the vitest node environment, a device that refuses storage). The
// in-memory fallback ensures writes are always readable back in the
// same process — no silent no-ops.
//
// Grace window: if the cache is older than 7 days, treat it as stale
// and default to inactive until the server responds.

export interface EntitlementSnapshot {
  active: boolean;
  until: string | null;
  plan: string | null;
  /** ISO timestamp of when this snapshot was written. */
  cachedAt: string;
}

const STORAGE_KEY = 'improv-itinerary.pro-cache';
const GRACE_MS = 7 * 24 * 60 * 60 * 1000;

// In-memory fallback for environments where localStorage is unavailable.
let memoryStore: Record<string, string> = {};

function storage(): { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void } {
  try {
    if (typeof localStorage !== 'undefined') {
      // Probe: some environments define localStorage but throw on access.
      localStorage.getItem(STORAGE_KEY);
      return localStorage;
    }
  } catch {
    // Fall through to memory.
  }
  return {
    getItem(k: string): string | null { return memoryStore[k] ?? null; },
    setItem(k: string, v: string): void { memoryStore[k] = v; },
    removeItem(k: string): void { delete memoryStore[k]; },
  };
}

export function readEntitlementCache(): EntitlementSnapshot | null {
  try {
    const raw = storage().getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<EntitlementSnapshot>;
    if (typeof parsed.active !== 'boolean') return null;
    if (typeof parsed.cachedAt !== 'string') return null;

    const age = Date.now() - new Date(parsed.cachedAt).getTime();
    if (age > GRACE_MS) return null;
    // A snapshot whose own end date has passed is no longer a Pro state.
    if (typeof parsed.until === 'string') {
      const untilMs = new Date(parsed.until).getTime();
      if (Number.isFinite(untilMs) && untilMs < Date.now()) return null;
    }

    return {
      active: parsed.active,
      until: typeof parsed.until === 'string' ? parsed.until : null,
      plan: typeof parsed.plan === 'string' ? parsed.plan : null,
      cachedAt: parsed.cachedAt,
    };
  } catch {
    return null;
  }
}

export function writeEntitlementCache(snapshot: Omit<EntitlementSnapshot, 'cachedAt'>): void {
  try {
    const full: EntitlementSnapshot = {
      ...snapshot,
      cachedAt: new Date().toISOString(),
    };
    storage().setItem(STORAGE_KEY, JSON.stringify(full));
  } catch {
    // Not fatal.
  }
}

export function clearEntitlementCache(): void {
  try {
    storage().removeItem(STORAGE_KEY);
  } catch {
    // Not fatal.
  }
  // Storage availability can flip between the write and this clear: the
  // probe inside storage() then selects the memory fallback, and the
  // removal above lands there while the localStorage entry survives for
  // the next cold start to trust. Attempt the removal on localStorage
  // directly as well, so the clear tries both stores unconditionally.
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Not fatal.
  }
  // Also clear the memory store entry in case the memory fallback was used.
  delete memoryStore[STORAGE_KEY];
}

// Traveler pacing preference. This is a profile field that syncs to the
// account through the profile service. The device store here is the
// service's adoption mirror: applyAdoptedProfile writes it so that
// consumers that read readPacing() between boots (before the service
// has synced) see the last adopted value. The profile service is the
// source of truth; this store is never the origin of a pacing edit.
//
// Storage follows the Now mode pattern in ui/now-screen.ts: one
// localStorage record, try/catch throughout, and a device that refuses
// storage simply keeps the default (balanced, which reproduces the
// pre pacing leave by numbers exactly).

import { isPacing, type Pacing } from '../core/leaveby';

export const PACING_SETTINGS_KEY = 'improv-itinerary.pacing';

export const DEFAULT_PACING: Pacing = 'balanced';

export function readPacing(): Pacing {
  try {
    const store = (globalThis as { localStorage?: Storage }).localStorage;
    if (!store) return DEFAULT_PACING;
    const raw = store.getItem(PACING_SETTINGS_KEY);
    if (!raw) return DEFAULT_PACING;
    const parsed = JSON.parse(raw) as { pacing?: unknown };
    return isPacing(parsed.pacing) ? parsed.pacing : DEFAULT_PACING;
  } catch {
    return DEFAULT_PACING;
  }
}

export function setPacing(pacing: Pacing): void {
  try {
    const store = (globalThis as { localStorage?: Storage }).localStorage;
    if (!store) return;
    store.setItem(PACING_SETTINGS_KEY, JSON.stringify({ pacing }));
  } catch {
    // A device that refuses storage simply keeps the default.
  }
}

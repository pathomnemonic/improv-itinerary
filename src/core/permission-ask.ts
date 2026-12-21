// Ask in context, value first. A feature that needs a permission calls askInContext at the moment
// of use. Rules: never ask twice in a row after "Not now" (quiet for 14 days); never ask when the
// system already said no (offer settings instead); never ask when the device cannot do it.
import type { PermissionName, PermissionsPort, PermissionState } from '../services/capabilities';

export type AskOutcome = 'granted' | 'limited' | 'declined' | 'blocked' | 'unavailable' | 'quiet';

export interface AskDeps {
  port: PermissionsPort;
  /** Shows the value first (what it is for, what happens without). True = go ahead and ask. */
  confirmValue: (name: PermissionName) => Promise<boolean>;
  /** Device-local memory of "Not now". */
  store: { get(key: string): string | null; set(key: string, value: string): void };
  now?: () => number;
}

export const QUIET_DAYS = 14;
const key = (n: PermissionName): string => 'perm-not-now:' + n;

export async function askInContext(name: PermissionName, d: AskDeps): Promise<AskOutcome> {
  const state: PermissionState = await d.port.state(name);
  if (state === 'granted') return 'granted';
  if (state === 'limited') return 'limited';
  if (state === 'unavailable') return 'unavailable';
  if (state === 'denied') return 'blocked';
  const now = (d.now ?? Date.now)();
  const last = Number(d.store.get(key(name)));
  if (last && now - last < QUIET_DAYS * 86_400_000) return 'quiet';
  if (!(await d.confirmValue(name))) {
    d.store.set(key(name), String(now));
    return 'declined';
  }
  const after = await d.port.request(name);
  if (after === 'granted') return 'granted';
  if (after === 'limited') return 'limited';
  if (after === 'unavailable') return 'unavailable';
  return after === 'denied' ? 'blocked' : 'declined';
}

// A device local standing circle: a small list of people the
// traveler shares with regularly, each with a name and a default
// detail level (the family link's own levels). Stored on device
// only, never synced, never uploaded.

import type { FamilyDetail } from './family-link';

export interface CircleMember {
  name: string;
  detail: FamilyDetail;
}

const CIRCLE_KEY_PREFIX = 'share-circle:';
const MAX_MEMBERS = 20;

export interface CircleStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function storageKey(tripOwnerId?: string): string {
  // The circle is per device, not per trip; a single key suffices.
  // The optional owner id allows future multi-profile support.
  return CIRCLE_KEY_PREFIX + (tripOwnerId ?? 'default');
}

/** Load the circle from device storage. Returns an empty array on any error. */
export function loadCircle(store: CircleStore, ownerId?: string): CircleMember[] {
  try {
    const raw = store.getItem(storageKey(ownerId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const members: CircleMember[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== 'object') continue;
      const name = typeof entry.name === 'string' ? entry.name.trim() : '';
      if (!name) continue;
      const detail: FamilyDetail =
        entry.detail === 'full' || entry.detail === 'titles' || entry.detail === 'outline'
          ? entry.detail
          : 'full';
      members.push({ name, detail });
      if (members.length >= MAX_MEMBERS) break;
    }
    return members;
  } catch {
    return [];
  }
}

/** Save the circle to device storage. */
export function saveCircle(members: CircleMember[], store: CircleStore, ownerId?: string): void {
  const capped = members.slice(0, MAX_MEMBERS).map((m) => ({
    name: m.name.trim(),
    detail: m.detail,
  }));
  store.setItem(storageKey(ownerId), JSON.stringify(capped));
}

/** Add a member. Returns the updated list. */
export function addMember(
  circle: CircleMember[],
  name: string,
  detail: FamilyDetail,
): CircleMember[] {
  const trimmed = name.trim();
  if (!trimmed) return circle;
  if (circle.length >= MAX_MEMBERS) return circle;
  return [...circle, { name: trimmed, detail }];
}

/** Remove a member by index. Returns the updated list. */
export function removeMember(circle: CircleMember[], index: number): CircleMember[] {
  if (index < 0 || index >= circle.length) return circle;
  return [...circle.slice(0, index), ...circle.slice(index + 1)];
}

/**
 * For each circle member, build a family link payload at that
 * member's detail level. Returns one payload per member.
 *
 * The caller supplies the planFamilyShare function and opts builder
 * so this module stays pure and does not import the full family link
 * machinery directly (avoiding circular dependencies).
 */
export interface CirclePayload {
  member: CircleMember;
  payload: unknown;
}

export function buildCirclePayloads<TTrip, TDay, TItem, TOpts, TPlan extends { payload: unknown }>(
  circle: CircleMember[],
  trip: TTrip,
  days: TDay[],
  items: TItem[],
  baseOpts: TOpts,
  planFn: (trip: TTrip, days: TDay[], items: TItem[], opts: TOpts) => TPlan,
  withDetail: (opts: TOpts, detail: FamilyDetail) => TOpts,
): CirclePayload[] {
  return circle.map((member) => {
    const opts = withDetail(baseOpts, member.detail);
    const plan = planFn(trip, days, items, opts);
    return { member, payload: plan.payload };
  });
}

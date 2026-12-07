// Collaboration foundation (parity build step 1): the pure logic
// behind trip membership roles, comments, invite links, presence,
// and the trip activity feed. Everything here is deterministic and
// free of I/O; the network shapes live in
// services/collaboration.ts, the SQL gates live in
// supabase/schema.sql (daybench.trip_comments and the invite link
// commands), and the rendering lives in ui/collab-panel.ts and
// ui/expansion.ts.
//
// Roles mirror daybench.trip_members exactly: 'owner', 'editor',
// 'viewer'. The plan gate is the server's can_write_trip (owner and
// editor); the client checks here only decide what to offer, never
// what is allowed.

import type { ItemEvent, ItemEventType } from './types';
import type { UnifiedUndoEntry } from './undo';

export type TripRole = 'owner' | 'editor' | 'viewer';

/** Roles an invite link or a membership command may grant. The
 *  owner role is never granted: it belongs to the trip's creator. */
export type GrantableRole = 'editor' | 'viewer';

export function parseTripRole(value: unknown): TripRole | null {
  return value === 'owner' || value === 'editor' || value === 'viewer'
    ? value
    : null;
}

/** May this role change the plan (the can_write_trip gate)? */
export function roleCanEditPlan(role: TripRole | null): boolean {
  return role === 'owner' || role === 'editor';
}

/** May this role invite, re role, or remove members? */
export function roleCanManageMembers(role: TripRole | null): boolean {
  return role === 'owner';
}

/** May this role take part in trip discussion? Every member may;
 *  discussion is not a plan write. Non members may not. */
export function roleCanComment(role: TripRole | null): boolean {
  return role !== null;
}

// ---------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------

export interface TripComment {
  id: string;
  tripId: string;
  /** Local day id (core/types Day.id space). Null only for a comment
   *  that names a block whose day is unknown to the reader. */
  dayId: string | null;
  /** Local item id for a block comment; null for a day comment. */
  itemId: string | null;
  authorId: string;
  /** Display label for the author, resolved by the caller (a member
   *  name or a short fallback). Never an email address. */
  authorLabel: string;
  body: string;
  createdAtISO: string;
  editedAtISO: string | null;
}

export const COMMENT_BODY_MAX = 2000;

/** The body a comment may carry, trimmed, or null when it is empty
 *  or over the server check's limit. The SQL check
 *  (trip_comments_body_nonempty) enforces the same bounds. */
export function validateCommentBody(body: unknown): string | null {
  if (typeof body !== 'string') return null;
  const trimmed = body.trim();
  if (trimmed.length === 0 || trimmed.length > COMMENT_BODY_MAX) return null;
  return trimmed;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** Strictly validate one comment record (a local build or a server
 *  row mapped into this shape). Returns a normalized copy or null. */
export function parseTripComment(raw: unknown): TripComment | null {
  if (!isRecord(raw)) return null;
  const id = stringOrNull(raw.id);
  const tripId = stringOrNull(raw.tripId);
  const authorId = stringOrNull(raw.authorId);
  const body = validateCommentBody(raw.body);
  const createdAtISO = stringOrNull(raw.createdAtISO);
  if (!id || !tripId || !authorId || body === null || !createdAtISO) return null;
  const dayId = raw.dayId === null ? null : stringOrNull(raw.dayId);
  const itemId = raw.itemId === null ? null : stringOrNull(raw.itemId);
  if (dayId === null && itemId === null) return null;
  return {
    id,
    tripId,
    dayId,
    itemId,
    authorId,
    authorLabel:
      typeof raw.authorLabel === 'string' && raw.authorLabel.length > 0
        ? raw.authorLabel
        : 'A trip member',
    body,
    createdAtISO,
    editedAtISO: raw.editedAtISO === null ? null : stringOrNull(raw.editedAtISO),
  };
}

/** May this user delete the comment? Its author, or the trip owner
 *  (the SQL delete policy carries the same rule). */
export function canDeleteComment(
  comment: TripComment,
  userId: string | null,
  role: TripRole | null,
): boolean {
  if (!userId) return false;
  return comment.authorId === userId || role === 'owner';
}

/** Comments for one day view: the day's own comments plus its
 *  blocks' comments, oldest first (a conversation reads downward). */
export function commentsForDay(
  comments: readonly TripComment[],
  dayId: string,
): TripComment[] {
  return comments
    .filter((c) => c.dayId === dayId)
    .sort(
      (a, b) =>
        a.createdAtISO.localeCompare(b.createdAtISO) || a.id.localeCompare(b.id),
    );
}

/** Comments on one block, oldest first. */
export function commentsForItem(
  comments: readonly TripComment[],
  itemId: string,
): TripComment[] {
  return comments
    .filter((c) => c.itemId === itemId)
    .sort(
      (a, b) =>
        a.createdAtISO.localeCompare(b.createdAtISO) || a.id.localeCompare(b.id),
    );
}

// ---------------------------------------------------------------------
// Invite links (foundation share_links, kind 'trip_invite')
// ---------------------------------------------------------------------

export interface TripInvitePayload {
  /** The trip's envelope UUID (the sync boundary id), exactly as the
   *  SQL command writes it into payload_ref. */
  tripId: string;
  role: GrantableRole;
}

const UUID_SHAPE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The payload_ref text the invite commands carry. Mirrors the SQL
 *  jsonb_build_object('trip_id', ..., 'role', ...) shape. */
export function encodeInvitePayload(payload: TripInvitePayload): string {
  return JSON.stringify({ trip_id: payload.tripId, role: payload.role });
}

/** Parse a payload_ref back, or null when it is not a well formed
 *  trip invite payload. */
export function parseInvitePayload(text: unknown): TripInvitePayload | null {
  if (typeof text !== 'string') return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  const tripId = parsed.trip_id;
  const role = parsed.role;
  if (typeof tripId !== 'string' || !UUID_SHAPE.test(tripId)) return null;
  if (role !== 'editor' && role !== 'viewer') return null;
  return { tripId, role };
}

/** The path an invite link opens in the app. The token is the
 *  foundation share_links token (unguessable, revocable, expiring);
 *  no trip data rides in the URL beyond it. */
export function inviteLinkPath(token: string): string {
  return '/join/' + encodeURIComponent(token);
}

export function inviteTokenFromPath(path: string): string | null {
  const m = /^\/join\/([^/?#]+)/.exec(path);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------
// Presence (Supabase Realtime presence state, shaped by the client)
// ---------------------------------------------------------------------

export interface PresenceMember {
  userId: string;
  label: string;
}

/** One raw presence entry, as the Realtime client reports it. */
export interface PresenceEntry {
  user_id?: unknown;
  userId?: unknown;
  label?: unknown;
  displayName?: unknown;
}

/** Flatten a presence state ({ key: [entry, ...] }) into the people
 *  viewing now: one row per user (several devices collapse), sorted
 *  by label so the row of faces is stable across syncs. */
export function mergePresence(
  state: Record<string, readonly PresenceEntry[]>,
): PresenceMember[] {
  const byUser = new Map<string, PresenceMember>();
  for (const entries of Object.values(state)) {
    for (const entry of entries) {
      const userId =
        typeof entry.user_id === 'string'
          ? entry.user_id
          : typeof entry.userId === 'string'
            ? entry.userId
            : null;
      if (!userId) continue;
      const label =
        typeof entry.label === 'string' && entry.label.length > 0
          ? entry.label
          : typeof entry.displayName === 'string' && entry.displayName.length > 0
            ? entry.displayName
            : 'A trip member';
      // Several devices collapse to one person. The label that wins is the
      // alphabetically first, so the same state always reads the same.
      const have = byUser.get(userId);
      if (!have || label.localeCompare(have.label) < 0) byUser.set(userId, { userId, label });
    }
  }
  return [...byUser.values()].sort(
    (a, b) => a.label.localeCompare(b.label) || a.userId.localeCompare(b.userId),
  );
}

// ---------------------------------------------------------------------
// Activity feed
// ---------------------------------------------------------------------

export interface ActivityEntry {
  id: string;
  atISO: string;
  kind: 'change' | 'comment';
  text: string;
}

const EVENT_VERBS: Record<ItemEventType, (title: string) => string> = {
  created: (t) => `Added ${t}`,
  moved: (t) => `Moved ${t}`,
  promoted: (t) => `Moved ${t} into the plan`,
  demoted: (t) => `Moved ${t} back to the bench`,
  dropped: (t) => `Dropped ${t}`,
  done: (t) => `Marked ${t} as done`,
  restored: (t) => `Restored ${t}`,
  missed: (t) => `${t} was missed`,
};

/** One item event in plain words. The item's title wins; the
 *  event's own detail is the fallback, then the bare verb. */
export function summarizeItemEvent(
  event: ItemEvent,
  itemTitle?: string | null,
): string {
  const title = itemTitle && itemTitle.length > 0 ? itemTitle : null;
  if (title) return EVENT_VERBS[event.type](title);
  if (event.detail && event.detail.length > 0) return event.detail;
  return EVENT_VERBS[event.type]('a plan item');
}

/** The trip's activity feed, newest first: item changes (the synced
 *  item_events log), the unified undo history's change labels, and
 *  comments, merged on one clock. The undo history rides along
 *  because its labels are the plainest summary of the bigger changes
 *  (reflows, disruption answers, branch choices) that item events do
 *  not cover; entries already undone are skipped, since their change
 *  is no longer in the plan. */
export function buildActivityFeed(input: {
  events: readonly ItemEvent[];
  undoEntries?: readonly UnifiedUndoEntry[];
  comments?: readonly TripComment[];
  itemTitles?: ReadonlyMap<string, string>;
  limit?: number;
}): ActivityEntry[] {
  return buildActivityFeedPage(input).entries;
}

/** The feed with how many entries existed before the limit cut it. */
export function buildActivityFeedPage(input: {
  events: readonly ItemEvent[];
  undoEntries?: readonly UnifiedUndoEntry[];
  comments?: readonly TripComment[];
  itemTitles?: ReadonlyMap<string, string>;
  limit?: number;
}): { entries: ActivityEntry[]; total: number; truncated: boolean } {
  const out: ActivityEntry[] = [];
  for (const event of input.events) {
    out.push({
      id: 'event:' + event.id,
      atISO: event.atISO,
      kind: 'change',
      text: summarizeItemEvent(event, input.itemTitles?.get(event.itemId)),
    });
  }
  for (const entry of input.undoEntries ?? []) {
    if (entry.undoneAtISO !== null) continue;
    out.push({
      id: 'undo:' + entry.id,
      atISO: entry.createdAtISO,
      kind: 'change',
      text: entry.label && entry.label.length > 0 ? entry.label : 'Changed the plan',
    });
  }
  for (const comment of input.comments ?? []) {
    const preview =
      comment.body.length > 80 ? comment.body.slice(0, 77) + '...' : comment.body;
    out.push({
      id: 'comment:' + comment.id,
      atISO: comment.createdAtISO,
      kind: 'comment',
      text: `${comment.authorLabel} commented: ${preview}`,
    });
  }
  out.sort(
    (a, b) => b.atISO.localeCompare(a.atISO) || b.id.localeCompare(a.id),
  );
  const limit = input.limit ?? 50;
  const entries = out.slice(0, Math.max(0, limit));
  return { entries, total: out.length, truncated: entries.length < out.length };
}

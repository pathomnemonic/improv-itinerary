// Collaboration service (parity build step 1): the network side of
// trip membership, invite links, comments, presence, and the
// activity feed. Pure rules live in core/collaboration.ts; the
// database gates live in supabase/schema.sql.
//
// Shapes, following the fleet patterns in supabase-store.ts:
// - Membership reads are plain selects on daybench.trip_members
//   (members may read the membership of trips they can read; writes
//   stay server commands there, unchanged by this service).
// - Comments are ordinary client writes on daybench.trip_comments,
//   gated by that table's RLS: any member may post, only the author
//   may edit, the author or the trip owner may delete. Comments are
//   server only data (no local collection): offline, every read
//   answers empty and every write refuses plainly, never queues.
// - Invite links are foundation share links (public.share_links,
//   app_id 'improv', kind 'trip_invite') minted and accepted through
//   the daybench commands create_trip_invite_link and
//   accept_trip_invite_link, which re check ownership server side.
//   Listing and revoking the caller's own links uses the foundation
//   table and its revoke command through a public schema client.
// - Presence rides a Supabase Realtime presence channel per trip.
//   It is best effort by design: no client, no network, or a failed
//   channel simply means nobody is shown as viewing, never an error
//   surface.
//
// Trip ids cross the sync boundary exactly as in supabase-store.ts:
// local string ids map to envelope UUIDs through services/id-map.ts,
// and day and item ids inside comments stay in the local id space
// (the field_confirmations precedent).

import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuthService } from './auth';
import { toRemoteId } from './id-map';
import { createSupabaseClient } from './supabase-client';
import type { Item, ItemEvent } from '../core/types';
import type { UnifiedUndoEntry } from '../core/undo';
import {
  buildActivityFeed,
  inviteLinkPath,
  mergePresence,
  parseInvitePayload,
  parseTripComment,
  parseTripRole,
  validateCommentBody,
  type ActivityEntry,
  type GrantableRole,
  type PresenceMember,
  type TripComment,
  type TripRole,
} from '../core/collaboration';

export interface TripMemberInfo {
  userId: string;
  role: TripRole;
}

export interface TripInviteLink {
  id: string;
  token: string;
  path: string;
  role: GrantableRole;
  expiresAtISO: string | null;
  revoked: boolean;
}

export interface PresenceHandle {
  close: () => void;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A v4 UUID without depending on crypto.randomUUID being present. */
function newUuid(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  const b = new Uint8Array(16);
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
}

type RealtimeChannel = ReturnType<SupabaseClient['channel']>;
interface PresenceChannel {
  channel: RealtimeChannel;
  listeners: Set<(members: PresenceMember[]) => void>;
  last: PresenceMember[] | null;
}

/** A consumer callback must never be mistaken for bad presence data. */
function safeCall(fn: (members: PresenceMember[]) => void, members: PresenceMember[]): void {
  try {
    fn(members);
  } catch {
    // The consumer's problem; presence carries on.
  }
}

interface CommentRow {
  id: string;
  trip_id: string;
  day_id: string | null;
  item_id: string | null;
  author_id: string;
  body: string;
  created_at: string;
  edited_at: string | null;
}

export class CollaborationService {
  private readonly client: SupabaseClient | null;
  private readonly publicClient: SupabaseClient | null;
  private readonly auth: AuthService;

  constructor(deps: {
    client: SupabaseClient | null;
    auth: AuthService;
    /** Public schema client for the foundation share_links table.
     *  Built from the same environment when not supplied. */
    publicClient?: SupabaseClient | null;
    /** The account sync toggle. Collaboration needs sync: with it off the sections do not appear
     *  and nothing here reads or writes the server. Omitted: always on (tests, older callers). */
    syncEnabled?: () => boolean;
  }) {
    this.syncEnabled = deps.syncEnabled ?? (() => true);
    this.client = deps.client;
    this.auth = deps.auth;
    this.publicClient =
      deps.publicClient !== undefined
        ? deps.publicClient
        : deps.client
          ? createSupabaseClient({ schema: 'public' })
          : null;
  }

  /** Collaboration exists only with a configured client and a
   *  signed in user. Everything else degrades to absence. */
  private readonly syncEnabled: () => boolean;

  /** True when collaboration is switched off by the sync toggle (a session may still be signed in). */
  get pausedBySyncToggle(): boolean {
    return this.client !== null && this.auth.currentUser() !== null && !this.syncEnabled();
  }

  private get ready(): boolean {
    return this.client !== null && this.auth.currentUser() !== null && this.syncEnabled();
  }

  private requireReady(): SupabaseClient {
    if (!this.client) {
      throw new Error('Collaboration needs an account connection');
    }
    if (!this.auth.currentUser()) {
      throw new Error('Collaboration needs a signed in user');
    }
    if (!this.syncEnabled()) {
      throw new Error('Collaboration is paused while sync is off');
    }
    return this.client;
  }

  // -----------------------------------------------------------------
  // Membership
  // -----------------------------------------------------------------

  /** The caller's role on the trip, or null when they are not a
   *  member (or collaboration is unavailable). */
  async myRole(tripId: string): Promise<TripRole | null> {
    if (!this.ready || !this.client) return null;
    const user = this.auth.currentUser();
    if (!user) return null;
    const { data, error } = await this.client
      .from('trip_members')
      .select('role')
      .eq('trip_id', toRemoteId(tripId))
      .eq('user_id', user.id)
      .maybeSingle();
    if (error || !data) return null;
    return parseTripRole((data as { role?: unknown }).role);
  }

  /** Every member of the trip with their role. Members only: RLS
   *  answers an empty list to anyone else. */
  async listMembers(tripId: string): Promise<TripMemberInfo[]> {
    if (!this.ready || !this.client) return [];
    const { data, error } = await this.client
      .from('trip_members')
      .select('user_id, role')
      .eq('trip_id', toRemoteId(tripId));
    if (error || !data) return [];
    const out: TripMemberInfo[] = [];
    for (const row of data as { user_id?: unknown; role?: unknown }[]) {
      const role = parseTripRole(row.role);
      if (typeof row.user_id === 'string' && role) {
        out.push({ userId: row.user_id, role });
      }
    }
    return out.sort(
      (a, b) => a.role.localeCompare(b.role) || a.userId.localeCompare(b.userId),
    );
  }

  // -----------------------------------------------------------------
  // Invite links
  // -----------------------------------------------------------------

  /** Mint an invite link for the trip. Owner only, enforced server
   *  side by create_trip_invite_link; a refusal surfaces as a throw. */
  async createInviteLink(
    tripId: string,
    role: GrantableRole = 'viewer',
    expiresAtISO?: string | null,
  ): Promise<TripInviteLink> {
    const client = this.requireReady();
    const { data, error } = await client.rpc('create_trip_invite_link', {
      p_trip_id: toRemoteId(tripId),
      p_role: role,
      p_expires_at: expiresAtISO ?? null,
    });
    if (error) throw error;
    const row = data as {
      id?: unknown;
      token?: unknown;
      payload_ref?: unknown;
      expires_at?: unknown;
      revoked_at?: unknown;
    } | null;
    if (!row || typeof row.id !== 'string' || typeof row.token !== 'string') {
      throw new Error('Invite command returned no link');
    }
    const payload = parseInvitePayload(row.payload_ref);
    return {
      id: row.id,
      token: row.token,
      path: inviteLinkPath(row.token),
      role: payload?.role ?? role,
      expiresAtISO: typeof row.expires_at === 'string' ? row.expires_at : null,
      revoked: typeof row.revoked_at === 'string',
    };
  }

  /** Accept an invite link as the signed in user. Returns the new
   *  (or existing) membership, keyed by the trip's envelope UUID:
   *  the local trip id is learned from the next sync pull, exactly
   *  as with trips shared by the membership commands. */
  async acceptInviteLink(token: string): Promise<{
    remoteTripId: string;
    userId: string;
    role: TripRole;
  }> {
    const client = this.requireReady();
    const { data, error } = await client.rpc('accept_trip_invite_link', {
      p_token: token,
    });
    if (error) throw error;
    const row = data as {
      trip_id?: unknown;
      user_id?: unknown;
      role?: unknown;
    } | null;
    const role = parseTripRole(row?.role);
    if (
      !row ||
      typeof row.trip_id !== 'string' ||
      typeof row.user_id !== 'string' ||
      !role
    ) {
      throw new Error('Invite command returned no membership');
    }
    return { remoteTripId: row.trip_id, userId: row.user_id, role };
  }

  /** The caller's own invite links for one trip (the foundation
   *  table's RLS shows a user only their own links). */
  async listInviteLinks(tripId: string): Promise<TripInviteLink[]> {
    if (!this.ready || !this.publicClient) return [];
    const remoteTripId = toRemoteId(tripId);
    const { data, error } = await this.publicClient
      .from('share_links')
      .select('id, token, payload_ref, expires_at, revoked_at')
      .eq('app_id', 'improv')
      .eq('kind', 'trip_invite')
      // payload_ref is a JSON string holding the trip uuid: narrow the read to
      // this trip on the server, then verify exactly below.
      .like('payload_ref', '%' + remoteTripId + '%')
      .is('revoked_at', null)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error || !data) return [];
    const nowMs = Date.now();
    const out: TripInviteLink[] = [];
    for (const row of data as Record<string, unknown>[]) {
      const payload = parseInvitePayload(row.payload_ref);
      if (!payload || payload.tripId !== remoteTripId) continue;
      if (typeof row.id !== 'string' || typeof row.token !== 'string') continue;
      if (typeof row.revoked_at === 'string') continue;
      if (typeof row.expires_at === 'string') {
        const exp = Date.parse(row.expires_at);
        if (Number.isFinite(exp) && exp <= nowMs) continue;
      }
      out.push({
        id: row.id,
        token: row.token,
        path: inviteLinkPath(row.token),
        role: payload.role,
        expiresAtISO:
          typeof row.expires_at === 'string' ? row.expires_at : null,
        revoked: typeof row.revoked_at === 'string',
      });
    }
    return out;
  }

  /** Revoke one of the caller's own invite links, through the
   *  foundation's revoke command. */
  async revokeInviteLink(id: string): Promise<void> {
    this.requireReady();
    if (!this.publicClient) {
      throw new Error('Collaboration needs an account connection');
    }
    const { error } = await this.publicClient.rpc('revoke_share_link', {
      p_id: id,
    });
    if (error) throw error;
  }

  // -----------------------------------------------------------------
  // Comments
  // -----------------------------------------------------------------

  private toComment(row: CommentRow): TripComment | null {
    const me = this.auth.currentUser();
    return parseTripComment({
      id: row.id,
      tripId: row.trip_id,
      dayId: row.day_id,
      itemId: row.item_id,
      authorId: row.author_id,
      authorLabel: me && me.id === row.author_id ? 'You' : 'A trip member',
      body: row.body,
      createdAtISO: row.created_at,
      editedAtISO: row.edited_at,
    });
  }

  /** Every comment on the trip, oldest first. Non members and the
   *  offline case both answer empty (RLS and absence respectively). */
  async listComments(tripId: string): Promise<TripComment[]> {
    if (!this.ready || !this.client) return [];
    const { data, error } = await this.client
      .from('trip_comments')
      .select('id, trip_id, day_id, item_id, author_id, body, created_at, edited_at')
      .eq('trip_id', toRemoteId(tripId))
      .order('created_at', { ascending: true });
    if (error || !data) return [];
    const out: TripComment[] = [];
    for (const row of data as CommentRow[]) {
      const comment = this.toComment(row);
      // Present comments in the local id space: the trip id becomes
      // the caller's local id; day and item ids already are local.
      if (comment) out.push({ ...comment, tripId });
    }
    return out;
  }

  /** Post a comment on a day (itemId null) or a block. Any member
   *  may comment; the server refuses non members. */
  async addComment(input: {
    tripId: string;
    dayId: string | null;
    itemId: string | null;
    body: string;
    /** Optional stable id for this draft; reuse it when retrying. */
    id?: string;
  }): Promise<TripComment> {
    const client = this.requireReady();
    const user = this.auth.currentUser();
    if (!user) throw new Error('Collaboration needs a signed in user');
    const body = validateCommentBody(input.body);
    if (body === null) {
      throw new Error('A comment needs text (up to 2000 characters)');
    }
    if (!input.dayId && !input.itemId) {
      throw new Error('A comment needs a day or a block to attach to');
    }
    // The id comes from the caller when it keeps one per draft, so a retry
    // re-sends the same row instead of posting twice. Timestamps are the
    // server's (created_at defaults to now()), never the device clock.
    const id = input.id && UUID_RE.test(input.id) ? input.id : newUuid();
    const insertRow = {
      id,
      trip_id: toRemoteId(input.tripId),
      day_id: input.dayId,
      item_id: input.itemId,
      author_id: user.id,
      body,
    };
    const { data, error } = await client
      .from('trip_comments')
      .upsert(insertRow, { onConflict: 'id', ignoreDuplicates: true })
      .select('id, trip_id, day_id, item_id, author_id, body, created_at, edited_at');
    if (error) throw error;
    const stored = (Array.isArray(data) ? data[0] : null) as CommentRow | null;
    const row: CommentRow = stored ?? {
      ...insertRow,
      created_at: new Date().toISOString(),
      edited_at: null,
    };
    const comment = this.toComment(row);
    if (!comment) throw new Error('The comment could not be recorded');
    return { ...comment, tripId: input.tripId };
  }

  /** Edit the caller's own comment. RLS refuses anyone else's. */
  async editComment(comment: TripComment, body: string): Promise<void> {
    const client = this.requireReady();
    const next = validateCommentBody(body);
    if (next === null) {
      throw new Error('A comment needs text (up to 2000 characters)');
    }
    const { data, error } = await client
      .from('trip_comments')
      .update({ body: next, edited_at: new Date().toISOString() })
      .eq('id', comment.id)
      .eq('trip_id', toRemoteId(comment.tripId))
      .select('id');
    if (error) throw error;
    if (!Array.isArray(data) || data.length === 0) {
      throw new Error('That comment could not be edited');
    }
  }

  /** Delete a comment. RLS allows the author and the trip owner. */
  async deleteComment(comment: TripComment): Promise<void> {
    const client = this.requireReady();
    const { data, error } = await client
      .from('trip_comments')
      .delete()
      .eq('id', comment.id)
      .eq('trip_id', toRemoteId(comment.tripId))
      .select('id');
    if (error) throw error;
    if (!Array.isArray(data) || data.length === 0) {
      throw new Error('That comment could not be deleted');
    }
  }

  // -----------------------------------------------------------------
  // Presence
  // -----------------------------------------------------------------

  /** Join the trip's presence channel and report who is viewing
   *  now through onChange. Best effort: any failure (no client,
   *  offline, channel error) reports an empty room and the returned
   *  handle simply closes nothing. */
  joinPresence(
    tripId: string,
    me: { userId: string; label: string },
    onChange: (members: PresenceMember[]) => void,
  ): PresenceHandle {
    const user = this.auth.currentUser();
    const client = this.client;
    // Identity is the signed in user's, never the caller's claim.
    if (!client || !this.ready || !user) {
      onChange([]);
      return { close: () => {} };
    }
    const key = toRemoteId(tripId);
    const shared = this.presence.get(key);
    if (shared) {
      // One channel per trip: a second join listens on the first.
      shared.listeners.add(onChange);
      if (shared.last) safeCall(onChange, shared.last);
      return { close: () => this.leavePresence(key, onChange) };
    }
    try {
      const channel = client.channel('trip-presence:' + key, {
        config: { presence: { key: user.id } },
      });
      const entry: PresenceChannel = { channel, listeners: new Set([onChange]), last: null };
      this.presence.set(key, entry);
      const emit = (members: PresenceMember[]): void => {
        entry.last = members;
        for (const l of entry.listeners) safeCall(l, members);
      };
      channel.on('presence', { event: 'sync' }, () => {
        let members: PresenceMember[];
        try {
          members = mergePresence(
            channel.presenceState() as Record<
              string,
              readonly { user_id?: unknown; label?: unknown }[]
            >,
          );
        } catch {
          members = [];
        }
        emit(members);
      });
      channel.subscribe((status: string) => {
        if (status === 'SUBSCRIBED') {
          const tracked = channel.track({
            user_id: user.id,
            label: me.label,
            online_at: new Date().toISOString(),
          });
          Promise.resolve(tracked).catch(() => {});
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          // Presence is best effort: an empty room, never an error surface.
          emit([]);
        }
      });
      return { close: () => this.leavePresence(key, onChange) };
    } catch {
      this.presence.delete(key);
      safeCall(onChange, []);
      return { close: () => {} };
    }
  }

  private readonly presence = new Map<string, PresenceChannel>();

  private leavePresence(key: string, listener: (members: PresenceMember[]) => void): void {
    const entry = this.presence.get(key);
    if (!entry || !entry.listeners.delete(listener)) return;
    if (entry.listeners.size > 0) return;
    this.presence.delete(key);
    const swallow = (p: unknown): void => {
      try {
        Promise.resolve(p).catch(() => {});
      } catch {
        // Closing is best effort too.
      }
    };
    try {
      swallow(entry.channel.untrack());
    } catch {
      // Same.
    }
    try {
      swallow(this.client?.removeChannel(entry.channel));
    } catch {
      // Same.
    }
  }

  // -----------------------------------------------------------------
  // Activity feed
  // -----------------------------------------------------------------

  /** The trip's activity feed, built from data the app already
   *  holds: the synced item events and the unified undo history
   *  (read by the caller through the repository, so this service
   *  stays free of the local store), plus the server comments. It is
   *  synchronous on purpose: the caller fetches the comments (listComments)
   *  and passes them in, so one render reads each source once. */
  activityForTrip(
    data: {
      events: readonly ItemEvent[];
      undoEntries: readonly UnifiedUndoEntry[];
      items: readonly Item[];
    },
    tripId: string,
    comments: readonly TripComment[] = [],
    limit = 50,
  ): ActivityEntry[] {
    const itemTitles = new Map<string, string>();
    for (const item of data.items) {
      if (item.tripId === tripId) itemTitles.set(item.id, item.title);
    }
    return buildActivityFeed({
      events: data.events.filter((e) => e.tripId === tripId),
      undoEntries: data.undoEntries.filter((e) => e.tripId === tripId),
      comments: comments.filter((c) => c.tripId === tripId),
      itemTitles,
      limit,
    });
  }
}

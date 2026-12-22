// Shared trip space service: reactions, nudges.
// Follows the client construction and error honesty of collaboration.ts.
// Presence is re-exported from CollaborationService, never duplicated.
// Opt-in location sharing is not touched. No app.ts edits, no UI.

import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuthService } from './auth';
import { toRemoteId } from './id-map';
import { createSupabaseClient } from './supabase-client';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface TripReaction {
  id: string;
  tripId: string;
  dayId: string | null;
  itemId: string | null;
  authorId: string;
  kind: string;
  createdAt: string;
}

export interface TripNudge {
  id: string;
  tripId: string;
  dayId: string | null;
  itemId: string | null;
  authorId: string;
  recipientId: string;
  note: string;
  createdAt: string;
  readAt: string | null;
}

// ---------------------------------------------------------------------------
// Owned interface
// ---------------------------------------------------------------------------

export interface SharedSpaceService {
  listReactions(tripId: string): Promise<TripReaction[]>;
  toggleReaction(tripId: string, target: { dayId?: string; itemId?: string }, kind: string): Promise<void>;
  sendNudge(
    tripId: string,
    target: { dayId?: string; itemId?: string },
    recipientId: string,
    note?: string,
  ): Promise<string>;
  listNudges(tripId: string): Promise<TripNudge[]>;
  markNudgeRead(nudgeId: string): Promise<void>;
}

// ---------------------------------------------------------------------------
// Implementation
// ---------------------------------------------------------------------------

export class DefaultSharedSpaceService implements SharedSpaceService {
  private readonly client: SupabaseClient | null;
  private readonly auth: AuthService;

  constructor(deps: { client: SupabaseClient | null; auth: AuthService }) {
    this.client = deps.client;
    this.auth = deps.auth;
  }

  private get ready(): boolean {
    return this.client !== null && this.auth.currentUser() !== null;
  }

  private requireReady(): SupabaseClient {
    if (!this.client) throw new Error('Shared space needs an account connection');
    if (!this.auth.currentUser()) throw new Error('Shared space needs a signed in user');
    return this.client;
  }

  async listReactions(tripId: string): Promise<TripReaction[]> {
    if (!this.ready || !this.client) return [];
    const { data, error } = await this.client
      .from('trip_reactions')
      .select('id, trip_id, day_id, item_id, author_id, kind, created_at')
      .eq('trip_id', toRemoteId(tripId))
      .order('created_at', { ascending: true });
    if (error || !data) return [];
    return (data as Record<string, unknown>[]).map((row) => ({
      id: row.id as string,
      tripId,
      dayId: (row.day_id as string) ?? null,
      itemId: (row.item_id as string) ?? null,
      authorId: row.author_id as string,
      kind: row.kind as string,
      createdAt: row.created_at as string,
    }));
  }

  async toggleReaction(
    tripId: string,
    target: { dayId?: string; itemId?: string },
    kind: string,
  ): Promise<void> {
    const client = this.requireReady();
    const user = this.auth.currentUser();
    if (!user) throw new Error('Shared space needs a signed in user');
    const remoteTripId = toRemoteId(tripId);

    // Check if reaction already exists.
    let query = client
      .from('trip_reactions')
      .select('id')
      .eq('trip_id', remoteTripId)
      .eq('author_id', user.id)
      .eq('kind', kind);

    if (target.itemId) {
      query = query.eq('item_id', target.itemId);
    } else if (target.dayId) {
      query = query.eq('day_id', target.dayId).is('item_id', null);
    }

    const { data: existing, error } = await query.maybeSingle();
    if (error) throw error;

    if (existing && typeof (existing as { id?: unknown }).id === 'string') {
      // Remove.
      await client.from('trip_reactions').delete().eq('id', (existing as { id: string }).id);
    } else {
      // Add.
      await client.from('trip_reactions').insert({
        trip_id: remoteTripId,
        day_id: target.dayId ?? null,
        item_id: target.itemId ?? null,
        author_id: user.id,
        kind,
      });
    }
  }

  async sendNudge(
    tripId: string,
    target: { dayId?: string; itemId?: string },
    recipientId: string,
    note?: string,
  ): Promise<string> {
    const client = this.requireReady();

    const { data, error } = await client.rpc('improv_nudge_send', {
      p_trip_id: toRemoteId(tripId),
      p_day_id: target.dayId ?? null,
      p_item_id: target.itemId ?? null,
      p_recipient_id: recipientId,
      p_note: note ?? '',
    });
    if (error) throw error;
    const nudgeId = data as string;

    // Push notification for the nudge.
    try {
      await client.rpc('enqueue_push_event', {
        p_trip_id: toRemoteId(tripId),
        p_category: 'collaborator.nudge',
        p_title: 'You got a nudge',
        p_body: 'Someone nudged you about an item on your trip.',
        p_data: JSON.stringify({ tripId: toRemoteId(tripId), nudgeId }),
        p_dedupe_key: 'nudge:' + nudgeId,
        p_ttl_seconds: 3600,
        p_collapse_key: 'nudge',
        p_audience: 'named',
        p_recipient_user_id: recipientId,
      });
    } catch {
      // Push is best effort; the nudge itself was saved.
    }

    return nudgeId;
  }

  async listNudges(tripId: string): Promise<TripNudge[]> {
    if (!this.ready || !this.client) return [];
    const { data, error } = await this.client
      .from('trip_nudges')
      .select('id, trip_id, day_id, item_id, author_id, recipient_id, note, created_at, read_at')
      .eq('trip_id', toRemoteId(tripId))
      .order('created_at', { ascending: true });
    if (error || !data) return [];
    return (data as Record<string, unknown>[]).map((row) => ({
      id: row.id as string,
      tripId,
      dayId: (row.day_id as string) ?? null,
      itemId: (row.item_id as string) ?? null,
      authorId: row.author_id as string,
      recipientId: row.recipient_id as string,
      note: (row.note as string) ?? '',
      createdAt: row.created_at as string,
      readAt: (row.read_at as string) ?? null,
    }));
  }

  async markNudgeRead(nudgeId: string): Promise<void> {
    const client = this.requireReady();
    const { error } = await client.rpc('improv_nudge_read', { p_id: nudgeId });
    if (error) throw error;
  }
}

// Push and share service for Improv (push and share build, Dec 2,
// 2026). The app's one door to the foundation built for the fleet
// (settled plan, files/push-share-implementation-plan-2026-12-02.md):
//
//   - Remote push events are produced through the daybench
//     .enqueue_push_event RPC (supabase/migrations in this repo),
//     which resolves recipients from trip membership, honors each
//     recipient's notification_preferences row, and inserts into the
//     foundation outbox with the event's dedupe key. The send-push
//     dispatcher delivers from there; until it is deployed, events
//     queue honestly in the outbox and nothing pretends to send.
//   - Preferences live in public.notification_preferences (own rows,
//     client writable); defaults live in core/push-events.ts.
//   - Day snapshot share links are foundation public.share_links
//     rows (kind 'day_snapshot') created, resolved, and revoked
//     through the foundation's security definer functions. The
//     snapshot JSON itself rides in payload_ref (see
//     core/day-snapshot.ts for why that is safe).
//   - Device registration uses the shared client package copied into
//     services/push-share (the fleet pattern): iOS stores a native
//     APNs token with provider 'apns', Android an FCM token with
//     provider 'fcm'. No Firebase exists anywhere on the iOS path.
//
// Everything here degrades to unavailable when Supabase is not
// configured for the build or nobody is signed in: the app stays
// fully local, exactly as it does for account sync.

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  PUSH_CATEGORIES,
  collaboratorProposalEvent,
  isPushCategory,
  missedCheckIns,
  ownerDisruptionEvent,
  pushCategoryDefault,
  safetyCheckInMissedEvent,
  safetyHelpRequestEvent,
  tripReflowedEvent,
  type MissedCheckIn,
  type PushCategory,
  type PushEventDraft,
  type SafetyCheckInConfig,
} from '../core/push-events';
import {
  buildBlockSnapshot,
  buildDaySnapshot,
  parseDaySnapshot,
  serializeDaySnapshot,
  type DaySnapshot,
} from '../core/day-snapshot';
import {
  IMPROV_CATEGORY_CHANNELS,
  cleanDeliverySettings,
  type DeliveryMode,
  type DeliverySettings,
  type TripMute,
} from '../core/notification-customization';
import type { Day, Item, Trip } from '../core/types';
import { registerPush, supabaseDeviceTokenWriter, type RegisterPushResult } from './push-share/push';
import { renderCardPng, type CardLine } from './push-share/cards';
import { toRemoteId } from './id-map';

export interface EnqueueInput {
  tripId: string;
  category: PushCategory;
  title: string;
  body: string;
  data: Record<string, string>;
  dedupeKey: string;
  ttlSeconds: number;
  collapseKey: string | null;
  audience: PushEventDraft['audience'];
  recipientUserId: string | null;
}

export interface ShareLinkRow {
  id: string;
  kind: string;
  token: string;
  payloadRef: string;
  /** The server's own expiry, when the function returns one. */
  expiresAtISO?: string;
}

/**
 * The server surface the service needs, shaped so tests can fake it
 * without a Supabase client. The production implementation is
 * SupabasePushShareGateway below.
 */
export interface PushShareGateway {
  currentUserId(): Promise<string | null>;
  /** The stored preference, or null when no row exists (use default). */
  getPreference(userId: string, category: PushCategory): Promise<boolean | null>;
  setPreference(userId: string, category: PushCategory, enabled: boolean): Promise<void>;
  /** The stored delivery settings, or null when no row exists. */
  getDeliverySettings(userId: string): Promise<DeliverySettings | null>;
  setDeliverySettings(userId: string, settings: DeliverySettings): Promise<void>;
  /** The stored delivery mode, or null when no row exists (instant). */
  getDeliveryMode(userId: string, category: PushCategory): Promise<DeliveryMode | null>;
  /** Writes mode and on/off together: the row carries both. */
  setDeliveryMode(
    userId: string,
    category: PushCategory,
    mode: DeliveryMode,
    enabled: boolean,
  ): Promise<void>;
  listTripMutes(userId: string): Promise<TripMute[]>;
  setTripMute(userId: string, tripId: string, category: string, muted: boolean): Promise<void>;
  /** Inserts the outbox rows for an event; returns how many landed. */
  enqueueEvent(input: EnqueueInput): Promise<number>;
  createShareLink(kind: string, payloadRef: string, expiresAtISO: string | null): Promise<ShareLinkRow | null>;
  resolveShareLink(token: string): Promise<ShareLinkRow | null>;
  revokeShareLink(id: string): Promise<boolean>;
  /** The supabase-like handle the shared registration writer needs. */
  deviceTokenWriter(): (row: Record<string, unknown>) => Promise<void>;
}

interface RpcResult {
  data: unknown;
  error: { message: string } | null;
}

/**
 * The chainable shape the customization tables need (two filter
 * columns, upserts, deletes), kept separate from PostgrestLike
 * because that type was shaped for the three filter preference read.
 */
interface FilterChain extends PromiseLike<RpcResult> {
  eq(col: string, val: string): FilterChain;
}

interface CustomizationLike {
  from(table: string): {
    select(cols: string): FilterChain;
    upsert(
      row: Record<string, unknown>,
      options?: Record<string, unknown>,
    ): PromiseLike<RpcResult>;
    delete(): FilterChain;
  };
}

interface PostgrestLike {
  from(table: string): {
    select(cols: string): {
      eq(col: string, val: string): {
        eq(col: string, val: string): {
          eq(col: string, val: string): PromiseLike<{ data: unknown; error: { message: string } | null }>;
        };
      };
    };
    upsert(
      row: Record<string, unknown>,
      options?: Record<string, unknown>,
    ): PromiseLike<{ error: { message: string } | null }>;
  };
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<RpcResult>;
}

export class SupabasePushShareGateway implements PushShareGateway {
  constructor(private readonly client: SupabaseClient) {}

  private pub(): PostgrestLike {
    return (this.client as unknown as { schema(name: string): PostgrestLike }).schema('public');
  }

  private daybench(): PostgrestLike {
    return this.client as unknown as PostgrestLike;
  }

  async currentUserId(): Promise<string | null> {
    const { data } = await this.client.auth.getUser();
    return data.user?.id ?? null;
  }

  async getPreference(userId: string, category: PushCategory): Promise<boolean | null> {
    const { data, error } = await this.pub()
      .from('notification_preferences')
      .select('enabled')
      .eq('user_id', userId)
      .eq('app_id', 'improv')
      .eq('category', category);
    if (error) throw new Error('preference read failed: ' + error.message);
    const rows = data as Array<{ enabled?: unknown }> | null;
    if (!rows || rows.length === 0) return null;
    return rows[0].enabled === true;
  }

  async setPreference(userId: string, category: PushCategory, enabled: boolean): Promise<void> {
    const { error } = await this.pub()
      .from('notification_preferences')
      .upsert(
        {
          user_id: userId,
          app_id: 'improv',
          category,
          enabled,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,app_id,category' },
      );
    if (error) throw new Error('preference write failed: ' + error.message);
  }

  private custom(): CustomizationLike {
    return this.pub() as unknown as CustomizationLike;
  }

  async getDeliverySettings(userId: string): Promise<DeliverySettings | null> {
    const { data, error } = await this.custom()
      .from('notification_delivery_settings')
      .select('quiet_hours_enabled, quiet_start, quiet_end, timezone, digest_time')
      .eq('user_id', userId)
      .eq('app_id', 'improv');
    if (error) throw new Error('delivery settings read failed: ' + error.message);
    const rows = data as Array<Record<string, unknown>> | null;
    if (!rows || rows.length === 0) return null;
    const row = rows[0];
    return cleanDeliverySettings({
      quietHoursEnabled: row.quiet_hours_enabled === true,
      quietStart: typeof row.quiet_start === 'string' ? row.quiet_start.slice(0, 5) : null,
      quietEnd: typeof row.quiet_end === 'string' ? row.quiet_end.slice(0, 5) : null,
      timezone: typeof row.timezone === 'string' ? row.timezone : null,
      digestTime: typeof row.digest_time === 'string' ? row.digest_time.slice(0, 5) : undefined,
    });
  }

  async setDeliverySettings(userId: string, settings: DeliverySettings): Promise<void> {
    const { error } = await this.custom()
      .from('notification_delivery_settings')
      .upsert(
        {
          user_id: userId,
          app_id: 'improv',
          quiet_hours_enabled: settings.quietHoursEnabled,
          quiet_start: settings.quietStart,
          quiet_end: settings.quietEnd,
          timezone: settings.timezone,
          digest_time: settings.digestTime,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,app_id' },
      );
    if (error) throw new Error('delivery settings write failed: ' + error.message);
  }

  async getDeliveryMode(userId: string, category: PushCategory): Promise<DeliveryMode | null> {
    const { data, error } = await this.custom()
      .from('notification_preferences')
      .select('delivery_mode')
      .eq('user_id', userId)
      .eq('app_id', 'improv')
      .eq('category', category);
    if (error) throw new Error('delivery mode read failed: ' + error.message);
    const rows = data as Array<{ delivery_mode?: unknown }> | null;
    if (!rows || rows.length === 0) return null;
    return rows[0].delivery_mode === 'digest' ? 'digest' : 'instant';
  }

  async setDeliveryMode(
    userId: string,
    category: PushCategory,
    mode: DeliveryMode,
    enabled: boolean,
  ): Promise<void> {
    const { error } = await this.custom()
      .from('notification_preferences')
      .upsert(
        {
          user_id: userId,
          app_id: 'improv',
          category,
          enabled,
          delivery_mode: mode,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,app_id,category' },
      );
    if (error) throw new Error('delivery mode write failed: ' + error.message);
  }

  async listTripMutes(userId: string): Promise<TripMute[]> {
    const { data, error } = await this.custom()
      .from('notification_trip_mutes')
      .select('trip_id, category')
      .eq('user_id', userId)
      .eq('app_id', 'improv');
    if (error) throw new Error('trip mute read failed: ' + error.message);
    const rows = data as Array<Record<string, unknown>> | null;
    if (!rows) return [];
    return rows
      .filter((r) => typeof r.trip_id === 'string' && typeof r.category === 'string')
      .map((r) => ({ tripId: r.trip_id as string, category: r.category as string }));
  }

  async setTripMute(
    userId: string,
    tripId: string,
    category: string,
    muted: boolean,
  ): Promise<void> {
    if (muted) {
      const { error } = await this.custom()
        .from('notification_trip_mutes')
        .upsert(
          { user_id: userId, app_id: 'improv', trip_id: tripId, category },
          { onConflict: 'user_id,app_id,trip_id,category' },
        );
      if (error) throw new Error('trip mute write failed: ' + error.message);
    } else {
      const { error } = await this.custom()
        .from('notification_trip_mutes')
        .delete()
        .eq('user_id', userId)
        .eq('app_id', 'improv')
        .eq('trip_id', tripId)
        .eq('category', category);
      if (error) throw new Error('trip mute delete failed: ' + error.message);
    }
  }

  async enqueueEvent(input: EnqueueInput): Promise<number> {
    const { data, error } = await this.daybench().rpc('enqueue_push_event', {
      p_trip_id: input.tripId,
      p_category: input.category,
      p_title: input.title,
      p_body: input.body,
      p_data: input.data,
      p_dedupe_key: input.dedupeKey,
      p_ttl_seconds: input.ttlSeconds,
      p_collapse_key: input.collapseKey,
      p_audience: input.audience,
      p_recipient_user_id: input.recipientUserId,
    });
    if (error) throw new Error('push event enqueue failed: ' + error.message);
    if (typeof data === 'number') return data;
    if (typeof data === 'string' && data.trim() !== '' && Number.isFinite(Number(data))) return Number(data);
    return 0;
  }

  async createShareLink(kind: string, payloadRef: string, expiresAtISO: string | null): Promise<ShareLinkRow | null> {
    const { data, error } = await this.pub().rpc('create_share_link', {
      p_app_id: 'improv',
      p_kind: kind,
      p_payload_ref: payloadRef,
      p_expires_at: expiresAtISO,
    });
    if (error) throw new Error('share link create failed: ' + error.message);
    return shareLinkRow(data);
  }

  async resolveShareLink(token: string): Promise<ShareLinkRow | null> {
    const { data, error } = await this.pub().rpc('resolve_share_link', { p_token: token });
    if (error) return null;
    return shareLinkRow(data);
  }

  async revokeShareLink(id: string): Promise<boolean> {
    const { error } = await this.pub().rpc('revoke_share_link', { p_id: id });
    return !error;
  }

  deviceTokenWriter(): (row: Record<string, unknown>) => Promise<void> {
    const pub = this.pub();
    return async (row) => {
      const { error } = await pub.from('device_tokens').upsert(row, {
        onConflict: 'user_id,app_id,fcm_token',
      });
      if (error) throw new Error('device token upsert failed: ' + error.message);
    };
  }
}

function shareLinkRow(data: unknown): ShareLinkRow | null {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
  const row = data as Record<string, unknown>;
  if (typeof row.id !== 'string' || typeof row.token !== 'string' || typeof row.kind !== 'string' || row.kind === '') return null;
  return {
    id: row.id,
    kind: row.kind as string,
    token: row.token,
    payloadRef: typeof row.payload_ref === 'string' ? row.payload_ref : '',
    ...(typeof row.expires_at === 'string' && Number.isFinite(Date.parse(row.expires_at))
      ? { expiresAtISO: new Date(row.expires_at).toISOString() }
      : {}),
  };
}

export type ProduceOutcome =
  | { kind: 'enqueued'; inserted: number }
  | { kind: 'suppressed' }
  | { kind: 'unavailable' }
  | { kind: 'failed' };

export const DEFAULT_SHARE_TTL_DAYS = 7;
export const MAX_SHARE_TTL_DAYS = 90;

/** A share link lives between one and ninety days; anything that is not a
 *  real number gets the default. */
export function clampTtlDays(ttlDays: number | undefined): number {
  if (typeof ttlDays !== 'number' || !Number.isFinite(ttlDays)) return DEFAULT_SHARE_TTL_DAYS;
  return Math.min(Math.max(ttlDays, 1), MAX_SHARE_TTL_DAYS);
}

export class PushShareService {
  constructor(private readonly gateway: PushShareGateway | null) {}

  available(): boolean {
    return this.gateway !== null;
  }

  private async userId(): Promise<string | null> {
    if (!this.gateway) return null;
    try {
      return await this.gateway.currentUserId();
    } catch {
      return null;
    }
  }

  /** Every category's effective state for the signed in user. */
  async preferences(): Promise<Record<PushCategory, boolean> | null> {
    if (!this.gateway) return null;
    const userId = await this.userId();
    if (!userId) return null;
    const out = {} as Record<PushCategory, boolean>;
    for (const category of PUSH_CATEGORIES) {
      const stored = await this.gateway.getPreference(userId, category);
      out[category] = stored ?? pushCategoryDefault(category);
    }
    return out;
  }

  async setPreference(category: PushCategory, enabled: boolean): Promise<boolean> {
    if (!this.gateway || !isPushCategory(category)) return false;
    const userId = await this.userId();
    if (!userId) return false;
    await this.gateway.setPreference(userId, category, enabled);
    return true;
  }

  /** Effective state of one category for the signed in user. */
  async preferenceEnabled(category: PushCategory, knownUserId?: string): Promise<boolean> {
    if (!this.gateway) return pushCategoryDefault(category);
    // A caller that already holds the user id passes it, saving a round trip.
    const userId = knownUserId ?? (await this.userId());
    if (!userId) return pushCategoryDefault(category);
    const stored = await this.gateway.getPreference(userId, category);
    return stored ?? pushCategoryDefault(category);
  }

  // --- Customization layer (Dec 3, 2026) ---------------------------
  // Quiet hours, per trip mutes, and per category delivery mode. All
  // stored server side and enforced by the dispatcher at drain time,
  // so a change here also covers events already queued.

  /** The user's delivery settings, or null when unavailable. */
  async deliverySettings(): Promise<DeliverySettings | null> {
    if (!this.gateway) return null;
    const userId = await this.userId();
    if (!userId) return null;
    const stored = await this.gateway.getDeliverySettings(userId);
    return cleanDeliverySettings(stored ?? undefined);
  }

  async setDeliverySettings(settings: DeliverySettings): Promise<boolean> {
    if (!this.gateway) return false;
    const userId = await this.userId();
    if (!userId) return false;
    await this.gateway.setDeliverySettings(userId, cleanDeliverySettings(settings));
    return true;
  }

  /** Every category's effective delivery mode for the signed in user. */
  async deliveryModes(): Promise<Record<PushCategory, DeliveryMode> | null> {
    if (!this.gateway) return null;
    const userId = await this.userId();
    if (!userId) return null;
    const out = {} as Record<PushCategory, DeliveryMode>;
    for (const category of PUSH_CATEGORIES) {
      out[category] = (await this.gateway.getDeliveryMode(userId, category)) ?? 'instant';
    }
    return out;
  }

  /**
   * Set one category's delivery mode. Mode and on/off share a row,
   * so the write carries the category's current effective on/off:
   * changing how a category arrives never changes whether it does.
   */
  async setDeliveryMode(category: PushCategory, mode: DeliveryMode): Promise<boolean> {
    if (!this.gateway || !isPushCategory(category)) return false;
    const userId = await this.userId();
    if (!userId) return false;
    const enabled = await this.preferenceEnabled(category);
    await this.gateway.setDeliveryMode(userId, category, mode, enabled);
    return true;
  }

  /** The signed in user's trip mutes, or null when unavailable. */
  async tripMutes(): Promise<TripMute[] | null> {
    if (!this.gateway) return null;
    const userId = await this.userId();
    if (!userId) return null;
    return this.gateway.listTripMutes(userId);
  }

  /** Mute or unmute every remote category for one trip. */
  async setTripMuted(tripId: string, muted: boolean): Promise<boolean> {
    if (!this.gateway || !tripId) return false;
    const userId = await this.userId();
    if (!userId) return false;
    await this.gateway.setTripMute(userId, toRemoteId(tripId), 'all', muted);
    return true;
  }

  /**
   * Produce one event. The RPC resolves recipients and honors each
   * recipient's stored preference server side; for events addressed
   * to the caller ('self'), this layer also checks the caller's own
   * preference first, so a turned off Disruptions toggle produces no
   * event from this device at all. Returns the honest outcome: an
   * event that inserted zero rows (duplicate dedupe key, suppressed
   * recipients, or a trip that has never synced) is not a send and
   * is never reported as one.
   */
  async produce(draft: PushEventDraft): Promise<ProduceOutcome> {
    if (!this.gateway) return { kind: 'unavailable' };
    const userId = await this.userId();
    if (!userId) return { kind: 'unavailable' };
    if (draft.audience === 'self') {
      const enabled = await this.preferenceEnabled(draft.category, userId);
      if (!enabled) return { kind: 'suppressed' };
    }
    // The server knows a trip by its envelope uuid, not the local id.
    if (!draft.data.tripId) return { kind: 'unavailable' };
    let inserted: number;
    try {
      inserted = await this.gateway.enqueueEvent({
      tripId: toRemoteId(draft.data.tripId),
      category: draft.category,
      title: draft.title,
      body: draft.body,
      data: draft.data,
      dedupeKey: draft.dedupeKey,
      ttlSeconds: draft.ttlSeconds,
      collapseKey: draft.collapseKey,
      audience: draft.audience,
      recipientUserId: draft.recipientUserId,
      });
    } catch {
      // An enqueue that throws is a typed failure, never a raw throw out
      // of the caller's flow; a second event in the same action still runs.
      return { kind: 'failed' };
    }
    return { kind: 'enqueued', inserted };
  }

  /** A replan proposal (calendar sync, changed confirmation) is ready. */
  async notifyProposalReady(tripId: string, proposalId: string): Promise<ProduceOutcome> {
    return this.produce(
      ownerDisruptionEvent({ tripId, sourceId: proposalId, kind: 'replan_ready' }),
    );
  }

  /** A disruption plan was applied: companions learn the plan moved. */
  async notifyReflowApplied(input: {
    tripId: string;
    planId: string;
    actorIsOwner: boolean;
  }): Promise<ProduceOutcome[]> {
    const outcomes: ProduceOutcome[] = [];
    outcomes.push(
      await this.produce(tripReflowedEvent({ tripId: input.tripId, planId: input.planId })),
    );
    if (!input.actorIsOwner) {
      outcomes.push(
        await this.produce(
          collaboratorProposalEvent({ tripId: input.tripId, proposalId: input.planId }),
        ),
      );
    }
    return outcomes;
  }

  /**
   * The missed check in sweep for one trip: evaluate the traveler's
   * configured schedule and produce one event per missed slot to the
   * configured buddy. Dedupe keys make re runs free.
   */
  async sweepMissedCheckIns(input: {
    tripId: string;
    config: SafetyCheckInConfig;
    tripDates: readonly string[];
    lastCheckInISO: string | null;
    nowISO: string;
  }): Promise<{ missed: MissedCheckIn[]; outcomes: ProduceOutcome[] }> {
    const missed = missedCheckIns(input);
    const outcomes: ProduceOutcome[] = [];
    if (input.config.buddyUserId) {
      const buddyUserId = input.config.buddyUserId;
      // Each missed slot is its own event; they go out together, and the
      // outcomes keep the slots' order.
      outcomes.push(
        ...(await Promise.all(
          missed.map((m) =>
            this.produce(safetyCheckInMissedEvent({ tripId: input.tripId, buddyUserId, missed: m })),
          ),
        )),
      );
    }
    return { missed, outcomes };
  }

  /** The traveler's deliberate ask for help from the configured buddy. */
  async requestBuddyHelp(input: {
    tripId: string;
    buddyUserId: string;
    requestId: string;
  }): Promise<ProduceOutcome> {
    return this.produce(safetyHelpRequestEvent(input));
  }

  /** Register this device for remote push (native platforms only). */
  async registerDevice(appVersion?: string | null): Promise<RegisterPushResult | null> {
    if (!this.gateway) return null;
    const gateway = this.gateway;
    return registerPush('improv', {
      getUserId: () => gateway.currentUserId(),
      writeToken: supabaseDeviceTokenWriter({
        from: () => ({
          upsert: async (row: Record<string, unknown>, options?: Record<string, unknown>) => {
            void options;
            await gateway.deviceTokenWriter()(row);
            return { error: null };
          },
        }),
      }),
      appVersion: appVersion ?? null,
      // One Android channel per category, created at registration.
      channels: IMPROV_CATEGORY_CHANNELS,
    });
  }

  // --- Day snapshot share links --------------------------------------

  async createDayShare(input: {
    trip: Trip;
    days: Day[];
    items: Item[];
    dateIso: string;
    ttlDays?: number;
  }): Promise<{ id: string; token: string; path: string; expiresAtISO: string } | null> {
    if (!this.gateway) return null;
    const snapshot = buildDaySnapshot(input.trip, input.days, input.items, input.dateIso);
    if (!snapshot) return null;
    return this.createSnapshotLink(snapshot, input.ttlDays);
  }

  async createBlockShare(input: {
    trip: Trip;
    days: Day[];
    items: Item[];
    itemId: string;
    ttlDays?: number;
  }): Promise<{ id: string; token: string; path: string; expiresAtISO: string } | null> {
    if (!this.gateway) return null;
    const snapshot = buildBlockSnapshot(input.trip, input.days, input.items, input.itemId);
    if (!snapshot) return null;
    return this.createSnapshotLink(snapshot, input.ttlDays);
  }

  private async createSnapshotLink(
    snapshot: DaySnapshot,
    ttlDays?: number,
  ): Promise<{ id: string; token: string; path: string; expiresAtISO: string } | null> {
    if (!this.gateway) return null;
    const ttl = clampTtlDays(ttlDays);
    const expiresAtISO = new Date(Date.now() + ttl * 24 * 3600 * 1000).toISOString();
    const row = await this.gateway.createShareLink(
      'day_snapshot',
      serializeDaySnapshot(snapshot),
      expiresAtISO,
    );
    if (!row) return null;
    // The expiry travels back with the link: a share that silently
    // dies after the default week leaves the traveler believing a
    // dead link is live, so the surface that hands the link out
    // needs the date to say when it stops working.
    // The server's stored expiry wins; the asked for one is the fallback
    // for a function that does not echo it back.
    return { id: row.id, token: row.token, path: '/d/' + row.token, expiresAtISO: row.expiresAtISO ?? expiresAtISO };
  }

  /**
   * Resolve a day snapshot token to its snapshot. A revoked or
   * expired link resolves to nothing at the foundation function, and
   * a payload that is not a well formed snapshot renders nothing:
   * both come back null here.
   */
  async resolveDayShare(token: string): Promise<DaySnapshot | null> {
    if (!this.gateway) return null;
    const row = await this.gateway.resolveShareLink(token);
    if (!row || row.kind !== 'day_snapshot') return null;
    return parseDaySnapshot(row.payloadRef);
  }

  async revokeDayShare(id: string): Promise<boolean> {
    if (!this.gateway) return false;
    return this.gateway.revokeShareLink(id);
  }
}

/**
 * The post trip summary card: stops and days as text on a card,
 * rendered on device through the shared canvas rasterizer. Shared
 * only when the traveler taps; nothing here sends on its own.
 */
export function tripSummaryCardLines(input: {
  destinations: readonly string[];
  dayCount: number;
  dateRangeLabel: string;
}): CardLine[] {
  const lines: CardLine[] = [
    {
      text: 'Improv Itinerary',
      font: '600 30px Georgia, serif',
      color: '#f7e9d0',
      gapBefore: 0,
    },
    {
      text: input.dateRangeLabel,
      font: '400 24px Georgia, serif',
      color: '#f7e9d0',
      gapBefore: 10,
    },
    {
      text: input.dayCount + (input.dayCount === 1 ? ' day' : ' days'),
      font: '400 24px Georgia, serif',
      color: '#f7e9d0',
      gapBefore: 6,
    },
  ];
  const shown = input.destinations.slice(0, 8);
  for (const stop of shown) {
    lines.push({
      text: stop,
      font: '600 34px Georgia, serif',
      color: '#ffffff',
      gapBefore: 14,
    });
  }
  if (input.destinations.length > shown.length) {
    lines.push({
      text: '+' + (input.destinations.length - shown.length) + ' more',
      font: '400 24px Georgia, serif',
      color: '#f7e9d0',
      gapBefore: 14,
    });
  }
  return lines;
}

export async function renderTripSummaryCardPng(input: {
  destinations: readonly string[];
  dayCount: number;
  dateRangeLabel: string;
}): Promise<Blob> {
  return renderCardPng({
    width: 1080,
    height: 1080,
    background: ['#2b3a55', '#141c2c'],
    paddingX: 72,
    firstLineY: 140,
    lines: tripSummaryCardLines(input),
  });
}

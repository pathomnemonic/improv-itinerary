// Account sync: the seam that decides whether the app talks to the
// network at all.
//
// The default is OFF and local only: the repository reads and writes the
// local store exactly as it always has, and no Supabase client call is
// ever made. Turning "Account sync" on in Settings (and signing in) swaps
// the repository's store for the SupabaseStore, which wraps the same
// local engine and adds the outbox sync from decision 0001. Signing out
// swaps straight back to local: sync stops, data stays on the device.
//
// The toggle itself is a device local setting, stored in the local
// store's settings collection under 'account-sync'. It is deliberately
// written through the local store directly, never through the gate, so
// it can never be synced to another device or lost in a swap.

import type { Store } from './store';
import type { CollectionName } from './store';
import type {
  SupabaseStore,
  SyncJournalEntry,
  SyncStatus,
  SyncStatusListener,
  TripMember,
} from './supabase-store';
import {
  APPEND_ONLY_COLLECTIONS,
  SYNCED_COLLECTIONS,
  syncJournalId,
} from './supabase-store';
import type { AccountDeletionOutcome, AuthService, AuthListener, AuthUser } from './auth';
import { LocalProService, type ProService, type ProState } from './pro';
import type { ShareLink } from '../core/types';

export const ACCOUNT_SYNC_SETTING_ID = 'account-sync';

interface AccountSyncSetting {
  id: string;
  enabled: boolean;
}

/**
 * A Store that delegates each call to the local store or to the syncing
 * store, decided per call: syncing only while the toggle is on AND a
 * user is signed in. Both engines sit on the same local data, so the
 * swap is invisible to the repository.
 */
export class SyncGateStore implements Store {
  private enabled = false;

  constructor(
    private readonly local: Store,
    private readonly remote: SupabaseStore,
    private readonly auth: AuthService,
  ) {}

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  /** True while calls are actually being routed to the syncing store. */
  isSyncing(): boolean {
    return this.enabled && this.auth.currentUser() !== null;
  }

  private active(): Store {
    return this.isSyncing() ? this.remote : this.local;
  }

  async init(): Promise<void> {
    await this.local.init();
  }

  async put<T extends { id: string }>(collection: CollectionName, record: T): Promise<void> {
    if (this.isSyncing()) {
      await this.remote.put(collection, record);
      return;
    }
    // The write lands on the local store alone. For a collection the
    // envelope sync carries, a journal entry is written to the local
    // settings collection first (slice 15 completion, G2): without
    // it, an edit to a record that already carries sync meta is
    // invisible to the syncing store's adoption pass, which skips
    // any record that has meta, and the edit would never upload
    // when sync returns. The journal write goes first so a failure
    // between the two leaves a stale entry the adoption pass can
    // validate away, never an unmarked change.
    if (SYNCED_COLLECTIONS.has(collection)) {
      const tripId =
        collection === 'trips'
          ? record.id
          : typeof (record as Record<string, unknown>).tripId === 'string'
            ? ((record as Record<string, unknown>).tripId as string)
            : undefined;
      const entry: SyncJournalEntry = {
        id: syncJournalId(collection, record.id),
        collection,
        recordId: record.id,
        deleted: false,
        ...(tripId ? { tripId } : {}),
      };
      await this.local.put('settings', entry);
    }
    await this.local.put(collection, record);
  }

  async get<T extends { id: string }>(collection: CollectionName, id: string): Promise<T | null> {
    return this.active().get<T>(collection, id);
  }

  async all<T extends { id: string }>(collection: CollectionName): Promise<T[]> {
    return this.active().all<T>(collection);
  }

  async allByTrip<T extends { id: string }>(collection: CollectionName, tripId: string): Promise<T[]> {
    return this.active().allByTrip<T>(collection, tripId);
  }

  async remove(collection: CollectionName, id: string): Promise<void> {
    if (this.isSyncing()) {
      await this.remote.remove(collection, id);
      return;
    }
    // A delete while the gate is off leaves nothing behind for the
    // adoption pass to discover, so it is journaled like an edit,
    // flagged as a deletion (slice 15 completion, G2). Append only
    // collections are the exception: a remove through the syncing
    // store is a no op for them, so no tombstone is ever owed.
    if (SYNCED_COLLECTIONS.has(collection) && !APPEND_ONLY_COLLECTIONS.has(collection)) {
      const existing = await this.local.get<{ id: string } & Record<string, unknown>>(
        collection,
        id,
      );
      const tripId =
        collection === 'trips'
          ? id
          : existing && typeof existing.tripId === 'string'
            ? existing.tripId
            : undefined;
      const entry: SyncJournalEntry = {
        id: syncJournalId(collection, id),
        collection,
        recordId: id,
        deleted: true,
        ...(tripId ? { tripId } : {}),
      };
      await this.local.put('settings', entry);
    }
    await this.local.remove(collection, id);
  }
}

export interface AccountSyncDeps {
  /** The device local store. Owns the toggle record. */
  local: Store;
  gate: SyncGateStore;
  remote: SupabaseStore;
  auth: AuthService;
  /** Pro state reads (services/pro.ts). Absent, Pro reads as signed out. */
  pro?: ProService;
}

export class AccountSyncController {
  private readonly local: Store;
  private readonly gate: SyncGateStore;
  private readonly remote: SupabaseStore;
  private readonly auth: AuthService;
  private readonly pro: ProService;
  // The chain setEnabled calls serialize on (slice 15, claim 12).
  private setEnabledChain: Promise<void> = Promise.resolve();

  constructor(deps: AccountSyncDeps) {
    this.local = deps.local;
    this.gate = deps.gate;
    this.remote = deps.remote;
    this.auth = deps.auth;
    this.pro = deps.pro ?? new LocalProService();
  }

  /**
   * The caller's Pro state, the fleet's one question (get_my_pro).
   * Asked fresh each call: Pro can be granted or lapse server side
   * at any time, and nothing here caches it.
   */
  async myPro(): Promise<ProState> {
    return this.pro.myPro();
  }

  /**
   * Load the persisted toggle and, only if it is on, start the syncing
   * store. With the toggle off this makes no network calls: the auth
   * session is read from local storage by the auth service itself.
   */
  async init(): Promise<void> {
    await this.auth.init();
    const setting = await this.local.get<AccountSyncSetting>('settings', ACCOUNT_SYNC_SETTING_ID);
    this.gate.setEnabled(setting?.enabled === true);
    // The engine mirrors the toggle from the start (sync lifecycle
    // audit, finding 6), so a store initialized later in the session
    // can never run while the setting is off.
    this.remote.setSyncEnabled(this.gate.isEnabled());
    if (this.gate.isEnabled()) {
      try {
        await this.remote.init();
      } catch (err) {
        // A sync store that failed to start must not stay routed to: the
        // app falls back to local only, as boot assumes (debug pass M12).
        this.gate.setEnabled(false);
        this.remote.setSyncEnabled(false);
        throw err;
      }
    }
  }

  isEnabled(): boolean {
    return this.gate.isEnabled();
  }

  isSyncing(): boolean {
    return this.gate.isSyncing();
  }

  currentUser(): AuthUser | null {
    return this.auth.currentUser();
  }

  /**
   * Toggle account sync. Calls are serialized on a chain (slice 15,
   * claim 12): each call persists its setting and applies its flags
   * to completion before the next call starts. Without this, two
   * overlapping calls interleave at the awaited persist and the
   * earlier call resumes last, leaving the persisted setting, the
   * gate, and the engine in the earlier call's state instead of the
   * newest one. The state everything ends in is the last call made.
   */
  async setEnabled(enabled: boolean): Promise<void> {
    const run = this.setEnabledChain.then(() => this.applyEnabled(enabled));
    // A failed toggle must not wedge the chain: later calls still run.
    this.setEnabledChain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async applyEnabled(enabled: boolean): Promise<void> {
    const setting: AccountSyncSetting = { id: ACCOUNT_SYNC_SETTING_ID, enabled };
    await this.local.put('settings', setting);
    this.gate.setEnabled(enabled);
    // Turning off stops the already initialized engine in this
    // session (audit finding 6): its timers are cancelled and every
    // run path checks the flag, so no further network calls happen
    // until the toggle is turned back on.
    this.remote.setSyncEnabled(enabled);
    if (enabled) {
      // Starts the outbox machinery; it syncs only while signed in.
      await this.remote.init();
      // Toggling on is neither a sign in nor a store init, so the
      // adoption inside handleUser never fires for it: the gate's
      // journal of changes made while the toggle was off is adopted
      // explicitly here, before the sync run (slice 15 completion,
      // G2).
      await this.remote.adoptLocalChanges();
      await this.remote.syncNow();
    }
  }

  /** Email magic link sign in. */
  async signInWithMagicLink(email: string): Promise<void> {
    await this.auth.signInWithMagicLink(email);
  }

  /** Email and password sign in. */
  async signInWithPassword(email: string, password: string): Promise<void> {
    await this.auth.signInWithPassword(email, password);
  }

  /** Create an account with email and password. */
  async signUpWithPassword(email: string, password: string): Promise<void> {
    await this.auth.signUpWithPassword(email, password);
  }

  /** Google sign in (OAuth; the return path lives in the auth service). */
  async signInWithGoogle(): Promise<void> {
    await this.auth.signInWithGoogle();
  }

  /** Apple sign in (the native sheet on iOS, OAuth elsewhere). */
  async signInWithApple(): Promise<void> {
    await this.auth.signInWithApple();
  }

  /**
   * Finish a sign in from a return link that opened the app. The auth
   * service consumes its own deep links; this forward exists for
   * callers that hold the controller rather than the service.
   */
  async handleAuthRedirect(url: string): Promise<boolean> {
    return this.auth.handleAuthRedirect(url);
  }

  /** Signing out stops sync: the gate falls back to the local store. */
  async signOut(): Promise<void> {
    await this.auth.signOut();
  }

  /** True when the auth service can delete server data (accounts on). */
  canDeleteMyAppData(): boolean {
    return typeof this.auth.deleteMyAppData === 'function' && this.auth.currentUser() !== null;
  }

  /** Delete this app's server side data for the signed in user. */
  async deleteMyAppData(): Promise<AccountDeletionOutcome> {
    if (!this.auth.deleteMyAppData) throw new Error('Account deletion is not available in this build');
    return this.auth.deleteMyAppData();
  }

  async syncNow(): Promise<void> {
    if (this.gate.isSyncing()) await this.remote.syncNow();
  }

  /**
   * Keep it simple pause (ideal form round 2, item 6): while paused,
   * the syncing store makes no sync attempts at all (its debounced
   * and retry syncs included). Local reads and writes are untouched:
   * the gate still routes to the syncing store while sync is on, its
   * writes land locally and queue in the outbox, and the queue
   * flushes when the pause lifts. The account sync toggle itself is
   * a separate setting and is not changed by the pause.
   */
  setSyncPaused(paused: boolean): void {
    this.remote.setSyncPaused(paused);
  }

  isSyncPaused(): boolean {
    return this.remote.isSyncPaused();
  }

  /**
   * Share links are server authoritative commands (decision 0001), not
   * synced edits. While syncing, creation goes through the server
   * command and the returned record is what gets stored locally.
   * Returns null when not syncing, in which case the caller keeps the
   * local only behaviour exactly as it was.
   */
  async createShareLink(link: ShareLink): Promise<ShareLink | null> {
    if (!this.gate.isSyncing()) return null;
    return this.remote.createShareLink(link);
  }

  /** The revoking counterpart of createShareLink. */
  async revokeShareLink(link: ShareLink): Promise<ShareLink | null> {
    if (!this.gate.isSyncing()) return null;
    return this.remote.revokeShareLink(link);
  }

  /**
   * Trip membership is a server authoritative command too (decision
   * 0001), not a synced edit and not a local companion record. While
   * syncing, each change goes through its server command, which
   * checks the caller (owner to add or remove others, own membership
   * to leave) before writing trip_members. Returns null when not
   * syncing, in which case no membership change happens at all.
   */
  async addTripMember(
    tripId: string,
    userId: string,
    role: 'editor' | 'viewer' = 'viewer',
  ): Promise<TripMember | null> {
    if (!this.gate.isSyncing()) return null;
    return this.remote.addTripMember(tripId, userId, role);
  }

  /** Add a member by the email of an existing account. */
  async addTripMemberByEmail(
    tripId: string,
    email: string,
    role: 'editor' | 'viewer' = 'viewer',
  ): Promise<TripMember | null> {
    if (!this.gate.isSyncing()) return null;
    return this.remote.addTripMemberByEmail(tripId, email, role);
  }

  /** Remove another member from a trip. Owner only, server side. */
  async removeTripMember(tripId: string, userId: string): Promise<TripMember | null> {
    if (!this.gate.isSyncing()) return null;
    return this.remote.removeTripMember(tripId, userId);
  }

  /** Leave a trip: removes the caller's own membership. */
  async leaveTrip(tripId: string): Promise<TripMember | null> {
    if (!this.gate.isSyncing()) return null;
    return this.remote.leaveTrip(tripId);
  }

  /** The trip's members while syncing; empty when not syncing, in
   *  which case no roster exists on this device to offer. */
  async listTripMembers(tripId: string): Promise<TripMember[]> {
    if (!this.gate.isSyncing()) return [];
    return this.remote.listTripMembers(tripId);
  }

  onAuthStateChange(listener: AuthListener): () => void {
    return this.auth.onAuthStateChange(listener);
  }

  onSyncStatusChange(listener: SyncStatusListener): () => void {
    return this.remote.onSyncStatusChange(listener);
  }

  syncStatus(): SyncStatus {
    return this.remote.currentStatus();
  }

  /** Records whose pushes failed permanently and were quarantined
   *  (audit finding 5). Non zero keeps the sync status at error. */
  quarantinedOutboxCount(): number {
    return this.remote.quarantinedOutboxCount();
  }

  /** Trips whose server membership was lost (audit finding 8); their
   *  local copies are local only data now. */
  lostMembershipTripIds(): string[] {
    return this.remote.lostMembershipTripIds();
  }
}

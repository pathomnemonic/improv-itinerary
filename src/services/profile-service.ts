// The profile service: the account profile in daybench.profiles when signed in,
// with a device copy that is only the offline cache (signed in) or the whole
// store (signed out). The database is the source of truth; the local copy is
// labelled as the copy everywhere it is shown.
//
// Rules:
//  - signed in: sync() pulls the row; whichever side was edited last wins; a
//    local edit that could not be saved stays marked "dirty" and is retried on
//    the next sync, never dropped and never silent (status() says so).
//  - signed out: every edit stays on this device, and status() says that.
//  - the first sign in adopts a never edited server row only if there is no
//    local profile; otherwise the local one is uploaded.
//  - member faces come from a server function that returns name and look only.

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  EMPTY_ACCOUNT_PROFILE,
  PROFILE_COLUMNS,
  cleanFace,
  cleanProfile,
  isEmptyProfile,
  isNewer,
  profileToRow,
  rowToProfile,
  type AccountProfile,
  type MemberFace,
} from '../core/profile';

export interface StoredProfile {
  profile: AccountProfile;
  /** An edit made here that the server has not confirmed. */
  dirty: boolean;
}

export interface ProfileCache {
  load(): StoredProfile | null;
  save(s: StoredProfile): void;
}

export interface ProfileRemote {
  fetch(userId: string): Promise<AccountProfile | null>;
  upsert(userId: string, p: AccountProfile): Promise<void>;
  /** Name and look of the trip's members, by user id. */
  memberFaces(remoteTripId: string): Promise<MemberFace[]>;
}

export type ProfileStatus =
  | 'signed-out' // on this device only
  | 'synced' // the account copy and this one agree
  | 'pending' // an edit is waiting to reach the account
  | 'offline'; // signed in but the account could not be reached

export class ProfileService {
  private stored: StoredProfile;
  private syncedOnce = false;
  private reachable = true;
  private listeners = new Set<(p: AccountProfile) => void>();

  constructor(
    private readonly cache: ProfileCache,
    private readonly remote: ProfileRemote | null,
    private readonly userId: () => string | null,
    /** Called when the account copy replaces the local one, so device caches (look, currency) follow. */
    private readonly onAdopted: (p: AccountProfile) => void = () => undefined,
  ) {
    this.stored = cache.load() ?? { profile: { ...EMPTY_ACCOUNT_PROFILE }, dirty: false };
  }

  get(): AccountProfile {
    return { ...this.stored.profile };
  }

  status(): ProfileStatus {
    if (!this.remote || !this.userId()) return 'signed-out';
    if (this.stored.dirty) return this.reachable ? 'pending' : 'offline';
    if (!this.reachable) return 'offline';
    return this.syncedOnce ? 'synced' : 'pending';
  }

  onChange(fn: (p: AccountProfile) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Edit the profile. Saved here at once; saved to the account when signed in. */
  async update(patch: Partial<Omit<AccountProfile, 'updatedAt'>>): Promise<ProfileStatus> {
    const next = cleanProfile({ ...this.stored.profile, ...patch, updatedAt: new Date().toISOString() });
    this.stored = { profile: next, dirty: true };
    this.cache.save(this.stored);
    for (const fn of this.listeners) fn(this.get());
    await this.push();
    return this.status();
  }

  private async push(): Promise<void> {
    const uid = this.userId();
    if (!this.remote || !uid || !this.stored.dirty) return;
    try {
      await this.remote.upsert(uid, this.stored.profile);
      this.stored = { ...this.stored, dirty: false };
      this.cache.save(this.stored);
      this.reachable = true;
      this.syncedOnce = true;
    } catch {
      this.reachable = false;
    }
  }

  /** Reconcile with the account: on start, on sign in, when the app comes back online. */
  async sync(): Promise<ProfileStatus> {
    const uid = this.userId();
    if (!this.remote || !uid) return 'signed-out';
    let remote: AccountProfile | null;
    try {
      remote = await this.remote.fetch(uid);
      this.reachable = true;
    } catch {
      this.reachable = false;
      return this.status();
    }
    const local = this.stored.profile;
    if (!remote || (isEmptyProfile(remote) && remote.updatedAt === '')) {
      // Nothing on the account yet: the device copy becomes the account copy.
      if (!isEmptyProfile(local)) this.stored = { profile: { ...local, updatedAt: local.updatedAt || new Date().toISOString() }, dirty: true };
    } else if (isNewer(remote, local) || isEmptyProfile(local)) {
      // The account copy is the later edit (made on another device): it wins.
      this.stored = { profile: remote, dirty: false };
      this.cache.save(this.stored);
      this.onAdopted(this.get());
      for (const fn of this.listeners) fn(this.get());
    } else if (!this.stored.dirty && !isNewer(local, remote)) {
      // Already agree.
    }
    // Otherwise this device's edit is the later one and is still dirty: push it below.
    await this.push();
    if (!this.stored.dirty) this.syncedOnce = true;
    return this.status();
  }

  /** Members' names and looks for a shared trip; empty when signed out or unreachable. */
  async faces(remoteTripId: string): Promise<Map<string, MemberFace>> {
    const out = new Map<string, MemberFace>();
    if (!this.remote || !this.userId()) return out;
    try {
      for (const f of await this.remote.memberFaces(remoteTripId)) out.set(f.userId, f);
    } catch {
      // The roster still shows, with plain labels.
    }
    return out;
  }
}

/** localStorage backed cache. One record; a device that refuses storage keeps nothing. */
export class LocalProfileCache implements ProfileCache {
  constructor(private readonly key = 'improv-itinerary.profile', private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null = null) {}
  private s(): Pick<Storage, 'getItem' | 'setItem'> | null {
    if (this.storage) return this.storage;
    try {
      return typeof localStorage === 'undefined' ? null : localStorage;
    } catch {
      return null;
    }
  }
  load(): StoredProfile | null {
    try {
      const raw = this.s()?.getItem(this.key);
      if (!raw) return null;
      const j = JSON.parse(raw) as { profile?: unknown; dirty?: unknown } & Record<string, unknown>;
      // Older builds stored the bare {name, passport} record.
      const profile = cleanProfile(j.profile ?? j);
      return { profile, dirty: j.dirty === true };
    } catch {
      return null;
    }
  }
  save(s: StoredProfile): void {
    try {
      this.s()?.setItem(this.key, JSON.stringify(s));
    } catch {
      // not kept
    }
  }
}

interface PostgrestLike {
  from(t: string): {
    select(c: string): { eq(c: string, v: string): { maybeSingle(): PromiseLike<{ data: unknown; error: { message: string } | null }> } };
    upsert(row: Record<string, unknown>, o?: Record<string, unknown>): PromiseLike<{ error: { message: string } | null }>;
  };
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

/** The daybench.profiles table through the shared client (default schema daybench). */
export class SupabaseProfileRemote implements ProfileRemote {
  constructor(private readonly client: SupabaseClient) {}
  private db(): PostgrestLike {
    return this.client as unknown as PostgrestLike;
  }
  async fetch(userId: string): Promise<AccountProfile | null> {
    const { data, error } = await this.db().from('profiles').select('*').eq(PROFILE_COLUMNS.userId, userId).maybeSingle();
    if (error) throw new Error(error.message);
    return data ? rowToProfile(data) : null;
  }
  async upsert(userId: string, p: AccountProfile): Promise<void> {
    const { error } = await this.db().from('profiles').upsert(profileToRow(userId, p), { onConflict: PROFILE_COLUMNS.userId });
    if (error) throw new Error(error.message);
  }
  async memberFaces(remoteTripId: string): Promise<MemberFace[]> {
    const { data, error } = await this.db().rpc('trip_member_faces', { p_trip_id: remoteTripId });
    if (error) throw new Error(error.message);
    return ((data as Array<Record<string, unknown>> | null) ?? []).map((r) =>
      cleanFace(String(r.user_id ?? ''), { name: r.display_name, avatar: r.traveler_avatar, skin: r.traveler_skin }),
    );
  }
}

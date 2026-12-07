// The traveler's own profile: a name, a passport, a home currency. Kept on this
// device only (localStorage). It never syncs and never reaches share or export
// builders. The passport pre-fills the import brief so the traveler's AI does
// not have to ask again; the name greets the traveler on the Trip tab.
import type { SupabaseClient } from '@supabase/supabase-js';
import { EMPTY_ACCOUNT_PROFILE, type AccountProfile } from '../core/profile';
import { LocalProfileCache, ProfileService, SupabaseProfileRemote, type ProfileStatus } from '../services/profile-service';

export const PROFILE_KEY = 'improv-itinerary.profile';
export type Profile = AccountProfile;
export const EMPTY_PROFILE: Profile = EMPTY_ACCOUNT_PROFILE;

/** The device copy of the profile (the offline cache, or the whole profile when signed out). */
export function loadProfile(storage: Pick<Storage, 'getItem'> | null): Profile {
  const c = new LocalProfileCache(PROFILE_KEY, storage ? { getItem: (k) => storage.getItem(k), setItem: () => undefined } : null);
  return c.load()?.profile ?? { ...EMPTY_ACCOUNT_PROFILE };
}

let service: ProfileService | null = null;

/** Built once at boot, with the account's client and user when there are any. */
let adoptedHandler: ((p: AccountProfile) => void) | null = null;
/** The app registers how device caches follow an account copy that replaced the device one. */
export function setProfileAdoptedHandler(fn: (p: AccountProfile) => void): void {
  adoptedHandler = fn;
}

export function initProfileService(client: SupabaseClient | null, userId: () => string | null): ProfileService {
  service = new ProfileService(new LocalProfileCache(PROFILE_KEY), client ? new SupabaseProfileRemote(client) : null, userId, (p) => adoptedHandler?.(p));
  return service;
}

export function profileService(): ProfileService {
  if (!service) service = new ProfileService(new LocalProfileCache(PROFILE_KEY), null, () => null);
  return service;
}

export function profileStatusLine(status: ProfileStatus): string {
  switch (status) {
    case 'synced':
      return 'Saved to your account. It follows you to any device you sign in on. This device keeps a copy for when you are offline.';
    case 'pending':
      return 'Saving to your account...';
    case 'offline':
      return 'Could not reach your account. Your changes are kept on this device and will be saved when you are back online.';
    default:
      return 'Saved on this device only. Sign in and it moves to your account, so it follows you to other devices. It is never put in an export.';
  }
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function profileCardHtml(p: Profile, homeCurrency: string | null, status: ProfileStatus = 'signed-out'): string {
  return (
    '<section class="card settings-card settings-card--profile"><h2>Your profile</h2>' +
    '<p class="muted" id="profile-status">' + esc(profileStatusLine(status)) + ' Your passport pre-fills the trip brief you send to your AI. Your name and traveler show to people on trips you share.</p>' +
    '<label class="profile__field">Name<input id="profile-name" type="text" autocomplete="off" maxlength="80" value="' + esc(p.name) + '" /></label>' +
    '<label class="profile__field">Passport (country)<input id="profile-passport" type="text" autocomplete="off" maxlength="80" placeholder="e.g. Portugal" value="' + esc(p.passport) + '" /></label>' +
    '<label class="profile__field">Home currency<input id="profile-currency" type="text" autocomplete="off" maxlength="3" placeholder="e.g. EUR" value="' + esc(homeCurrency || p.homeCurrency) + '" /></label>' +
    '</section>'
  );
}

/** The device's localStorage, or null where there is none. */
export function profileStore(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

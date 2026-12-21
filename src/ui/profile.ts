// The traveler's own profile: a name, a passport, a home currency. Kept on this
// device only (localStorage). It never syncs and never reaches share or export
// builders. The passport pre-fills the import brief so the traveler's AI does
// not have to ask again; the name greets the traveler on the Trip tab.
import type { SupabaseClient } from '@supabase/supabase-js';
import { EMPTY_ACCOUNT_PROFILE, type AccountProfile } from '../core/profile';
import { LocalProfileCache, ProfileService, SupabaseProfileRemote, type ProfileStatus } from '../services/profile-service';
import { EXPENSE_CURRENCY_LIST } from './money-view';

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
      return 'Saved to your account. A copy stays here for offline.';
    case 'pending':
      return 'Saving to your account...';
    case 'offline':
      return 'Offline. Changes are kept here and saved when you are back.';
    default:
      return 'On this device only. Sign in to take it with you.';
  }
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function profileCardHtml(p: Profile, homeCurrency: string | null, status: ProfileStatus = 'signed-out', countries: readonly string[] = []): string {
  const passportValue = p.passport;
  const currencyValue = homeCurrency || p.homeCurrency;
  return (
    '<section class="card settings-card settings-card--profile"><h2>Your profile</h2>' +
    '<p class="muted" id="profile-status">' + esc(profileStatusLine(status)) + '</p>' +
    '<label class="profile__field">Name<input id="profile-name" type="text" autocomplete="off" maxlength="80" value="' + esc(p.name) + '" /></label>' +
    '<label class="profile__field">Passport (country)<select id="profile-passport" autocomplete="off">' +
    '<option value=""' + (passportValue === '' ? ' selected' : '') + '>Not set</option>' +
    countries.map((c) => '<option value="' + esc(c) + '"' + (c === passportValue ? ' selected' : '') + '>' + esc(c) + '</option>').join('') +
    '</select></label>' +
    '<label class="profile__field">Home currency<select id="profile-currency" autocomplete="off">' +
    '<option value=""' + (currencyValue === '' ? ' selected' : '') + '>Not set</option>' +
    EXPENSE_CURRENCY_LIST.map((c) => '<option value="' + esc(c) + '"' + (c === currencyValue ? ' selected' : '') + '>' + esc(c) + '</option>').join('') +
    '</select></label>' +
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

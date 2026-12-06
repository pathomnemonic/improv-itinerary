// The traveler's own profile: a name, a passport, a home currency. Kept on this
// device only (localStorage). It never syncs and never reaches share or export
// builders. The passport pre-fills the import brief so the traveler's AI does
// not have to ask again; the name greets the traveler on the Trip tab.
export const PROFILE_KEY = 'improv-itinerary.profile';

export interface Profile {
  name: string;
  passport: string;
}

export const EMPTY_PROFILE: Profile = { name: '', passport: '' };

export function loadProfile(storage: Pick<Storage, 'getItem'> | null): Profile {
  try {
    const raw = storage?.getItem(PROFILE_KEY);
    if (!raw) return { ...EMPTY_PROFILE };
    const p = JSON.parse(raw) as Record<string, unknown>;
    return {
      name: typeof p.name === 'string' ? p.name.slice(0, 80) : '',
      passport: typeof p.passport === 'string' ? p.passport.slice(0, 80) : '',
    };
  } catch {
    return { ...EMPTY_PROFILE };
  }
}

export function saveProfile(storage: Pick<Storage, 'setItem'> | null, p: Profile): void {
  try {
    storage?.setItem(PROFILE_KEY, JSON.stringify({ name: p.name.slice(0, 80), passport: p.passport.slice(0, 80) }));
  } catch {
    // A device that refuses storage just keeps no profile.
  }
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function profileCardHtml(p: Profile, homeCurrency: string | null): string {
  return (
    '<section class="card settings-card settings-card--profile"><h2>Your profile</h2>' +
    '<p class="muted">Kept on this device only. It is never shared, synced or put in an export. ' +
    'Your passport pre-fills the trip brief you send to your AI.</p>' +
    '<label class="profile__field">Name<input id="profile-name" type="text" autocomplete="off" maxlength="80" value="' + esc(p.name) + '" /></label>' +
    '<label class="profile__field">Passport (country)<input id="profile-passport" type="text" autocomplete="off" maxlength="80" placeholder="e.g. Portugal" value="' + esc(p.passport) + '" /></label>' +
    '<label class="profile__field">Home currency<input id="profile-currency" type="text" autocomplete="off" maxlength="3" placeholder="e.g. EUR" value="' + esc(homeCurrency ?? '') + '" /></label>' +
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

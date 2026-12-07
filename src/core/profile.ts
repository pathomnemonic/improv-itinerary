// The account profile: person level facts that follow the traveler across
// devices. Pure: shapes, cleaning, the database row mapping and the merge rule.
// (Device level settings, appearance, calm mode and which hand, are not here.)
//
// The server table is daybench.profiles, one row per user, owner only. Every
// column name lives in PROFILE_COLUMNS so a rename on the server is a one line
// change.

import { isPacing, type Pacing } from './leaveby';

export interface AccountProfile {
  name: string;
  /** Country of the passport, as the traveler wrote it. */
  passport: string;
  /** ISO 4217 code, or ''. */
  homeCurrency: string;
  /** Traveler look: the avatar id and skin tone id. '' means never chosen. */
  avatar: string;
  skin: string;
  pacing: Pacing;
  /** Last edit, ISO. '' for a profile nobody has edited. */
  updatedAt: string;
}

export const EMPTY_ACCOUNT_PROFILE: AccountProfile = {
  name: '',
  passport: '',
  homeCurrency: '',
  avatar: '',
  skin: '',
  pacing: 'balanced',
  updatedAt: '',
};

/** Server column for each profile field. */
export const PROFILE_COLUMNS = {
  userId: 'user_id',
  name: 'display_name',
  passport: 'passport_country',
  homeCurrency: 'home_currency',
  avatar: 'traveler_avatar',
  skin: 'traveler_skin',
  pacing: 'pacing',
  updatedAt: 'updated_at',
} as const;

const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Clean anything (a stored copy, a server row, a form) into a profile. */
export function cleanProfile(raw: unknown): AccountProfile {
  const p = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const cur = str(p.homeCurrency, 3).toUpperCase();
  const updated = str(p.updatedAt, 40);
  return {
    name: str(p.name, 80),
    passport: str(p.passport, 80),
    homeCurrency: /^[A-Z]{3}$/.test(cur) ? cur : '',
    avatar: str(p.avatar, 24),
    skin: str(p.skin, 24),
    pacing: isPacing(p.pacing) ? p.pacing : 'balanced',
    updatedAt: Number.isNaN(Date.parse(updated)) ? '' : updated,
  };
}

export function profileToRow(userId: string, p: AccountProfile): Record<string, unknown> {
  const c = PROFILE_COLUMNS;
  return {
    [c.userId]: userId,
    [c.name]: p.name,
    [c.passport]: p.passport,
    [c.homeCurrency]: p.homeCurrency === '' ? null : p.homeCurrency,
    [c.avatar]: p.avatar === '' ? null : p.avatar,
    [c.skin]: p.skin === '' ? null : p.skin,
    [c.pacing]: p.pacing,
    [c.updatedAt]: p.updatedAt || new Date().toISOString(),
  };
}

export function rowToProfile(row: unknown): AccountProfile {
  const r = (row && typeof row === 'object' ? row : {}) as Record<string, unknown>;
  const c = PROFILE_COLUMNS;
  return cleanProfile({
    name: r[c.name],
    passport: r[c.passport],
    homeCurrency: r[c.homeCurrency],
    avatar: r[c.avatar],
    skin: r[c.skin],
    pacing: r[c.pacing],
    updatedAt: r[c.updatedAt],
  });
}

export function isEmptyProfile(p: AccountProfile): boolean {
  return p.name === '' && p.passport === '' && p.homeCurrency === '' && p.avatar === '' && p.skin === '' && p.pacing === 'balanced';
}

/** True when a is the newer edit. An unedited copy is always older. */
export function isNewer(a: AccountProfile, b: AccountProfile): boolean {
  const ta = Date.parse(a.updatedAt);
  const tb = Date.parse(b.updatedAt);
  if (Number.isNaN(ta)) return false;
  if (Number.isNaN(tb)) return true;
  return ta > tb;
}

/** A short public face for a trip member: name and look, nothing else. */
export interface MemberFace {
  userId: string;
  name: string;
  avatar: string;
  skin: string;
}

export function cleanFace(userId: string, raw: unknown): MemberFace {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return { userId, name: str(r.name, 80), avatar: str(r.avatar, 24), skin: str(r.skin, 24) };
}

/** What a member list shows for a person: their name, "You" for the viewer, or a plain fallback. */
export function memberLabel(face: MemberFace | undefined, userId: string, myId: string | null): string {
  if (myId && userId === myId) return 'You';
  const n = face?.name.trim();
  return n ? n : 'A trip member';
}

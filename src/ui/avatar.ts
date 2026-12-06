// The traveler on the journey view: who walks the ribbon. A few looks to
// choose from at setup (and later in Settings), plus a skin tone. A look is
// only colours and a hat style on the same figure, so every pose still works.
// Stored on this device only.
export type AvatarId = 'backpacker' | 'explorer' | 'wanderer' | 'sunseeker' | 'nightowl';
export type HatStyle = 'soft' | 'cap' | 'bucket' | 'sun' | 'beanie';

export interface AvatarDef {
  id: AvatarId;
  label: string;
  blurb: string;
  hat: HatStyle;
  hatColor: string;
  hatBand: string;
  shirt: string;
  shirtDark: string;
  trousers: string;
  pack: string;
  packDeep: string;
  roll: string;
}

export const AVATARS: readonly AvatarDef[] = [
  { id: 'backpacker', label: 'Backpacker', blurb: 'Soft hat, orange daypack', hat: 'soft', hatColor: '#e8c87a', hatBand: '#b3541e', shirt: '#0f5e63', shirtDark: '#0b4a4e', trousers: '#37424a', pack: '#f97f10', packDeep: '#e85d04', roll: '#f7e3b2' },
  { id: 'explorer', label: 'Explorer', blurb: 'Cap, green jacket, tan pack', hat: 'cap', hatColor: '#2f6b3f', hatBand: '#1f4a2b', shirt: '#4f8a4b', shirtDark: '#3c6c3a', trousers: '#5a4a3a', pack: '#c99a5b', packDeep: '#a87b40', roll: '#e9dcc0' },
  { id: 'wanderer', label: 'Wanderer', blurb: 'Bucket hat, rose top', hat: 'bucket', hatColor: '#6a4fa3', hatBand: '#4a3480', shirt: '#c2456b', shirtDark: '#9c3556', trousers: '#2e3b55', pack: '#6a4fa3', packDeep: '#4a3480', roll: '#f1d9e2' },
  { id: 'sunseeker', label: 'Sun seeker', blurb: 'Wide sun hat, sunny yellow', hat: 'sun', hatColor: '#f4d35e', hatBand: '#d1495b', shirt: '#f2a541', shirtDark: '#d3862a', trousers: '#2f5d62', pack: '#d1495b', packDeep: '#a3303f', roll: '#fbeed0' },
  { id: 'nightowl', label: 'Night owl', blurb: 'Beanie, midnight blue', hat: 'beanie', hatColor: '#d1495b', hatBand: '#a3303f', shirt: '#2c3e75', shirtDark: '#1f2d57', trousers: '#262b33', pack: '#4cc9b0', packDeep: '#2fa38c', roll: '#dff5ef' },
];

export interface SkinTone {
  id: string;
  label: string;
  color: string;
}
export const SKIN_TONES: readonly SkinTone[] = [
  { id: 'light', label: 'Light', color: '#f7d6bd' },
  { id: 'warm', label: 'Warm', color: '#f2b183' },
  { id: 'tan', label: 'Tan', color: '#d99a6c' },
  { id: 'brown', label: 'Brown', color: '#a8714a' },
  { id: 'deep', label: 'Deep', color: '#6f4630' },
];

export const AVATAR_KEY = 'improv-itinerary.avatar';

export interface AvatarLook {
  avatar: AvatarId;
  skin: string;
}
export const DEFAULT_LOOK: AvatarLook = { avatar: 'backpacker', skin: 'warm' };

export function avatarDef(id: string): AvatarDef {
  return AVATARS.find((a) => a.id === id) ?? AVATARS[0];
}
export function skinColor(id: string): string {
  return (SKIN_TONES.find((s) => s.id === id) ?? SKIN_TONES[1]).color;
}

function store(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** The saved look, and whether the traveler has ever chosen one. */
export function readLook(s: Pick<Storage, 'getItem'> | null = store()): AvatarLook & { chosen: boolean } {
  try {
    const raw = s?.getItem(AVATAR_KEY);
    if (!raw) return { ...DEFAULT_LOOK, chosen: false };
    const p = JSON.parse(raw) as Record<string, unknown>;
    const avatar = AVATARS.some((a) => a.id === p.avatar) ? (p.avatar as AvatarId) : DEFAULT_LOOK.avatar;
    const skin = SKIN_TONES.some((t) => t.id === p.skin) ? (p.skin as string) : DEFAULT_LOOK.skin;
    return { avatar, skin, chosen: true };
  } catch {
    return { ...DEFAULT_LOOK, chosen: false };
  }
}

export function saveLook(look: AvatarLook, s: Pick<Storage, 'setItem'> | null = store()): void {
  try {
    s?.setItem(AVATAR_KEY, JSON.stringify({ avatar: look.avatar, skin: look.skin }));
  } catch {
    // A device that refuses storage keeps the default traveler.
  }
}

export function avatarChosen(): boolean {
  return readLook().chosen;
}

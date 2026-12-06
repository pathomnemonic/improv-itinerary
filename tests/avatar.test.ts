import { describe, it, expect } from 'vitest';
import { AVATARS, SKIN_TONES, readLook, saveLook, AVATAR_KEY, avatarDef, skinColor } from '../src/ui/avatar';
import { avatarPickerHtml } from '../src/ui/avatar-picker';

function mem(): Storage {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } as unknown as Storage;
}

describe('avatars', () => {
  it('offers at least four looks with unique ids and the backpacker first', () => {
    expect(AVATARS.length).toBeGreaterThanOrEqual(4);
    expect(new Set(AVATARS.map((a) => a.id)).size).toBe(AVATARS.length);
    expect(AVATARS[0].id).toBe('backpacker');
    expect(new Set(AVATARS.map((a) => a.hat)).size).toBeGreaterThan(3);
  });
  it('is not chosen until saved, then round trips', () => {
    const s = mem();
    expect(readLook(s).chosen).toBe(false);
    saveLook({ avatar: 'nightowl', skin: 'deep' }, s);
    expect(readLook(s)).toEqual({ avatar: 'nightowl', skin: 'deep', chosen: true });
  });
  it('falls back safely on junk', () => {
    const s = mem();
    s.setItem(AVATAR_KEY, JSON.stringify({ avatar: 'nope', skin: 'x' }));
    expect(readLook(s)).toMatchObject({ avatar: 'backpacker', skin: 'warm' });
    s.setItem(AVATAR_KEY, '{bad');
    expect(readLook(s).chosen).toBe(false);
    expect(avatarDef('zzz').id).toBe('backpacker');
    expect(skinColor('zzz')).toBe(SKIN_TONES[1].color);
  });
  it('picker marks the current choice and labels every option', () => {
    const h = avatarPickerHtml({ avatar: 'explorer', skin: 'tan' });
    expect(h).toContain('value="explorer" checked');
    expect(h).toContain('value="tan" checked');
    for (const a of AVATARS) expect(h).toContain(a.label);
    for (const t of SKIN_TONES) expect(h).toContain('aria-label="' + t.label + '"');
  });
});

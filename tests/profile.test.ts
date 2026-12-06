import { describe, it, expect } from 'vitest';
import { loadProfile, saveProfile, profileCardHtml, PROFILE_KEY } from '../src/ui/profile';

function mem(): Storage {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } as unknown as Storage;
}

describe('profile', () => {
  it('round trips and caps length', () => {
    const s = mem();
    saveProfile(s, { name: 'Sam', passport: 'x'.repeat(200) });
    const p = loadProfile(s);
    expect(p.name).toBe('Sam');
    expect(p.passport.length).toBe(80);
  });
  it('survives bad storage', () => {
    const s = mem();
    s.setItem(PROFILE_KEY, '{nope');
    expect(loadProfile(s)).toEqual({ name: '', passport: '' });
    expect(loadProfile(null)).toEqual({ name: '', passport: '' });
  });
  it('card escapes values and says it stays on the device', () => {
    const h = profileCardHtml({ name: '"><b>', passport: '' }, 'EUR');
    expect(h).not.toContain('"><b>');
    expect(h).toContain('Kept on this device only');
    expect(h).toContain('value="EUR"');
  });
});

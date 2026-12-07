import { describe, it, expect } from 'vitest';
import { loadProfile, profileCardHtml, PROFILE_KEY } from '../src/ui/profile';
import { EMPTY_ACCOUNT_PROFILE } from '../src/core/profile';

function mem(): Storage {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } as unknown as Storage;
}

describe('profile', () => {
  it('reads the device copy and caps length', () => {
    const s = mem();
    s.setItem(PROFILE_KEY, JSON.stringify({ profile: { name: 'Sam', passport: 'x'.repeat(200) }, dirty: false }));
    const p = loadProfile(s);
    expect(p.name).toBe('Sam');
    expect(p.passport.length).toBe(80);
  });
  it('survives bad storage', () => {
    const s = mem();
    s.setItem(PROFILE_KEY, '{nope');
    expect(loadProfile(s)).toEqual(EMPTY_ACCOUNT_PROFILE);
    expect(loadProfile(null)).toEqual(EMPTY_ACCOUNT_PROFILE);
  });
  it('card escapes values and says where the profile is kept', () => {
    const h = profileCardHtml({ ...EMPTY_ACCOUNT_PROFILE, name: '"><b>' }, 'EUR');
    expect(h).not.toContain('"><b>');
    expect(h).toContain('Saved on this device only');
    expect(profileCardHtml(EMPTY_ACCOUNT_PROFILE, null, 'synced')).toContain('Saved to your account');
    expect(h).toContain('value="EUR"');
  });
});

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
    const h = profileCardHtml({ ...EMPTY_ACCOUNT_PROFILE, name: '"><b>' }, 'EUR', 'signed-out', ['Portugal', 'Spain']);
    expect(h).not.toContain('"><b>');
    expect(h).toContain('On this device only');
    expect(profileCardHtml(EMPTY_ACCOUNT_PROFILE, null, 'synced')).toContain('Saved to your account');
    expect(h).toContain('value="EUR"');
  });
});

// Gate G-C8: profile fields render as selects with the existing lists' values.
describe('profile fields are selects (G-C8)', () => {
  const countries = ['Portugal', 'Spain', 'France'];

  it('renders passport country as a select with the country list', () => {
    const html = profileCardHtml(EMPTY_ACCOUNT_PROFILE, null, 'signed-out', countries);
    expect(html).toContain('<select id="profile-passport"');
    expect(html).not.toContain('<input id="profile-passport"');
    for (const c of countries) {
      expect(html).toContain('<option value="' + c + '"');
    }
    expect(html).toContain('Not set</option>');
  });

  it('renders home currency as a select with the expense currency list', () => {
    const html = profileCardHtml(EMPTY_ACCOUNT_PROFILE, null, 'signed-out', countries);
    expect(html).toContain('<select id="profile-currency"');
    expect(html).not.toContain('<input id="profile-currency"');
    for (const c of ['USD', 'EUR', 'GBP', 'JPY']) {
      expect(html).toContain('<option value="' + c + '"');
    }
  });

  it('selects the current passport value when it is in the list', () => {
    const html = profileCardHtml({ ...EMPTY_ACCOUNT_PROFILE, passport: 'Spain' }, null, 'signed-out', countries);
    expect(html).toContain('value="Spain" selected');
  });

  it('selects the current currency value when it is in the list', () => {
    const html = profileCardHtml(EMPTY_ACCOUNT_PROFILE, 'EUR', 'signed-out', countries);
    expect(html).toContain('value="EUR" selected');
  });
});

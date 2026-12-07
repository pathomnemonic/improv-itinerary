import { describe, expect, it } from 'vitest';
import { readPassportExpiry, savePassportExpiry } from '../src/ui/passport-card';

function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}

describe('passport expiry storage', () => {
  it('round trips a date and clears', () => {
    const s = memory();
    expect(readPassportExpiry(s)).toBe('');
    savePassportExpiry('2029-03-04', s);
    expect(readPassportExpiry(s)).toBe('2029-03-04');
    savePassportExpiry('', s);
    expect(readPassportExpiry(s)).toBe('');
  });
  it('ignores junk', () => {
    const s = memory();
    s.setItem('improv-itinerary.passport-expiry', 'tomorrow');
    expect(readPassportExpiry(s)).toBe('');
    savePassportExpiry('tomorrow', s);
    expect(readPassportExpiry(s)).toBe('');
  });
});

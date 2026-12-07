import { describe, expect, it } from 'vitest';
import { newShareToken } from '../src/core/types';
import { resolveServerShare } from '../src/services/server-share';

describe('share token', () => {
  it('is 64 lowercase hex characters, the shape get_shared_trip accepts', () => {
    for (let i = 0; i < 20; i++) expect(newShareToken()).toMatch(/^[0-9a-f]{64}$/);
  });
  it('is different every time', () => {
    expect(new Set(Array.from({ length: 50 }, () => newShareToken())).size).toBe(50);
  });
  it('carries nothing personal: no dashes, no prefix, no readable parts', () => {
    expect(newShareToken()).not.toMatch(/[-_]/);
  });
  it('is accepted by the server resolver, and a hyphenated old token is not sent to the server', async () => {
    const seen: string[] = [];
    const ok = await resolveServerShare(newShareToken(), async (u) => {
      seen.push(u);
      return { ok: true, json: async () => ({ days: [{ id: 'd', date: '2027-01-01' }], items: [] }) };
    });
    expect(ok?.days).toHaveLength(1);
    expect(seen).toHaveLength(1);
    expect(await resolveServerShare('3f2c0e7a-1b2c-4d5e-8f90-123456789abc', async (u) => { seen.push(u); return { ok: true, json: async () => ({}) }; })).toBeNull();
    expect(seen).toHaveLength(1);
  });
});

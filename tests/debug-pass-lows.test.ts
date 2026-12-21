// Debug pass lows L1, L2, L5, L7: small guards, one proving test each.
import { describe, expect, it, vi } from 'vitest';
import { readEntitlementCache, writeEntitlementCache } from '../src/services/pro-entitlement-cache';
import { parseItineraryJson, ITINERARY_JSON_EXAMPLE } from '../src/parse/itinerary-json';
import { MemoryStore } from '../src/services/store';
import { currentContext } from '../src/services/error-log';

describe('L1: the entitlement cache honours its own end date', () => {
  it('does not return a snapshot whose until has passed', () => {
    writeEntitlementCache({ active: true, until: '2020-01-01T00:00:00Z', plan: 'monthly' });
    expect(readEntitlementCache()).toBeNull();
    writeEntitlementCache({ active: true, until: '2999-01-01T00:00:00Z', plan: 'monthly' });
    expect(readEntitlementCache()?.active).toBe(true);
  });
});

describe('L2: an unfenced object after brace-bearing prose is found', () => {
  it('parses', () => {
    const r = parseItineraryJson('Note {draft} first. ' + ITINERARY_JSON_EXAMPLE);
    expect(r.ok).toBe(true);
  });
});

describe('L5: allByTrip rejects an unknown collection', () => {
  it('MemoryStore', async () => {
    const s = new MemoryStore();
    await s.init();
    await expect(s.allByTrip('items; drop table items' as never, 't')).rejects.toThrow(/Unknown collection/);
  });
});

describe('L7: the error log never records a token bearing hash', () => {
  it('keeps app routes and drops everything else', () => {
    vi.stubGlobal('location', { hash: '#access_token=SECRET&refresh_token=X' });
    expect(currentContext()).not.toMatch(/SECRET|access_token/);
    vi.stubGlobal('location', { hash: '#/trip/abc?token=SECRET' });
    expect(currentContext()).toBe('route #/trip/abc');
    vi.unstubAllGlobals();
  });
});

describe('fleet F-N2 and F-N4: merging the parts of a reply', () => {
  it('keeps delta when either part carries it, and keeps both day notes', async () => {
    const { mergeImportPlans } = await import('../src/parse/itinerary-json');
    const a = parseItineraryJson(ITINERARY_JSON_EXAMPLE);
    if (!a.ok) throw new Error('fixture');
    const first = { ...a.plan, delta: true, days: a.plan.days.map((d) => ({ ...d, note: 'one' })) };
    const next = { ...a.plan, delta: undefined, days: a.plan.days.map((d) => ({ ...d, note: 'two' })) };
    const merged = mergeImportPlans(first, next);
    expect(merged.delta).toBe(true);
    expect(merged.days[0].note).toBe('one\ntwo');
  });
});

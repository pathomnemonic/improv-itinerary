import { describe, expect, it } from 'vitest';
import { ghostOverlay, overlapSummary, parseTrail, serializeTrail } from '../src/core/trail-exchange';
import { ShareSafetyError } from '../src/core/share';
import type { GhostTrail } from '../src/core/trails';

const mine: GhostTrail = {
  tripId: 't', dayCount: 8, live: false,
  stops: [{ city: 'Lisbon', firstDay: 1, lastDay: 4 }, { city: 'Porto', firstDay: 5, lastDay: 8 }],
};
const theirs: GhostTrail = {
  tripId: 'x', dayCount: 6, live: false,
  stops: [{ city: 'Porto', firstDay: 1, lastDay: 3 }, { city: 'Braga', firstDay: 4, lastDay: 6 }],
};

describe('trail exchange', () => {
  it('round trips a route with stop notes and no ids', () => {
    const text = serializeTrail(theirs, { porto: 'Sunset at the river bridge', braga: 'Go early' }, 'Northern loop');
    expect(text).not.toContain('tripId');
    const r = parseTrail('Here you go!\n' + text + '\nenjoy');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.trail.name).toBe('Northern loop');
    expect(r.trail.stops.map((s) => [s.city, s.note])).toEqual([['Porto', 'Sunset at the river bridge'], ['Braga', 'Go early']]);
    expect(r.trail.live).toBe(false);
  });
  it('a note with personal details blocks publishing, fail closed', () => {
    expect(() => serializeTrail(theirs, { porto: 'Call me on +1 415 555 0100 or a@b.co' })).toThrow(ShareSafetyError);
  });
  it('refuses live, malformed, oversized, foreign and out of range payloads with a reason', () => {
    const base = JSON.parse(serializeTrail(theirs));
    const bad = (patch: Record<string, unknown>) => parseTrail(JSON.stringify({ ...base, ...patch }));
    expect(bad({ live: true }).ok).toBe(false);
    expect(bad({ format: 'other' }).ok).toBe(false);
    expect(bad({ version: 9 }).ok).toBe(false);
    expect(bad({ dayCount: 0 }).ok).toBe(false);
    expect(bad({ stops: [] }).ok).toBe(false);
    expect(bad({ stops: [{ city: 'X', firstDay: 5, lastDay: 2 }] }).ok).toBe(false);
    expect(bad({ stops: [{ city: 'X', firstDay: 1, lastDay: 99 }] }).ok).toBe(false);
    expect(parseTrail('').ok).toBe(false);
    expect(parseTrail('not json {').ok).toBe(false);
    expect(parseTrail('x'.repeat(50_000)).ok).toBe(false);
  });
  it('received personal details are refused, unknown keys are dropped', () => {
    const base = JSON.parse(serializeTrail(theirs));
    const withPhone = parseTrail(JSON.stringify({ ...base, stops: [{ city: 'Porto', firstDay: 1, lastDay: 2, note: 'text +1 415 555 0100' }] }));
    expect(withPhone.ok).toBe(false);
    const extra = parseTrail(JSON.stringify({ ...base, lat: 41.1, stops: base.stops.map((s: object) => ({ ...s, gps: [1, 2] })) }));
    expect(extra.ok).toBe(true);
    if (extra.ok) expect(JSON.stringify(extra.trail)).not.toMatch(/gps|lat/);
  });
  it('overlays a friend route on the traveler own route by city', () => {
    const r = parseTrail(serializeTrail(theirs));
    if (!r.ok) throw new Error('parse');
    const rows = ghostOverlay(mine, r.trail);
    expect(rows[0].mine).toEqual({ firstDay: 5, lastDay: 8 });
    expect(rows[1].mine).toBeNull();
    expect(overlapSummary(rows)).toBe('1 of these places is on your route.');
  });
});

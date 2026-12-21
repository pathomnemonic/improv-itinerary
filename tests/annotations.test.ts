import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { makeMark, marksFor, canAddMark, simplifyInk, MAX_INK_POINTS, MAX_MARKS_PER_SUBJECT, markLabel } from '../src/core/annotations';
import { MemoryStore, COLLECTIONS } from '../src/services/store';
import { Repo } from '../src/services/repo';
import { LOCAL_ONLY, SYNCED_COLLECTIONS } from '../src/services/supabase-store';
import { sanitizeTripForShare } from '../src/core/share';

const base = { tripId: 't1', subjectKind: 'item' as const, subjectId: 'i1', createdBy: 'me', now: '2027-05-15T08:00:00Z' };

describe('marks', () => {
  it('builds a sticker only from a known key and clamps position', () => {
    const m = makeMark({ ...base, id: 'a1', kind: 'sticker', key: 'star', x: 1.4, y: -2, rotation: 400 });
    expect(m).toMatchObject({ x: 1, y: 0, rotation: 180, key: 'star' });
    expect(makeMark({ ...base, id: 'a2', kind: 'sticker', key: 'unknown', x: 0.5, y: 0.5 })).toBeNull();
    expect(makeMark({ ...base, id: 'a3', kind: 'stamp', key: 'star', x: 0.5, y: 0.5 })).toBeNull();
  });
  it('ink needs points, is capped and keeps the ends', () => {
    expect(makeMark({ ...base, id: 'a4', kind: 'ink', ink: [0.1, 0.1], x: 0, y: 0 })).toBeNull();
    const flat: number[] = [];
    for (let i = 0; i < 2000; i++) flat.push(i / 2000, 0.5);
    const out = simplifyInk(flat);
    expect(out.length).toBe(MAX_INK_POINTS * 2);
    expect(out[0]).toBe(0);
    expect(out[out.length - 2]).toBeCloseTo(0.9995, 3);
  });
  it('orders by time, caps per subject and labels in words', () => {
    const mk = (id: string, at: string) => makeMark({ ...base, id, kind: 'sticker', key: 'pin', x: 0.1, y: 0.1, now: at })!;
    const list = [mk('b', '2027-05-15T09:00:00Z'), mk('a', '2027-05-15T08:00:00Z')];
    expect(marksFor(list, 'item', 'i1').map((m) => m.id)).toEqual(['a', 'b']);
    expect(marksFor(list, 'day', 'i1')).toEqual([]);
    expect(canAddMark(list, 'item', 'i1')).toBe(true);
    const many = Array.from({ length: MAX_MARKS_PER_SUBJECT }, (_, k) => mk('m' + k, '2027-05-15T08:00:00Z'));
    expect(canAddMark(many, 'item', 'i1')).toBe(false);
    expect(markLabel(list[0])).toBe('Sticker, pin');
  });
});

describe('marks sync and stay private', () => {
  it('rides the envelope sync, not local only', () => {
    expect(COLLECTIONS).toContain('annotations');
    expect(SYNCED_COLLECTIONS.has('annotations')).toBe(true);
    expect(LOCAL_ONLY.has('annotations')).toBe(false);
  });
  it('the migration is trip scoped and closed to anon', () => {
    const sql = readFileSync('supabase/migrations/2026-12-21-sync-annotations.sql', 'utf8');
    expect(sql).toContain("'annotations'");
    expect(sql).toContain('can_write_trip(trip_id)');
    expect(sql).not.toMatch(/to anon/);
  });
  it('round trips through the repo and goes with the trip on delete', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    const m = makeMark({ ...base, id: 'a1', kind: 'tape', key: 'paper', x: 0.2, y: 0.3 })!;
    await repo.saveAnnotation(m);
    expect(await repo.listAnnotations('t1')).toEqual([m]);
    expect(await repo.listAnnotations('other')).toEqual([]);
    await repo.removeAnnotation('a1');
    expect(await repo.listAnnotations('t1')).toEqual([]);
  });
  it('a share view carries no marks', () => {
    expect(sanitizeTripForShare.length).toBe(3);
    const src = readFileSync('src/core/share.ts', 'utf8');
    expect(src).not.toMatch(/annotation/i);
  });
});

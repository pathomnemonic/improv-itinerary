import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COLUMN_MAP, decodeRow, encodeRecord, mappedKeys, type IdSeam, type SyncedCollection } from '../src/services/sync-columns';
import { toRemoteId } from '../src/services/id-map';
import { buildSampleThreeWeeks } from '../src/data/fixture-long-trip';
import { buildAndesFixture } from '../src/data/fixture-andes';
import { buildDemoFixture } from '../src/data/fixture-demo';
import { buildPart1Fixture } from '../src/data/fixture-part1';
import { buildPart2Fixture } from '../src/data/fixture-part2';
import { buildPart3Fixture } from '../src/data/fixture-part3';
import { buildSampleTrips } from '../src/data/fixture-samples';

const seen = new Map<string, string>();
const ids: IdSeam = {
  toRemote: (l) => { const r = toRemoteId(l); seen.set(r, l); return r; },
  fromRemote: (r) => seen.get(r) ?? null,
};

const TYPES: Record<SyncedCollection, string> = { trips: 'Trip', days: 'Day', branches: 'Branch', items: 'Item', checks: 'Check', events: 'ItemEvent', companions: 'Companion', votes: 'Vote', costSplits: 'CostSplit' };

function interfaceKeys(name: string): string[] {
  const src = readFileSync('src/core/types.ts', 'utf8');
  const start = src.indexOf(`export interface ${name} {`);
  const end = src.indexOf('\n}\n', start);
  return [...src.slice(start, end).matchAll(/^  ([a-zA-Z]+)\??:/gm)].map((m) => m[1]);
}

describe('column map covers the model (decision 0004)', () => {
  for (const [c, type] of Object.entries(TYPES) as [SyncedCollection, string][]) {
    it(`${c}: every ${type} key is a column or an envelope key, nothing mapped that the type lacks`, () => {
      const keys = interfaceKeys(type);
      const mapped = mappedKeys(c);
      // `fixture` is never synced (services/fixture-trips.ts), so it deliberately has no column.
      const unmapped = keys.filter((k) => !mapped.has(k) && !(c === 'trips' && k === 'fixture'));
      expect(unmapped).toEqual([]);
      const stray = COLUMN_MAP[c].map((s) => s.key).filter((k) => !keys.includes(k));
      expect(stray).toEqual([]);
    });
  }
});

describe('row codec round trip', () => {
  const all = [buildSampleThreeWeeks(), buildAndesFixture(), buildDemoFixture(), buildPart1Fixture(), buildPart2Fixture(), buildPart3Fixture(), ...buildSampleTrips()];
  const R = (x: unknown): Record<string, unknown>[] => x as Record<string, unknown>[];
  const cases: [SyncedCollection, Record<string, unknown>[]][] = [
    ['trips', all.flatMap((f) => R([f.trip]))],
    ['days', all.flatMap((f) => R(f.days))],
    ['branches', all.flatMap((f) => R(f.branches))],
    ['items', all.flatMap((f) => R(f.items))],
    ['checks', all.flatMap((f) => R(f.checks))],
  ];
  for (const [c, recs] of cases) {
    it(`${c}: ${recs.length} fixture records decode to exactly what was encoded`, () => {
      expect(recs.length).toBeGreaterThan(0);
      for (const rec of recs) {
        for (const k of ['tripId', 'dayId', 'itemId', 'reservedItemId', 'recurrenceOf', 'forCheckId', 'branchId']) if (typeof rec[k] === 'string') ids.toRemote(rec[k] as string);
        const row = encodeRecord(c, rec, ids);
        ids.toRemote(String(rec.id));
        expect(decodeRow(c, JSON.parse(JSON.stringify(row)), ids)).toEqual(rec);
      }
    });
  }

  it('keeps unknown keys, absent versus null optionals, arrays and references', () => {
    const item = { id: 'item_a', tripId: 'trip_a', dayId: 'day_a', kind: 'bench', title: 'x', notes: '', startMin: null, endMin: null, durationMin: 60, leaveByBufferMin: null, conditions: null, booking: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: 2, costAmount: 12.5, costCurrency: 'EUR', createdBy: 'a', visibility: 'private', createdAtISO: '2026-12-14T10:00:00.000Z', daypart: null, newerClientField: { a: [1, 2] } };
    for (const k of ['trip_a', 'day_a', 'item_a']) ids.toRemote(k);
    const out = decodeRow('items', JSON.parse(JSON.stringify(encodeRecord('items', item, ids))), ids)!;
    expect(out).toEqual(item);
    expect('daypart' in out && out.daypart === null).toBe(true);
    const noDaypart = { ...item } as Record<string, unknown>; delete noDaypart.daypart;
    expect('daypart' in decodeRow('items', JSON.parse(JSON.stringify(encodeRecord('items', noDaypart, ids))), ids)!).toBe(false);
    const split = { id: 'cs1', tripId: 'trip_a', itemId: 'item_a', companionIds: ['c1', 'c2'], settledCompanionIds: ['c1'] };
    for (const k of ['c1', 'c2']) ids.toRemote(k);
    expect(decodeRow('costSplits', JSON.parse(JSON.stringify(encodeRecord('costSplits', split, ids))), ids)).toEqual(split);
  });

  it('refuses a row whose reference is unknown instead of inventing one', () => {
    const row = encodeRecord('days', { id: 'day_z', tripId: 'trip_never', date: '2026-12-14', title: '', note: '' }, ids);
    seen.delete(row.trip_id);
    expect(decodeRow('days', row, ids)).toBeNull();
  });
});

import { existsSync, readFileSync as rf, writeFileSync } from 'node:fs';
import { generateSyncColumnsSql } from '../src/services/sync-columns-sql';

describe('additive migration is generated from the map', () => {
  const FILE = 'supabase/migrations/2026-12-14-sync-columns-add.sql';
  it('committed SQL equals the generator output', () => {
    const sql = generateSyncColumnsSql();
    if (process.env.UPDATE_SQL) writeFileSync(FILE, sql);
    expect(existsSync(FILE)).toBe(true);
    expect(rf(FILE, 'utf8')).toBe(sql);
  });
  it('is additive only', () => {
    const sql = generateSyncColumnsSql().toLowerCase();
    expect(sql).not.toMatch(/drop (table|column)|alter column .* (set not null|type)|truncate|delete from/);
  });
});

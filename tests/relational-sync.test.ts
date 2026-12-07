import { describe, expect, it } from 'vitest';
import { MemoryStore } from '../src/services/store';
import { RelationalSync, confirmationRemoteId, type RelationalDb } from '../src/services/relational-sync';
import { toRemoteId } from '../src/services/id-map';
import { makeFieldConfirmation, type FieldConfirmation } from '../src/core/field-confirmations';
import type { UnifiedUndoEntry } from '../src/core/undo';

class FakeDb implements RelationalDb {
  tables: Record<string, Map<string, Record<string, unknown>>> = { undo_entries: new Map(), field_confirmations: new Map() };
  missingColumns = false;
  async select(table: string, trip: string, only: string | null) {
    if (this.missingColumns) throw { code: '42703', message: 'column created_by does not exist' };
    return [...this.tables[table].values()].filter((r) => r.trip_id === trip && (!only || r.created_by === only));
  }
  async upsert(table: string, rows: Record<string, unknown>[], onConflict: string) {
    for (const r of rows) {
      const t = this.tables[table];
      if (onConflict !== 'id') {
        const dup = [...t.values()].find((x) => x.trip_id === r.trip_id && x.item_id === r.item_id && x.field === r.field);
        if (dup) t.delete(String(dup.id));
      }
      t.set(String(r.id), { created_by: 'u1', ...r });
    }
  }
  async remove(table: string, ids: string[]) {
    for (const id of ids) this.tables[table].delete(id);
  }
}
const mkKnown = () => {
  const m: Record<string, string[]> = {};
  return { get: (k: string) => m[k] ?? [], set: (k: string, v: string[]) => void (m[k] = v) };
};
const entry = (id: string, kind: UnifiedUndoEntry['kind'] = 'reflow'): UnifiedUndoEntry => ({
  id, tripId: 'trip-1', dayId: 'day-1', kind, label: 'Moved lunch', createdAtISO: '2026-12-07T10:00:00.000Z', undoneAtISO: null,
  payload: { dayId: 'day-1', delayMinutes: 15, entries: [{ itemId: 'item-1', startMin: 600, endMin: 660, status: 'planned' }] },
});
const device = (db: FakeDb, known = mkKnown()) => {
  const store = new MemoryStore();
  return { store, known, sync: new RelationalSync(store, db, known) };
};

describe('relational sync: undo entries', () => {
  it('pushes a local entry and a second device receives it', async () => {
    const db = new FakeDb();
    const a = device(db);
    const b = device(db);
    await a.store.init(); await b.store.init();
    await a.store.put('undoEntries', entry('undo_1'));
    expect((await a.sync.run('u1', ['trip-1'])).failures).toBe(0);
    expect(db.tables.undo_entries.has(toRemoteId('undo_1'))).toBe(true);
    await b.sync.run('u1', ['trip-1']);
    const got = await b.store.allByTrip<UnifiedUndoEntry>('undoEntries', 'trip-1');
    expect(got).toHaveLength(1);
    expect(got[0].label).toBe('Moved lunch');
  });

  it('consuming an entry on one device removes it on the other', async () => {
    const db = new FakeDb();
    const a = device(db);
    const b = device(db);
    await a.store.init(); await b.store.init();
    await a.store.put('undoEntries', entry('undo_1'));
    await a.sync.run('u1', ['trip-1']);
    await b.sync.run('u1', ['trip-1']);
    const pulledId = (await b.store.allByTrip<UnifiedUndoEntry>('undoEntries', 'trip-1'))[0].id;
    await b.store.remove('undoEntries', pulledId);
    await b.sync.run('u1', ['trip-1']);
    expect(db.tables.undo_entries.size).toBe(0);
    await a.sync.run('u1', ['trip-1']);
    expect(await a.store.allByTrip('undoEntries', 'trip-1')).toHaveLength(0);
  });

  it('keeps edit entries on the device until the server admits that kind', async () => {
    const db = new FakeDb();
    const a = device(db);
    await a.store.init();
    await a.store.put('undoEntries', entry('undo_e', 'edit'));
    await a.sync.run('u1', ['trip-1']);
    expect(db.tables.undo_entries.size).toBe(0);
    expect(await a.store.allByTrip('undoEntries', 'trip-1')).toHaveLength(1);
  });

  it('never pulls another member\'s undo entries and drops malformed rows', async () => {
    const db = new FakeDb();
    db.tables.undo_entries.set('x', { id: toRemoteId('theirs'), trip_id: toRemoteId('trip-1'), kind: 'reflow', day_id: 'day-1', label: 'x', created_at: '2026-12-07T10:00:00Z', undone_at: null, payload: entry('t').payload, created_by: 'u2' });
    db.tables.undo_entries.set('y', { id: toRemoteId('bad'), trip_id: toRemoteId('trip-1'), kind: 'reflow', day_id: 'day-1', label: 'x', created_at: 'nope', undone_at: null, payload: {}, created_by: 'u1' });
    const a = device(db);
    await a.store.init();
    await a.sync.run('u1', ['trip-1']);
    expect(await a.store.allByTrip('undoEntries', 'trip-1')).toHaveLength(0);
    expect(db.tables.undo_entries.size).toBe(2); // the malformed row is left, not deleted
  });
});

describe('relational sync: field confirmations', () => {
  const conf = (id: string, at: string, value: string | null = 'v'): FieldConfirmation =>
    makeFieldConfirmation({ id, tripId: 'trip-1', itemId: 'item-1', field: 'time', confirmedBy: 'u1', confirmedAtISO: at, value });

  it('two devices confirming the same field converge on one row, the later one winning', async () => {
    const db = new FakeDb();
    const a = device(db);
    const b = device(db);
    await a.store.init(); await b.store.init();
    await a.store.put('fieldConfirmations', conf('c_a', '2026-12-07T09:00:00.000Z', 'old'));
    await b.store.put('fieldConfirmations', conf('c_b', '2026-12-07T11:00:00.000Z', 'new'));
    await a.sync.run('u1', ['trip-1']);
    await b.sync.run('u1', ['trip-1']);
    await a.sync.run('u1', ['trip-1']);
    expect(db.tables.field_confirmations.size).toBe(1);
    expect(db.tables.field_confirmations.get(confirmationRemoteId(conf('x', '2026-12-07T11:00:00Z')))?.value).toBe('new');
    const onA = await a.store.allByTrip<FieldConfirmation>('fieldConfirmations', 'trip-1');
    expect(onA).toHaveLength(1);
    expect(onA[0].value).toBe('new');
    expect(onA[0].id).toBe('c_a'); // the local record keeps its id
  });

  it('a delete on one device reaches the other', async () => {
    const db = new FakeDb();
    const a = device(db);
    const b = device(db);
    await a.store.init(); await b.store.init();
    await a.store.put('fieldConfirmations', conf('c_a', '2026-12-07T09:00:00.000Z'));
    await a.sync.run('u1', ['trip-1']);
    await b.sync.run('u1', ['trip-1']);
    await a.store.remove('fieldConfirmations', 'c_a');
    await a.sync.run('u1', ['trip-1']);
    await b.sync.run('u1', ['trip-1']);
    expect(db.tables.field_confirmations.size).toBe(0);
    expect(await b.store.allByTrip('fieldConfirmations', 'trip-1')).toHaveLength(0);
  });
});

describe('relational sync: server not ready', () => {
  it('reports pending and changes nothing when the columns are missing', async () => {
    const db = new FakeDb();
    db.missingColumns = true;
    const a = device(db);
    await a.store.init();
    await a.store.put('undoEntries', entry('undo_1'));
    const r = await a.sync.run('u1', ['trip-1']);
    expect(r).toEqual({ failures: 0, pending: true });
    expect(await a.store.allByTrip('undoEntries', 'trip-1')).toHaveLength(1);
  });
});

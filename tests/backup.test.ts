import { describe, expect, it } from 'vitest';
import { MemoryStore } from '../src/services/store';
import { createBackup, restoreBackup } from '../src/services/backup';

async function seeded(): Promise<MemoryStore> {
  const s = new MemoryStore();
  await s.init();
  await s.put('trips', { id: 't1', name: 'Trip' } as never);
  await s.put('expenses', { id: 'e1', tripId: 't1', amount: 5 } as never);
  await s.put('undoEntries', { id: 'u1' } as never);
  return s;
}

describe('backup', () => {
  it('round trips every collection except undo history, onto an empty device', async () => {
    const a = await seeded();
    const { json, counts, filename } = await createBackup(a, new Date('2027-05-01T10:00:00Z'));
    expect(counts).toEqual({ trips: 1, records: 2 });
    expect(filename).toBe('improv-itinerary-backup-2027-05-01.json');
    const b = new MemoryStore();
    await b.init();
    const r = await restoreBackup(b, json);
    expect(r).toEqual({ ok: true, added: 2, kept: 0, trips: 1 });
    expect(await b.get('expenses', 'e1')).not.toBeNull();
    expect(await b.get('undoEntries', 'u1')).toBeNull();
  });

  it('never overwrites a record the device already has', async () => {
    const a = await seeded();
    const { json } = await createBackup(a);
    const b = new MemoryStore();
    await b.init();
    await b.put('trips', { id: 't1', name: 'Newer edit' } as never);
    const r = await restoreBackup(b, json);
    expect(r).toEqual({ ok: true, added: 1, kept: 1, trips: 0 });
    expect(((await b.get('trips', 't1')) as unknown as { name: string }).name).toBe('Newer edit');
  });

  it('refuses damaged or foreign files and writes nothing', async () => {
    const b = new MemoryStore();
    await b.init();
    for (const bad of ['nope', '{}', JSON.stringify({ format: 'improv-itinerary-backup', version: 1, collections: { trips: [{ id: 't' }], bogus: [] } }), JSON.stringify({ format: 'improv-itinerary-backup', version: 1, collections: { trips: [{ name: 'no id' }] } }), JSON.stringify({ format: 'improv-itinerary-backup', version: 9, collections: {} })]) {
      const r = await restoreBackup(b, bad);
      expect(r.ok).toBe(false);
    }
    expect(await b.all('trips')).toHaveLength(0);
  });
});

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

  it('restores strip day-track: records from older backups (FV-05)', async () => {
    // An older backup made before the track filter was added contains
    // a day-track: record in its settings collection. On restore, that
    // record must not be written to the store. A normal settings record
    // from the same backup must still be restored.
    const backup = JSON.stringify({
      format: 'improv-itinerary-backup',
      version: 1,
      createdISO: '2027-05-01T10:00:00Z',
      collections: {
        trips: [{ id: 't1', title: 'Test trip' }],
        settings: [
          { id: 'day-track:day-abc', tripId: 't1', dayId: 'day-abc', points: [{ lat: 38.72, lng: -9.14, t: 1000 }], startedAt: '2027-05-01T10:00:00Z', endedAt: null },
          { id: 'packing-template', labels: ['Passport', 'Charger'] },
        ],
      },
    });
    const store = new MemoryStore();
    await store.init();
    const r = await restoreBackup(store, backup);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // The day-track record must NOT be in the store.
    expect(await store.get('settings', 'day-track:day-abc')).toBeNull();
    // The normal settings record must be restored.
    expect(await store.get('settings', 'packing-template')).not.toBeNull();
    // The trip must be restored.
    expect(await store.get('trips', 't1')).not.toBeNull();
    // The day-track record is counted as neither added nor kept:
    // the trip (1) + the packing-template (1) = 2 added.
    expect(r.added).toBe(2);
    expect(r.kept).toBe(0);
  });
});

// Debug pass H1 and M16.
import { isDeviceOnlySetting } from '../src/services/backup';
import { SYNC_JOURNAL_PREFIX } from '../src/services/supabase-store';
import { ACCOUNT_SYNC_SETTING_ID } from '../src/services/account-sync';

describe('device-only settings stay out of backups (H1)', () => {
  it('recognizes every device-only record, including the real constants', () => {
    expect(isDeviceOnlySetting('day-track:day-1')).toBe(true);
    expect(isDeviceOnlySetting('calfeed-feed-abc')).toBe(true);
    expect(isDeviceOnlySetting('calfeed-state-feed-abc')).toBe(true);
    expect(isDeviceOnlySetting(SYNC_JOURNAL_PREFIX + 'items:i1')).toBe(true);
    expect(isDeviceOnlySetting(ACCOUNT_SYNC_SETTING_ID)).toBe(true);
    expect(isDeviceOnlySetting('prefs')).toBe(false);
  });

  it('createBackup leaves out feeds, the sync toggle and journal entries, and keeps ordinary settings', async () => {
    const store = new MemoryStore();
    await store.put('settings', { id: 'calfeed-feed-1', url: 'https://calendar.example/secret-SENTINEL.ics' });
    await store.put('settings', { id: ACCOUNT_SYNC_SETTING_ID, enabled: true });
    await store.put('settings', { id: SYNC_JOURNAL_PREFIX + 'items:i1', op: 'put' });
    await store.put('settings', { id: 'prefs', clock: '24h' });
    const { json } = await createBackup(store);
    expect(json).not.toContain('SENTINEL');
    expect(json).not.toContain('calfeed-');
    expect(json).not.toContain(ACCOUNT_SYNC_SETTING_ID);
    expect(json).not.toContain('sync-journal:');
    expect(json).toContain('"prefs"');
  });

  it('restore skips them even from an older file that holds them', async () => {
    const file = JSON.stringify({
      format: 'improv-itinerary-backup', version: 1, createdISO: '2026-12-01T00:00:00Z',
      collections: { settings: [
        { id: 'calfeed-feed-1', url: 'https://calendar.example/secret.ics' },
        { id: ACCOUNT_SYNC_SETTING_ID, enabled: true },
        { id: 'prefs', clock: '24h' },
      ] },
    });
    const store = new MemoryStore();
    const r = await restoreBackup(store, file);
    expect(r).toMatchObject({ ok: true, added: 1 });
    expect(await store.get('settings', 'calfeed-feed-1')).toBeFalsy();
    expect(await store.get('settings', ACCOUNT_SYNC_SETTING_ID)).toBeFalsy();
    expect(await store.get('settings', 'prefs')).toBeTruthy();
  });
});

describe('a failed restore does not leave a mixed state (M16)', () => {
  it('undoes what it wrote and says so', async () => {
    const store = new MemoryStore();
    const realPut = store.put.bind(store);
    let n = 0;
    store.put = (async (c: never, r: never) => { if (++n === 2) throw new Error('disk full'); return realPut(c, r); }) as typeof store.put;
    const file = JSON.stringify({
      format: 'improv-itinerary-backup', version: 1, createdISO: '2026-12-01T00:00:00Z',
      collections: { settings: [{ id: 'a', v: 1 }, { id: 'b', v: 2 }, { id: 'c', v: 3 }] },
    });
    const r = await restoreBackup(store, file);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain('nothing was changed');
    expect(await store.all('settings')).toEqual([]);
  });
});

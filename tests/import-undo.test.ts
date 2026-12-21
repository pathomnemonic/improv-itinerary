import { describe, expect, it } from 'vitest';
import { MemoryStore } from '../src/services/store';
import { snapshotTrip, undoImport } from '../src/services/import-undo';

describe('undo an import', () => {
  it('removes what was added and restores what changed', async () => {
    const s = new MemoryStore();
    await s.init();
    await s.put('trips', { id: 't', title: 'T', endDate: '2027-01-02' });
    await s.put('items', { id: 'a', tripId: 't', title: 'Keep', status: 'planned' });
    await s.put('items', { id: 'other', tripId: 'u', title: 'Other trip' });
    const snap = await snapshotTrip(s, 't');
    await s.put('trips', { id: 't', title: 'T', endDate: '2027-01-09' });
    await s.put('items', { id: 'a', tripId: 't', title: 'Keep', status: 'dropped' });
    await s.put('items', { id: 'new', tripId: 't', title: 'Imported', status: 'planned' });
    await s.put('checks', { id: 'c', tripId: 't', title: 'Imported check' });
    expect(await undoImport(s, snap)).toBe(4);
    expect(await s.get('items', 'new')).toBeNull();
    expect(await s.get('checks', 'c')).toBeNull();
    expect((await s.get<{ id: string; status: string }>('items', 'a'))?.status).toBe('planned');
    expect((await s.get<{ id: string; endDate: string }>('trips', 't'))?.endDate).toBe('2027-01-02');
    expect(await s.get('items', 'other')).not.toBeNull();
  });
  it('does nothing when nothing changed', async () => {
    const s = new MemoryStore();
    await s.init();
    await s.put('items', { id: 'a', tripId: 't', title: 'x' });
    expect(await undoImport(s, await snapshotTrip(s, 't'))).toBe(0);
  });
  it('puts back a row the import removed (debug pass M3)', async () => {
    const s = new MemoryStore();
    await s.init();
    await s.put('items', { id: 'a', tripId: 't', title: 'x' });
    const snap = await snapshotTrip(s, 't');
    await s.remove('items', 'a');
    expect(await undoImport(s, snap)).toBe(1);
    expect(await s.get('items', 'a')).not.toBeNull();
  });
});

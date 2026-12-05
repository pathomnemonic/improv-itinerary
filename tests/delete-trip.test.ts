import { beforeEach, describe, expect, it } from 'vitest';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import type { Day, Item, Trip } from '../src/core/types';
import type { VaultService } from '../src/services/vault';

const trip = (id: string): Trip => ({ id, title: 'Trip ' + id, startDate: '2027-04-03', endDate: '2027-04-04', destinations: ['Lisbon'], createdBy: 'u', createdAtISO: '2027-01-01T00:00:00Z' }) as Trip;
const day = (id: string, tripId: string): Day => ({ id, tripId, date: '2027-04-03', title: 'Day', note: '' }) as Day;
const item = (id: string, tripId: string, dayId: string): Item =>
  ({ id, tripId, dayId, kind: 'anchor', title: 'Stop', notes: '', startMin: null, endMin: null, durationMin: null, leaveByBufferMin: null, conditions: null, booking: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: 1, costAmount: null, costCurrency: null, createdBy: 'u', visibility: 'shared', createdAtISO: '2027-01-01T00:00:00Z' }) as Item;

describe('deleting a trip', () => {
  let store: MemoryStore;
  let repo: Repo;
  const deletedDocs: string[] = [];
  const vault = {
    list: async (q: { tripId: string }) => (q.tripId === 'a' ? [{ id: 'doc1' }] : []),
    delete: async (id: string) => void deletedDocs.push(id),
  } as unknown as VaultService;

  beforeEach(async () => {
    store = new MemoryStore();
    await store.init();
    repo = new Repo(store);
    deletedDocs.length = 0;
    for (const id of ['a', 'b']) {
      await repo.saveTrip(trip(id));
      await store.put('days', day('d_' + id, id));
      await store.put('items', item('i_' + id, id, 'd_' + id));
    }
  });

  it('removes the trip and everything scoped to it, and its vault documents', async () => {
    await repo.deleteTrip(vault, 'a');
    expect(await repo.getTrip('a')).toBeNull();
    expect(await store.allByTrip('days', 'a')).toHaveLength(0);
    expect(await store.allByTrip('items', 'a')).toHaveLength(0);
    expect(deletedDocs).toEqual(['doc1']);
  });

  it('leaves other trips alone', async () => {
    await repo.deleteTrip(vault, 'a');
    expect((await repo.listTrips()).map((t) => t.id)).toEqual(['b']);
    expect(await store.allByTrip('days', 'b')).toHaveLength(1);
    expect(await store.allByTrip('items', 'b')).toHaveLength(1);
  });

  it('is harmless for a trip that does not exist', async () => {
    await repo.deleteTrip(vault, 'zzz');
    expect(await repo.listTrips()).toHaveLength(2);
  });
});

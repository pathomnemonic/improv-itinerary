// Undo for an import into an existing trip. Before the import lands, the
// trip's records are copied; undo removes what the import added and puts back
// what it changed (the trip's dates, an item moved or dropped by a ticked
// diff line). Local records only; it never reaches into settings or photos.

import { COLLECTIONS, type CollectionName, type Store } from './store';

export interface TripSnapshot {
  tripId: string;
  rows: Map<CollectionName, Map<string, unknown>>;
}

const SKIPPED: ReadonlySet<CollectionName> = new Set(['settings', 'photos']);

export async function snapshotTrip(store: Store, tripId: string): Promise<TripSnapshot> {
  const rows = new Map<CollectionName, Map<string, unknown>>();
  for (const c of COLLECTIONS) {
    if (SKIPPED.has(c)) continue;
    const m = new Map<string, unknown>();
    for (const r of await store.allByTrip<{ id: string }>(c, tripId)) m.set(r.id, JSON.parse(JSON.stringify(r)));
    rows.set(c, m);
  }
  return { tripId, rows };
}

/** Returns how many records were removed or restored. */
export async function undoImport(store: Store, snap: TripSnapshot): Promise<number> {
  let changed = 0;
  for (const [c, before] of snap.rows) {
    const now = await store.allByTrip<{ id: string }>(c, snap.tripId);
    for (const r of now) {
      const old = before.get(r.id);
      if (old === undefined) {
        await store.remove(c, r.id);
        changed++;
      } else if (JSON.stringify(old) !== JSON.stringify(r)) {
        await store.put(c, old as { id: string });
        changed++;
      }
    }
    // Rows the import removed (a ticked drop) come back.
    const present = new Set(now.map((r) => r.id));
    for (const [id, old] of before) {
      if (present.has(id)) continue;
      await store.put(c, old as { id: string });
      changed++;
    }
  }
  return changed;
}

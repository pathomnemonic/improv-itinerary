import { describe, expect, it } from 'vitest';
import { MemoryStore } from '../src/services/store';
import { MemorySyncState, SupabaseStore } from '../src/services/supabase-store';
import type { AuthListener, AuthService, AuthUser } from '../src/services/auth';
import type { DayRecapRecord, Trip } from '../src/core/types';

// Recaps are local only: a recap save through the syncing store must
// stay on the device and must never create an outbox entry (the sync
// loops iterate SYNC_ORDER only, so such an entry could never flush
// and would inflate pendingOutboxCount forever). The same holds for
// the other local only collections, packingItems and photos.

class SignedOutAuth implements AuthService {
  async init(): Promise<void> {}
  currentUser(): AuthUser | null {
    return null;
  }
  async signInWithMagicLink(): Promise<void> {}
  async signInWithGoogle(): Promise<void> {}
  async signInWithPassword(): Promise<void> {}
  async signUpWithPassword(): Promise<void> {}
  async signInWithApple(): Promise<void> {}
  async handleAuthRedirect(): Promise<boolean> { return false; }
  async signOut(): Promise<void> {}
  onAuthStateChange(_listener: AuthListener): () => void {
    return () => {};
  }
}

async function setup(): Promise<SupabaseStore> {
  const local = new MemoryStore();
  const store = new SupabaseStore({
    local,
    client: null,
    auth: new SignedOutAuth(),
    persistence: new MemorySyncState(),
    debounceMs: 0,
    retryMs: 5,
  });
  await store.init();
  return store;
}

const recap: DayRecapRecord = {
  id: 'recap_day_1',
  tripId: 'trip_fictional',
  dayId: 'day_1',
  journalLine: 'A fictional evening in a fictional town.',
  photoId: 'photo_fictional',
  createdBy: 'fictional-traveller',
  createdAtISO: '2027-01-01T00:00:00Z',
  updatedAtISO: '2027-01-01T00:00:00Z',
};

const trip: Trip = {
  id: 'trip_fictional',
  title: 'Fictional trip',
  startDate: '2027-01-01',
  endDate: '2027-01-03',
  destinations: ['Fictional Town'],
  createdBy: 'fictional-traveller',
  createdAtISO: '2027-01-01T00:00:00Z',
};

describe('SupabaseStore local only collections', () => {
  it('does not grow the outbox on a recap save or remove', async () => {
    const store = await setup();
    expect(store.pendingOutboxCount()).toBe(0);
    await store.put('recaps', recap);
    expect(store.pendingOutboxCount()).toBe(0);
    // The record is still stored locally, exactly as before.
    expect(await store.get<DayRecapRecord>('recaps', recap.id)).toEqual(recap);
    await store.remove('recaps', recap.id);
    expect(store.pendingOutboxCount()).toBe(0);
    expect(await store.get<DayRecapRecord>('recaps', recap.id)).toBeNull();
  });

  it('does not grow the outbox on packing or photo saves, while synced collections still track', async () => {
    const store = await setup();
    await store.put('packingItems', { id: 'pack_1', tripId: trip.id });
    await store.put('photos', { id: 'photo_fictional', tripId: trip.id });
    expect(store.pendingOutboxCount()).toBe(0);
    // Control: a synced collection still records an outbox entry.
    await store.put('trips', trip);
    expect(store.pendingOutboxCount()).toBe(1);
  });
});

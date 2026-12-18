import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SupabaseAuthService } from '../src/services/auth';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import { ensureStartupTrip, syncTripSpanToBookings } from '../src/services/startup-flow';
import { manualBookingItem } from '../src/core/startup';
import { BOOT_DEADLINE_MS, withBootDeadline } from '../src/ui/boot-failure';
import type { Trip } from '../src/core/types';

// Pass 3 slice 19 fixes. All data fictional.

// ---------------------------------------------------------------------
// Finding 5: a failed auth start leaked its auth state subscription,
// and the init() retry stacked a second one on top of it.
// ---------------------------------------------------------------------

describe('SupabaseAuthService start retry (pass 3 slice 19)', () => {
  it('unsubscribes the first attempt when a later step throws, so a retry holds one subscription', async () => {
    let liveSubscriptions = 0;
    const client = {
      auth: {
        getSession: async () => ({ data: { session: null }, error: null }),
        onAuthStateChange: () => {
          liveSubscriptions++;
          return {
            data: {
              subscription: {
                unsubscribe: () => {
                  liveSubscriptions--;
                },
              },
            },
          };
        },
      },
    } as unknown as SupabaseClient;

    let deepLinkAttempts = 0;
    const auth = new SupabaseAuthService({
      client,
      redirectTo: 'https://app.example/',
      isNative: () => false,
      systemBrowserAvailable: () => false,
      registerDeepLinks: () => {
        deepLinkAttempts++;
        if (deepLinkAttempts === 1) throw new Error('deep link registration failed');
        return () => {};
      },
    });

    await expect(auth.init()).rejects.toThrow('deep link registration failed');
    // The failed attempt's subscription is already released, not
    // left dangling for the retry to stack on.
    expect(liveSubscriptions).toBe(0);

    await expect(auth.init()).resolves.toBeUndefined();
    expect(liveSubscriptions).toBe(1);
  });
});

// ---------------------------------------------------------------------
// Finding 3: the span sync re read the whole day list once per
// missing day through dayForDate.
// ---------------------------------------------------------------------

class CountingDaysRepo extends Repo {
  listDaysCalls = 0;

  override async listDays(tripId: string) {
    this.listDaysCalls++;
    return super.listDays(tripId);
  }
}

describe('syncTripSpanToBookings day creation (pass 3 slice 19)', () => {
  it('creates a ten day span with a constant number of day list reads', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new CountingDaysRepo(store);
    const trip: Trip = await ensureStartupTrip(repo, 'user_1', '2027-01-01');
    const firstDay = (await repo.listDays(trip.id))[0]!;
    const base = manualBookingItem(
      { subtype: 'hotel', date: '2027-01-01', title: 'Harbour stay' },
      { tripId: trip.id, dayId: firstDay.id, createdBy: 'user_1', sortOrder: 0 },
    );
    await repo.saveItem({
      ...base,
      booking: {
        subtype: 'hotel',
        provider: '',
        reference: '',
        address: '',
        cutoffs: [],
        checkInDate: '2027-01-01',
        checkOutDate: '2027-01-11',
      },
    });

    repo.listDaysCalls = 0;
    const next = await syncTripSpanToBookings(repo, trip);
    const readsDuringSync = repo.listDaysCalls;

    // The sync itself reads the day list twice (before and after the
    // removal pass). The unfixed loop paid one extra full read for
    // every one of the ten missing dates.
    expect(readsDuringSync).toBe(2);
    expect(next.startDate).toBe('2027-01-01');
    expect(next.endDate).toBe('2027-01-11');
    const days = await repo.listDays(trip.id);
    expect(days).toHaveLength(11);
    expect(days[days.length - 1]!.date).toBe('2027-01-11');
  });
});

// ---------------------------------------------------------------------
// Finding 11: boot had no deadline, so a hung init left a blank
// screen forever instead of the failure surface.
// ---------------------------------------------------------------------

describe('withBootDeadline (pass 3 slice 19)', () => {
  it('passes through a boot that finishes in time', async () => {
    await expect(withBootDeadline(Promise.resolve('ready'), 50)).resolves.toBe('ready');
  });

  it('rejects a boot that never settles once the deadline passes', async () => {
    const hanging = new Promise<string>(() => {});
    await expect(withBootDeadline(hanging, 20)).rejects.toThrow('did not finish');
  });

  it('passes through a boot failure unchanged', async () => {
    const failing = Promise.reject(new Error('store exploded'));
    await expect(withBootDeadline(failing, 50)).rejects.toThrow('store exploded');
  });

  it('exports the deadline main.ts boots under', () => {
    // Re pinned for the boot resilience ruling (Defect 35, Item 6):
    // the single 20 second deadline became a 30 second overall
    // backstop behind per step deadlines. Same strength: the exact
    // exported value is pinned.
    expect(BOOT_DEADLINE_MS).toBe(30_000);
  });
});

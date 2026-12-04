import { beforeEach, describe, expect, it } from 'vitest';
import { join } from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Check, Day, Item, Trip } from '../src/core/types';
import { buildNowView } from '../src/core/now-mode';
import { planDisruption } from '../src/core/disruption';
import { buildPlanB } from '../src/core/plan-b';
import { buildDayList } from '../src/ui/day-list';
import {
  isKeepItSimpleEnabled,
  KEEP_IT_SIMPLE_PAUSED,
  mount as mountNowScreen,
  NOW_SETTINGS_KEY,
  readNowSettings,
  setKeepItSimpleEnabled,
  setModeOverride,
} from '../src/ui/now-screen';
import { MemoryStore, SqliteStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import {
  AccountSyncController,
  SyncGateStore,
} from '../src/services/account-sync';
import { MemorySyncState, SupabaseStore } from '../src/services/supabase-store';
import type { AuthListener, AuthService, AuthUser } from '../src/services/auth';
import { OpenMeteoForecastProvider, type FetchLike } from '../src/services/weather';
import { TonightRegistry } from '../src/services/tonight';
import { parseTier1 } from '../src/parse/tier1';
import { reviewFlagsFor } from '../src/parse/review-flags';
import { applyParsedBookings } from '../src/parse/apply';
import { applyDisruptionPlan } from '../src/services/apply-disruption';
import { buildPrintEssentials } from '../src/core/editions';
import { phrasesFor } from '../src/data/phrases';
import { resolvePhraseShow } from '../src/core/phrase-show';
import { FakeElement, installFakeDocument } from './fake-dom';

// Tired traveler scenarios (ideal form round 2, item 6: the 20
// percent contract). Keep it simple is on for the whole suite's
// scenarios unless a test says otherwise: the critical path (Now,
// Show to driver, phrase show, Plan B, the next ticket) must work
// with the mode on and the network effectively dead, and the things
// the mode claims to pause must provably not run. All data is
// fictional.

// ---------------------------------------------------------------------------
// Fictional trip: a last train out of Lisbon, a coach the next morning.
// ---------------------------------------------------------------------------

const trip: Trip = {
  id: 'trip_tired',
  title: 'Fictional Iberia by rail',
  startDate: '2027-05-14',
  endDate: '2027-05-15',
  destinations: ['Lisbon', 'Porto'],
  createdBy: 'tester',
  createdAtISO: '2027-01-01T00:00:00.000Z',
};

const day1: Day = { id: 'day_tired_1', tripId: trip.id, date: '2027-05-14', title: 'Lisbon', note: '' };
const day2: Day = { id: 'day_tired_2', tripId: trip.id, date: '2027-05-15', title: 'Porto', note: '' };

function item(over: Partial<Item> & { id: string }): Item {
  return {
    tripId: trip.id,
    dayId: day1.id,
    kind: 'anchor',
    title: 'Item ' + over.id,
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'tester',
    visibility: 'private',
    createdAtISO: '2027-01-01T00:00:00.000Z',
    ...over,
  };
}

const dinner = item({
  id: 'item_dinner',
  title: 'Dinner at the Fictional Tasca',
  startMin: 1140,
  endMin: 1230,
  sortOrder: 1,
});

const lastTrain = item({
  id: 'item_last_train',
  kind: 'booking',
  title: 'Last train to Porto',
  startMin: 1390,
  endMin: 1435,
  sortOrder: 2,
  booking: {
    subtype: 'transport',
    provider: 'Fictional Rail',
    reference: 'FR-TT-001',
    address: 'Praça Fictícia 1, Lisboa',
    cutoffs: [],
    fromCity: 'Lisbon',
    toCity: 'Porto',
  },
});

const morningCoach = item({
  id: 'item_morning_coach',
  dayId: day2.id,
  kind: 'booking',
  title: 'Morning coach to Porto',
  startMin: 420,
  endMin: 600,
  sortOrder: 0,
  booking: {
    subtype: 'transport',
    provider: 'Fictional Coaches',
    reference: 'FC-TT-002',
    address: 'Terminal Fictício, Lisboa',
    cutoffs: [],
    fromCity: 'Lisbon',
    toCity: 'Porto',
  },
});

const allDays = [day1, day2];
const allItems = [dinner, lastTrain, morningCoach];

// 9:40 PM on day 1, local: dinner is done with, the last train is
// the next (and only) thing left.
const EVENING = new Date(2027, 4, 14, 21, 40);

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
    key: () => null,
    length: 0,
  } as Storage;
}

beforeEach(() => {
  (globalThis as { localStorage?: Storage }).localStorage = memoryStorage();
  installFakeDocument();
});

// ---------------------------------------------------------------------------
// Counting network seams. Every seam the mode claims to pause gets a
// counter, and the scenarios assert the counters stay at zero.
// ---------------------------------------------------------------------------

class CountingQuery {
  select(): this {
    return this;
  }
  in(): this {
    return this;
  }
  or(): this {
    return this;
  }
  order(): this {
    return this;
  }
  limit(): this {
    return this;
  }
  upsert(): Promise<{ error: null }> {
    return Promise.resolve({ error: null });
  }
  then<TResult1 = { data: never[]; error: null }, TResult2 = never>(
    onfulfilled?: ((value: { data: never[]; error: null }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve({ data: [], error: null }).then(onfulfilled, onrejected);
  }
}

class CountingClient {
  calls = 0;
  from(): CountingQuery {
    this.calls++;
    return new CountingQuery();
  }
}

const SYNC_USER: AuthUser = {
  id: '22222222-2222-4222-8222-222222222222',
  email: 'tired@example.com',
  displayName: null,
  avatarUrl: null,
  provider: 'email',
};

class FakeAuthService implements AuthService {
  private user: AuthUser | null = null;
  private listeners = new Set<AuthListener>();
  async init(): Promise<void> {}
  currentUser(): AuthUser | null {
    return this.user;
  }
  async signInWithMagicLink(): Promise<void> {
    this.setUser(SYNC_USER);
  }
  async signInWithPassword(): Promise<void> {}
  async signUpWithPassword(): Promise<void> {}
  async signInWithApple(): Promise<void> {}
  async handleAuthRedirect(): Promise<boolean> { return false; }
  async signInWithGoogle(): Promise<void> {
    this.setUser(SYNC_USER);
  }
  async signOut(): Promise<void> {
    this.setUser(null);
  }
  onAuthStateChange(listener: AuthListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  setUser(user: AuthUser | null): void {
    this.user = user;
    for (const l of this.listeners) l(user);
  }
}

interface SyncHarness {
  controller: AccountSyncController;
  remote: SupabaseStore;
  client: CountingClient;
  repo: Repo;
}

/** The account sync stack exactly as main.ts wires it, with a
 * counting client standing in for the network. */
async function makeSyncHarness(): Promise<SyncHarness> {
  const local = new MemoryStore();
  await local.init();
  const client = new CountingClient();
  const auth = new FakeAuthService();
  const remote = new SupabaseStore({
    local,
    client: client as unknown as SupabaseClient,
    auth,
    persistence: new MemorySyncState(),
    debounceMs: 5,
  });
  const gate = new SyncGateStore(local, remote, auth);
  const controller = new AccountSyncController({ local, gate, remote, auth });
  // main.ts order: the Keep it simple pause lands before init, so a
  // boot with the mode on makes no sync attempt at all.
  controller.setSyncPaused(isKeepItSimpleEnabled());
  await controller.init();
  auth.setUser(SYNC_USER);
  await controller.setEnabled(true);
  return { controller, remote, client, repo: new Repo(gate) };
}

function countingFetch(): { fetchFn: FetchLike; calls: () => number } {
  let calls = 0;
  const fetchFn: FetchLike = async () => {
    calls++;
    return {
      ok: true,
      json: async () => ({
        daily: {
          time: ['2027-05-14'],
          weather_code: [0],
          temperature_2m_max: [24],
          temperature_2m_min: [15],
        },
      }),
    };
  };
  return { fetchFn, calls: () => calls };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// The mode itself: naming, stored shape, the stated pauses, manual only.
// ---------------------------------------------------------------------------

describe('Keep it simple: the mode and its contract', () => {
  it('is off by default and turns on only by the explicit setter (manual only)', () => {
    expect(isKeepItSimpleEnabled()).toBe(false);
    setKeepItSimpleEnabled(true);
    expect(isKeepItSimpleEnabled()).toBe(true);
    setKeepItSimpleEnabled(false);
    expect(isKeepItSimpleEnabled()).toBe(false);
  });

  it('grows the old low power setting in place: same key, same field, overrides kept', () => {
    // A record written by the round 1 build, verbatim shape.
    (globalThis as { localStorage: Storage }).localStorage.setItem(
      NOW_SETTINGS_KEY,
      JSON.stringify({ lowPower: true, modeOverrides: { 'trip_tired:day_tired_1': 'rest' } }),
    );
    expect(isKeepItSimpleEnabled()).toBe(true);
    expect(readNowSettings().modeOverrides).toEqual({ 'trip_tired:day_tired_1': 'rest' });
    // Toggling the grown mode writes the same record shape back:
    // nothing orphaned, nothing renamed under the device.
    setKeepItSimpleEnabled(false);
    const raw = JSON.parse(
      (globalThis as { localStorage: Storage }).localStorage.getItem(NOW_SETTINGS_KEY)!,
    ) as Record<string, unknown>;
    expect(raw.lowPower).toBe(false);
    expect(raw.modeOverrides).toEqual({ 'trip_tired:day_tired_1': 'rest' });
    setModeOverride('trip_tired', 'day_tired_1', 'go');
    expect(isKeepItSimpleEnabled()).toBe(false);
  });

  it('states plainly what it paused while on, and claims nothing while off', () => {
    setKeepItSimpleEnabled(true);
    const on = new FakeElement('div');
    mountNowScreen(on as unknown as HTMLElement, {
      input: { trip, days: allDays, items: allItems, now: EVENING, leaveByMin: 1330 },
      lowPowerEnabled: true,
    });
    expect(on.textContent).toContain('Keep it simple: On');
    for (const line of KEEP_IT_SIMPLE_PAUSED) {
      expect(on.textContent).toContain(line);
    }
    // The paused list names exactly the three real pauses, no more.
    expect(KEEP_IT_SIMPLE_PAUSED).toHaveLength(3);
    expect(KEEP_IT_SIMPLE_PAUSED.join(' ')).toContain('Account sync');
    expect(KEEP_IT_SIMPLE_PAUSED.join(' ')).toContain('Weather forecast');
    expect(KEEP_IT_SIMPLE_PAUSED.join(' ')).toContain('Tonight');

    const off = new FakeElement('div');
    mountNowScreen(off as unknown as HTMLElement, {
      input: { trip, days: allDays, items: allItems, now: EVENING, leaveByMin: 1330 },
      lowPowerEnabled: false,
    });
    expect(off.textContent).toContain('Keep it simple: Off');
    expect(off.textContent).not.toContain('Paused until you turn it off');
  });

  it('keeps the plain day list as the primary day block data while on', () => {
    setKeepItSimpleEnabled(true);
    const list = buildDayList({
      day: day1,
      items: allItems.filter((i) => i.dayId === day1.id),
      nowMin: 1300,
    });
    const texts = list.rows.map((r) => r.text).join('\n');
    expect(texts).toContain('Last train to Porto');
    expect(texts).toContain('Dinner at the Fictional Tasca');
    expect(list.spanText).toBe('7:00 PM to 11:55 PM');
  });
});

// ---------------------------------------------------------------------------
// Scenario 1: missed the last train, offline, mode on.
// ---------------------------------------------------------------------------

describe('tired traveler: missed last train while offline', () => {
  it('reaches Plan B with no network seam called, and the pauses lift cleanly', async () => {
    setKeepItSimpleEnabled(true);

    // The three paused seams, wired the way the host wires them.
    const sync = await makeSyncHarness();
    const { fetchFn, calls: fetchCalls } = countingFetch();
    const forecast = new OpenMeteoForecastProvider(fetchFn, {
      isPaused: () => isKeepItSimpleEnabled(),
    });
    const tonight = new TonightRegistry();
    let tonightCalls = 0;
    tonight.register({
      name: 'Fictional Listings',
      fetchTonight: async () => {
        tonightCalls++;
        return [
          {
            title: 'Fictional Night Market',
            kind: 'market',
            place: 'Lisbon',
            startsAtISO: '2027-05-14T21:00:00',
            sourceUrl: 'https://example.invalid/market',
          },
        ];
      },
    });
    tonight.setPaused(isKeepItSimpleEnabled());

    // A local write while paused: it lands and queues, but no sync
    // attempt leaves the device, debounced or otherwise.
    await sync.repo.saveItem(dinner);
    await sync.controller.syncNow();
    await sleep(40);
    expect(sync.client.calls).toBe(0);
    expect(sync.remote.pendingOutboxCount()).toBeGreaterThan(0);
    expect(sync.controller.isSyncPaused()).toBe(true);

    // The other two seams are equally silent while the mode is on.
    expect(await forecast.forecastFor('Lisbon', '2027-05-14')).toBeNull();
    expect(fetchCalls()).toBe(0);
    expect(await tonight.collectTonight('Lisbon', '2027-05-14')).toEqual([]);
    expect(tonightCalls).toBe(0);

    // The disruption itself: the last train is missed. The whole
    // flow is local derivation plus local writes.
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    await repo.saveTrip(trip);
    await repo.saveDay(day1);
    await repo.saveDay(day2);
    for (const it of allItems) await repo.saveItem(it);
    const plan = planDisruption(day1, allItems, { kind: 'missed', itemId: lastTrain.id }, {
      nowMinutes: 1400,
      atISO: '2027-05-14T23:20:00.000Z',
    });
    expect(plan.plainEnglish[0]).toContain('You missed your');
    expect(plan.plainEnglish[0]).toContain('Last train to Porto');
    await applyDisruptionPlan(repo, allItems, plan);
    const events = await repo.listEvents(trip.id);
    expect(events.some((e) => e.type === 'missed' && e.itemId === lastTrain.id)).toBe(true);
    // The booking stays on the plan for the record.
    const storedTrain = (await repo.listItems(day1.id)).find((i) => i.id === lastTrain.id);
    expect(storedTrain?.status).toBe('planned');

    // Plan B for the missed train: the morning coach, from the
    // trip's own data, with the carrier named as the fallback of
    // last resort in the provider line.
    const planB = buildPlanB({ booking: lastTrain, days: allDays, items: allItems, checks: [] });
    expect(planB).not.toBeNull();
    expect(planB!.alternatives.map((a) => a.title)).toEqual(['Morning coach to Porto']);
    expect(planB!.lines.join(' ')).toContain('Instead: Morning coach to Porto');
    expect(planB!.providerLine).toContain('Fictional Rail');
    expect(planB!.providerLine).toContain('FR-TT-001');

    // Now still resolves, and the next ticket is the train's own
    // reference: the critical path never needed the network.
    const now = buildNowView({ trip, days: allDays, items: allItems, now: EVENING, leaveByMin: 1330 });
    expect(now.nextAnchor?.item.id).toBe(lastTrain.id);
    expect(now.nextAnchor?.bookingReference).toBe('FR-TT-001');
    expect(now.nextAnchor?.hasPlanB).toBe(true);

    // Still zero network calls anywhere, after the whole flow.
    expect(sync.client.calls).toBe(0);
    expect(fetchCalls()).toBe(0);
    expect(tonightCalls).toBe(0);

    // Turning the mode off lifts every pause: the queued sync
    // flushes, the forecast fetches (the pause was not cached as a
    // miss), and Tonight's sources answer again.
    setKeepItSimpleEnabled(false);
    sync.controller.setSyncPaused(false);
    tonight.setPaused(false);
    await sleep(60);
    expect(sync.remote.pendingOutboxCount()).toBe(0);
    expect(sync.client.calls).toBeGreaterThan(0);
    const lifted = await forecast.forecastFor('Lisbon', '2027-05-14');
    expect(lifted).not.toBeNull();
    expect(fetchCalls()).toBe(1);
    expect(await tonight.collectTonight('Lisbon', '2027-05-14')).toHaveLength(1);
    expect(tonightCalls).toBe(1);
  });

  it('keeps Show to driver and phrase show working with the mode on', () => {
    setKeepItSimpleEnabled(true);
    const container = new FakeElement('div');
    mountNowScreen(container as unknown as HTMLElement, {
      input: { trip, days: allDays, items: allItems, now: EVENING, leaveByMin: 1330 },
      lowPowerEnabled: true,
    });
    const driverBtn = [...walk(container)].find(
      (el) => el.tagName === 'BUTTON' && el.dataset.action === 'show-to-driver',
    );
    expect(driverBtn).toBeDefined();
    driverBtn!.dispatch('click', {});
    // The driver view is the pure driver card (round 2 now-imperative
    // design, which superseded the older address alone card after this
    // test was written): destination name and address, nothing else.
    // No booking reference reaches the driver.
    expect(container.textContent).toContain('Praça Fictícia 1, Lisboa');
    expect(container.textContent).toContain('Last train to Porto');
    expect(container.textContent).not.toContain('FR-TT-001');

    // Phrase show resolves entirely from the bundled pack: no seam,
    // no network, the local phrase dominant with a reply strip.
    const pack = phrasesFor('Thailand');
    expect(pack).not.toBeNull();
    const hello = pack!.categories.greetings[0];
    const show = resolvePhraseShow(pack!, hello);
    expect(show.local).toBe(hello.local);
    expect(show.translation).toBe(hello.en);
    expect(show.replies.map((r) => r.kind)).toContain('yes');
    expect(show.replies.map((r) => r.kind)).toContain('no');
  });
});

function walk(root: FakeElement): FakeElement[] {
  const out: FakeElement[] = [];
  const visit = (el: FakeElement): void => {
    out.push(el);
    for (const child of el.children) visit(child);
  };
  visit(root);
  return out;
}

// ---------------------------------------------------------------------------
// Scenario 2: a wrong parse surfaces as a flag, not a confident instruction.
// ---------------------------------------------------------------------------

// An overnight flight whose arrival day the confirmation never
// states: the parser must derive it, and the review must say so.
const OVERNIGHT_DERIVED = [
  'ZZ Airways booking confirmation',
  'Booking reference: FLAG02',
  'ZZ101 London Heathrow (LHR) to Lisbon (LIS)',
  'Friday 11 June 2027 10:35 PM - 1:05 AM, Terminal 5',
].join('\n');

describe('tired traveler: a wrong parse surfaces as a flag', () => {
  it('flags the derived arrival day instead of presenting it as read', () => {
    setKeepItSimpleEnabled(true);
    const parsed = parseTier1(OVERNIGHT_DERIVED).bookings;
    expect(parsed).toHaveLength(1);
    const flags = reviewFlagsFor(parsed, OVERNIGHT_DERIVED);
    const derived = flags.filter((f) => f.kind === 'arrival-day-derived');
    expect(derived).toHaveLength(1);
    expect(derived[0].message).toBe(
      'Arrival day was worked out from the times; the confirmation does not state it.',
    );
    // And the missing check in cutoff is flagged too: uncertainty is
    // stated, never smoothed into a confident instruction.
    expect(flags.map((f) => f.kind)).toContain('missing-check-in-cutoff');
  });
});

// ---------------------------------------------------------------------------
// Scenario 3: offline after a fresh restart, from persisted bytes.
// ---------------------------------------------------------------------------

// A minimal in memory IndexedDB, just enough for SqliteStore's byte
// persistence: one database, one store, bytes under one key. The
// bytes it holds between the two store instances are the persisted
// bytes a killed app would reload.
class FakeIdbRequest {
  result: unknown = null;
  error: unknown = null;
  onsuccess: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onupgradeneeded: (() => void) | null = null;
}

function installFakeIndexedDb(): { bytes: () => Uint8Array | null } {
  const held = new Map<string, Uint8Array>();
  const db: {
    createObjectStore: () => Record<string, never>;
    transaction: () => {
      oncomplete: (() => void) | null;
      onerror: (() => void) | null;
      objectStore: () => {
        get: (key: string) => FakeIdbRequest;
        put: (value: Uint8Array, key: string) => FakeIdbRequest;
      };
    };
    __tx: { oncomplete: (() => void) | null } | null;
  } = {
    createObjectStore: () => ({}),
    __tx: null,
    transaction: () => {
      const tx = {
        oncomplete: null as (() => void) | null,
        onerror: null as (() => void) | null,
        objectStore: () => ({
          get: (key: string) => {
            const req = new FakeIdbRequest();
            queueMicrotask(() => {
              req.result = held.get(key);
              req.onsuccess?.();
            });
            return req;
          },
          put: (value: Uint8Array, key: string) => {
            const req = new FakeIdbRequest();
            queueMicrotask(() => {
              held.set(key, value);
              req.onsuccess?.();
              // The transaction completes after the put request.
              queueMicrotask(() => tx.oncomplete?.());
            });
            return req;
          },
        }),
      };
      db.__tx = tx;
      return tx;
    },
  };
  const fake = {
    open: () => {
      const req = new FakeIdbRequest();
      queueMicrotask(() => {
        req.result = db;
        req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
  };
  (globalThis as { indexedDB?: unknown }).indexedDB = fake;
  return { bytes: () => held.get('sqlite-db') ?? null };
}

describe('tired traveler: offline after a fresh restart', () => {
  it('resolves Now, the next ticket, and Plan B from persisted bytes alone', async () => {
    setKeepItSimpleEnabled(true);
    const idb = installFakeIndexedDb();
    try {
      const locateWasm = (file: string) => join(process.cwd(), 'node_modules', 'sql.js', 'dist', file);
      const first = new SqliteStore({ locateWasm });
      await first.init();
      const repo1 = new Repo(first);
      await repo1.saveTrip(trip);
      await repo1.saveDay(day1);
      await repo1.saveDay(day2);
      for (const it of allItems) await repo1.saveItem(it);
      const persisted = idb.bytes();
      expect(persisted).not.toBeNull();
      expect(persisted!.length).toBeGreaterThan(0);

      // A fresh store over the same persisted bytes: the restart.
      const second = new SqliteStore({ locateWasm });
      await second.init();
      const repo2 = new Repo(second);
      const trip2 = await repo2.getTrip(trip.id);
      expect(trip2).not.toBeNull();
      const days2 = await repo2.listDays(trip.id);
      const items2 = await repo2.listTripItems(trip.id);
      expect(days2.map((d) => d.id)).toEqual([day1.id, day2.id]);
      expect(items2).toHaveLength(3);

      const now = buildNowView({ trip: trip2!, days: days2, items: items2, now: EVENING, leaveByMin: 1330 });
      expect(now.nextAnchor?.item.id).toBe(lastTrain.id);
      // The next ticket: the reference survived the restart.
      expect(now.nextAnchor?.bookingReference).toBe('FR-TT-001');
      expect(now.nextAnchor?.address).toBe('Praça Fictícia 1, Lisboa');

      const train2 = items2.find((i) => i.id === lastTrain.id)!;
      const planB = buildPlanB({ booking: train2, days: days2, items: items2, checks: [] });
      expect(planB?.alternatives.map((a) => a.title)).toEqual(['Morning coach to Porto']);
    } finally {
      delete (globalThis as { indexedDB?: unknown }).indexedDB;
    }
  });
});

// ---------------------------------------------------------------------------
// Scenario 4: a sync conflict is shown, not silently overwritten.
//
// The sync seam itself cannot express this: decision 0001 resolves
// record conflicts last write wins by updated_at, so a remote edit
// and a local edit to the same record never surface as a conflict
// anywhere in services/supabase-store.ts. The conflict the app CAN
// show is the reimport one: a changed confirmation arriving under a
// reference whose stored copy the traveler has since edited. That is
// tested here, at review (a flag) and at apply (kept back, edits
// intact, no duplicate, nothing overwritten).
// ---------------------------------------------------------------------------

const CONFLICT_TRIP: Trip = {
  id: 'trip_tired_conflict',
  title: 'Lisbon long weekend',
  startDate: '2027-06-01',
  endDate: '2027-06-30',
  destinations: ['Lisbon'],
  createdBy: 'tester',
  createdAtISO: '2027-01-01T00:00:00.000Z',
};

const CONFLICT_FLIGHT = [
  'ZZ Airways booking confirmation',
  'Booking reference: FLAG01',
  'ZZ100 Lisbon (LIS) to London Heathrow (LHR)',
  'Friday 11 June 2027 10:35 AM - 1:05 PM, Terminal 3',
].join('\n');

describe('tired traveler: a changed reimport is shown, not overwritten', () => {
  it('flags the changed copy at review and keeps it back at apply, edits intact', async () => {
    setKeepItSimpleEnabled(true);
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    const first = await applyParsedBookings(
      repo,
      CONFLICT_TRIP,
      parseTier1(CONFLICT_FLIGHT).bookings,
      'tester',
    );
    expect(first.items).toHaveLength(1);
    // The traveler edits their copy by hand.
    await repo.saveItem({ ...first.items[0], title: 'My edited flight' });

    // The airline reissues the same reference on a new date.
    const changedText = CONFLICT_FLIGHT.replace('Friday 11 June 2027', 'Saturday 12 June 2027');
    const changed = parseTier1(changedText).bookings;

    // At review, the conflict is a flag in plain words.
    const days = await repo.listDays(CONFLICT_TRIP.id);
    const flags = reviewFlagsFor(changed, changedText, {
      existingItems: await repo.listTripItems(CONFLICT_TRIP.id),
      dateByDayId: new Map(days.map((d) => [d.id, d.date])),
    });
    const conflict = flags.filter((f) => f.kind === 'already-on-trip-changed');
    expect(conflict).toHaveLength(1);
    expect(conflict[0].message).toContain('will not be added');

    // At apply, the changed copy is kept back: no overwrite, no
    // duplicate, the hand edit stands.
    const second = await applyParsedBookings(repo, CONFLICT_TRIP, changed, 'tester');
    expect(second.items).toHaveLength(0);
    expect(second.skippedChanged).toHaveLength(1);
    const stored = await repo.listTripItems(CONFLICT_TRIP.id);
    expect(stored).toHaveLength(1);
    expect(stored[0].title).toBe('My edited flight');
  });
});

// ---------------------------------------------------------------------------
// Scenario 5: the dead phone paper fallback exists for the active day.
// ---------------------------------------------------------------------------

describe('tired traveler: dead phone paper fallback', () => {
  it('print essentials builds for the active day, ticket and Plan B included', () => {
    setKeepItSimpleEnabled(true);
    const check: Check = {
      id: 'check_tired_1',
      tripId: trip.id,
      dayId: day1.id,
      itemId: lastTrain.id,
      title: 'Check in for the last train',
      deadline: '2027-05-14',
      done: false,
      createdBy: 'tester',
      createdAtISO: '2027-01-01T00:00:00.000Z',
      generated: false,
    };
    const print = buildPrintEssentials({
      trip,
      days: allDays,
      items: allItems,
      checks: [check],
      emergencyContacts: [],
    });
    const section = print.sections.find((s) => s.date === '2027-05-14');
    expect(section).toBeDefined();
    const bookingLine = section!.lines.find((l) => l.type === 'booking');
    expect(bookingLine).toBeDefined();
    if (bookingLine?.type !== 'booking') throw new Error('booking line missing');
    expect(bookingLine.title).toBe('Last train to Porto');
    expect(bookingLine.reference).toBe('FR-TT-001');
    // The paper fallback carries the Plan B with the booking: the
    // morning coach is on the page if the phone is dead and the
    // train is missed.
    expect(bookingLine.planB.join(' ')).toContain('Morning coach to Porto');
    expect(section!.lines.some((l) => l.type === 'check')).toBe(true);
  });
});

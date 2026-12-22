// Audit spot fixes, fifth landing (whole tree audit settlements,
// slices 58, 59 and 60, Dec 22, 2026): the trivially easy confirmed
// fixes, pinned. S58-3, S58-4, S59-1, S59-2, S60-1 and S60-2 are
// pinned by behavior; S58-1 by a textual control on the removed
// duplicate comment (the change is comment only, so behavior cannot
// move); S58-2 by a type level pin (a drain fix that omits
// accuracyM, which only compiles once the seam's field is optional;
// its negative control is tsc on the pre fix tree) plus a textual
// control on the removed cast. Each behavior pin fails on the pre
// fix tree, one file at a time (negative controls run at
// settlement). All data fictional.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ArrivalService, ARRIVAL_KEY } from '../src/services/arrival';
import type { Day, Item, Trip } from '../src/core/types';
import { createBackup, isDeviceOnlySetting, restoreBackup } from '../src/services/backup';
import { MemoryStore } from '../src/services/store';
import { drainNativeQueue, type NativeQueueBridge } from '../src/services/background-recording';
import type { TrackRecordingStore } from '../src/services/track-recording';
import { ErrorLog } from '../src/services/error-log';
import { createIap, type IapPlugin } from '../src/services/iap';
import { PRO_PRODUCT_IDS } from '../src/services/pro';
import {
  clearEntitlementCache,
  readEntitlementCache,
  writeEntitlementCache,
} from '../src/services/pro-entitlement-cache';
import {
  DefaultSafetyCheckinService,
  type SafetyCheckinExpectation,
  type SafetyCheckinPort,
} from '../src/services/safety-checkin';
import { DefaultSharedSpaceService } from '../src/services/shared-space';
import type { AuthService } from '../src/services/auth';
import type { SupabaseClient } from '@supabase/supabase-js';

const src = (rel: string): string => readFileSync(join(__dirname, '..', rel), 'utf-8');

let recordSpy: ReturnType<typeof vi.spyOn>;
let contexts: string[];
let recordedErrors: unknown[];

beforeEach(() => {
  contexts = [];
  recordedErrors = [];
  recordSpy = vi
    .spyOn(ErrorLog.prototype, 'record')
    .mockImplementation((_kind: unknown, err: unknown, context: unknown) => {
      contexts.push(String(context));
      recordedErrors.push(err);
      return undefined as never;
    });
});

afterEach(() => {
  recordSpy.mockRestore();
});

describe('S58-1: the dead duplicate comment after timingFor\u2019s timed return is gone', () => {
  it('the untimed bookings comment survives exactly once, heading the live branch', () => {
    const text = src('src/services/calendar-export.ts');
    expect(text.split('Untimed bookings are still commitments').length - 1).toBe(1);
    expect(text).toContain('A stay spans its nights as an');
    expect(text).not.toContain('Stays span their nights, others');
  });
});

describe('S58-2: the queue drain\u2019s accuracy type tells the truth', () => {
  it('a fix that omits accuracyM drains and is kept beside a fix that carries one', async () => {
    const fixes = [
      { lat: 38.72, lng: -9.14, accuracyM: 10, t: 1000000 },
      // No accuracyM property at all: this literal only compiles once
      // NativeQueueBridge.drain\u2019s field is optional (the negative
      // control is tsc against the pre fix interface).
      { lat: 38.7201, lng: -9.1401, t: 1060000 },
    ];
    const queue: NativeQueueBridge = { async drain() { return [...fixes]; } };
    const data = new Map<string, unknown>();
    const store = {
      data,
      async get<T>(collection: string, id: string): Promise<T | null> {
        return (data.get(collection + ':' + id) as T) ?? null;
      },
      async put(collection: string, record: unknown): Promise<void> {
        const r = record as { id: string };
        data.set(collection + ':' + r.id, record);
      },
    } as TrackRecordingStore & { data: Map<string, unknown> };
    const count = await drainNativeQueue(queue, store, 'trip1', () => '2026-12-25', 'UTC');
    expect(count).toBe(2);
    const record = data.get('settings:day-track:2026-12-25') as { points: { t: number }[] };
    expect(record.points.map((p) => p.t)).toEqual([1000000, 1060000]);
  });

  it('the native mapping reads the accuracy with a nullish coalesce, no cast', () => {
    const text = src('src/services/background-geolocation-native.ts');
    expect(text).toContain('accuracyM: f.accuracy ?? undefined');
    expect(text).not.toContain('as unknown as number');
  });
});

describe('S58-3: an arrival is marked shown only after its notification succeeds', () => {
  const trip = { id: 't', title: 'x', startDate: '2027-05-15', endDate: '2027-05-20', destinations: ['Lisbon', 'Porto'] } as Trip;
  const mkDay = (id: string, date: string): Day => ({ id, tripId: 't', date, title: '', note: '' }) as Day;
  const flight: Item = {
    id: 'f1', tripId: 't', dayId: 'd1', kind: 'booking', title: 'Flight to Lisbon', notes: '', startMin: 480, endMin: 600, durationMin: null,
    leaveByBufferMin: null, conditions: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: 1, costAmount: null, costCurrency: null,
    createdBy: 'x', visibility: 'private', createdAtISO: '2027-01-01T00:00:00Z',
    booking: { subtype: 'flight', provider: '', reference: '', address: '', cutoffs: [], toCity: 'Lisbon', arrivalUtc: '2027-05-15T10:30:00Z' },
  } as unknown as Item;
  const days = [mkDay('d1', '2027-05-15')];
  const items = [flight];

  it('a rejecting notify leaves nothing saved, and a later check fires the arrival', async () => {
    const m = new Map<string, string>();
    const kv = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
    const sent: { title: string }[] = [];
    let fail = true;
    const notify = {
      notify: async (msg: { title: string }) => {
        if (fail) throw new Error('notification failed');
        sent.push(msg);
      },
    };
    const svc = new ArrivalService(kv, notify, () => Date.parse('2027-05-15T11:00:00Z'));
    const input = { trip, days, items, fix: null, todayIso: '2027-05-15', cityExtra: () => [] };
    await expect(svc.check(input)).rejects.toThrow('notification failed');
    const saved = m.get(ARRIVAL_KEY);
    const shown: string[] = saved ? (JSON.parse(saved) as { shown: string[] }).shown : [];
    expect(shown).toEqual([]);
    expect(svc.active('t')).toBeNull();
    fail = false;
    const a = await svc.check(input);
    expect(a?.city).toBe('Lisbon');
    expect(sent).toHaveLength(1);
    expect(sent[0].title).toBe('Welcome to Lisbon');
  });
});

describe('S58-4: calendar sync proposals are device only in backups', () => {
  it('isDeviceOnlySetting matches the proposal prefix', () => {
    expect(isDeviceOnlySetting('calsync-proposal-feed-1')).toBe(true);
    expect(isDeviceOnlySetting('prefs')).toBe(false);
  });

  it('createBackup leaves a proposal record out and restoreBackup skips one', async () => {
    const a = new MemoryStore();
    await a.init();
    await a.put('settings', { id: 'calsync-proposal-feed-1', feedId: 'feed-1', tripId: 't1' } as never);
    await a.put('settings', { id: 'prefs', clock: '24h' } as never);
    const { json } = await createBackup(a, new Date('2027-05-01T10:00:00Z'));
    const parsed = JSON.parse(json) as { collections: { settings: { id: string }[] } };
    const ids = parsed.collections.settings.map((r) => r.id);
    expect(ids).toContain('prefs');
    expect(ids).not.toContain('calsync-proposal-feed-1');

    const older = JSON.stringify({
      format: 'improv-itinerary-backup',
      version: 1,
      createdISO: '2027-05-01T10:00:00Z',
      collections: {
        settings: [
          { id: 'calsync-proposal-feed-9', feedId: 'feed-9', tripId: 't9' },
          { id: 'packing-template', body: 'x' },
        ],
      },
    });
    const b = new MemoryStore();
    await b.init();
    const r = await restoreBackup(b, older);
    expect(r.ok).toBe(true);
    expect(await b.get('settings', 'calsync-proposal-feed-9')).toBeNull();
    expect(await b.get('settings', 'packing-template')).not.toBeNull();
  });
});

describe('S59-1: receipt() records a plugin with no findInLocalReceipts', () => {
  const MONTHLY = PRO_PRODUCT_IDS[0];
  const fakePlugin = (withReceipts: boolean): IapPlugin => {
    const store: Record<string, unknown> = {
      register() {},
      when() { return { approved() { return { finished() {} }; } }; },
      initialize: async () => null,
      get: () => ({ offers: [], getOffer: () => null }),
      owned: () => false,
      order: async () => undefined,
      restorePurchases: async () => undefined,
      manageSubscriptions: async () => {},
    };
    if (withReceipts) {
      store.findInLocalReceipts = () => ({ transactionId: 'tx-123456' });
    }
    return {
      store,
      ProductType: { PAID_SUBSCRIPTION: 1, NON_CONSUMABLE: 2, CONSUMABLE: 3 },
      Platform: { APPLE_APPSTORE: 'a', GOOGLE_PLAY: 'g' },
    } as unknown as IapPlugin;
  };

  it('records the absence, naming the product, before returning null', async () => {
    const iap = createIap({ loadPlugin: async () => fakePlugin(false), platform: 'ios' });
    iap.add([{ id: MONTHLY, kind: 'subscription' }]);
    await iap.start();
    expect(iap.receipt(MONTHLY)).toBeNull();
    expect(contexts).toContain('iap receipt');
    const named = recordedErrors.some((e) => String((e as { message?: unknown })?.message ?? e).includes(MONTHLY));
    expect(named).toBe(true);
  });

  it('a present findInLocalReceipts that finds nothing stays silent, and a found receipt returns its token', async () => {
    const empty = createIap({
      loadPlugin: async () => {
        const p = fakePlugin(true);
        (p.store as { findInLocalReceipts: unknown }).findInLocalReceipts = () => null;
        return p;
      },
      platform: 'ios',
    });
    empty.add([{ id: MONTHLY, kind: 'subscription' }]);
    await empty.start();
    expect(empty.receipt(MONTHLY)).toBeNull();
    expect(contexts).not.toContain('iap receipt');

    const found = createIap({ loadPlugin: async () => fakePlugin(true), platform: 'ios' });
    found.add([{ id: MONTHLY, kind: 'subscription' }]);
    await found.start();
    expect(found.receipt(MONTHLY)).toBe('tx-123456');
    expect(contexts).not.toContain('iap receipt');
  });
});

describe('S59-2: clearEntitlementCache removes the localStorage entry even when the probe flips', () => {
  const KEY = 'improv-itinerary.pro-cache';
  afterEach(() => {
    delete (globalThis as { localStorage?: unknown }).localStorage;
    clearEntitlementCache();
  });

  it('a clear whose getItem probe throws still removes the stored entry', () => {
    const backing = new Map<string, string>();
    let failGet = false;
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem(k: string): string | null {
        if (failGet) throw new Error('storage unavailable');
        return backing.get(k) ?? null;
      },
      setItem(k: string, v: string): void { backing.set(k, String(v)); },
      removeItem(k: string): void { backing.delete(k); },
    };
    writeEntitlementCache({ active: true, until: null, plan: 'annual' });
    expect(backing.has(KEY)).toBe(true);
    failGet = true;
    clearEntitlementCache();
    expect(backing.has(KEY)).toBe(false);
    failGet = false;
    expect(readEntitlementCache()).toBeNull();
  });
});

describe('S60-1: a failed safety checkin status read is recorded before the null', () => {
  const port = (status: SafetyCheckinPort['status']): SafetyCheckinPort => ({
    arm: async () => 'e1',
    checkin: async () => {},
    disarm: async () => {},
    status,
  });

  it('records the error with its context and still resolves null', async () => {
    const svc = new DefaultSafetyCheckinService(port(async () => { throw new Error('network down'); }));
    await expect(svc.status('trip-1')).resolves.toBeNull();
    expect(contexts).toContain('safety checkin status');
    expect(recordedErrors.some((e) => String((e as { message?: unknown })?.message ?? e).includes('network down'))).toBe(true);
  });

  it('a successful read passes through and records nothing', async () => {
    const expectation: SafetyCheckinExpectation = {
      id: 'e1', tripId: 'trip-1', enabled: true, contactUserId: null, contactEmail: null,
      expectedAt: '2027-05-15T20:00:00Z', windowMinutes: 60, checkedInAt: null, alertSentAt: null, alertChannel: null,
    };
    const svc = new DefaultSafetyCheckinService(port(async () => expectation));
    await expect(svc.status('trip-1')).resolves.toEqual(expectation);
    expect(contexts).not.toContain('safety checkin status');
  });
});

describe('S60-2: toggleReaction throws the maybeSingle error instead of inserting', () => {
  const makeService = (maybeSingle: () => Promise<{ data: unknown; error: unknown }>) => {
    const inserts: unknown[] = [];
    const deletes: string[] = [];
    const builder: Record<string, unknown> = {};
    const chain = (): Record<string, unknown> => builder;
    builder.select = chain;
    builder.eq = chain;
    builder.is = chain;
    builder.maybeSingle = maybeSingle;
    builder.insert = (row: unknown) => { inserts.push(row); return Promise.resolve({ data: null, error: null }); };
    builder.delete = () => ({ eq: (_col: string, id: string) => { deletes.push(id); return Promise.resolve({ data: null, error: null }); } });
    const client = { from: () => builder } as unknown as SupabaseClient;
    const auth = { currentUser: () => ({ id: 'user-1' }) } as unknown as AuthService;
    return { svc: new DefaultSharedSpaceService({ client, auth }), inserts, deletes };
  };

  it('rejects on a query error and never reaches the insert branch', async () => {
    const { svc, inserts } = makeService(async () => ({ data: null, error: new Error('row read failed') }));
    await expect(svc.toggleReaction('trip-1', { itemId: 'item-1' }, 'heart')).rejects.toThrow('row read failed');
    expect(inserts).toHaveLength(0);
  });

  it('with no error it still inserts when absent and deletes when present', async () => {
    const add = makeService(async () => ({ data: null, error: null }));
    await add.svc.toggleReaction('trip-1', { itemId: 'item-1' }, 'heart');
    expect(add.inserts).toHaveLength(1);
    const remove = makeService(async () => ({ data: { id: 'r1' }, error: null }));
    await remove.svc.toggleReaction('trip-1', { itemId: 'item-1' }, 'heart');
    expect(remove.deletes).toEqual(['r1']);
    expect(remove.inserts).toHaveLength(0);
  });
});

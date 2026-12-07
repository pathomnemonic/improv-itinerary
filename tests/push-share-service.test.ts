// PushShareService against a fake gateway that mirrors the server
// semantics the build relies on: the RPC's per recipient preference
// suppression and dedupe (supabase/tests/improv_push_events.sql
// checks the real SQL), and the foundation share link functions'
// revoke and expiry behavior.
import { describe, expect, it } from 'vitest';
import {
  PushShareService,
  type EnqueueInput,
  type PushShareGateway,
  type ShareLinkRow,
} from '../src/services/push-share';
import { ownerDisruptionEvent, type PushCategory } from '../src/core/push-events';
import type { Day, Item, Trip } from '../src/core/types';

const ME = 'user-me';
const TRIP_ID = 'trip_1';

class FakeGateway implements PushShareGateway {
  prefs = new Map<string, boolean>();
  modes = new Map<string, 'instant' | 'digest'>();
  deliverySettings: import('../src/core/notification-customization').DeliverySettings | null =
    null;
  mutes: import('../src/core/notification-customization').TripMute[] = [];
  outbox: EnqueueInput[] = [];
  dedupe = new Set<string>();
  links = new Map<string, ShareLinkRow & { revoked: boolean }>();
  private linkSeq = 0;

  async currentUserId(): Promise<string | null> {
    return ME;
  }
  async getPreference(userId: string, category: PushCategory): Promise<boolean | null> {
    return this.prefs.get(userId + ':' + category) ?? null;
  }
  async setPreference(userId: string, category: PushCategory, enabled: boolean): Promise<void> {
    this.prefs.set(userId + ':' + category, enabled);
  }
  async getDeliverySettings(): Promise<
    import('../src/core/notification-customization').DeliverySettings | null
  > {
    return this.deliverySettings;
  }
  async setDeliverySettings(
    _userId: string,
    settings: import('../src/core/notification-customization').DeliverySettings,
  ): Promise<void> {
    this.deliverySettings = settings;
  }
  async getDeliveryMode(
    userId: string,
    category: PushCategory,
  ): Promise<'instant' | 'digest' | null> {
    return this.modes.get(userId + ':' + category) ?? null;
  }
  async setDeliveryMode(
    userId: string,
    category: PushCategory,
    mode: 'instant' | 'digest',
    enabled: boolean,
  ): Promise<void> {
    // Mode and on/off share a row server side; the fake mirrors that.
    this.modes.set(userId + ':' + category, mode);
    this.prefs.set(userId + ':' + category, enabled);
  }
  async listTripMutes(): Promise<
    import('../src/core/notification-customization').TripMute[]
  > {
    return this.mutes;
  }
  async setTripMute(
    _userId: string,
    tripId: string,
    category: string,
    muted: boolean,
  ): Promise<void> {
    this.mutes = this.mutes.filter(
      (m) => !(m.tripId === tripId && m.category === category),
    );
    if (muted) this.mutes.push({ tripId, category });
  }
  async enqueueEvent(input: EnqueueInput): Promise<number> {
    // Mirrors the RPC for a single recipient audience: a stored
    // disabled preference inserts nothing, and a duplicate dedupe
    // key inserts nothing.
    const pref = await this.getPreference(ME, input.category);
    if (pref === false) return 0;
    if (this.dedupe.has(input.dedupeKey)) return 0;
    this.dedupe.add(input.dedupeKey);
    this.outbox.push(input);
    return 1;
  }
  async createShareLink(kind: string, payloadRef: string): Promise<ShareLinkRow | null> {
    this.linkSeq += 1;
    const row: ShareLinkRow & { revoked: boolean } = {
      id: 'link-' + this.linkSeq,
      kind,
      token: 'token-' + this.linkSeq + '-unguessable',
      payloadRef,
      revoked: false,
    };
    this.links.set(row.token, row);
    return row;
  }
  async resolveShareLink(token: string): Promise<ShareLinkRow | null> {
    const row = this.links.get(token);
    if (!row || row.revoked) return null;
    return row;
  }
  async revokeShareLink(id: string): Promise<boolean> {
    for (const row of this.links.values()) {
      if (row.id === id) row.revoked = true;
    }
    return true;
  }
  deviceTokenWriter(): (row: Record<string, unknown>) => Promise<void> {
    return async () => undefined;
  }
}

const TRIP: Trip = {
  id: TRIP_ID,
  title: 'Lisbon long weekend',
  startDate: '2027-05-15',
  endDate: '2027-05-15',
  destinations: ['Lisbon'],
  createdBy: ME,
  createdAtISO: '2026-11-01T00:00:00Z',
};
const DAY: Day = { id: 'day_1', tripId: TRIP_ID, date: '2027-05-15', title: '', note: '' };
const ITEM: Item = {
  id: 'item_1',
  tripId: TRIP_ID,
  dayId: DAY.id,
  kind: 'anchor',
  title: 'Monastery visit',
  notes: '',
  startMin: 540,
  endMin: 660,
  durationMin: null,
  leaveByBufferMin: null,
  conditions: null,
  booking: null,
  branchId: null,
  branchOptionId: null,
  status: 'planned',
  sortOrder: 1,
  costAmount: null,
  costCurrency: null,
  createdBy: ME,
  visibility: 'shared',
  createdAtISO: '2026-11-01T00:00:00Z',
};

describe('produce', () => {
  it('writes exactly one outbox row with the right category and dedupe key', async () => {
    const gw = new FakeGateway();
    const svc = new PushShareService(gw);
    const outcome = await svc.produce(
      ownerDisruptionEvent({ tripId: TRIP_ID, sourceId: 'prop-1', kind: 'replan_ready' }),
    );
    expect(outcome).toEqual({ kind: 'enqueued', inserted: 1 });
    expect(gw.outbox).toHaveLength(1);
    expect(gw.outbox[0].category).toBe('disruption.owner_alert');
    expect(gw.outbox[0].dedupeKey).toBe('improv:disruption.owner_alert:' + TRIP_ID + ':prop-1');
    // Generic lock screen text only.
    expect(gw.outbox[0].title).toBe('A change affects your trip');
    expect(gw.outbox[0].body).not.toContain(TRIP_ID);
  });

  it('a duplicate event dedupes to zero new rows', async () => {
    const gw = new FakeGateway();
    const svc = new PushShareService(gw);
    const draft = ownerDisruptionEvent({ tripId: TRIP_ID, sourceId: 'prop-1', kind: 'replan_ready' });
    await svc.produce(draft);
    const second = await svc.produce(draft);
    expect(second).toEqual({ kind: 'enqueued', inserted: 0 });
    expect(gw.outbox).toHaveLength(1);
  });

  it('NEGATIVE CONTROL: a suppressed category produces no event at all', async () => {
    const gw = new FakeGateway();
    const svc = new PushShareService(gw);
    await svc.setPreference('disruption.owner_alert', false);
    const outcome = await svc.produce(
      ownerDisruptionEvent({ tripId: TRIP_ID, sourceId: 'prop-2', kind: 'replan_ready' }),
    );
    expect(outcome).toEqual({ kind: 'suppressed' });
    expect(gw.outbox).toHaveLength(0);
  });

  it('produce looks the user up once per event, and non self audiences skip the caller preference (by design: the server honors each recipient)', async () => {
    class CountingGateway extends FakeGateway {
      userLookups = 0;
      async currentUserId(): Promise<string | null> {
        this.userLookups++;
        return ME;
      }
    }
    const gw = new CountingGateway();
    const svc = new PushShareService(gw);
    const self = ownerDisruptionEvent({ tripId: TRIP_ID, sourceId: 'prop-9', kind: 'replan_ready' });
    expect(self.audience).toBe('self');
    await svc.produce(self);
    expect(gw.userLookups).toBe(1);
    // The caller turned the category off, yet an event addressed to someone else is still sent to the server:
    // the dispatcher checks that recipient's own preference at send time.
    await svc.setPreference(self.category, false);
    const outcome = await svc.produce({ ...self, audience: 'members_except_self', dedupeKey: 'other-audience' });
    expect(outcome.kind).toBe('enqueued');
  });

  it('an unavailable service reports unavailable, never a send', async () => {
    const svc = new PushShareService(null);
    const outcome = await svc.produce(
      ownerDisruptionEvent({ tripId: TRIP_ID, sourceId: 'prop-3', kind: 'replan_ready' }),
    );
    expect(outcome).toEqual({ kind: 'unavailable' });
  });
});

describe('preferences', () => {
  it('merges stored rows over the defaults', async () => {
    const gw = new FakeGateway();
    const svc = new PushShareService(gw);
    const prefs = await svc.preferences();
    expect(prefs).not.toBeNull();
    expect(prefs!['disruption.owner_alert']).toBe(true);
    expect(prefs!['safety.checkin_missed']).toBe(false);
    await svc.setPreference('safety.checkin_missed', true);
    const after = await svc.preferences();
    expect(after!['safety.checkin_missed']).toBe(true);
  });
});

describe('day share links', () => {
  it('creates, resolves, and revokes a snapshot link', async () => {
    const gw = new FakeGateway();
    const svc = new PushShareService(gw);
    const link = await svc.createDayShare({ trip: TRIP, days: [DAY], items: [ITEM], dateIso: '2027-05-15' });
    expect(link).not.toBeNull();
    expect(link!.path).toBe('/d/' + link!.token);
    const snap = await svc.resolveDayShare(link!.token);
    expect(snap).not.toBeNull();
    expect(snap!.items[0].title).toBe('Monastery visit');
    await svc.revokeDayShare(link!.id);
    // NEGATIVE CONTROL: a revoked link resolves to nothing.
    expect(await svc.resolveDayShare(link!.token)).toBeNull();
  });

  it('an unknown token resolves to nothing', async () => {
    const svc = new PushShareService(new FakeGateway());
    expect(await svc.resolveDayShare('token-nope')).toBeNull();
  });

  it('reports the expiry with the link: seven days by default, the asked for ttl when given', async () => {
    // The expiry used to be computed inside the service and thrown
    // away, so no surface could tell the traveler the link dies in
    // a week. It now travels back with the link itself.
    const svc = new PushShareService(new FakeGateway());
    const before = Date.now();
    const link = await svc.createDayShare({ trip: TRIP, days: [DAY], items: [ITEM], dateIso: '2027-05-15' });
    const after = Date.now();
    expect(link).not.toBeNull();
    const expiry = Date.parse(link!.expiresAtISO);
    expect(expiry).toBeGreaterThanOrEqual(before + 7 * 24 * 3600 * 1000);
    expect(expiry).toBeLessThanOrEqual(after + 7 * 24 * 3600 * 1000);
    const short = await svc.createDayShare({
      trip: TRIP,
      days: [DAY],
      items: [ITEM],
      dateIso: '2027-05-15',
      ttlDays: 2,
    });
    const shortExpiry = Date.parse(short!.expiresAtISO);
    expect(shortExpiry).toBeGreaterThanOrEqual(before + 2 * 24 * 3600 * 1000);
    expect(shortExpiry).toBeLessThanOrEqual(Date.now() + 2 * 24 * 3600 * 1000);
  });
});

describe('share link expiry from the server', () => {
  it('reports the expiry the server stored, not the one the client asked for', async () => {
    const gw = new FakeGateway();
    const original = gw.createShareLink.bind(gw);
    gw.createShareLink = async (kind: string, payloadRef: string) => {
      const row = await original(kind, payloadRef);
      return row ? { ...row, expiresAtISO: '2030-01-01T00:00:00.000Z' } : row;
    };
    const svc = new PushShareService(gw);
    const link = await svc.createDayShare({ trip: TRIP, days: [DAY], items: [ITEM], dateIso: '2027-05-15' });
    expect(link!.expiresAtISO).toBe('2030-01-01T00:00:00.000Z');
  });
});

describe('missed check in sweep', () => {
  it('produces one named event per missed slot', async () => {
    const gw = new FakeGateway();
    const svc = new PushShareService(gw);
    const now = new Date(2027, 4, 15, 23, 0).toISOString();
    const { missed, outcomes } = await svc.sweepMissedCheckIns({
      tripId: TRIP_ID,
      config: { enabled: true, buddyUserId: 'user-buddy', dueTimes: ['21:00'], graceMin: 60 },
      tripDates: ['2027-05-15'],
      lastCheckInISO: null,
      nowISO: now,
    });
    expect(missed).toHaveLength(1);
    expect(outcomes).toEqual([{ kind: 'enqueued', inserted: 1 }]);
    expect(gw.outbox[0].category).toBe('safety.checkin_missed');
    expect(gw.outbox[0].audience).toBe('named');
    expect(gw.outbox[0].recipientUserId).toBe('user-buddy');
  });
});

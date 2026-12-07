// PushShareService customization methods (Dec 3, 2026) against a
// fake gateway: quiet hours settings round trip, delivery mode
// writes that preserve the category's on/off state, and trip mutes.
import { toRemoteId } from '../src/services/id-map';
import { describe, expect, it } from 'vitest';
import {
  PushShareService,
  type EnqueueInput,
  type PushShareGateway,
  type ShareLinkRow,
} from '../src/services/push-share';
import type { PushCategory } from '../src/core/push-events';
import type {
  DeliverySettings,
  TripMute,
} from '../src/core/notification-customization';

const ME = 'user-me';

class FakeGateway implements PushShareGateway {
  prefs = new Map<string, boolean>();
  modes = new Map<string, 'instant' | 'digest'>();
  modeWrites: Array<{ category: PushCategory; mode: string; enabled: boolean }> = [];
  settings: DeliverySettings | null = null;
  mutes: TripMute[] = [];

  async currentUserId(): Promise<string | null> {
    return ME;
  }
  async getPreference(_userId: string, category: PushCategory): Promise<boolean | null> {
    return this.prefs.get(category) ?? null;
  }
  async setPreference(_userId: string, category: PushCategory, enabled: boolean): Promise<void> {
    this.prefs.set(category, enabled);
  }
  async getDeliverySettings(): Promise<DeliverySettings | null> {
    return this.settings;
  }
  async setDeliverySettings(_userId: string, settings: DeliverySettings): Promise<void> {
    this.settings = settings;
  }
  async getDeliveryMode(_userId: string, category: PushCategory) {
    return this.modes.get(category) ?? null;
  }
  async setDeliveryMode(
    _userId: string,
    category: PushCategory,
    mode: 'instant' | 'digest',
    enabled: boolean,
  ): Promise<void> {
    this.modes.set(category, mode);
    this.prefs.set(category, enabled);
    this.modeWrites.push({ category, mode, enabled });
  }
  async listTripMutes(): Promise<TripMute[]> {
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
  async enqueueEvent(_input: EnqueueInput): Promise<number> {
    return 0;
  }
  async createShareLink(): Promise<ShareLinkRow | null> {
    return null;
  }
  async resolveShareLink(): Promise<ShareLinkRow | null> {
    return null;
  }
  async revokeShareLink(): Promise<boolean> {
    return false;
  }
  deviceTokenWriter(): (row: Record<string, unknown>) => Promise<void> {
    return async () => undefined;
  }
}

describe('delivery settings', () => {
  it('returns defaults when nothing is stored', async () => {
    const svc = new PushShareService(new FakeGateway());
    const settings = await svc.deliverySettings();
    expect(settings?.quietHoursEnabled).toBe(false);
    expect(settings?.digestTime).toBe('08:00');
  });

  it('round trips a saved window', async () => {
    const gateway = new FakeGateway();
    const svc = new PushShareService(gateway);
    const saved = await svc.setDeliverySettings({
      quietHoursEnabled: true,
      quietStart: '22:30',
      quietEnd: '06:45',
      timezone: 'America/Phoenix',
      digestTime: '07:15',
    });
    expect(saved).toBe(true);
    const read = await svc.deliverySettings();
    expect(read).toMatchObject({
      quietHoursEnabled: true,
      quietStart: '22:30',
      quietEnd: '06:45',
      timezone: 'America/Phoenix',
      digestTime: '07:15',
    });
  });
});

describe('delivery modes', () => {
  it('default to instant for every category', async () => {
    const svc = new PushShareService(new FakeGateway());
    const modes = await svc.deliveryModes();
    expect(modes).not.toBeNull();
    for (const mode of Object.values(modes!)) expect(mode).toBe('instant');
  });

  it('setting a mode preserves the category default on/off', async () => {
    const gateway = new FakeGateway();
    const svc = new PushShareService(gateway);
    // disruption.owner_alert defaults ON; safety defaults OFF.
    await svc.setDeliveryMode('disruption.owner_alert', 'digest');
    await svc.setDeliveryMode('safety.help_requested', 'digest');
    expect(gateway.modeWrites).toEqual([
      { category: 'disruption.owner_alert', mode: 'digest', enabled: true },
      { category: 'safety.help_requested', mode: 'digest', enabled: false },
    ]);
  });

  it('setting a mode preserves a stored off', async () => {
    const gateway = new FakeGateway();
    gateway.prefs.set('disruption.owner_alert', false);
    const svc = new PushShareService(gateway);
    await svc.setDeliveryMode('disruption.owner_alert', 'digest');
    expect(gateway.modeWrites[0].enabled).toBe(false);
  });
});

describe('trip mutes', () => {
  it('mute and unmute round trip through the all category', async () => {
    const gateway = new FakeGateway();
    const svc = new PushShareService(gateway);
    await svc.setTripMuted('trip-9', true);
    expect(await svc.tripMutes()).toEqual([{ tripId: toRemoteId('trip-9'), category: 'all' }]);
    await svc.setTripMuted('trip-9', false);
    expect(await svc.tripMutes()).toEqual([]);
  });
});

describe('unavailable service', () => {
  it('reports nulls and falsehoods, never throws', async () => {
    const svc = new PushShareService(null);
    expect(await svc.deliverySettings()).toBeNull();
    expect(await svc.deliveryModes()).toBeNull();
    expect(await svc.tripMutes()).toBeNull();
    expect(
      await svc.setDeliverySettings({
        quietHoursEnabled: true,
        quietStart: '22:00',
        quietEnd: '07:00',
        timezone: null,
        digestTime: '08:00',
      }),
    ).toBe(false);
    expect(await svc.setTripMuted('trip-1', true)).toBe(false);
  });
});

import { cleanDeliverySettings, DEFAULT_DELIVERY_SETTINGS, tripMuted } from '../src/core/notification-customization';

describe('notification customization hardening', () => {
  it('returns a copy of the defaults', () => {
    const a = cleanDeliverySettings(null);
    a.digestTime = '23:59';
    expect(DEFAULT_DELIVERY_SETTINGS.digestTime).toBe('08:00');
  });
  it('rejects unknown and blank zones and equal quiet times', () => {
    expect(cleanDeliverySettings({ timezone: 'Not/AZone' }).timezone).toBeNull();
    expect(cleanDeliverySettings({ timezone: '   ' }).timezone).toBeNull();
    expect(cleanDeliverySettings({ timezone: ' Europe/Oslo ' }).timezone).toBe('Europe/Oslo');
    const s = cleanDeliverySettings({ quietStart: '09:00', quietEnd: '09:00' });
    expect(s.quietStart).not.toBe(s.quietEnd);
  });
});

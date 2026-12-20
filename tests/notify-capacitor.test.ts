import { beforeEach, describe, expect, it, vi } from 'vitest';

const scheduled: { notifications: Record<string, unknown>[] }[] = [];
let pending = 0;
let platform = 'android';
let permission = 'granted';

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true, getPlatform: () => platform } }));
vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    addListener: async () => ({ remove: async () => undefined }),
    checkPermissions: async () => ({ display: permission }),
    requestPermissions: async () => ({ display: permission }),
    schedule: async (o: { notifications: Record<string, unknown>[] }) => void scheduled.push(o),
    getPending: async () => ({ notifications: new Array(pending).fill({}) }),
  },
}));

import { CapacitorNotifyService } from '../src/services/notify-capacitor';

const later = (): string => new Date(Date.now() + 3_600_000).toISOString();
const fallback = { notify: async () => undefined };

describe('CapacitorNotifyService', () => {
  beforeEach(() => {
    scheduled.length = 0;
    pending = 0;
    platform = 'android';
    permission = 'granted';
  });
  it('schedules a timed alert that may fire in Doze', async () => {
    const svc = new CapacitorNotifyService(fallback, () => true);
    await svc.notify({ title: 'Leave now', body: 'x', atISO: later() });
    const n = scheduled[0].notifications[0] as { schedule?: { allowWhileIdle?: boolean } };
    expect(n.schedule?.allowWhileIdle).toBe(true);
  });
  it('sends an untimed alert immediately, with no schedule', async () => {
    const svc = new CapacitorNotifyService(fallback, () => true);
    await svc.notify({ title: 'Now', body: 'x' });
    expect((scheduled[0].notifications[0] as { schedule?: unknown }).schedule).toBeUndefined();
  });
  it('refuses a timed alert past the iOS pending cap so it is not recorded as sent', async () => {
    platform = 'ios';
    pending = 60;
    const svc = new CapacitorNotifyService(fallback, () => true);
    await expect(svc.notify({ title: 'Leave now', body: 'x', atISO: later() })).rejects.toThrow();
    expect(scheduled).toEqual([]);
  });
  it('does not apply the cap on Android, or to an immediate alert on iOS', async () => {
    pending = 500;
    const a = new CapacitorNotifyService(fallback, () => true);
    await a.notify({ title: 'a', body: 'x', atISO: later() });
    platform = 'ios';
    await a.notify({ title: 'b', body: 'x' });
    expect(scheduled).toHaveLength(2);
  });
  it('does nothing without permission', async () => {
    permission = 'denied';
    const svc = new CapacitorNotifyService(fallback, () => true);
    await svc.notify({ title: 'a', body: 'x', atISO: later() });
    expect(scheduled).toEqual([]);
  });
  it('uses the web fallback off device', async () => {
    const calls: string[] = [];
    const svc = new CapacitorNotifyService({ notify: async (m) => void calls.push(m.title) }, () => false);
    await svc.notify({ title: 'web', body: 'x' });
    expect(calls).toEqual(['web']);
    expect(scheduled).toEqual([]);
  });
});

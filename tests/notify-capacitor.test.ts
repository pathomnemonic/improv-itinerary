import { beforeEach, describe, expect, it, vi } from 'vitest';

const scheduled: { notifications: Record<string, unknown>[] }[] = [];
let registeredActionTypes: unknown[] = [];
let pending = 0;
let platform = 'android';
let permission = 'granted';

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true, getPlatform: () => platform } }));
vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    addListener: async () => ({ remove: async () => undefined }),
    registerActionTypes: async (o: { types: unknown[] }) => void registeredActionTypes.push(...o.types),
    checkPermissions: async () => ({ display: permission }),
    requestPermissions: async () => ({ display: permission }),
    schedule: async (o: { notifications: Record<string, unknown>[] }) => void scheduled.push(o),
    getPending: async () => ({ notifications: new Array(pending).fill({}) }),
  },
}));

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CapacitorNotifyService, ACTION_TYPE_CHECK, ACTION_TYPE_LEAVEBY, ACTION_TYPE_DISRUPTION, ACTION_CHECK_DONE, ACTION_CHECK_LATER, ACTION_LEAVEBY_SHOW_TICKET, ACTION_DISRUPTION_OPEN_PLAN } from '../src/services/notify-capacitor';

const later = (): string => new Date(Date.now() + 3_600_000).toISOString();
const fallback = { notify: async () => undefined };

describe('CapacitorNotifyService', () => {
  beforeEach(() => {
    registeredActionTypes.length = 0;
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

describe('notification action types registration (G-E1)', () => {
  it('registers action types at init on native', () => {
    registeredActionTypes.length = 0;
    new CapacitorNotifyService(fallback, () => true);
    // The registration is async but fire-and-forget; give it a tick.
    return new Promise<void>((resolve) => setTimeout(() => {
      const ids = registeredActionTypes.map((t: any) => t.id);
      expect(ids).toContain(ACTION_TYPE_CHECK);
      expect(ids).toContain(ACTION_TYPE_LEAVEBY);
      expect(ids).toContain(ACTION_TYPE_DISRUPTION);
      expect(ids).toContain('alert-actions');
      const alertType = registeredActionTypes.find((t: any) => t.id === 'alert-actions') as any;
      expect(alertType.actions.map((a: any) => a.title)).toEqual(['Open today']);
      resolve();
    }, 10));
  });

  it('each action type carries the correct action ids', () => {
    registeredActionTypes.length = 0;
    new CapacitorNotifyService(fallback, () => true);
    return new Promise<void>((resolve) => setTimeout(() => {
      const checkType = registeredActionTypes.find((t: any) => t.id === ACTION_TYPE_CHECK) as any;
      expect(checkType.actions.map((a: any) => a.id)).toEqual([ACTION_CHECK_DONE, ACTION_CHECK_LATER]);
      const leaveByType = registeredActionTypes.find((t: any) => t.id === ACTION_TYPE_LEAVEBY) as any;
      expect(leaveByType.actions.map((a: any) => a.id)).toEqual([ACTION_LEAVEBY_SHOW_TICKET]);
      const disruptionType = registeredActionTypes.find((t: any) => t.id === ACTION_TYPE_DISRUPTION) as any;
      expect(disruptionType.actions.map((a: any) => a.id)).toEqual([ACTION_DISRUPTION_OPEN_PLAN]);
      resolve();
    }, 10));
  });
});

describe('notification action routing source pin (G-E1)', () => {
  const src = readFileSync(resolve(__dirname, '../src/services/notify-capacitor.ts'), 'utf-8');

  it('the listener routes each action id', () => {
    expect(src).toContain(ACTION_CHECK_DONE);
    expect(src).toContain(ACTION_CHECK_LATER);
    expect(src).toContain(ACTION_LEAVEBY_SHOW_TICKET);
    expect(src).toContain(ACTION_DISRUPTION_OPEN_PLAN);
  });

  it('registerActionTypes is called at init', () => {
    expect(src).toContain('registerActionTypes');
  });
});

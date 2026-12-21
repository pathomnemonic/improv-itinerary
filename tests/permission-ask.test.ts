// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { askInContext, QUIET_DAYS, type AskDeps } from '../src/core/permission-ask';
import { FakePermissionsPort } from '../src/services/permissions';
import { confirmValueSheet } from '../src/ui/permission-ask';

function deps(port: FakePermissionsPort, yes: boolean, now = 1_000_000): AskDeps & { shown: number } {
  const mem = new Map<string, string>();
  const d = { port, shown: 0, store: { get: (k: string) => mem.get(k) ?? null, set: (k: string, v: string) => void mem.set(k, v) }, now: () => now,
    confirmValue: async () => { d.shown++; return yes; } };
  return d;
}

describe('askInContext', () => {
  it('shows the value first, then asks once', async () => {
    const port = new FakePermissionsPort({ camera: 'prompt' });
    const d = deps(port, true);
    expect(await askInContext('camera', d)).toBe('granted');
    expect(d.shown).toBe(1);
    expect(port.requests).toEqual(['camera']);
  });
  it('Not now asks nothing and stays quiet for two weeks', async () => {
    const port = new FakePermissionsPort({ camera: 'prompt' });
    let t = 1_000_000;
    const d = deps(port, false);
    d.now = () => t;
    expect(await askInContext('camera', d)).toBe('declined');
    expect(port.requests).toEqual([]);
    t += 86_400_000;
    expect(await askInContext('camera', d)).toBe('quiet');
    expect(d.shown).toBe(1);
    t += QUIET_DAYS * 86_400_000;
    expect(await askInContext('camera', d)).toBe('declined');
    expect(d.shown).toBe(2);
  });
  it('never asks when already decided or not possible', async () => {
    const port = new FakePermissionsPort({ camera: 'denied', location: 'granted', contacts: 'unavailable', photos: 'limited' });
    const d = deps(port, true);
    expect(await askInContext('camera', d)).toBe('blocked');
    expect(await askInContext('location', d)).toBe('granted');
    expect(await askInContext('contacts', d)).toBe('unavailable');
    expect(await askInContext('photos', d)).toBe('limited');
    expect(d.shown).toBe(0);
    expect(port.requests).toEqual([]);
  });
  it('a system no ends as blocked', async () => {
    const port = new FakePermissionsPort({ camera: 'prompt' }, { camera: 'denied' });
    expect(await askInContext('camera', deps(port, true))).toBe('blocked');
  });
});

describe('value sheet', () => {
  it('Allow resolves true, Not now and Escape resolve false', async () => {
    const a = confirmValueSheet('camera');
    (document.querySelector('.perm-ask__sheet button') as HTMLElement).click();
    expect(await a).toBe(true);
    const b = confirmValueSheet('camera');
    (document.querySelector('.perm-ask__no') as HTMLElement).click();
    expect(await b).toBe(false);
    const c = confirmValueSheet('camera');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(await c).toBe(false);
    expect(document.querySelector('.perm-ask')).toBeNull();
  });
});

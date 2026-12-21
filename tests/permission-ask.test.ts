// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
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

import { askThen } from '../src/core/permission-ask';

describe('askThen: value first for a feature that makes its own request', () => {
  const mem = () => { const m = new Map<string, string>(); return { get: (k: string) => m.get(k) ?? null, set: (k: string, v: string) => void m.set(k, v) }; };
  it('shows the value, then runs, even where the port cannot tell', async () => {
    const port = new FakePermissionsPort({ photos: 'unavailable' });
    let shown = 0;
    const run = vi.fn(async () => true);
    const r = await askThen('photos', { port, confirmValue: async () => { shown++; return true; }, store: mem() }, run);
    expect(shown).toBe(1);
    expect(run).toHaveBeenCalledTimes(1);
    expect(r).toEqual({ outcome: 'ran', ok: true });
    expect(port.requests).toEqual([]);
  });
  it('runs without a sheet when already allowed, and never runs when the system said no', async () => {
    const run = vi.fn(async () => true);
    let shown = 0;
    const d = (state: 'granted' | 'denied') => ({ port: new FakePermissionsPort({ notifications: state }), confirmValue: async () => { shown++; return true; }, store: mem() });
    expect((await askThen('notifications', d('granted'), run)).ok).toBe(true);
    expect(shown).toBe(0);
    expect(await askThen('notifications', d('denied'), run)).toEqual({ outcome: 'blocked', ok: false });
    expect(run).toHaveBeenCalledTimes(1);
  });
  it('Not now keeps quiet for fourteen days and the feature does not run', async () => {
    const store = mem();
    let t = 1_000_000;
    const run = vi.fn(async () => true);
    const d = { port: new FakePermissionsPort({ photos: 'prompt' }), confirmValue: async () => false, store, now: () => t };
    expect((await askThen('photos', d, run)).outcome).toBe('declined');
    t += 86_400_000;
    expect((await askThen('photos', d, run)).outcome).toBe('quiet');
    t += 14 * 86_400_000;
    expect((await askThen('photos', d, run)).outcome).toBe('declined');
    expect(run).not.toHaveBeenCalled();
  });
});

describe('askThenRun and the shake offer (UI)', () => {
  it('tells the rest of the app when motion was allowed, so shake to undo can start', async () => {
    const { PERMISSION_GRANTED_EVENT, askThenRun } = await import('../src/ui/permission-ask');
    const seen: string[] = [];
    window.addEventListener(PERMISSION_GRANTED_EVENT, (e) => seen.push((e as CustomEvent).detail.name));
    localStorage.clear();
    const p = askThenRun('motion', async () => true);
    await new Promise((r) => setTimeout(r, 0));
    (document.querySelector('.perm-ask button') as HTMLButtonElement).click();
    expect((await p).ok).toBe(true);
    expect(seen).toContain('motion');
  });
  it('a no says what still works, in plain words', async () => {
    const { askThenRun } = await import('../src/ui/permission-ask');
    localStorage.clear();
    let line = '';
    const p = askThenRun('photos', async () => true, (l) => { line = l; });
    await new Promise((r) => setTimeout(r, 0));
    (document.querySelector('.perm-ask__no') as HTMLButtonElement).click();
    expect((await p).ok).toBe(false);
    expect(line).toMatch(/by hand/i);
  });
});

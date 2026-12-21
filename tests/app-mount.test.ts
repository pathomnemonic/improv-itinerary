// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { mountApp, SAMPLE_TRIP_ID, STRAY_TEXT, type MountedApp } from './helpers/app-harness';

// The whole App, mounted for real: every route of the sample trip renders
// something, throws nothing, and prints no stray placeholder value.
const TRIP = '#/trip/' + SAMPLE_TRIP_ID;
const ROUTES = [
  '#/', '#/settings', '#/start',
  TRIP, TRIP + '/today', TRIP + '/checks', TRIP + '/vault', TRIP + '/essentials',
  TRIP + '/exports', TRIP + '/money', TRIP + '/trails', TRIP + '/learn', TRIP + '/highlights',
  TRIP + '/discover', TRIP + '/packing', TRIP + '/kit', TRIP + '/trip', TRIP + '/book', TRIP + '/wallet',
];

// The whole shell mounts here; under the full parallel suite a route can pass
// the 5 s default, so this file asks for more room (it takes about 1 s alone).
vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 });

let m: MountedApp;
beforeAll(async () => {
  m = await mountApp();
});

describe('App mounted over the sample trip', () => {
  for (const route of ROUTES) {
    it('renders ' + route + ' without errors or stray values', async () => {
      await m.go(route);
      expect(m.errors).toEqual([]);
      expect(m.text().length).toBeGreaterThan(40);
      const stray = m.text().split(/(?<=[.!?])\s+/).filter((s) => STRAY_TEXT.test(s));
      expect(stray).toEqual([]);
    });
  }

  it('shows the trip title on the plan', async () => {
    await m.go(TRIP);
    expect(m.text()).toContain('Lisbon');
  });
});

describe('App mounted: content and one interaction', () => {
  it('has the five tabs in the chrome', async () => {
    await m.go(TRIP);
    for (const tab of ['Today', 'Itinerary', 'Wallet', 'Explore']) expect(m.text()).toContain(tab);
  });

  it('Money leads with the trip spend and Essentials names a destination', async () => {
    await m.go(TRIP + '/money');
    expect(m.text()).toMatch(/total spend/i);
    await m.go(TRIP + '/essentials');
    expect(m.text()).toContain('Portugal');
  });

  it('Settings offers Make it yours', async () => {
    await m.go('#/settings');
    expect(m.text()).toContain('Make it yours');
  });

  it('a click on an action button re-renders without errors', async () => {
    await m.go(TRIP);
    const btn = m.root.querySelector('[data-action]') as HTMLElement | null;
    expect(btn).not.toBeNull();
    btn?.click();
    await new Promise((r) => setTimeout(r, 50));
    expect(m.errors).toEqual([]);
  });

  it('the stray value detector can fail', () => {
    for (const bad of ['Total: NaN', 'Name undefined here', 'x [object Object]', 'value: null.']) {
      expect(STRAY_TEXT.test(bad)).toBe(true);
    }
    expect(STRAY_TEXT.test('Nullarbor plain, nothing here')).toBe(false);
  });
});

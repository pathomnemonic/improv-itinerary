// @vitest-environment jsdom
// Settlement gate for R5, end to end with the production disclosure
// renderer: the sheet is in the DOM before any permission call, the
// permission steps run fine then background in that order, and a
// dismissal makes no permission call at all.

import { describe, it, expect, vi } from 'vitest';
import { createDisclosureSheet } from '../src/ui/disclosure-sheet';
import { runConsentFlow } from '../src/services/background-recording';
import type { BackgroundGeolocationBridge } from '../src/services/background-recording';

function clickButton(text: string): void {
  const dialog = document.querySelector('.disclosure-sheet');
  const btn = Array.from(dialog!.querySelectorAll('button')).find((b) => b.textContent === text);
  btn!.click();
}

describe('R5. Consent end to end with the production sheet', () => {
  it('the sheet renders before any permission call, then fine, then background', async () => {
    const order: string[] = [];
    const sheet = createDisclosureSheet();
    const disclosure: typeof sheet = {
      async show(opts) {
        order.push('disclosure');
        return sheet.show(opts);
      },
    };
    const bridge: BackgroundGeolocationBridge = {
      async start() {},
      async stop() {},
      isAvailable: () => true,
      async hasFinePermission() {
        order.push('check-fine');
        return false;
      },
      async requestFinePermission() { order.push('request-fine'); return true; },
      async hasBackgroundPermission() { order.push('check-background'); return false; },
      async requestBackgroundPermission() { order.push('request-background'); return true; },
    };

    const resultPromise = runConsentFlow('Test Trip', 'balanced', disclosure, bridge);
    // The sheet is up and no permission call has happened yet.
    expect(document.querySelector('.disclosure-sheet')).not.toBeNull();
    expect(order).toEqual(['disclosure']);

    clickButton('Continue');
    const result = await resultPromise;

    expect(result.granted).toBe(true);
    expect(order).toEqual(['disclosure', 'check-fine', 'request-fine', 'check-background', 'request-background']);
    expect(document.querySelector('.disclosure-sheet')).toBeNull();
  });

  it('dismissing the sheet makes no permission call and grants nothing', async () => {
    const calls = vi.fn();
    const bridge: BackgroundGeolocationBridge = {
      async start() { calls(); },
      async stop() { calls(); },
      isAvailable: () => true,
      async hasFinePermission() { calls(); return true; },
      async requestFinePermission() { calls(); return true; },
      async hasBackgroundPermission() { calls(); return true; },
      async requestBackgroundPermission() { calls(); return true; },
    };

    const resultPromise = runConsentFlow('Test Trip', 'balanced', createDisclosureSheet(), bridge);
    clickButton('Not now');
    const result = await resultPromise;

    expect(result.granted).toBe(false);
    expect(result.foregroundFallback).toBe(false);
    expect(calls).not.toHaveBeenCalled();
  });

  it('declining background permission ends in the foreground fallback', async () => {
    const bridge: BackgroundGeolocationBridge = {
      async start() {},
      async stop() {},
      isAvailable: () => true,
      async hasFinePermission() { return true; },
      async requestFinePermission() { return true; },
      async hasBackgroundPermission() { return false; },
      async requestBackgroundPermission() { return false; },
    };

    const resultPromise = runConsentFlow('Test Trip', 'balanced', createDisclosureSheet(), bridge);
    clickButton('Continue');
    const result = await resultPromise;

    expect(result.granted).toBe(false);
    expect(result.foregroundFallback).toBe(true);
  });
});

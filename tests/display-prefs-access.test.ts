// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_PREFS, setPrefsForTest } from '../src/core/prefs';
import { applyDisplayPrefs } from '../src/ui/display-prefs';

afterEach(() => {
  setPrefsForTest({ ...DEFAULT_PREFS });
  applyDisplayPrefs();
});

describe('accessibility attributes on <html>', () => {
  it('sets one attribute per choice and clears them when back to default', () => {
    setPrefsForTest({ ...DEFAULT_PREFS, textSize: 'largest', contrast: 'high', motion: 'calm', surfaces: 'plain', targets: 'large' });
    applyDisplayPrefs();
    const el = document.documentElement;
    expect(el.getAttribute('data-text')).toBe('largest');
    expect(el.getAttribute('data-contrast')).toBe('high');
    expect(el.getAttribute('data-motion')).toBe('calm');
    expect(el.getAttribute('data-surfaces')).toBe('plain');
    expect(el.getAttribute('data-targets')).toBe('large');
    setPrefsForTest({ ...DEFAULT_PREFS });
    applyDisplayPrefs();
    for (const a of ['data-text', 'data-contrast', 'data-motion', 'data-surfaces', 'data-targets']) expect(el.hasAttribute(a)).toBe(false);
  });
});

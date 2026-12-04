// Color scheme setting: storage, resolution, and the palette token sets.
import { describe, expect, it, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  DEFAULT_THEME,
  THEMES,
  THEME_SETTINGS_KEY,
  isThemeChoice,
  readTheme,
  resolveTheme,
  setTheme,
  themePickerHtml,
} from '../src/ui/theme-settings';

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    length: 0,
  } as Storage;
}

describe('theme setting', () => {
  beforeEach(() => {
    (globalThis as { localStorage?: Storage }).localStorage = memoryStorage();
  });

  it('defaults to following the phone and round trips a choice', () => {
    expect(DEFAULT_THEME).toBe('auto');
    expect(readTheme()).toBe('auto');
    setTheme('midnight');
    expect(readTheme()).toBe('midnight');
  });

  it('ignores a corrupt record', () => {
    localStorage.setItem(THEME_SETTINGS_KEY, '{"theme":"neon"}');
    expect(readTheme()).toBe('auto');
    localStorage.setItem(THEME_SETTINGS_KEY, 'not json');
    expect(readTheme()).toBe('auto');
    expect(isThemeChoice('neon')).toBe(false);
  });

  it('resolves auto from the system and passes explicit choices through', () => {
    expect(resolveTheme('auto', true)).toBe('sand');
    expect(resolveTheme('auto', false)).toBe('lagoon');
    expect(resolveTheme('dusk', true)).toBe('dusk');
  });

  it('draws one radio per choice with the current one checked', () => {
    const html = themePickerHtml('forest');
    for (const t of THEMES) expect(html).toContain('value="' + t + '"');
    expect(html.match(/checked/g)).toHaveLength(1);
  });
});

describe('palettes in the stylesheet', () => {
  const core = ['--paper', '--surface', '--paper-deep', '--ink', '--muted', '--hairline', '--teal-deep', '--teal-panel', '--teal-top'];
  for (const t of THEMES.filter((x) => x !== 'auto' && x !== 'lagoon')) {
    it(t + ' overrides the core ground and ink tokens', () => {
      const m = css.match(new RegExp(':root\\[data-theme="' + t + '"\\] \\{([^}]*)\\}'));
      expect(m, t).not.toBeNull();
      for (const tok of core) expect(m![1], t + ' ' + tok).toContain(tok + ':');
    });
  }
});

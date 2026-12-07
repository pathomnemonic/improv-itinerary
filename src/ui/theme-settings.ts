// Color scheme preference: a device local setting (pacing pattern in
// ui/pacing-settings.ts). The palette is applied as data-theme on the
// root element; every palette is a token override block in style.css
// ("Palettes"), so no component carries per palette code. 'auto'
// follows the phone: Sand in daylight mode, Lagoon in dark mode.

export const THEME_SETTINGS_KEY = 'improv-itinerary.theme';

export const THEMES = ['auto', 'sunny', 'lagoon', 'sand', 'midnight', 'forest', 'dusk'] as const;
export type ThemeChoice = (typeof THEMES)[number];
export type ResolvedTheme = Exclude<ThemeChoice, 'auto'>;

export const DEFAULT_THEME: ThemeChoice = 'auto';

export const THEME_LABELS: Record<ThemeChoice, string> = {
  auto: 'Match my phone',
  sunny: 'Sunny',
  lagoon: 'Lagoon',
  sand: 'Sand',
  midnight: 'Midnight',
  forest: 'Forest',
  dusk: 'Dusk',
};

export const THEME_BLURBS: Record<ThemeChoice, string> = {
  auto: 'Sunny by day, Lagoon at night',
  sunny: 'Bright sky and coral, made for daylight',
  lagoon: 'Deep teal, the original',
  sand: 'Warm paper, easy in bright sun',
  midnight: 'True black, easy on battery',
  forest: 'Deep green and cream',
  dusk: 'Indigo and plum',
};

// Swatches for the picker: ground, card, accent.
export const THEME_SWATCHES: Record<ResolvedTheme, [string, string, string]> = {
  sunny: ['#e9f7fb', '#ffffff', '#b73a28'],
  lagoon: ['#0e323d', '#123a46', '#ffb84d'],
  sand: ['#f6ecd8', '#fbf4e6', '#b73a28'],
  midnight: ['#000000', '#000000', '#ffb84d'],
  forest: ['#12261c', '#183326', '#ffb84d'],
  dusk: ['#1f1a33', '#271f42', '#ffb84d'],
};

// The browser bar color that matches each ground.
export const THEME_BAR: Record<ResolvedTheme, string> = {
  sunny: '#e9f7fb',
  lagoon: '#0a2530',
  sand: '#f6ecd8',
  midnight: '#000000',
  forest: '#0b1a12',
  dusk: '#151126',
};

export function isThemeChoice(value: unknown): value is ThemeChoice {
  return typeof value === 'string' && (THEMES as readonly string[]).includes(value);
}

export function readTheme(): ThemeChoice {
  try {
    const store = (globalThis as { localStorage?: Storage }).localStorage;
    const raw = store?.getItem(THEME_SETTINGS_KEY);
    if (!raw) return DEFAULT_THEME;
    const parsed = JSON.parse(raw) as { theme?: unknown };
    return isThemeChoice(parsed.theme) ? parsed.theme : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function setTheme(theme: ThemeChoice): void {
  try {
    const store = (globalThis as { localStorage?: Storage }).localStorage;
    store?.setItem(THEME_SETTINGS_KEY, JSON.stringify({ theme }));
  } catch {
    // A device that refuses storage keeps the default.
  }
}

export function resolveTheme(choice: ThemeChoice, systemLight: boolean): ResolvedTheme {
  if (choice === 'auto') return systemLight ? 'sunny' : 'lagoon';
  return choice;
}

function systemPrefersLight(): boolean {
  try {
    return globalThis.matchMedia?.('(prefers-color-scheme: light)').matches ?? false;
  } catch {
    return false;
  }
}

// Paint the chosen palette on the document. Safe to call at any time.
export function applyTheme(choice: ThemeChoice = readTheme()): ResolvedTheme {
  const resolved = resolveTheme(choice, systemPrefersLight());
  const doc = (globalThis as { document?: Document }).document;
  if (doc) {
    doc.documentElement.setAttribute('data-theme', resolved);
    const meta = doc.querySelector('meta[name="theme-color"]');
    meta?.setAttribute('content', THEME_BAR[resolved]);
  }
  return resolved;
}

// Follow the phone while the choice is 'auto'.
export function watchSystemTheme(): void {
  try {
    const mq = globalThis.matchMedia?.('(prefers-color-scheme: light)');
    mq?.addEventListener('change', () => {
      if (readTheme() === 'auto') applyTheme('auto');
    });
  } catch {
    // No media query support: the palette stays as applied.
  }
}

export function themePickerHtml(current: ThemeChoice): string {
  return THEMES.map((t) => {
    const sw =
      t === 'auto'
        ? ['#f6ecd8', '#0e323d', '#ffb84d']
        : THEME_SWATCHES[t as ResolvedTheme];
    return (
      '<label class="theme-option"><input type="radio" class="theme-option__radio" name="theme" value="' +
      t +
      '"' +
      (t === current ? ' checked' : '') +
      ' /><span class="theme-option__swatch" aria-hidden="true">' +
      sw.map((c) => '<i style="background:' + c + '"></i>').join('') +
      '</span><span class="theme-option__text"><b>' +
      THEME_LABELS[t] +
      '</b><small>' +
      THEME_BLURBS[t] +
      '</small></span></label>'
    );
  }).join('');
}

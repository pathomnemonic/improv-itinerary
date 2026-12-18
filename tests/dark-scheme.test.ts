// Dark unification (Dec 3, 2026): one scheme, the dark one.
// The Trip page rendered on the light paper wash while the
// Journey day view and the tab bar wore the dark teal. The token
// ladder at :root is now the dark teal family, the accent text
// tokens are re based for the dark grounds, and the unification
// layer at the end of src/style.css carries the re pinned deep
// fills, the rebuilt red tint surfaces, and the preservation
// scopes for the cards the dark design itself keeps cream.
// These pins hold that settlement the way ui-iter16 held the
// light ladder's. All data fictional.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { contrastRatio } from '../src/ui/journey';

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');

function ruleAll(selector: string): string[] {
  const bodies: string[] = [];
  let from = 0;
  for (;;) {
    const start = css.indexOf(selector + ' {', from);
    if (start < 0) return bodies;
    bodies.push(css.slice(start, css.indexOf('}', start)));
    from = start + 1;
  }
}

function ruleLastFor(selector: string): string {
  const bodies = ruleAll(selector);
  expect(bodies.length, 'rule for ' + selector).toBeGreaterThanOrEqual(1);
  return bodies[bodies.length - 1];
}

// The unification layer itself, for the assertions that name a
// grouped selector (a group cannot be found by the exact
// selector-plus-brace search above).
const layer = css.slice(css.indexOf('Dark unification'));

function tokenValue(name: string): string {
  const m = css.match(new RegExp(name + ':\\s*(#[0-9a-fA-F]{6})'));
  expect(m, name).not.toBeNull();
  return (m as RegExpMatchArray)[1].toLowerCase();
}

describe('dark unification: the ladder is the dark teal family', () => {
  it('pins the dark ladder and the cream ink family', () => {
    expect(tokenValue('--paper')).toBe('#0e323d');
    expect(tokenValue('--surface')).toBe('#123a46');
    expect(tokenValue('--paper-deep')).toBe('#0b2831');
    expect(tokenValue('--ink')).toBe('#eaf5f4');
    expect(tokenValue('--ink-soft')).toBe('#d3e6e5');
    expect(tokenValue('--muted')).toBe('#a9c6c6');
    // The ladder is the same family the Today shell and the tab
    // bar already wore: paper is the teal panel, surface is the
    // teal card, paper deep is the teal deep.
    expect(tokenValue('--paper')).toBe(tokenValue('--teal-panel'));
    expect(tokenValue('--surface')).toBe(tokenValue('--teal-card'));
    expect(tokenValue('--paper-deep')).toBe(tokenValue('--teal-deep'));
    // The browser chrome follows the scheme, and the page behind
    // the app column is the deep ground, not the old warm gray.
    expect(css).toContain('color-scheme: dark');
    expect(ruleAll('body')[0]).toContain('background: #071c24');
  });

  it('keeps every text pairing on the dark grounds at or above 4.5 to 1', () => {
    const grounds = ['--paper', '--surface', '--paper-deep'] as const;
    const texts = [
      '--ink',
      '--ink-soft',
      '--muted',
      '--coral-strong',
      '--danger',
      '--teal',
      '--violet-strong',
      '--leaf-strong',
      '--amber-dark',
    ] as const;
    for (const fg of texts) {
      for (const bg of grounds) {
        expect(
          contrastRatio(tokenValue(fg), tokenValue(bg)),
          fg + ' on ' + bg,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
    // The section kicker register: amber dark words over the
    // app ground itself (the #app gradient's panel step).
    expect(contrastRatio(tokenValue('--amber-dark'), tokenValue('--paper'))).toBeGreaterThanOrEqual(4.5);
  });

  it('re pins the deep fills the brightened accents used to double as', () => {
    // Cream words on each re pinned fill keep the exact pairing
    // the light scheme shipped.
    const fills: [string, string, string][] = [
      // [selector, fill, cream]
      ['.btn-primary', '#b73a28', '#fdf5ec'],
      ['.btn-drop--armed', '#b3261e', '#fdf5ec'],
      ['.change-review__badge--removal', '#b3261e', '#fdf5ec'],
      ['.today-checks__complete', '#0f766e', '#eaf5f4'],
      ['.card.day li.plan-row .time', '#2a7030', '#eaf5f4'],
    ];
    for (const [selector, fill, cream] of fills) {
      expect(ruleLastFor(selector), selector).toContain('background: ' + fill);
      expect(contrastRatio(cream, fill), selector).toBeGreaterThanOrEqual(4.5);
    }
    // The violet fills are one grouped rule in the layer.
    const violetFill = layer.slice(layer.indexOf('.expansion__ticket'));
    expect(violetFill).toContain('background: #6c4fd8');
    expect(contrastRatio('#eaf5f4', '#6c4fd8')).toBeGreaterThanOrEqual(4.5);
    expect(ruleLastFor('input.switch:checked')).toContain('background: #0f766e');
    expect(ruleLastFor('.onboarding__dot--on')).toContain('background: #b73a28');
  });

  it('rebuilds the red tint surfaces dark and keeps their words readable', () => {
    // One grouped rule in the layer carries them all.
    const redSurfaces = layer.slice(layer.indexOf('The red tint surfaces'));
    for (const selector of [
      '.warn',
      '.vault-error',
      '.disruption',
      '.essentials-safety__call',
      '.essentials-safety__standing-line',
      '.essentials-safety__country-name',
      '.entry-card--overdue .entry-card__window',
    ]) {
      expect(redSurfaces, selector).toContain(selector);
    }
    expect(redSurfaces).toContain('background: var(--warn-ground)');
    // Ink and danger words on the deep red brown ground.
    expect(contrastRatio(tokenValue('--ink'), '#47231f')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(tokenValue('--danger'), '#47231f')).toBeGreaterThanOrEqual(4.5);
  });

  it('preserves the cream cards the dark design itself keeps', () => {
    // The preservation scope restores the light ladder locally
    // on the Today detail card, the stay longer card, the pivot
    // peek, the export card, and the startup card.
    const scope = layer.slice(layer.indexOf('Preservation scopes'));
    for (const selector of [
      '.today-shell .expansion',
      '.today-shell .stay-longer',
      '.pivot-card__peek',
      '.export-card',
      '.startup__card',
    ]) {
      expect(scope, selector).toContain(selector);
    }
    expect(scope).toContain('--ink: #110c1d');
    expect(scope).toContain('--paper: #faeed9');
    expect(scope).toContain('--surface: #f7e9d0');
    // The preserved ink on the preserved grounds keeps the
    // iteration 16 ratios (the rendering is the old one).
    expect(contrastRatio('#110c1d', '#f3e3c4')).toBeGreaterThanOrEqual(13);
    expect(contrastRatio('#110c1d', '#e9d8b6')).toBeGreaterThanOrEqual(13);
  });

  it('adapts the components that assumed a light ground', () => {
    // The toggle's selected segment is the amber treatment, not
    // the inverted ink segment.
    const toggle = layer.slice(layer.indexOf(".day-view__toggle-btn--active,"));
    expect(toggle).toContain('background: var(--amber-bright)');
    expect(toggle).toContain('color: #241a08');
    expect(contrastRatio('#241a08', tokenValue('--amber-bright'))).toBeGreaterThanOrEqual(4.5);
    // The switch: strong hairline track, cream knob.
    expect(ruleLastFor('input.switch')).toContain('background: #476b78');
    expect(ruleLastFor('input.switch::after')).toContain('background: var(--on-deep)');
    // The sheet's date inputs follow the scheme.
    expect(ruleLastFor('.sheet input[type="date"]')).toContain('color-scheme: dark');
    // The branch panels are the panel teal inside the amber frame.
    expect(layer).toContain('background: rgb(var(--teal-panel-rgb) / 0.94)');
    // The applied change review's state line takes the text teal.
    expect(
      ruleLastFor(".change-review[data-state='applied'] .change-review__state"),
    ).toContain('color: var(--teal)');
  });

  it('preserves role tokens inside the startup card scope', () => {
    // The preservation scope must redeclare the role tokens so they
    // resolve against the cream ground, not the dark :root ground.
    const scope = layer.slice(layer.indexOf('Preservation scopes'));
    const scopeBlock = scope.slice(0, scope.indexOf('}') + 1);
    expect(scopeBlock).toContain('--role-ink: var(--ink)');
    expect(scopeBlock).toContain('--role-muted: var(--muted)');
    // .startup__card must be in the selector list.
    expect(scopeBlock).toContain('.startup__card');
  });

  it('pins startup card text on cream at readable contrast', () => {
    const cream = '#f7efdb';
    // The cream preservation scope declares --ink: #110c1d and
    // --muted: #635844. These are the values role tokens resolve
    // to inside the scope.
    expect(contrastRatio('#110c1d', cream)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#635844', cream)).toBeGreaterThanOrEqual(4.5);
    // The amber dark label text on cream.
    expect(contrastRatio('#7d5500', cream)).toBeGreaterThanOrEqual(4.5);
  });
});

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Iteration 24 (set Z): native checkboxes and radios take the app's
// drawing. One shared rule, placed directly after the Switches block
// as its companion, gives every non-switch checkbox and every radio
// an appearance none face in the app's tokens; the per surface
// accents survive as the --check-accent custom property. Item 2 of
// the same iteration keeps the builder city row's nights group on
// the row. These pins read the stylesheet and the render strings at
// source level, the same seam the suite uses for stylesheet layers.

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
// app.ts plus the page builders moved out of it (ui/money-view.ts).
const appSource =
  readFileSync(new URL('../src/ui/app.ts', import.meta.url), 'utf8') +
  readFileSync(new URL('../src/ui/money-view.ts', import.meta.url), 'utf8');

// The declaration block of the first rule whose selector starts with
// the given text at or after fromIndex.
function ruleBlock(selector: string, fromIndex = 0): string {
  const start = css.indexOf(selector, fromIndex);
  expect(start, `selector not found: ${selector}`).toBeGreaterThanOrEqual(0);
  const open = css.indexOf('{', start);
  const close = css.indexOf('}', open);
  return css.slice(open + 1, close);
}

describe('shared checkbox and radio drawing (iteration 24)', () => {
  it('lands directly after the Switches block under its companion banner', () => {
    const banner = css.indexOf('Checkboxes and radios (companion to Switches)');
    expect(banner).toBeGreaterThan(css.indexOf('Switches (Settings, Album)'));
    expect(banner).toBeGreaterThan(css.indexOf('input.switch:checked::after'));
  });

  it('draws the unchecked face in the app tokens at 20px', () => {
    const shared = ruleBlock('input[type="checkbox"]:not(.switch),');
    expect(shared).toContain('appearance: none;');
    expect(shared).toContain('-webkit-appearance: none;');
    expect(shared).toContain('display: inline-block;');
    expect(shared).toContain('width: 20px;');
    expect(shared).toContain('height: 20px;');
    expect(shared).toContain('min-height: 0;');
    expect(shared).toContain('background-color: var(--paper);');
    expect(shared).toContain('border: 2px solid var(--hairline-strong);');
  });

  it('excludes the switch family from every shared selector', () => {
    expect(css).toContain('input[type="checkbox"]:not(.switch),');
    expect(css).toContain('input[type="checkbox"]:not(.switch) {');
    expect(css).toContain('input[type="checkbox"]:not(.switch):checked {');
    expect(css).toContain('input[type="checkbox"]:not(.switch):focus-visible,');
  });

  it('draws the checked checkbox with the per surface accent and the cream check', () => {
    const checked = ruleBlock('input[type="checkbox"]:not(.switch):checked {');
    expect(checked).toContain('background-color: var(--check-accent, var(--role-choice-dark));');
    expect(checked).toContain('border-color: var(--check-accent, var(--role-choice-dark));');
    expect(checked).toContain("stroke='%23f7efdb'");
    expect(checked).toContain("d='M3.5 8.5l3 3 6-6.5'");
    expect(checked).toContain('background-size: 13px 13px;');
    const shape = ruleBlock('input[type="checkbox"]:not(.switch) {');
    expect(shape).toContain('border-radius: 6px;');
  });

  it('draws the checked radio as the choice dot in a ring', () => {
    // The shared rule's second selector line is also `input[type="radio"]`,
    // so the shape rule is pinned as its full text.
    expect(css).toContain('input[type="radio"] {\n  border-radius: 50%;\n}');
    const checked = ruleBlock('input[type="radio"]:checked {');
    expect(checked).toContain('border-color: var(--role-choice-dark);');
    expect(checked).toContain(
      'background-image: radial-gradient(circle, var(--role-choice-dark) 0 5px, transparent 6.5px);',
    );
  });

  it('closes the block with a shared focus ring', () => {
    const focus = ruleBlock('input[type="checkbox"]:not(.switch):focus-visible,');
    expect(focus).toContain('outline: 2px solid var(--role-choice-dark);');
    expect(focus).toContain('outline-offset: 2px;');
  });

  it('leaves no accent-color declaration anywhere in the stylesheet', () => {
    expect(css).not.toContain('accent-color');
  });

  it('keeps each surface accent as a --check-accent token', () => {
    expect(ruleBlock('.builder-city input[type="checkbox"] {')).toContain(
      '--check-accent: var(--amber-dark);',
    );
    expect(ruleBlock('.builder-pick input[type="checkbox"] {')).toContain(
      '--check-accent: var(--leaf-strong);',
    );
    expect(ruleBlock('.split-people input[type="checkbox"] {')).toContain(
      '--check-accent: var(--role-review);',
    );
  });

  it('keeps the pacing radio rule free of accent-color', () => {
    expect(ruleBlock('.pacing-option__radio {')).not.toContain('accent-color');
  });
});

describe('builder city row (iteration 24, item 2)', () => {
  it('never wraps, and gives the squeeze to the city label alone', () => {
    const flexRuleAt = css.indexOf('.builder-city {', css.indexOf('Builder city rows'));
    const row = ruleBlock('.builder-city {', flexRuleAt - 1);
    expect(row).toContain('display: flex;');
    expect(row).toContain('flex-wrap: nowrap;');
    const first = ruleBlock('.builder-city > label:first-child {');
    expect(first).toContain('flex: 1 1 auto;');
    expect(first).toContain('min-width: 0;');
    const last = ruleBlock('.builder-city > label:last-child {');
    expect(last).toContain('flex: none;');
  });
});

describe('render sites the drawing addresses (iteration 24)', () => {
  it('keeps the switch sites byte identical, switches excluded', () => {
    expect(appSource).toContain('type="checkbox" class="switch" id="sync-toggle"');
    expect(appSource).toContain('type="checkbox" class="switch push-toggle"');
    expect(appSource).toContain('type="checkbox" class="switch" id="push-quiet-enabled"');
    expect(appSource).toContain('type="checkbox" class="switch push-mute"');
    expect(appSource).toContain('type="checkbox" class="switch" id="safety-enabled"');
    expect(appSource).toContain('type="checkbox" class="switch" id="album-private"');
  });

  it('keeps every non-switch checkbox and radio render string unchanged', () => {
    expect(appSource).toContain('type="radio" class="pacing-option__radio" name="pacing"');
    expect(appSource).toContain('type="checkbox" name="city"');
    expect(appSource).toContain('type="checkbox" name="pick"');
    expect(appSource).toContain('type="checkbox" name="dish"');
    expect(appSource).toContain('type="checkbox" class="offline-doc-choice"');
    expect(appSource).toContain('type="checkbox" data-share-section="');
    expect(appSource).toContain('type="checkbox" id="buddy-strip-references"');
    expect(appSource).toContain('type="checkbox" name="exp-member"');
    expect(appSource).toContain('type="checkbox" name="split-');
  });
});

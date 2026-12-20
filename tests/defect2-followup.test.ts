// Defect 2 follow up (2026-12-17): the two remaining rule-less
// startup classes (startup__preview on the welcome screen,
// startup__place on the pick screen) and the stale quickbar
// comment corrections. These pins hold the settlement: each class
// must have at least one rule of its own, and the two false
// sentences about the quickbar's contents must be gone from the
// stylesheet. All data fictional.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');

function hasRule(className: string): boolean {
  // A rule exists if the class selector appears followed by a block.
  // Matches .className { or .className, or .className: (pseudo).
  const escaped = className.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('\\.' + escaped + '\\s*[{,:]').test(css);
}

function hasOwnRule(className: string): boolean {
  // The class must have its own selector, not merely appear as part
  // of a compound selector for a different class. For startup__place,
  // a .startup__place-picked rule does not count.
  const escaped = className.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Match .className followed by whitespace and { or , or : (pseudo),
  // but NOT followed by a hyphen (which would be a longer class name
  // like startup__place-picked).
  return new RegExp('\\.' + escaped + '(?![-\\w])\\s*[{,:]').test(css);
}

describe('Defect 2 follow up: rule existence gate', () => {
  it('startup__preview has at least one rule of its own in src/style.css', () => {
    expect(hasOwnRule('startup__preview')).toBe(true);
  });

  it('startup__place has at least one rule of its own in src/style.css', () => {
    expect(hasOwnRule('startup__place')).toBe(true);
  });

  // Verify that the pin correctly distinguishes startup__place from
  // startup__place-picked: the picked selector must not satisfy the
  // startup__place pin.
  it('startup__place pin is not satisfied by startup__place-picked alone', () => {
    // This is a meta test: confirm the regex works as intended.
    const fakeCSS = '.startup__place-picked { outline: 3px solid red; }';
    const escaped = 'startup__place'.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp('\\.' + escaped + '(?![-\\w])\\s*[{,:]');
    expect(re.test(fakeCSS)).toBe(false);
  });
});

describe('Defect 2 follow up: Item 3 absence pins', () => {
  it('the string "float as three pills" no longer appears in src/style.css', () => {
    expect(css).not.toContain('float as three pills');
  });

  it('the string "(Documents, Essentials, Simple view)" no longer appears in src/style.css', () => {
    expect(css).not.toContain('(Documents, Essentials, Simple view)');
  });
});

// Items 1 and 2 are spacing-only and border-only treatments
// respectively; neither introduces a new text pairing, so no
// contrast pins are needed for this bundle. The existing cream
// preservation scope contrast pins in tests/defect2-remainder.test.ts
// and tests/a11y-blockers.test.ts continue to cover the cream card
// text pairings these cards inherit.

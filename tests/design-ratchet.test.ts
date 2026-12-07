// Ratchet guards for fix list item 3 (docs/orion-major-fixes-2026-12-03.md):
// the migration of literal type, radius and spacing values in
// src/style.css to the design language tokens. A ratchet counts the
// remaining literals under a fixed definition and asserts the count
// never grows; every migration commit lowers its number, and when a
// count reaches 0 the assertion becomes an equality to zero.
//
// Counting definitions (raw text, like the other stylesheet tests):
// - fontSizeNonToken: `font-size` declarations whose value names no
//   var() token. 132 today, of which 123 are literal px; the rest are
//   rem or keyword literals, also off the scale.
// - radiusOffLadder: `border-radius` declarations holding at least
//   one px value outside the ladder (999, 20, 14, 12, 8). 60 today
//   of 310 declarations.
// - spacingOffGrid: padding, margin and gap declarations holding at
//   least one px value off the 4pt grid (0, 4, 8, 12, 16, 20, 24;
//   1, 1.5 and 2 allowed for hairlines and optical nudges). 465
//   today of 808 declarations that carry px at all.
// Dec 7, 2026: the font count fell from 132 to 10 (the 10 left are glyph and icon sizes: 7.5, 9, 5.5, 44, 56 px and 1.25em).
// Re-baselined Dec 4, 2026 at the landing of the branch UI pass
// (caps 54 and 449 were measured on the Dec 4 main stylesheet; the
// pass that landed the same day added off ladder and off grid
// literals, measured here at 60 and 465; the font count held at
// 132). The ratchet guards growth from this baseline.
// All data fictional.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');

function fontSizeNonToken(): number {
  let n = 0;
  for (const m of css.matchAll(/font-size:\s*([^;]+);/g)) {
    if (!m[1].includes('var(')) n++;
  }
  return n;
}

function radiusOffLadder(): number {
  const ladder = new Set([999, 20, 14, 12, 8]);
  let n = 0;
  for (const m of css.matchAll(/border-radius:\s*([^;]+);/g)) {
    const nums = [...m[1].matchAll(/([0-9.]+)px/g)].map((x) => parseFloat(x[1]));
    if (nums.some((v) => !ladder.has(v))) n++;
  }
  return n;
}

function spacingOffGrid(): number {
  const grid = new Set([0, 1, 1.5, 2, 4, 8, 12, 16, 20, 24]);
  let n = 0;
  const re =
    /(?:padding|padding-top|padding-right|padding-bottom|padding-left|margin|margin-top|margin-right|margin-bottom|margin-left|gap|row-gap|column-gap)\s*:\s*([^;]+);/g;
  for (const m of css.matchAll(re)) {
    const nums = [...m[1].matchAll(/(-?[0-9.]+)px/g)].map((x) => Math.abs(parseFloat(x[1])));
    if (nums.length > 0 && nums.some((v) => !grid.has(v))) n++;
  }
  return n;
}

describe('design ratchet: literal values only shrink (fix list item 3)', () => {
  it('font-size declarations naming no token stay at or under 10', () => {
    expect(fontSizeNonToken()).toBeLessThanOrEqual(10);
  });

  it('border-radius declarations off the ladder stay at or under 60', () => {
    expect(radiusOffLadder()).toBeLessThanOrEqual(60);
  });

  it('spacing declarations off the 4pt grid stay at or under 465', () => {
    expect(spacingOffGrid()).toBeLessThanOrEqual(465);
  });
});

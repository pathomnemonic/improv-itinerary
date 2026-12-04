// Design language guards (docs/design-language.md). Each block pins
// a rule the design language states and a defect that broke it, so
// the next slice cannot reintroduce it. These read src/style.css as
// text, like tests/dark-scheme.test.ts. All data fictional.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');

// Role aliases as :root declares them. The first declaration of each
// name wins: the scoped re declarations come later in the file.
function rootRoleSources(): Map<string, string> {
  const map = new Map<string, string>();
  for (const m of css.matchAll(/^\s*(--role-[a-z-]+):\s*var\((--[a-z0-9-]+)\);/gm)) {
    if (!map.has(m[1])) map.set(m[1], m[2]);
  }
  return map;
}

describe('design language: scoped re theming', () => {
  const scope = css.match(
    /\.today-shell \.expansion,\s*\n\.today-shell \.stay-longer,\s*\n\.pivot-card__peek,\s*\n\.export-card \{([\s\S]*?)\n\}/,
  );

  it('finds the preservation scope', () => {
    expect(scope).not.toBeNull();
  });

  it('sets the card text color, so unstyled text reads as the restored ink', () => {
    // Text that names no color inherits the body's computed cream, not
    // the --ink the scope restores. Without this line the export card's
    // labels were cream on cream.
    expect((scope as RegExpMatchArray)[1]).toMatch(/^\s*color:\s*var\(--ink\);/m);
  });

  it('re declares every role alias whose source token the scope overrides', () => {
    // A custom property resolves where it is declared, so a role alias
    // declared on :root never follows a token re declared on a card. The
    // scope must restate each alias that reads an overridden token.
    const body = (scope as RegExpMatchArray)[1];
    const overridden = new Set(
      [...body.matchAll(/^\s*(--[a-z0-9-]+):/gm)].map((m) => m[1]).filter((n) => !n.startsWith('--role-')),
    );
    const missing: string[] = [];
    for (const [role, source] of rootRoleSources()) {
      if (!overridden.has(source)) continue;
      const restated = new RegExp('^\\s*' + role + ':\\s*var\\(' + source + '\\);', 'm');
      if (!restated.test(body)) missing.push(role + ' reads ' + source);
    }
    expect(missing).toEqual([]);
  });
});

// A light tint is a surface for dark words. Under the dark scheme's cream
// ink it cannot carry text, which is how the Essentials health notes became
// unreadable (1.01 to 1). A panel that holds ink text needs a dark ground.
describe('design language: text grounds', () => {
  function lastRule(selector: string): string {
    let last = '';
    let from = 0;
    for (;;) {
      const start = css.indexOf(selector + ' {', from);
      if (start < 0) return last;
      last = css.slice(start, css.indexOf('}', start));
      from = start + 1;
    }
  }

  it('the Essentials health panel is a dark ground that carries the cream ink', () => {
    const rule = lastRule('.essentials-safety__group--health .essentials-safety__list');
    const ground = rule.match(/background:\s*(#[0-9a-fA-F]{6})/);
    expect(ground, 'the last rule must name a hex ground').not.toBeNull();
    const [ink, muted, bullet] = ['#f3e9d2', '#c9ba97', '#3cbfae'];
    expect(contrast(ink, (ground as RegExpMatchArray)[1])).toBeGreaterThanOrEqual(7);
    expect(contrast(muted, (ground as RegExpMatchArray)[1])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(bullet, (ground as RegExpMatchArray)[1])).toBeGreaterThanOrEqual(4.5);
  });
});

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

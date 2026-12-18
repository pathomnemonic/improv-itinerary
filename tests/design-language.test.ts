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
    /\.today-shell \.expansion,\s*\n\.today-shell \.stay-longer,\s*\n\.today-shell \.jit-card,\s*\n\.pivot-card__peek,\s*\n\.export-card,\s*\n\.startup__card \{([\s\S]*?)\n\}/,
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
    expect(rule).toContain('background: var(--health-ground)');
    const ground = css.match(/:root \{[^}]*--health-ground:\s*(#[0-9a-fA-F]{6})/);
    expect(ground, 'the default palette must name a hex ground').not.toBeNull();
    const [ink, muted, bullet] = ['#eaf5f4', '#a9c6c6', '#3cbfae'];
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

// One primary. Cream words on the primary fill must read, in every state,
// on every surface that takes the token. The fill was the brightened text
// teal (#3cbfae) under cream words, 1.88 to 1, on Home's lead action and
// the Vault's Unlock; its hover state was a dark green, so the coral
// buttons changed color family under the finger.
describe('design language: one primary action fill', () => {
  const tokenOf = (name: string): string => {
    const m = css.match(new RegExp('^\\s*' + name + ':\\s*(#[0-9a-fA-F]{6});', 'm'));
    expect(m, name).not.toBeNull();
    return (m as RegExpMatchArray)[1];
  };

  it('--btn-primary-bg reads --action-fill, hover reads --action-fill-hover', () => {
    expect(css).toMatch(/--btn-primary-bg:\s*var\(--action-fill\);/);
    expect(css).toMatch(/--btn-primary-bg-hover:\s*var\(--action-fill-hover\);/);
  });

  it('cream words pass AA on the fill and on its hover', () => {
    expect(contrast('#eaf5f4', tokenOf('--action-fill'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#eaf5f4', tokenOf('--action-fill-hover'))).toBeGreaterThanOrEqual(4.5);
  });

  it('the hover is the same family and darker than the rest fill', () => {
    expect(luminance(tokenOf('--action-fill-hover'))).toBeLessThan(luminance(tokenOf('--action-fill')));
  });

  it('every rule that fills with the token pairs it with cream words, never the dark ground', () => {
    const bad: string[] = [];
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const body = m[2];
      if (!/background:\s*var\(--btn-primary-bg(?:-hover)?\)/.test(body)) continue;
      const color = body.match(/(?<![-a-z])color:\s*([^;]+);/);
      if (color && !/(#eaf5f4|var\(--on-deep\))/i.test(color[1])) bad.push(m[1].trim().split('\n').pop() + ' -> ' + color[1]);
    }
    expect(bad).toEqual([]);
  });
});

describe('design language: type ladder', () => {
  const declared = (name: string): string => {
    const m = css.match(new RegExp('^\\s*' + name + ':\\s*([^;]+);', 'm'));
    expect(m, name).not.toBeNull();
    return (m as RegExpMatchArray)[1].trim();
  };

  it('every type token follows the platform text size: rem or an alias of one', () => {
    // A px token ignores the platform text size. The role names added in
    // the iteration 4 layer were px copies of the rem ladder; they are
    // aliases now, so a traveler at 200 percent text gets the same
    // scaling on every role.
    for (const name of [
      '--type-display',
      '--type-screen',
      '--type-callout',
      '--type-title',
      '--type-body',
      '--type-button',
      '--type-label',
      '--type-caption',
      '--type-micro',
      '--type-heading',
      '--type-subheading',
      '--type-overline',
    ]) {
      expect(declared(name), name).toMatch(/^(\d*\.?\d+rem|var\(--type-[a-z]+\))$/);
    }
  });

  it('the role names alias the ladder at their old rendered sizes', () => {
    expect(declared('--type-heading')).toBe('var(--type-title)');
    expect(declared('--type-subheading')).toBe('var(--type-body)');
    expect(declared('--type-overline')).toBe('var(--type-micro)');
    expect(declared('--type-title')).toBe('1.125rem'); // 18px
    expect(declared('--type-body')).toBe('0.9375rem'); // 15px
    expect(declared('--type-micro')).toBe('0.6875rem'); // 11px
  });
});

describe('design language: shape, motion and tap tokens exist', () => {
  it('declares the named ladders the design language tells slices to use', () => {
    for (const name of [
      '--radius-card',
      '--radius-panel',
      '--radius-control',
      '--radius-chip',
      '--radius-pill',
      '--motion-fast',
      '--motion-base',
      '--motion-slow',
      '--tap-min',
    ]) {
      expect(css, name).toMatch(new RegExp('^\\s*' + name + ':', 'm'));
    }
    expect(css).toMatch(/--tap-min:\s*44px;/);
  });

  it('the back link reaches the tap floor without moving the header', () => {
    const rules = [...css.matchAll(/\nheader > a \{([^}]*)\}/g)].map((m) => m[1]);
    const last = rules[rules.length - 1];
    // 17px of text line plus two paddings must reach 44px, and the
    // matching negative margin takes the space back.
    const pad = last.match(/padding:\s*(\d+)px 0;/);
    const mar = last.match(/margin:\s*-(\d+)px 0;/);
    expect(pad && mar).not.toBeNull();
    expect(Number((pad as RegExpMatchArray)[1])).toBe(Number((mar as RegExpMatchArray)[1]));
    expect(17 + 2 * Number((pad as RegExpMatchArray)[1])).toBeGreaterThanOrEqual(44);
  });
});

// Small text reads at 4.5 to 1 or better on the ground it sits on. These
// are the cases measured in the rendered app that fell short.
describe('design language: small text contrast', () => {
  function lastBody(selector: string): string {
    let last = '';
    let from = 0;
    for (;;) {
      const i = css.indexOf('\n' + selector + ' {', from);
      if (i < 0) return last;
      last = css.slice(i, css.indexOf('}', i));
      from = i + 1;
    }
  }
  const colorOf = (selector: string): string => {
    const m = lastBody(selector).match(/(?<![-a-z])color:\s*(#[0-9a-fA-F]{6})/);
    expect(m, selector).not.toBeNull();
    return (m as RegExpMatchArray)[1];
  };

  it('the Idea kind label on the cream stop card', () => {
    expect(contrast(colorOf('.journey--ts .journey__kind'), '#f7efdb')).toBeGreaterThanOrEqual(4.5);
  });

  it('the stay longer label on its cream ground', () => {
    expect(contrast(colorOf('.today-shell .stay-longer > :first-child'), '#f3e3c4')).toBeGreaterThanOrEqual(4.5);
  });

  it('amber text inside the cream scopes holds on every cream ground they use', () => {
    const scope = css.match(/\.export-card,\s*\n\.startup__card \{([\s\S]*?)\n\}/g)?.pop() as string;
    const amber = scope.match(/--amber-dark:\s*(#[0-9a-fA-F]{6})/);
    expect(amber).not.toBeNull();
    for (const ground of ['#faeed9', '#f7e9d0', '#f2e1c2', '#f3e3c4', '#e9d8b6']) {
      expect(contrast((amber as RegExpMatchArray)[1], ground), ground).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('the check due date is muted ink, not a dim teal, on the dark card', () => {
    expect(lastBody('.today-checks__meta')).toMatch(/color:\s*var\(--muted\);/);
    expect(contrast('#a9c6c6', '#123a46')).toBeGreaterThanOrEqual(4.5);
  });
});

// A finger needs 44px. Each of these measured under it in the rendered app.
describe('design language: tap floor', () => {
  const rule = (selector: string): string => {
    let last = '';
    let from = 0;
    for (;;) {
      const i = css.indexOf('\n' + selector + ' {', from);
      if (i < 0) return last;
      last = css.slice(i, css.indexOf('}', i));
      from = i + 1;
    }
  };

  it('anchors styled as buttons share the button floor', () => {
    expect(rule('a.button')).toMatch(/min-height:\s*var\(--tap-min\);/);
  });

  it('the controls that measured short now read the tap token', () => {
    for (const selector of ['.highlights__promote', '.journey__credit-summary', '.money__expense-member label']) {
      expect(rule(selector), selector).toMatch(/min-height:\s*var\(--tap-min\);/);
    }
  });

  it('a one line share row is at least 44px: 22px line plus the row padding', () => {
    const pad = rule('.share-section').match(/padding:\s*var\(--space-(\d)\) 0;/);
    expect(pad).not.toBeNull();
    const px = Number(({ 1: 4, 2: 8, 3: 12, 4: 16 } as Record<string, number>)[(pad as RegExpMatchArray)[1]]);
    expect(Math.floor(15 * 1.45) + 2 * px).toBeGreaterThanOrEqual(44);
  });

  it('text links lift their hit area with padding and take the space back', () => {
    // [selector, the measured height of the link's own line of text]
    const links: [string, number][] = [
      ['.hub-card__extra-link', 17],
      ['.city-note-pin__more a', 20],
    ];
    for (const [selector, line] of links) {
      const body = rule(selector);
      const pad = body.match(/padding:\s*(\d+)px 0;/);
      expect(pad, selector).not.toBeNull();
      expect(line + 2 * Number((pad as RegExpMatchArray)[1]), selector).toBeGreaterThanOrEqual(44);
    }
  });

  it('the lifeline downloads reach the tap floor as pills', () => {
    // The accepted style patch 6 converts the lifeline downloads from
    // padded text links to pills with min-height: var(--tap-min, 44px).
    // The pill rule is the combined selector, as the retired text link
    // pin above also read it.
    const body = rule('.lifeline__download,\n.lifeline__download-text');
    expect(body, '.lifeline__download, .lifeline__download-text').toMatch(/min-height:\s*(var\(--tap-min[^)]*\)|44px)/);
  });
});

describe('design language: one selected state for pill controls', () => {
  it('the section chip is selected the way the day view toggle is: bright amber, dark words', () => {
    const chip = css.slice(css.indexOf('\n.section-strip__link--active {'));
    const chipBody = chip.slice(0, chip.indexOf('}'));
    expect(chipBody).toContain('background: var(--amber-bright);');
    expect(chipBody).toContain('color: #241a08;');
    const toggle = css.slice(css.indexOf('.day-view__toggle-btn.day-view__toggle-btn--active {'));
    expect(toggle.slice(0, toggle.indexOf('}'))).toContain('color: #241a08;');
    expect(contrast('#241a08', '#ffb84d')).toBeGreaterThanOrEqual(9);
  });
});

describe('design language: titles and figures follow the text size', () => {
  it('every h1 is the screen title token, not a px size', () => {
    const h1 = css.slice(css.indexOf('\nh1 {'));
    expect(h1.slice(0, h1.indexOf('}'))).toContain('font-size: var(--type-screen);');
    expect(css).toMatch(/--type-screen:\s*1\.5rem;/);
  });

  it('the emergency number figure is the callout token', () => {
    const rules = [...css.matchAll(/\n\.essentials-safety__number-value \{([^}]*)\}/g)].map((m) => m[1]);
    expect(rules.some((r) => r.includes('font-size: var(--type-callout);'))).toBe(true);
    expect(rules.some((r) => /font-size:\s*\d+px/.test(r))).toBe(false);
    expect(css).toMatch(/--type-callout:\s*1\.375rem;/);
  });
});

describe('design language: focus', () => {
  it('the focus ring does not reshape the element it surrounds', () => {
    // A border-radius on :focus-visible changes the element's own shape: a
    // focused pill chip went from 999px to 6px.
    const all = [...css.matchAll(/\n:focus-visible \{([^}]*)\}/g)].map((m) => m[1]);
    expect(all.length).toBeGreaterThan(0);
    for (const body of all) {
      // Strip comments first: the explanation above mentions the property.
      const decls = body.replace(/\/\*[\s\S]*?\*\//g, '');
      expect(decls).not.toMatch(/border-radius/);
    }
  });

  it('the ring is a 3px outline offset 2px, in violet', () => {
    const last = [...css.matchAll(/\n:focus-visible \{([^}]*)\}/g)].pop() as RegExpMatchArray;
    expect(last[1]).toContain('outline: 3px solid var(--violet);');
    expect(last[1]).toContain('outline-offset: 2px;');
  });
});

describe('design language: typed fields', () => {
  it('are never under 16px, so WebKit does not zoom the page on focus', () => {
    expect(css).toMatch(/--type-field:\s*1rem;/);
    const i = css.lastIndexOf("input:not([type='checkbox'])");
    expect(i).toBeGreaterThan(0);
    const body = css.slice(i, css.indexOf('}', i));
    expect(body).toContain('select,');
    expect(body).toContain('textarea');
    expect(body).toContain('font-size: var(--type-field);');
  });

  it('are identified by a border at 3 to 1 or better (fix list item 6)', () => {
    // The base field rule takes the dedicated token, not the
    // decorative hairline (2.12 to 1 on the card, 1.20 on cream).
    const base = css.match(/^input,\s*\ntextarea,\s*\nselect \{([\s\S]*?)\n\}/m);
    expect(base).not.toBeNull();
    expect((base as RegExpMatchArray)[1]).toContain('border: 1.5px solid var(--field-border);');
    // Dark value against the grounds a field sits on.
    const dark = css.match(/^\s*--field-border:\s*(#[0-9a-fA-F]{6});/m);
    expect(dark).not.toBeNull();
    expect(contrast((dark as RegExpMatchArray)[1], '#123a46')).toBeGreaterThanOrEqual(3);
    expect(contrast((dark as RegExpMatchArray)[1], '#0e323d')).toBeGreaterThanOrEqual(3);
    // The cream scopes restate the token at 3 to 1 on cream.
    const scope = css.match(
      /\.today-shell \.expansion,\s*\n\.today-shell \.stay-longer,\s*\n\.today-shell \.jit-card,\s*\n\.pivot-card__peek,\s*\n\.export-card,\s*\n\.startup__card \{([\s\S]*?)\n\}/,
    );
    expect(scope).not.toBeNull();
    const cream = (scope as RegExpMatchArray)[1].match(/--field-border:\s*(#[0-9a-fA-F]{6});/);
    expect(cream).not.toBeNull();
    expect(contrast((cream as RegExpMatchArray)[1], '#f7e9d0')).toBeGreaterThanOrEqual(3);
  });
});

// ---------- Gate: underlined action scan (Defect 5 class) ----------
// No rule whose selector includes .btn-tertiary or .btn-quiet may set
// text-decoration: underline outside :hover and :focus-visible. The
// quiet pill treatment the design language uses shows an underline only
// on interaction, never at rest.
describe('design language gate: no resting underline on quiet actions', () => {
  /** Extract rule blocks from the stylesheet as [selector, body] pairs. */
  function d05b_extractRules(source: string): [string, string][] {
    const out: [string, string][] = [];
    const re = /([^{}@]+)\{([^{}]*)\}/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(source)) !== null) {
      out.push([m[1], m[2]]);
    }
    return out;
  }

  it('no .btn-tertiary or .btn-quiet selector sets text-decoration: underline at rest', () => {
    const bad: string[] = [];
    for (const [sel, body] of d05b_extractRules(css)) {
      // Only selectors that include the two class names.
      if (!/(\.btn-tertiary|\.btn-quiet)/.test(sel)) continue;
      // Skip :hover and :focus-visible pseudo-class selectors.
      if (/:hover/.test(sel) || /:focus-visible/.test(sel)) continue;
      if (/text-decoration:\s*underline/.test(body)) {
        bad.push(sel.trim().split('\n').pop()!.trim());
      }
    }
    expect(bad).toEqual([]);
  });
});

// ---------- Gate: unstyled file input scan (Defect 5 class) ----------
// Every <input type="file"> in the app's TypeScript source is visually
// hidden (class sr-only or display: none) and triggered through a
// designed button or label. A bare browser file input breaks the design
// language.
describe('design language gate: file inputs are visually hidden', () => {
  function d05b_readSource(name: string): string {
    return readFileSync(new URL('../src/ui/' + name, import.meta.url), 'utf8');
  }

  it('every type="file" input in import-hub.ts carries the sr-only class', () => {
    const src = d05b_readSource('import-hub.ts');
    const inputs = [...src.matchAll(/type="file"[^>]*/g)].map((m) => m[0]);
    expect(inputs.length).toBeGreaterThan(0);
    for (const fragment of inputs) {
      expect(fragment, 'file input missing sr-only').toMatch(/class="[^"]*sr-only[^"]*"/);
    }
  });

  it('the CSS hides bare file inputs from the gallery import', () => {
    expect(css).toMatch(/\.gallery-import > input\.sr-only\s*\{[^}]*display:\s*none/);
  });
});

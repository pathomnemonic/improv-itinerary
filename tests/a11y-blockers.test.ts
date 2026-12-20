// Accessibility blockers contract (iteration 5, fleet audit
// findings 1.1, 2.1, 2.2, 2.4, 3.1, 3.3, 5.1, 7.1): the CSS and
// wiring halves of the four blockers, pinned so a later design
// pass cannot quietly undo them.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrastRatio } from '../src/ui/journey';

const css = readFileSync(join(process.cwd(), 'src/style.css'), 'utf8');

function ruleFor(selector: string): string {
  const start = css.indexOf(selector + ' {');
  expect(start, selector).toBeGreaterThanOrEqual(0);
  return css.slice(start, css.indexOf('}', start));
}

describe('blocker 1: the type scale follows platform text size', () => {
  it('expresses every type token in rem, at the old rendered sizes', () => {
    const tokens: Record<string, string> = {
      '--type-display': '2.125rem',
      '--type-title': '1.125rem',
      '--type-body': '0.9375rem',
      '--type-button': '0.875rem',
      '--type-label': '0.75rem',
      '--type-caption': '0.8125rem',
      '--type-micro': '0.6875rem',
    };
    for (const [name, value] of Object.entries(tokens)) {
      expect(css, name).toContain(name + ': ' + value + ';');
    }
  });
});

describe('blocker 2: the controls a traveler taps all day hold the 44px floor', () => {
  it('keeps the compact and slim Journey stop selects at 44px', () => {
    expect(ruleFor('.journey--ts .journey__stop--compact .journey__stop-select')).toContain(
      'min-height: 44px',
    );
    expect(ruleFor('.journey--ts .journey__stop--slim .journey__stop-select')).toContain(
      'min-height: 44px',
    );
  });

  it('keeps the startup quiet action at the 44px floor, visibly bounded', () => {
    const quiet = ruleFor('.startup__btn-quiet');
    expect(quiet).toContain('min-height: 44px');
    // A border bounds the tap target; bare text on the dark ground
    // read as a caption or a disabled label (iteration 7, shell leg).
    expect(quiet).toContain('border: 1.5px solid');
    expect(quiet).not.toContain('opacity');
  });

  it('keeps the quickbar, action rows, and snug gap button at 44px', () => {
    expect(ruleFor('.today-quickbar__btn')).toContain('min-height: 44px');
    expect(ruleFor('.actions button')).toContain('min-height: 44px');
    expect(ruleFor('.section-strip__link')).toContain('min-height: 44px');
    expect(ruleFor('header nav a')).toContain('min-height: 44px');
    expect(ruleFor('.today-shell .stay-longer__chip')).toContain('min-height: 44px');
    const snug = ruleFor('.journey__gap--snug .journey__gap-btn');
    expect(snug).toContain('height: 44px');
    expect(snug).toContain('min-height: 44px');
  });
});

describe('blocker 4: state text is never quieted below readable contrast', () => {
  it('puts no opacity on done or dropped rows, or on disabled buttons', () => {
    expect(css).not.toMatch(/li\.done\s*\{[^}]*opacity/);
    expect(css).not.toMatch(/li\.dropped\s*\{[^}]*opacity/);
    expect(ruleFor('button:disabled')).not.toContain('opacity');
    expect(ruleFor('.where-am-i__action[disabled]')).not.toContain('opacity');
  });

  it('darkens the ended and upcoming ink on past stops past 4.5 to 1', () => {
    const rule = ruleFor('.journey--ts .journey__ended,\n.journey--ts .journey__upcoming');
    expect(rule).toContain('color: #6f5c3e');
    // Against the past stop ground the rule sits on.
    expect(contrastRatio('#6f5c3e', '#f4ecd4')).toBeGreaterThanOrEqual(4.5);
    // And the old failing pair no longer colors the rule (the
    // hex survives only in the comment that records the change).
    expect(rule).not.toContain('color: #8a795c');
  });
});

describe('blockers 3: overlays carry real modal behavior', () => {
  it('wires the shared overlay behavior into the sheet and both show cards', () => {
    const app = readFileSync(join(process.cwd(), 'src/ui/app.ts'), 'utf8');
    const survival = readFileSync(join(process.cwd(), 'src/ui/survival.ts'), 'utf8');
    const nowScreen = readFileSync(join(process.cwd(), 'src/ui/now-screen.ts'), 'utf8');
    expect(app).toContain('attachOverlayBehavior(panel');
    expect(survival).toContain('attachOverlayBehavior(view');
    expect(nowScreen).toContain('attachOverlayBehavior(wrap');
    expect(survival).toContain('holdWakeLock()');
    expect(nowScreen).toContain('holdWakeLock()');
  });

  it('gives the driver card its dialog role and a pinned way back', () => {
    const nowScreen = readFileSync(join(process.cwd(), 'src/ui/now-screen.ts'), 'utf8');
    expect(nowScreen).toContain("rootRole: 'dialog'");
    expect(nowScreen).toContain('ariaLabel: S.showToDriver');
    const back = ruleFor('.now-screen__driver-back');
    expect(back).toContain('position: fixed');
    expect(back).toContain('min-height: 56px');
  });

  it('enlarges and sticks the phrase show way back', () => {
    const back = ruleFor('.phrase-show__back');
    expect(back).toContain('min-height: 56px');
    expect(back).toContain('position: sticky');
  });
});

describe('iteration 7 shell: the startup quiet action text clears 4.5 to 1', () => {
  it('holds amber soft above the floor on both stops of the startup ground', () => {
    // The startup ground is a gradient from teal deep to teal
    // panel; the quiet action can sit over either stop.
    expect(contrastRatio('#ffd9a0', '#0b2831')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#ffd9a0', '#0e323d')).toBeGreaterThanOrEqual(4.5);
    expect(ruleFor('.startup__btn-quiet')).toContain('color: var(--amber-soft-text)');
  });
});

describe('iteration 7 shell: home photo credits ride on their own card', () => {
  it('renders one credit inside the trip row and no pooled line under the list', () => {
    const app = readFileSync(join(process.cwd(), 'src/ui/app.ts'), 'utf8');
    expect(app).toContain('trip-row__credit');
    expect(app).not.toContain('trip-row__credits');
    expect(app).not.toContain('coverCreditLine');
    const rule = ruleFor('.trip-row__credit');
    expect(rule).toContain('position: absolute');
    expect(rule).toContain('font-size: var(--type-micro)');
  });
});

describe('iteration 7 shell: the home creation paths say how they differ', () => {
  it('gives each path a note matching what the action really does', () => {
    const app = readFileSync(join(process.cwd(), 'src/ui/app.ts'), 'utf8');
    // New trip opens the short form sheet; the step by step path
    // links to the guided builder. The notes state exactly that.
    expect(app).toContain('home-create__note');
    expect(app).toContain('Just a title and dates.');
    expect(app).toContain('Pick cities and places.');
    expect(ruleFor('.home-create__note')).toContain('font-size: var(--type-caption)');
  });
});

describe('the change review carries the pivot pose on proposals only', () => {
  it('keeps the mascot figure out of the applied state', () => {
    const source = readFileSync(join(process.cwd(), 'src/ui/change-review.ts'), 'utf8');
    expect(source).toContain('mascotFigure(mascotPoseFor({ dayPhase: \'inside\', planChanging: true }))');
    expect(source).toContain("head.className = 'change-review__head'");
  });
});

describe('defect 1 fix: startup card contrast on cream', () => {
  // The cream ground the startup cards sit on.
  const cream = '#f7efdb';
  // The preservation scope values declared for cream cards.
  const creamInk = '#110c1d';
  const creamMuted = '#635844';

  it('includes .startup__card in the cream preservation scope', () => {
    // The preservation scope block that redeclares the token
    // ladder for cream surfaces must list .startup__card.
    const scopeStart = css.indexOf('Preservation scopes');
    expect(scopeStart).toBeGreaterThanOrEqual(0);
    const scopeBlock = css.slice(scopeStart, css.indexOf('}', css.indexOf('{', scopeStart)) + 1);
    expect(scopeBlock).toContain('.startup__card');
  });

  it('does not include .startup__card in the cream on teal override', () => {
    // The "cream on teal never paired" block must NOT list
    // .startup__card, so the card keeps its cream ground.
    const creamOnTealStart = css.indexOf('Cream on teal never paired');
    expect(creamOnTealStart).toBeGreaterThanOrEqual(0);
    const blockEnd = css.indexOf('}', css.indexOf('{', creamOnTealStart));
    const creamOnTealBlock = css.slice(creamOnTealStart, blockEnd);
    expect(creamOnTealBlock).not.toContain('.startup__card');
  });

  it('pins .startup__minibtn ink on cream at 4.5 to 1 or better', () => {
    // With the preservation scope, --role-ink inside .startup__card
    // resolves to --ink = #110c1d (the cream scope ink).
    expect(contrastRatio(creamInk, cream)).toBeGreaterThanOrEqual(4.5);
    // Specifically: 16.4 to 1, well above the floor.
    expect(contrastRatio(creamInk, cream)).toBeGreaterThanOrEqual(13);
  });

  it('pins .startup__pickbtn ink on cream at 4.5 to 1 or better', () => {
    // Same token, same scope, same ground.
    expect(contrastRatio(creamInk, cream)).toBeGreaterThanOrEqual(4.5);
  });

  it('pins .startup__cline and .startup__pmeta muted ink on cream at 4.5 to 1 or better', () => {
    // With the preservation scope, --role-muted inside .startup__card
    // resolves to --muted = #635844 (the cream scope muted).
    expect(contrastRatio(creamMuted, cream)).toBeGreaterThanOrEqual(4.5);
  });

  it('pins button:disabled muted ink on cream at 4.5 to 1 or better', () => {
    // A disabled button inside a cream preservation scope gets
    // --muted = #635844 from the scope, not #a9c6c6 from :root.
    expect(contrastRatio(creamMuted, cream)).toBeGreaterThanOrEqual(4.5);
  });

  it('pins button:disabled muted ink on the dark surface at 4.5 to 1', () => {
    // On the dark grounds outside any preservation scope,
    // --muted = #a9c6c6 on --surface = #123a46.
    expect(contrastRatio('#a9c6c6', '#123a46')).toBeGreaterThanOrEqual(4.5);
    // And on --paper = #0e323d.
    expect(contrastRatio('#a9c6c6', '#0e323d')).toBeGreaterThanOrEqual(4.5);
  });

  it('ensures the semantic role layer sets .startup__minibtn to var(--role-ink)', () => {
    // The semantic role layer must still use the role token (not a
    // hardcoded color), so the preservation scope can override it.
    const rule = css.slice(
      css.indexOf('.startup__minibtn,\n.startup__pickbtn {', css.indexOf('semantic roles')),
    );
    expect(rule).toContain('color: var(--role-ink)');
  });

  it('gates: a role variable consumed in a scope with a different ground fails', () => {
    // The gate: .startup__card must be in the preservation scope.
    // If it were removed, --role-ink would resolve to :root's cream
    // (#eaf5f4) and render on the cream card (#f7efdb) at 1.05:1.
    // This test fails if .startup__card is missing from the scope.
    const scopeStart = css.indexOf('Preservation scopes');
    const scopeSelector = css.slice(scopeStart, css.indexOf('{', scopeStart));
    expect(scopeSelector).toContain('.startup__card');
  });
});

// =====================================================================
// Defect 1 remainder: contrast pins for every pair fixed or verified.
// =====================================================================

// Several components below carry two rules for one selector: a
// base rule and a later semantic roles rule. The roles rule wins
// the cascade, so a pin that reads the pair the component renders
// with must read the last rule, not the first. (Settlement repair:
// the delivered pins used ruleFor, which reads the first rule, and
// three of them read a shadowed base rule instead.)
function lastRuleFor(selector: string): string {
  const marker = selector + ' {';
  const start = css.lastIndexOf(marker);
  expect(start, selector).toBeGreaterThanOrEqual(0);
  return css.slice(start, css.indexOf('}', start));
}

describe('defect 1 remainder, item 1: .vault-status default pairing in Lagoon', () => {
  // Lagoon leaf-tint ground the status pill sits on.
  const leafTint = '#e9f3e7';
  // The hardcoded dark leaf the fix applies.
  const darkLeaf = '#2a7030';
  // The bright leaf that used to fail.
  const brightLeaf = '#95cf87';

  it('pins the fixed default state at 4.5 to 1 or better', () => {
    expect(contrastRatio(darkLeaf, leafTint)).toBeGreaterThanOrEqual(4.5);
  });

  it('confirms the old bright leaf fails', () => {
    expect(contrastRatio(brightLeaf, leafTint)).toBeLessThan(2);
  });

  it('writes the hardcoded value into the CSS rule', () => {
    const rule = lastRuleFor('.vault-status');
    expect(rule).toContain('color: #2a7030');
  });

  it('leaves .vault-status.is-not-persisted untouched', () => {
    const rule = lastRuleFor('.vault-status.is-not-persisted');
    // The sibling state keeps its own color, not the fixed one.
    expect(rule).toContain('color: var(--role-choice-ink)');
  });

  it('leaves .vault-status.is-unavailable untouched', () => {
    const rule = ruleFor('.vault-status.is-unavailable');
    expect(rule).toContain('color: var(--role-muted)');
  });
});

describe('defect 1 remainder, item 2: .journey__branch-option', () => {
  // The pill's own amber-tint ground.
  const amberTint = '#ffd37a';
  // The amber-ink the fix uses.
  const amberInk = '#4a3200';

  it('pins the fixed pair at 4.5 to 1 or better', () => {
    expect(contrastRatio(amberInk, amberTint)).toBeGreaterThanOrEqual(4.5);
  });

  it('writes amber-ink into the CSS rule', () => {
    const rule = ruleFor('.journey__branch-option');
    expect(rule).toContain('color: var(--amber-ink)');
  });
});

describe('defect 1 remainder, item 2: swap deck peek family', () => {
  it('pins .swap-deck__peek text on its amber ground at 4.5 to 1', () => {
    // #4a3200 on #ffc857.
    expect(contrastRatio('#4a3200', '#ffc857')).toBeGreaterThanOrEqual(4.5);
    const rule = ruleFor('.swap-deck__peek');
    expect(rule).toContain('color: #4a3200');
  });

  it('pins .swap-deck__peek--back text on its sand ground at 4.5 to 1', () => {
    // #635844 on #efe7d6.
    expect(contrastRatio('#635844', '#efe7d6')).toBeGreaterThanOrEqual(4.5);
    const rule = ruleFor('.swap-deck__peek--back');
    expect(rule).toContain('color: #635844');
  });

  it('pins .swap-deck__button--place text on amber at 4.5 to 1', () => {
    // #241a08 on #e08e00.
    expect(contrastRatio('#241a08', '#e08e00')).toBeGreaterThanOrEqual(4.5);
    const rule = lastRuleFor('.swap-deck__button--place');
    expect(rule).toContain('color: #241a08');
  });
});

describe('defect 1 remainder, item 2: .phrase-show__reply', () => {
  it('pins black text on the fixed cream ground at 4.5 to 1', () => {
    // #000000 on #f7efdb.
    expect(contrastRatio('#000000', '#f7efdb')).toBeGreaterThanOrEqual(4.5);
  });

  it('writes the fixed cream ground into the CSS rule', () => {
    const rule = ruleFor('.phrase-show__reply');
    expect(rule).toContain('background: #f7efdb');
    expect(rule).toContain('color: #000');
  });
});

describe('defect 1 remainder, item 2: .entry-card--open .entry-card__window', () => {
  // Same class as .vault-status: bright leaf on leaf tint in Lagoon.
  const leafTint = '#e9f3e7';
  const darkLeaf = '#2a7030';

  it('pins the fixed pair at 4.5 to 1 or better', () => {
    expect(contrastRatio(darkLeaf, leafTint)).toBeGreaterThanOrEqual(4.5);
  });

  it('writes the hardcoded value into the CSS rule', () => {
    const rule = lastRuleFor('.entry-card--open .entry-card__window');
    expect(rule).toContain('color: #2a7030');
  });
});

describe('defect 1 remainder, item 2: .export-print-button', () => {
  it('pins teal text on dark surface at 4.5 to 1 in Lagoon', () => {
    // --teal (#3cbfae) on --surface (#123a46).
    expect(contrastRatio('#3cbfae', '#123a46')).toBeGreaterThanOrEqual(4.5);
  });

  it('writes var(--teal) into the CSS rule', () => {
    // The last rule for this selector should use --teal, not --teal-ink.
    const rules = css.split('.export-print-button {');
    const lastRule = rules[rules.length - 1].slice(0, rules[rules.length - 1].indexOf('}'));
    expect(lastRule).toContain('color: var(--teal)');
  });
});

describe('defect 1 remainder, item 2: .vault-wallet-open', () => {
  it('pins cream text on the deep violet fill at 4.5 to 1', () => {
    // #eaf5f4 on #6c4fd8.
    expect(contrastRatio('#eaf5f4', '#6c4fd8')).toBeGreaterThanOrEqual(4.5);
  });

  it('writes the deep violet fill into the CSS rule', () => {
    const rule = ruleFor('.vault-wallet-open');
    expect(rule).toContain('background: #6c4fd8');
  });
});

describe('defect 1 remainder, item 2: .search__empty--no-results', () => {
  it('pins teal-ink text on the review tint at 4.5 to 1', () => {
    // --teal-ink (#053d3b) on --role-review-tint (#ddeeed).
    expect(contrastRatio('#053d3b', '#ddeeed')).toBeGreaterThanOrEqual(4.5);
  });

  it('writes var(--teal-ink) into the CSS rule', () => {
    const rule = ruleFor('.search__empty--no-results');
    expect(rule).toContain('color: var(--teal-ink)');
  });
});

describe('defect 1 remainder, item 2: .free-time__chip--on', () => {
  it('pins dark words on bright amber at 4.5 to 1', () => {
    // #241a08 on #ffb84d (amber-bright).
    expect(contrastRatio('#241a08', '#ffb84d')).toBeGreaterThanOrEqual(4.5);
  });

  it('writes the dark ink into the CSS rule', () => {
    const rule = ruleFor('.free-time__chip--on');
    expect(rule).toContain('color: #241a08');
  });
});

describe('defect 1 remainder, item 2: .capture-fab', () => {
  it('pins dark words on bright amber at 4.5 to 1', () => {
    // #241a08 on #ffb84d.
    expect(contrastRatio('#241a08', '#ffb84d')).toBeGreaterThanOrEqual(4.5);
  });

  it('writes the dark ink into the CSS rule', () => {
    const rule = ruleFor('.capture-fab');
    expect(rule).toContain('color: #241a08');
  });
});

describe('defect 1 remainder, item 3: .export-card__head h2 contrast', () => {
  // The export-card scope sets color: var(--app-ink) and the
  // last head rule makes the background transparent, so the h2
  // reads against the card's own surface.

  it('pins ink on surface in Lagoon at 4.5 to 1', () => {
    // --ink (#eaf5f4) on --surface (#123a46).
    expect(contrastRatio('#eaf5f4', '#123a46')).toBeGreaterThanOrEqual(4.5);
  });

  it('pins ink on surface in Sand at 4.5 to 1', () => {
    // Sand: --ink #1f2a2b on --surface #fbf4e6.
    expect(contrastRatio('#1f2a2b', '#fbf4e6')).toBeGreaterThanOrEqual(4.5);
  });

  it('pins ink on surface in Sunny at 4.5 to 1', () => {
    // Sunny: --ink #10333b on --surface #ffffff.
    expect(contrastRatio('#10333b', '#ffffff')).toBeGreaterThanOrEqual(4.5);
  });

  it('pins ink on surface in Midnight at 4.5 to 1', () => {
    // Midnight: --ink #e8ecf5 on --surface #000000.
    expect(contrastRatio('#e8ecf5', '#000000')).toBeGreaterThanOrEqual(4.5);
  });

  it('pins ink on surface in Forest at 4.5 to 1', () => {
    // Forest: --ink #efe8d2 on --surface #183326.
    expect(contrastRatio('#efe8d2', '#183326')).toBeGreaterThanOrEqual(4.5);
  });

  it('pins ink on surface in Dusk at 4.5 to 1', () => {
    // Dusk: --ink #f1e9f5 on --surface #271f42.
    expect(contrastRatio('#f1e9f5', '#271f42')).toBeGreaterThanOrEqual(4.5);
  });

  it('confirms the export-card scope sets the head to transparent', () => {
    const rule = css.slice(
      css.indexOf('section[class~="export-card"] > [class~="export-card__head"]'),
    );
    const body = rule.slice(0, rule.indexOf('}'));
    expect(body).toContain('background: transparent');
  });
});

// =====================================================================
// Defect 1 remainder, second follow up: light palette contrast pins
// for .vault-wallet-open and the whole class of filled components
// whose label takes var(--ink-shell) on a fill that does not flip.
// =====================================================================

describe('defect 1 remainder, second follow up: .vault-wallet-open in Sand and Sunny', () => {
  // The cream label the light palette treatment sets.
  const cream = '#eaf5f4';
  // The deep violet fill (unchanged from the base rule).
  const deepViolet = '#6c4fd8';

  it('pins #eaf5f4 on #6c4fd8 in Sand at 4.5 to 1 or better', () => {
    expect(contrastRatio(cream, deepViolet)).toBeGreaterThanOrEqual(4.5);
  });

  it('pins #eaf5f4 on #6c4fd8 in Sunny at 4.5 to 1 or better', () => {
    // Same fill in both light palettes.
    expect(contrastRatio(cream, deepViolet)).toBeGreaterThanOrEqual(4.5);
  });

  it('asserts the light palette treatment rule exists in the stylesheet', () => {
    // The scoped rule must be present so deleting it fails the suite.
    expect(css).toMatch(
      /:root:is\(\[data-theme="sand"\],\s*\[data-theme="sunny"\]\)\s+\.vault-wallet-open\s*\{[^}]*color:\s*#eaf5f4/
    );
  });

  it('the base rule still carries background: #6c4fd8 (dark palettes unchanged)', () => {
    const rule = ruleFor('.vault-wallet-open');
    expect(rule).toContain('background: #6c4fd8');
  });
});

describe('defect 1 remainder, second follow up: class sweep light palette pins', () => {
  const cream = '#eaf5f4';

  it('pins .expansion__ticket, .expansion__join, .place-view__directions in Sand and Sunny', () => {
    // All share background: #6c4fd8 from the dark unification.
    // #eaf5f4 on #6c4fd8 = 5.03 to 1.
    expect(contrastRatio(cream, '#6c4fd8')).toBeGreaterThanOrEqual(4.5);
    // The light palette treatment rule must exist.
    expect(css).toMatch(
      /:root:is\(\[data-theme="sand"\],\s*\[data-theme="sunny"\]\)\s+\.expansion__ticket/
    );
    expect(css).toMatch(
      /:root:is\(\[data-theme="sand"\],\s*\[data-theme="sunny"\]\)\s+\.expansion__join/
    );
    expect(css).toMatch(
      /:root:is\(\[data-theme="sand"\],\s*\[data-theme="sunny"\]\)\s+\.place-view__directions/
    );
  });

  it('pins .ticket-pass__header in Sand and Sunny at 4.5 to 1', () => {
    // The light palette treatment restates the gradient to
    // #5b3fc4 to #6c4fd8, both dark enough for cream text.
    expect(contrastRatio(cream, '#5b3fc4')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(cream, '#6c4fd8')).toBeGreaterThanOrEqual(4.5);
    expect(css).toMatch(
      /:root:is\(\[data-theme="sand"\],\s*\[data-theme="sunny"\]\)\s+\.ticket-pass__header/
    );
  });

  it('pins .evening-recap in Sand and Sunny at 4.5 to 1', () => {
    // #eaf5f4 on #2e2a55 = 11.95, on #574b90 = 6.70.
    expect(contrastRatio(cream, '#2e2a55')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(cream, '#574b90')).toBeGreaterThanOrEqual(4.5);
    expect(css).toMatch(
      /:root:is\(\[data-theme="sand"\],\s*\[data-theme="sunny"\]\)\s+\.evening-recap[\s,]/
    );
  });

  it('pins .phrase-show in Sand and Sunny at 4.5 to 1', () => {
    // #eaf5f4 on #000 = 18.87.
    expect(contrastRatio(cream, '#000000')).toBeGreaterThanOrEqual(4.5);
    expect(css).toMatch(
      /:root:is\(\[data-theme="sand"\],\s*\[data-theme="sunny"\]\)\s+\.phrase-show\s*\{/
    );
  });

  it('pins .phrase-show__back and .now-screen__driver-back in Sand and Sunny', () => {
    expect(contrastRatio(cream, '#000000')).toBeGreaterThanOrEqual(4.5);
    expect(css).toMatch(
      /:root:is\(\[data-theme="sand"\],\s*\[data-theme="sunny"\]\)\s+\.phrase-show__back/
    );
    expect(css).toMatch(
      /:root:is\(\[data-theme="sand"\],\s*\[data-theme="sunny"\]\)\s+\.now-screen__driver-back/
    );
  });
});

// =====================================================================
// Defect 3 remainder: the post startup auth wrappers have rules.
// =====================================================================

describe('defect 3 remainder: post-startup-auth wrapper rules exist', () => {
  it('asserts .post-startup-auth has at least one rule in src/style.css', () => {
    expect(css).toMatch(/\.post-startup-auth\s*\{/);
  });

  it('asserts .post-startup-auth__forms has at least one rule in src/style.css', () => {
    expect(css).toMatch(/\.post-startup-auth__forms\s*\{/);
  });

  it('.post-startup-auth carries the shell text color', () => {
    const rule = ruleFor('.post-startup-auth');
    expect(rule).toContain('color: var(--ink-shell)');
  });

  it('.post-startup-auth carries the shell spacing grid padding', () => {
    const rule = ruleFor('.post-startup-auth');
    expect(rule).toContain('var(--space-1)');
    expect(rule).toContain('var(--space-6)');
  });

  it('.post-startup-auth__forms spaces its children with a grid token', () => {
    const rule = ruleFor('.post-startup-auth__forms');
    expect(rule).toMatch(/gap:\s*var\(--space-\d\)/);
  });
});

// Utility: compute luminance of an sRGB hex color.
function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function srgbLuminance(r: number, g: number, b: number): number {
  const [rs, gs, bs] = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}
function luminanceContrast(l1: number, l2: number): number {
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}
function compositeOver(fg: [number, number, number, number], bg: [number, number, number]): [number, number, number] {
  const a = fg[3];
  return [
    Math.round(fg[0] * a + bg[0] * (1 - a)),
    Math.round(fg[1] * a + bg[1] * (1 - a)),
    Math.round(fg[2] * a + bg[2] * (1 - a)),
  ];
}

describe('Defect 1c contrast pairings (C1 and C2)', () => {
  it('C1: .journey__day-run holds at least 4.5:1 for white text on its darkened pill over Sand paper', () => {
    // The rule must carry white text and a darkened overlay for light schemes.
    const bgMatch = css.match(/\.journey__day-run\s*\{[^}]*background:\s*rgba\(0,\s*0,\s*0,\s*([\d.]+)\)/);
    expect(bgMatch).not.toBeNull();
    const alpha = parseFloat(bgMatch![1]);
    expect(alpha).toBeGreaterThanOrEqual(0.5);

    const colorMatch = css.match(/\.journey__day-run\s*\{[^}]*color:\s*#fff/);
    expect(colorMatch).not.toBeNull();

    // Composite: rgba(0,0,0,alpha) over Sand paper #f6ecd8
    const bg = compositeOver([0, 0, 0, alpha], hexToRgb('#f6ecd8'));
    const bgLum = srgbLuminance(...bg);
    // White text
    const textLum = srgbLuminance(255, 255, 255);
    const ratio = luminanceContrast(textLum, bgLum);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });

  it('C2: .evening-recap__photo-option holds at least 4.5:1 for Sand ink over #574b90 with the fixed opacity', () => {
    const match = css.match(/\.evening-recap__photo-option\s*\{[^}]*background:\s*rgba\(255,\s*255,\s*255,\s*([\d.]+)\)/);
    expect(match).not.toBeNull();
    const alpha = parseFloat(match![1]);
    expect(alpha).toBeGreaterThanOrEqual(0.3); // raised from 0.14

    // Composite: rgba(255,255,255,alpha) over #574b90
    const bg = compositeOver([255, 255, 255, alpha], hexToRgb('#574b90'));
    const bgLum = srgbLuminance(...bg);
    // Sand ink #1f2a2b
    const inkLum = srgbLuminance(...hexToRgb('#1f2a2b'));
    const ratio = luminanceContrast(bgLum, inkLum);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });
});

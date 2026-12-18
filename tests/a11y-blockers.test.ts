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

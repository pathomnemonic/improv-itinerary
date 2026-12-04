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
    expect(app).toContain('Just a title and dates. Starts blank.');
    expect(app).toContain('Pick cities and places. Days laid out for you.');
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

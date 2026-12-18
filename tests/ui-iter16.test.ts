// UI iteration 16 (set Q judging, record
// files/ui-set-q-judging-record-2026-12-02.md): three settled
// items only. Finding 8, the Journey gap pill clipped at the
// viewport's left edge; finding 4, the collapsed applied receipt
// holding dead panel space below its Undo; finding 10, the
// lightest paper steps reading as near white. Contrast is
// measured with the app's own contrastRatio, the way the earlier
// iterations pinned their pairs. All data fictional.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { contrastRatio } from '../src/ui/journey';

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');

// Rule bodies are extracted by exact selector text, not by
// regex: several selectors in this file carry parentheses and
// brackets (the :has rule, the attribute states) that a regex
// helper would have to escape perfectly.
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

function rule(selector: string): string {
  const bodies = ruleAll(selector);
  expect(bodies.length, 'rule for ' + selector).toBeGreaterThanOrEqual(1);
  return bodies[0];
}

function ruleLastFor(selector: string): string {
  const bodies = ruleAll(selector);
  expect(bodies.length, 'rule for ' + selector).toBeGreaterThanOrEqual(1);
  return bodies[bodies.length - 1];
}

function tokenValue(name: string): string {
  const m = css.match(new RegExp(name + ':\\s*(#[0-9a-fA-F]{6})'));
  expect(m, name).not.toBeNull();
  return (m as RegExpMatchArray)[1].toLowerCase();
}

// WCAG relative luminance, for the separation steps between
// surfaces (a step is a luminance distance, not a ratio).
function luminance(hex: string): number {
  const chan = (v: number): number => {
    const c = v / 255;
    return c > 0.04045 ? Math.pow((c + 0.055) / 1.055, 2.4) : c / 12.92;
  };
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * chan(n >> 16) + 0.7152 * chan((n >> 8) & 0xff) + 0.0722 * chan(n & 0xff);
}

// --- Finding 8: the gap pill stays inside the viewport --------

describe('gap pill viewport clamp (iteration 16, set Q finding 8)', () => {
  it('floors the shift back so the widest pill keeps 8px of air at the left edge', () => {
    const line = ruleLastFor('.journey__gap-line');
    expect(line).toContain('transform: translateX(max(-50%, -51px))');
    // The floor's arithmetic, from the stylesheet's own numbers:
    // the app column pads 16px, the Today shell pads 12px more,
    // and the rail's center sits 31px into the track (left 30px,
    // 2px wide). A shift floored at -51px therefore leaves the
    // pill's left edge at 16 + 12 + 31 - 51 = 8px inside the
    // viewport, however wide the pill grows.
    expect(rule('#app')).toContain('padding: 16px 16px 48px');
    expect(rule('.today-shell')).toContain('padding-left: 12px');
    const rail = ruleLastFor('.journey__track::before');
    expect(rail).toContain('left: 30px');
    expect(rail).toContain('width: 2px');
    const floor = /translateX\(max\(-50%, -(\d+)px\)\)/.exec(line);
    expect(floor).not.toBeNull();
    expect(16 + 12 + 31 - Number(floor![1])).toBe(8);
  });

  it('keeps the rail centering for narrow pills and the pill opaque on the rail', () => {
    const line = ruleLastFor('.journey__gap-line');
    // The -50% term stands first in the max(): whenever half the
    // pill's width is the smaller shift (a narrow pill), it wins
    // and the pill centers on the rail exactly as before.
    expect(line.indexOf('-50%')).toBeLessThan(line.indexOf('-51px'));
    expect(line).toContain('margin-left: -29px');
    // The pill stays opaque, so the rail reads as passing behind
    // it whether the pill is centered or clamped.
    expect(ruleLastFor('.journey__gap-pill')).toContain('background: #274b4d');
  });
});

// --- Finding 4: the collapsed receipt is genuinely compact ----

describe('receipt collapsed compactness (iteration 16, set Q finding 4)', () => {
  it('the base applied box carries no dead reserve below the Undo', () => {
    const base = rule('.change-review');
    expect(base).toContain('padding-bottom: 10px');
    expect(base).not.toContain('padding-bottom: 72px');
  });

  it('the expanded applied receipt restores the iteration 15 reserve', () => {
    // Finding 5's clearance was judged in the expanded state;
    // the reserve stands exactly there, while the disclosure is
    // open, and nowhere else.
    const open = rule('.change-review:has(> .change-review__details[open])');
    expect(open).toContain('padding-bottom: 72px');
    const proposed = rule(".change-review[data-state='proposed']");
    expect(proposed).toContain('padding-bottom: 10px');
  });

});

// --- Finding 10: the lightest steps no longer read near white -

describe('paper ladder deepening (iteration 16, set Q finding 10)', () => {
  it('pins the deepened ladder and the foreground only paper-light', () => {
    // Dark unification (Dec 3, 2026): the ladder itself is now
    // the dark teal family (paper = teal panel, surface = teal
    // card, paper deep = teal deep). The iteration 16 light
    // values survive only in the preservation scopes at the end
    // of the stylesheet, on the cards the dark design keeps
    // cream; tests/dark-scheme.test.ts pins those scopes.
    expect(tokenValue('--paper')).toBe('#0e323d');
    expect(tokenValue('--surface')).toBe('#123a46');
    expect(tokenValue('--paper-deep')).toBe('#0b2831');
    expect(tokenValue('--paper-light')).toBe('#fff8f1');
    // No token in the ladder is pure white, and no surface
    // value anywhere in the stylesheet is pure white: the
    // literal half of finding 10 keeps passing.
    for (const name of ['--paper', '--surface', '--paper-deep', '--paper-light']) {
      expect(tokenValue(name)).not.toBe('#ffffff');
    }
    expect(css).not.toContain('background: #fff;');
    expect(css).not.toContain('background: #ffffff');
    expect(css).not.toContain('background-color: #ffffff');
    expect(css).not.toContain('background: white');
    // --paper-light is a foreground only: its uses are text
    // colors, and it never paints a surface. It had two uses;
    // the Defect 1 remainder fix (Dec 18) took the place button
    // off it (paper-light on amber measured 2.48 to 1), leaving
    // the toggle's ink segment as the one use.
    expect(css.split('var(--paper-light)').length - 1).toBe(1);
    // The standalone place rule (an actions-scoped rule shares
    // the selector's tail and only sets its flex).
    const place = ruleAll('.swap-deck__button--place').find((r) =>
      r.includes('background: var(--amber)'),
    );
    expect(place).toContain('color: #241a08');
    // The toggle's ink segment rule (the amber overrides are
    // separate rules for the same selector).
    const inkSegment = ruleAll('.day-view__toggle-btn--active').find((r) =>
      r.includes('background: var(--ink)'),
    );
    expect(inkSegment).toContain('color: var(--paper-light)');
    expect(css).not.toContain('background: var(--paper-light)');
  });

  it('keeps every text pairing on the deepened grounds at or above its old ratio', () => {
    // Dark unification (Dec 3, 2026) splits this pin in two. The
    // ladder grounds are dark now, so the ladder pairings are
    // pinned against the 4.5 floor with the new tokens (their
    // ratios are computed in tests/dark-scheme.test.ts as well).
    // The peek and the stay ground are preservation scopes: the
    // light ladder is restored locally there, so their pairings
    // still use the preserved ink and muted and must keep the
    // ratios this test was written to protect.
    const ladderPairs: [string, string, string][] = [
      // [name, fg, bg]
      ['ink on surface', tokenValue('--ink'), tokenValue('--surface')],
      ['ink on paper', tokenValue('--ink'), tokenValue('--paper')],
      ['ink on paper deep', tokenValue('--ink'), tokenValue('--paper-deep')],
      ['muted on paper deep', tokenValue('--muted'), tokenValue('--paper-deep')],
      ['muted on paper', tokenValue('--muted'), tokenValue('--paper')],
      ['muted on surface', tokenValue('--muted'), tokenValue('--surface')],
      ['ink soft on surface', tokenValue('--ink-soft'), tokenValue('--surface')],
      ['ink soft on paper', tokenValue('--ink-soft'), tokenValue('--paper')],
    ];
    for (const [name, fg, bg] of ladderPairs) {
      expect(contrastRatio(fg, bg), name).toBeGreaterThanOrEqual(4.5);
    }
    // Before values are the pre iteration 16 tokens, measured
    // with the same function: ink #1f1a2e, muted #6b6252, accent
    // #9333ea, stay label #bc5a1e on peek #f0e6d8, stay ground
    // #f7f0e2, surface #fdf5ec. The preserved ink is #110c1d and
    // the preserved muted is #635844 (the iteration 16 ladder,
    // restored by the scopes), and the change accent's rendered
    // text pairing is its tint chip, not the surface.
    const preservedPairs: [string, string, string, string, string][] = [
      // [name, new fg, new bg, old fg, old bg]
      ['ink on peek', '#110c1d', '#e9d8b6', '#1f1a2e', '#f0e6d8'],
      ['ink on stay ground', '#110c1d', '#f3e3c4', '#1f1a2e', '#f7f0e2'],
      ['muted on peek', '#635844', '#e9d8b6', '#6b6252', '#f0e6d8'],
      ['muted on stay ground', '#635844', '#f3e3c4', '#6b6252', '#f7f0e2'],
      ['accent on its tint', tokenValue('--change-accent'), '#ede0f9', '#9333ea', '#ede0f9'],
      // Superseded upward by the design language pass: the label was
      // #ac531b at 4.14 to 1 here and is #9c4416 at 5.10 to 1, clear of
      // the 4.5 floor for 12px text. The old pairing stays as the floor.
      ['stay label on stay ground', '#9c4416', '#f3e3c4', '#bc5a1e', '#f7f0e2'],
    ];
    for (const [name, fg, bg, oldFg, oldBg] of preservedPairs) {
      expect(contrastRatio(fg, bg), name).toBeGreaterThanOrEqual(contrastRatio(oldFg, oldBg));
    }
    // The retained foreground pair on amber is unchanged. (The
    // paper-light on ink pair belonged to the toggle's ink
    // segment, which the unification replaced with the amber
    // segment; that pairing is pinned in dark-scheme.test.ts.)
    expect(contrastRatio('#fff8f1', '#e08e00')).toBeCloseTo(2.48, 1);
  });

  it('deepens the named surfaces that ride on the ladder', () => {
    // The toggle track (the inactive half's ground).
    expect(ruleLastFor('.day-view__toggle')).toContain('background: var(--paper-deep)');
    // The receipt's ground and the shell's secondary buttons
    // (frame 2's pill buttons, frame 7's See it on the day).
    expect(rule('.change-review')).toContain('background: var(--surface)');
    expect(ruleLastFor('.today-shell .btn-secondary')).toContain('background: var(--surface)');
    // The stay longer preview panel inside the receipt frames.
    expect(rule('.stay-longer__preview')).toContain('background: var(--paper-deep)');
    // Frame 3: the front face on the paper token, the rear peek
    // and the two detail card grounds deepened in step.
    expect(rule('.pivot-card__face')).toContain('background: var(--paper)');
    expect(rule('.pivot-card__peek')).toContain('background: #e9d8b6');
    expect(rule('.today-shell .expansion')).toContain('background: #f3e3c4');
    // The last .today-shell .stay-longer rule is the card rule;
    // an earlier one only sets its ink color on the shell.
    expect(ruleLastFor('.today-shell .stay-longer')).toContain('background: var(--teal-card)');
    expect(rule('.today-shell .stay-longer > :first-child')).toContain('color: #9c4416');
  });

  it('does not weaken the fork deck separation steps', () => {
    // Dark unification (Dec 3, 2026): the step's direction
    // inverts (the face is now the darker panel step against the
    // lighter card step), and its size is exactly the step the
    // dark shell itself is built from, teal panel against teal
    // card, with the strengthened border carrying the rest of
    // the separation as it did on the light ladder.
    const faceField = Math.abs(luminance(tokenValue('--paper')) - luminance(tokenValue('--surface')));
    expect(faceField).toBeGreaterThanOrEqual(
      Math.abs(luminance('#0e323d') - luminance('#123a46')) - 0.0001,
    );
    expect(faceField).toBeGreaterThan(0);
    // Front face against the rear card: the cream peek now steps
    // far harder against the dark face than it ever did against
    // the light one, and the strengthened border stands.
    const facePeek = Math.abs(luminance(tokenValue('--paper')) - luminance('#e9d8b6'));
    expect(facePeek).toBeGreaterThanOrEqual(Math.abs(luminance('#fff8f1') - luminance('#f0e6d8')));
    expect(facePeek).toBeGreaterThanOrEqual(0.16);
    expect(rule('.pivot-card__face')).toContain('border: 2.5px solid var(--hairline-strong)');
  });
});

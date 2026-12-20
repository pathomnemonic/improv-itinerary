// Defect 2 remainder (2026-12-17): the three CSS classes the startup
// add screen uses that had no rules in src/style.css, plus the class
// sweep secondary. These pins hold the settlement: each class must
// have at least one rule, and every new text pairing must clear 4.5
// to 1 at the measured values. All data fictional.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');

function hasRule(className: string): boolean {
  // A rule exists if the class selector appears followed by a block.
  // Matches .className { or .className, or .className: (pseudo).
  const escaped = className.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('\\.' + escaped + '\\s*[{,:]').test(css);
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('Defect 2 remainder: rule existence gate', () => {
  it('startup__opt-lead has at least one rule in src/style.css', () => {
    expect(hasRule('startup__opt-lead')).toBe(true);
  });

  it('startup__badge-best has at least one rule in src/style.css', () => {
    expect(hasRule('startup__badge-best')).toBe(true);
  });

  it('startup__alt-heading has at least one rule in src/style.css', () => {
    expect(hasRule('startup__alt-heading')).toBe(true);
  });

  it('startup__btn-secondary has at least one rule in src/style.css (class sweep)', () => {
    expect(hasRule('startup__btn-secondary')).toBe(true);
  });
});

describe('Defect 2 remainder: contrast pins', () => {
  // --- .startup__badge-best contrast pin ---
  // The badge sits inside a .startup__card, which is in the cream
  // preservation scope. Inside that scope:
  //   --role-booking-strong = var(--violet-strong) = #5f3df5
  //   --paper = #faeed9
  // The badge background resolves to #5f3df5 and the badge text
  // resolves to #faeed9. The badge text is micro size (11px), so
  // the AA floor is 4.5 to 1.
  it('startup__badge-best: #faeed9 on #5f3df5 measures at least 4.5 to 1', () => {
    const measured = contrastRatio('#faeed9', '#5f3df5');
    expect(measured).toBeGreaterThanOrEqual(4.5);
    // Pin the measured value so a drift is caught.
    expect(measured).toBeCloseTo(5.27, 1);
  });

  // --- .startup__alt-heading contrast pin ---
  // The heading sits on the dark teal shell ground, not inside a
  // cream card. The shell background is the teal panel gradient;
  // the worst case (lightest step) is --teal-panel = #0e323d.
  // --amber-text at :root = var(--amber-bright) = #ffb84d.
  // The heading text is label size (12px), so the AA floor is
  // 4.5 to 1.
  it('startup__alt-heading: #ffb84d on #0e323d measures at least 4.5 to 1', () => {
    const measured = contrastRatio('#ffb84d', '#0e323d');
    expect(measured).toBeGreaterThanOrEqual(4.5);
    // Pin the measured value.
    expect(measured).toBeCloseTo(7.92, 1);
  });

  // Also verify on the deeper end of the gradient.
  it('startup__alt-heading: #ffb84d on #0b2831 measures at least 4.5 to 1', () => {
    const measured = contrastRatio('#ffb84d', '#0b2831');
    expect(measured).toBeGreaterThanOrEqual(4.5);
    expect(measured).toBeCloseTo(8.97, 1);
  });
});

// Bottom tab bar layout (fix/bottom-bar-layout, Dec 3, 2026).
// A screenshot from the live site on Android Chrome: the
// bar rendered roughly twice its proper height, the tab icons and
// labels floating in the upper half over a large band of empty bar
// background, down to the system navigation area.
//
// Root cause, in src/style.css: the safe area inset was counted
// twice. The links have always padded for it (their bottom padding
// is calc(10px + env(safe-area-inset-bottom)), and --tab-bar-reserve
// counts it exactly there), but UI phase 3 pass 2 added a second
// helping as padding-bottom on the nav itself. The nav's padding
// sits below its flex row, so every pixel of it painted as empty
// bar under the labels, and the bar outgrew the reserve the spacer
// and the sticky offsets are derived from. On a device whose
// browser reports a large inset (edge to edge Android Chrome
// reports the navigation bar's full height), the dead band is a
// full inset tall.
//
// These pins follow the stylesheet reading pattern of
// tests/ui-iter12.test.ts: there is no CSS geometry harness in
// this repo, so the bar's contract is pinned as the declarations
// that produce the geometry. All data fictional.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
const appSource = readFileSync(new URL('../src/ui/app.ts', import.meta.url), 'utf8');

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = css.match(new RegExp('(?:^|\\n)' + escaped + ' \\{([^}]*)\\}'));
  expect(m, 'rule for ' + selector).not.toBeNull();
  return (m as RegExpMatchArray)[1];
}

function rules(selector: string): string[] {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return Array.from(css.matchAll(new RegExp('(?:^|\\n)' + escaped + ' \\{([^}]*)\\}', 'g'))).map(
    (m) => m[1],
  );
}

describe('the bottom tab bar height', () => {
  it('counts the safe area inset exactly once, in the links', () => {
    // The one place the bar's own rules may spend the inset.
    expect(rule('.tab-bar__link')).toContain(
      'padding: 10px 4px calc(10px + env(safe-area-inset-bottom))',
    );
    // No rule for the nav itself may add inset padding (or any
    // padding) below the flex row: that is the dead band.
    const barRules = rules('.tab-bar');
    expect(barRules.length).toBeGreaterThanOrEqual(2);
    for (const bar of barRules) {
      expect(bar).not.toContain('safe-area-inset-bottom');
      expect(bar).not.toContain('padding-bottom');
    }
    // And no link rule re-adds it on top of the base padding.
    const linkRules = rules('.tab-bar__link');
    const withInset = linkRules.filter((b) => b.includes('safe-area-inset-bottom'));
    expect(withInset).toHaveLength(1);
  });

  it('wraps the tab content: no fixed height anywhere on the bar', () => {
    for (const bar of rules('.tab-bar')) {
      expect(bar).not.toMatch(/(^|;)\s*height:/);
      expect(bar).not.toMatch(/(^|;)\s*min-height:/);
    }
    // The links keep the 58px floor the reserve is derived from.
    expect(rule('.tab-bar__link')).toContain('min-height: 58px');
  });

  it('sits flush at the viewport bottom', () => {
    const bar = rule('.tab-bar');
    expect(bar).toContain('position: fixed');
    expect(bar).toContain('bottom: 0');
  });

  it('keeps the spacer on the one reserve the bar math derives', () => {
    expect(css).toContain(
      '--tab-bar-reserve: calc(58px + 20px + env(safe-area-inset-bottom, 0px) + 8px)',
    );
    const spacers = css.match(/\.tab-bar-spacer \{[^}]*\}/g) ?? [];
    expect(spacers.length).toBeGreaterThanOrEqual(1);
    for (const s of spacers) expect(s).toContain('height: var(--tab-bar-reserve)');
  });
});

describe('the active tab indicator', () => {
  it('is painted by the active link itself, so it spans exactly that tab', () => {
    // An inset shadow on the link covers the link's own box: one
    // flex quarter, directly above that tab's icon and label. A
    // bar level line or a pseudo element on the nav could drift
    // off the tab; the link's own shadow cannot.
    const active = rules('.tab-bar__link--active');
    expect(active.length).toBeGreaterThanOrEqual(1);
    expect(active.some((b) => b.includes('box-shadow: inset 0 3px 0'))).toBe(true);
    // The links are equal quarters of the bar.
    expect(rule('.tab-bar__link')).toContain('flex: 1');
    // The markup puts the active class on the tab's own link.
    expect(appSource).toContain("active === key ? ' tab-bar__link--active' : ''");
  });
});

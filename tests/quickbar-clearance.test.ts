// Quickbar clearance contract (quickbar overlap fix, UI phase 2
// follow-up). Set B captures 19 (today journey) and 68 (stay longer
// preview) still showed content covered by the sticky Today
// quickbar after the phase 2 pass. Diagnosis: the bar is an
// in-flow sticky overlay (top: 0, z-index 40, opaque ground) and
// the only sticky rule in the stylesheet; there are no sticky
// elements inside the journey for it to collide with. The phase 2
// pass put scroll margin on six named containers, but the
// elements actually brought to the top of the viewport in the two
// shots were not among them: shot 19's scroll target was the
// #today-journey mount wrapper and shot 68's was the change
// review card inside .stay-longer__preview inside an .expansion
// in #today-next-detail, none of which carried any clearance, so
// they landed at the viewport top, under the bar. This file pins
// the completed contract mechanically:
//   (a) one variable, --quickbar-clearance, defined once in :root,
//       and the html scroll padding, every scroll margin, and any
//       sticky offset a journey element may take all draw from it;
//   (b) the variable's value still matches the bar's real height
//       math (2px + 2px padding, a 24px button at caption scale,
//       2px of border; compacted from 50px in iteration 4 item 8),
//       plus a gap;
//   (c) every Today mount wrapper and inline reading target is in
//       the scroll margin group, including the two shot elements'
//       containers;
//   (d) the rendered markup still carries the classes and ids the
//       CSS keys on.
// On the pre-fix stylesheet every one of (a), (b) and (c) fails:
// there was no variable, the values were literals, and the group
// named only six containers.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { mount as mountJourney } from '../src/ui/journey';
import { renderChangeReview } from '../src/ui/change-review';
import type { ChangeReview } from '../src/core/change-review';
import type { Day, Item } from '../src/core/types';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

const css = readFileSync(join(process.cwd(), 'src/style.css'), 'utf8');
const appSource = readFileSync(join(process.cwd(), 'src/ui/app.ts'), 'utf8');

function ruleFor(selector: string): string {
  const start = css.indexOf(selector + ' {');
  expect(start, selector).toBeGreaterThanOrEqual(0);
  return css.slice(start, css.indexOf('}', start));
}

function variableValue(name: string): number {
  const match = new RegExp(name + ':\\s*(\\d+(?:\\.\\d+)?)px\\s*;').exec(css);
  expect(match, name).not.toBeNull();
  return Number(match![1]);
}

function findByClass(root: FakeElement, cls: string): FakeElement[] {
  const found: FakeElement[] = [];
  const walk = (el: FakeElement): void => {
    if (el.className.split(/\s+/).includes(cls)) found.push(el);
    for (const child of el.children) walk(child);
  };
  walk(root);
  return found;
}

describe('quickbar clearance: one variable, used everywhere', () => {
  it('defines the bar height and the clearance once, clearance = height + gap', () => {
    const height = variableValue('--quickbar-height');
    const clearance = variableValue('--quickbar-clearance');
    // 60 since iteration 6 grew the bottom padding to 12px so the
    // bar's solid ground closes under the buttons (44 button row +
    // 2 top + 12 bottom padding + 1 + 1 border). It was 50 since
    // the iteration 5 accessibility pass raised the button row to
    // the 44px tap floor; before that the row was 24px and this
    // was 30.
    expect(height).toBe(60);
    expect(clearance).toBeGreaterThanOrEqual(height + 14);
    // Defined exactly once each, so no later rule can quietly
    // redefine the geometry the rest of the file draws from.
    expect(css.match(/--quickbar-height:/g)).toHaveLength(1);
    expect(css.match(/--quickbar-clearance:/g)).toHaveLength(1);
  });

  it('the html scroll padding draws from the variable', () => {
    expect(ruleFor('html')).toContain('scroll-padding-top: var(--quickbar-clearance)');
  });

  it('every scroll padding and scroll margin in the file draws from the variable', () => {
    const declarations = css.match(/scroll-(?:padding|margin)-top:[^;}]+/g) ?? [];
    expect(declarations.length).toBeGreaterThanOrEqual(2);
    for (const declaration of declarations) {
      expect(declaration).toContain('var(--quickbar-clearance)');
    }
  });

  it('any sticky rule a journey element takes offsets by the clearance, and the bar sticks at 0', () => {
    // Split the stylesheet into selector { body } rules and audit
    // every sticky one: the quickbar itself sticks at top: 0, and
    // anything journey-scoped that ever becomes sticky must dock
    // below the bar by the clearance, never at 0 under it.
    const rules = css.match(/[^{}]+\{[^{}]*\}/g) ?? [];
    const sticky = rules.filter((rule) => rule.includes('position: sticky'));
    expect(sticky.length).toBeGreaterThanOrEqual(1);
    for (const rule of sticky) {
      const selector = rule.slice(0, rule.indexOf('{'));
      if (selector.includes('.today-quickbar')) {
        expect(rule).toContain('top: 0');
      } else if (selector.includes('journey')) {
        expect(rule).toContain('top: var(--quickbar-clearance)');
      }
    }
    expect(ruleFor('.today-quickbar')).toContain('position: sticky');
    expect(ruleFor('.today-quickbar')).toContain('z-index: 40');
  });
});

describe('quickbar clearance: the value matches the bar as built', () => {
  it('padding, border and button min-height still sum to the declared bar height', () => {
    const bar = ruleFor('.today-quickbar');
    const padding = /padding:\s*([^;]+);/.exec(bar);
    expect(padding).not.toBeNull();
    const parts = (padding![1].match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
    // Shorthand: one value is every side; three values are top,
    // sides, bottom. The bar's vertical padding is top + bottom:
    // 2px over the buttons, 12px under them since iteration 6,
    // when the breathing room moved inside the bar's solid ground
    // (see the boundary test below).
    const paddingVertical = parts.length >= 3 ? parts[0] + parts[2] : (parts[0] ?? 0) * 2;
    const border = /border:\s*(\d+(?:\.\d+)?)px/.exec(bar);
    expect(border).not.toBeNull();
    const borderVertical = Number(border![1]) * 2;
    const button = ruleFor('.today-quickbar__btn');
    const minHeight = /min-height:\s*(\d+(?:\.\d+)?)px/.exec(button);
    expect(minHeight).not.toBeNull();
    const built = paddingVertical + borderVertical + Number(minHeight![1]);
    expect(built).toBe(60);
    expect(built).toBe(variableValue('--quickbar-height'));
    expect(variableValue('--quickbar-clearance')).toBeGreaterThanOrEqual(built + 14);
  });

  it('the bar bottom boundary is solid ground, never a transparent margin', () => {
    // Iteration 6, set G frame 19: the Up Next card's Done and More
    // controls showed clipped through the bar's transparent 10px
    // bottom margin, inside the strip's own footprint. The margin
    // is gone; the space under the buttons is the bar's own padded,
    // backgrounded box, closed by a firmer bottom border.
    const bar = ruleFor('.today-quickbar');
    expect(bar).toContain('margin: 2px 0 0');
    expect(bar).toContain('padding: 2px 2px 12px');
    expect(bar).toContain('border-bottom: 1px solid rgba(244, 236, 212, 0.34)');
    expect(bar).toContain('background: var(--teal-deep)');
  });
});

describe('quickbar clearance: every Today reading target carries it', () => {
  const groupStart = css.indexOf('.today-shell,');
  const group = groupStart >= 0 ? css.slice(groupStart, css.indexOf('}', groupStart)) : '';

  it('the scroll margin group exists and draws from the variable', () => {
    expect(groupStart).toBeGreaterThanOrEqual(0);
    expect(group).toContain('scroll-margin-top: var(--quickbar-clearance)');
  });

  it('covers the mount wrappers the Today view renders into', () => {
    // These ids are the divs app.ts renders the Today sections
    // into; they, not their inner components, are what a scroll
    // into view call names. Shot 19 targeted #today-journey.
    for (const id of [
      '#today-behind',
      '#today-jit',
      '#today-next-detail',
      '#today-journey',
      '#today-decks',
      '#today-checks',
      '#today-recap',
      '#today-pack',
      '#today-tonight',
      '#today-lifeline',
    ]) {
      expect(group, id).toContain(id + ',');
    }
  });

  it('covers the inline cards and headings in the two set B shots', () => {
    // Shot 19: the section heading layer and the journey day head.
    // Shot 68: the stay longer preview and its change review card,
    // inside an expansion.
    for (const selector of [
      '.today-shell > h3',
      '.journey',
      '.journey__dayhead',
      '.expansion',
      '.stay-longer',
      '.stay-longer__preview',
      '.stay-longer__applied',
      '.change-review',
      '.evening-recap',
    ]) {
      expect(group, selector).toContain(selector);
    }
  });
});

describe('quickbar clearance: the markup the CSS keys on', () => {
  it('app.ts renders the quickbar before main and the mount wrappers inside the shell', () => {
    const barAt = appSource.indexOf('today-quickbar');
    const mainAt = appSource.indexOf('<main>', barAt);
    expect(barAt).toBeGreaterThanOrEqual(0);
    expect(mainAt).toBeGreaterThan(barAt);
    for (const id of ['today-journey', 'today-next-detail', 'today-recap']) {
      expect(appSource).toContain('id="' + id + '"');
    }
  });

  it('the quickbar simple view button is labeled by what it does', () => {
    // Iteration 9, leg D: the third quickbar button switches
    // Today to the simple view (the low power action: the Now
    // screen plus the plain day list). Its label used to name
    // the mode ("Keep it simple"), which said nothing about the
    // action to a first time user; it now reads "Simple view".
    // The mode keeps its name inside its own screen (the
    // now-screen tests pin "Keep it simple: On/Off" there).
    const buttonAt = appSource.indexOf('data-action="low-power"');
    expect(buttonAt).toBeGreaterThanOrEqual(0);
    const buttonChunk = appSource.slice(buttonAt, buttonAt + 1400);
    expect(buttonChunk).toContain("'Simple view'");
    expect(buttonChunk).not.toContain("'Keep it simple'");
  });

  it('the rendered journey carries the journey and dayhead classes the group names', () => {
    installFakeDocument();
    const day: Day = { id: 'd', tripId: 't', date: '2027-03-13', title: 'Lisbon', note: '' };
    const stop: Item = {
      id: 'i1',
      tripId: 't',
      dayId: 'd',
      kind: 'anchor',
      title: 'Fictional market',
      notes: '',
      startMin: 540,
      endMin: 660,
      durationMin: null,
      leaveByBufferMin: null,
      conditions: null,
      booking: null,
      branchId: null,
      branchOptionId: null,
      status: 'planned',
      sortOrder: 0,
      costAmount: null,
      costCurrency: null,
      createdBy: 'tester',
      visibility: 'private',
      createdAtISO: '2026-11-28T00:00:00Z',
    };
    const container = new FakeElement('div');
    mountJourney(container as unknown as HTMLElement, { day, items: [stop], nowMin: 500 });
    expect(findByClass(container, 'journey')).toHaveLength(1);
    expect(findByClass(container, 'journey__dayhead')).toHaveLength(1);
  });

  it('the rendered change review carries the change-review class the group names', () => {
    installFakeDocument();
    const review: ChangeReview = {
      kind: 'stay-longer',
      proposedStateLine: 'Proposal only.',
      appliedStateLine: 'Applied.',
      summaryLine: 'One stop stays longer.',
      moves: [],
      removals: [],
      staysPut: [],
      notes: [],
    };
    const el = renderChangeReview(review) as unknown as FakeElement;
    expect(el.className.split(/\s+/)).toContain('change-review');
    expect(findAll(el, 'div').length).toBeGreaterThanOrEqual(0);
  });
});

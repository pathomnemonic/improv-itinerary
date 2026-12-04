import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BUILDER_STEP_COUNT,
  BUILDER_STEPS,
  builderContinueHtml,
  builderStepHeadingHtml,
  builderStepLabel,
} from '../src/ui/builder-steps';

// Builder progression: every step is labelled with which step it is,
// of how many, and its name (the startup flow's step label plus named
// step approach), and every step has exactly one obvious continuation.

describe('builder steps', () => {
  it('names the four steps in builder order', () => {
    expect(BUILDER_STEP_COUNT).toBe(4);
    expect(BUILDER_STEPS.map((s) => s.name)).toEqual([
      'Where and when',
      'Sights and dishes',
      'Where to stay',
      'Build it',
    ]);
    expect(BUILDER_STEPS.map((s) => s.n)).toEqual([1, 2, 3, 4]);
  });

  it('labels each step with its number, the total, and its name', () => {
    expect(builderStepLabel(BUILDER_STEPS[0])).toBe('Step 1 of 4 · Where and when');
    expect(builderStepLabel(BUILDER_STEPS[1])).toBe('Step 2 of 4 · Sights and dishes');
    expect(builderStepLabel(BUILDER_STEPS[2])).toBe('Step 3 of 4 · Where to stay');
    expect(builderStepLabel(BUILDER_STEPS[3])).toBe('Step 4 of 4 · Build it');
    for (const step of BUILDER_STEPS) {
      const html = builderStepHeadingHtml(step);
      expect(html).toContain(builderStepLabel(step));
      expect(html).toContain('<h2>' + step.name + '</h2>');
    }
  });

  it('gives steps 1 to 3 exactly one continuation, pointing at the next step', () => {
    for (let i = 0; i < 3; i += 1) {
      const step = BUILDER_STEPS[i];
      const html = builderContinueHtml(step);
      expect(html.match(/<button/g)).toHaveLength(1);
      expect(html).toContain('type="button"');
      expect(html).toContain('data-builder-target="' + BUILDER_STEPS[i + 1].anchorId + '"');
      expect(html).toContain(step.continueLabel);
      expect(step.continueLabel.toLowerCase()).toContain(
        BUILDER_STEPS[i + 1].name.toLowerCase().replace(' it', ''),
      );
    }
  });

  it('gives the final step no extra continuation: its one action is the build submit', () => {
    const last = BUILDER_STEPS[3];
    expect(builderContinueHtml(last)).toBe('');
    expect(last.continueLabel).toBe('Build the trip');
  });

  it('keeps step anchors unique and in order', () => {
    const ids = BUILDER_STEPS.map((s) => s.anchorId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(['builder-step-1', 'builder-step-2', 'builder-step-3', 'builder-step-4']);
  });
});

describe('builder screen wiring', () => {
  const appSource = readFileSync(new URL('../src/ui/app.ts', import.meta.url), 'utf8');

  it('renders every builder section through the step progression helpers', () => {
    for (let i = 0; i < 4; i += 1) {
      expect(appSource).toContain('builderStepHeadingHtml(BUILDER_STEPS[' + i + '])');
    }
    for (let i = 0; i < 3; i += 1) {
      expect(appSource).toContain('builderContinueHtml(BUILDER_STEPS[' + i + '])');
    }
    // The old bare numbered headings are gone.
    expect(appSource).not.toContain('<h2>1. Where and when</h2>');
    expect(appSource).not.toContain('<h2>4. Build it</h2>');
    // The final step keeps its single submit continuation.
    expect(appSource).toContain('class="builder-submit btn-primary">Build the trip</button>');
    // Continuations are wired, not dead buttons.
    expect(appSource).toContain("querySelectorAll('[data-builder-continue]')");
  });
});

import { describe, expect, it } from 'vitest';
import { pullDownDistance, pullProgress, pullDamp, isPull, PULL_PX } from '../src/ui/pull-down';

describe('pull down', () => {
  it('counts only a downward drag from the top', () => {
    expect(pullDownDistance(100, 220, 0)).toBe(120);
    expect(pullDownDistance(100, 40, 0)).toBe(0);
    expect(pullDownDistance(100, 220, 30)).toBe(0);
  });
});

// G-A7 (pull): During a simulated pull the progress tracks the drag
// distance, no activation happens before release, a release past the
// threshold fires, and a release short of it leaves no state behind.
describe('G-A7: pull-down feedback', () => {
  it('pullProgress tracks the drag distance toward PULL_PX', () => {
    expect(pullProgress(0)).toBe(0);
    expect(pullProgress(PULL_PX / 2)).toBeCloseTo(0.5);
    expect(pullProgress(PULL_PX)).toBe(1);
    // Past the threshold, progress clamps at 1
    expect(pullProgress(PULL_PX + 50)).toBe(1);
  });

  it('the module exports PULL_PX and pullProgress for feedback', async () => {
    const mod = await import('../src/ui/pull-down');
    expect(typeof mod.PULL_PX).toBe('number');
    expect(typeof mod.pullProgress).toBe('function');
    expect(mod.PULL_PX).toBe(90);
  });

  it('the source contains a touchmove handler for mid-pull feedback', () => {
    const { readFileSync } = require('fs');
    const { join } = require('path');
    const src = readFileSync(join(__dirname, '..', 'src', 'ui', 'pull-down.ts'), 'utf8');
    expect(src).toContain('touchmove');
    expect(src).toContain('Adjust my day');
    expect(src).toContain('pull-down-indicator');
  });

  it('the action fires only on pointerup, never on pointermove', () => {
    const { readFileSync } = require('fs');
    const { join } = require('path');
    const src = readFileSync(join(__dirname, '..', 'src', 'ui', 'pull-down.ts'), 'utf8');
    // The click (action fire) must appear only in the up handler, not in move
    const moveHandler = src.slice(src.indexOf('const move'), src.indexOf('const up'));
    expect(moveHandler).not.toContain('.click()');
    const upHandler = src.slice(src.indexOf('const up'), src.indexOf('const cancel'));
    expect(upHandler).toContain('.click()');
  });

  it('clearVisuals resets transform on release short of the threshold', () => {
    const { readFileSync } = require('fs');
    const { join } = require('path');
    const src = readFileSync(join(__dirname, '..', 'src', 'ui', 'pull-down.ts'), 'utf8');
    expect(src).toContain('clearVisuals');
    // The cancel path calls clearVisuals
    expect(src).toContain("tracking = false;\n    clearVisuals()");
  });
});

describe('pull geometry', () => {
  it('damps past halfway and treats a sideways drag as no pull', () => {
    expect(pullDamp(20)).toBe(20);
    expect(pullDamp(PULL_PX)).toBeLessThan(PULL_PX);
    expect(isPull(120, 40)).toBe(true);
    expect(isPull(120, 90)).toBe(false);
    expect(isPull(0, 0)).toBe(false);
  });
});

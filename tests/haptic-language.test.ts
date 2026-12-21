import { describe, expect, it } from 'vitest';
import { HAPTIC_LANGUAGE, vibratePattern } from '../src/core/haptic-language';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('haptic language', () => {
  it('every name is distinct and the first step never waits', () => {
    const keys = Object.keys(HAPTIC_LANGUAGE) as (keyof typeof HAPTIC_LANGUAGE)[];
    expect(new Set(keys.map((k) => JSON.stringify(HAPTIC_LANGUAGE[k]))).size).toBe(keys.length);
    for (const k of keys) expect(HAPTIC_LANGUAGE[k][0].waitMs).toBe(0);
  });
  it('vibrate pattern alternates buzz and pause', () => {
    expect(vibratePattern('done')).toEqual([16]);
    expect(vibratePattern('warning')).toEqual([30, 110, 30]);
    expect(vibratePattern('leaveNow').length).toBe(5);
  });
});

describe('haptic call site source pins (G-D1)', () => {
  const sheetDragSrc = readFileSync(resolve(__dirname, '../src/ui/sheet-drag.ts'), 'utf-8');
  const scrubberSrc = readFileSync(resolve(__dirname, '../src/ui/scrubber.ts'), 'utf-8');
  const segmentedSrc = readFileSync(resolve(__dirname, '../src/ui/segmented.ts'), 'utf-8');
  const appSrc = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');

  it('playHaptic(tick) is called from sheet-drag snap commits', () => {
    expect(sheetDragSrc).toContain("playHaptic('tick')");
  });

  it('selectionChangedHaptic is called from the scrubber', () => {
    expect(scrubberSrc).toContain('selectionChangedHaptic');
  });

  it('selectionChangedHaptic is called from segmented controls', () => {
    expect(segmentedSrc).toContain('selectionChangedHaptic');
  });

  it('playHaptic(leaveNow) is called from the leave by surface in app.ts', () => {
    expect(appSrc).toContain("playHaptic('leaveNow')");
  });

  it('playHaptic(done) appears in app.ts for saves and completions', () => {
    // done fires on saves that currently land silently.
    expect(appSrc).toContain("playHaptic('done')");
  });
});

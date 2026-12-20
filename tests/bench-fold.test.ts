import { describe, expect, it } from 'vitest';
import { benchFolded, DEFAULT_PREFS, LONG_TRIP_DAYS } from '../src/core/prefs';

describe('Ideas under each day fold on long trips', () => {
  it('auto folds only from the long-trip length', () => {
    expect(DEFAULT_PREFS.benchFold).toBe('auto');
    expect(benchFolded(LONG_TRIP_DAYS - 1, 'auto')).toBe(false);
    expect(benchFolded(LONG_TRIP_DAYS, 'auto')).toBe(true);
  });
  it('the setting overrides length', () => {
    expect(benchFolded(30, 'open')).toBe(false);
    expect(benchFolded(2, 'folded')).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { barShouldShow } from '../src/ui/scroll-bar';

describe('floating bar', () => {
  it('shows near the top, hides going down, returns going up', () => {
    expect(barShouldShow(0, 20, true)).toBe(true);
    expect(barShouldShow(300, 340, true)).toBe(false);
    expect(barShouldShow(340, 300, false)).toBe(true);
  });
  it('ignores jitter', () => {
    expect(barShouldShow(300, 303, false)).toBe(false);
    expect(barShouldShow(300, 297, true)).toBe(true);
  });
});

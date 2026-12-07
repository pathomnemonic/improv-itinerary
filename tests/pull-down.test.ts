import { describe, expect, it } from 'vitest';
import { pullDownDistance } from '../src/ui/pull-down';

describe('pull down', () => {
  it('counts only a downward drag from the top', () => {
    expect(pullDownDistance(100, 220, 0)).toBe(120);
    expect(pullDownDistance(100, 40, 0)).toBe(0);
    expect(pullDownDistance(100, 220, 30)).toBe(0);
  });
});

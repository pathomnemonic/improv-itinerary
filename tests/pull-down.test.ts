import { describe, expect, it } from 'vitest';
import { PULL_PX, pullDownDistance, pullView } from '../src/ui/pull-down';

describe('pull down', () => {
  it('counts only a downward drag from the top', () => {
    expect(pullDownDistance(100, 220, 0)).toBe(120);
    expect(pullDownDistance(100, 40, 0)).toBe(0);
    expect(pullDownDistance(100, 220, 30)).toBe(0);
  });
  it('shows the space opening, then arms past the threshold', () => {
    expect(pullView(0).state).toBe('idle');
    expect(pullView(40)).toEqual({ state: 'pulling', reveal: 32 });
    expect(pullView(PULL_PX - 1).state).toBe('pulling');
    expect(pullView(PULL_PX).state).toBe('armed');
  });
  it('caps how far the space opens', () => {
    expect(pullView(400).reveal).toBe(76);
  });
  it('treats a mostly sideways drag as no pull', () => {
    expect(pullView(120, 90).state).toBe('idle');
  });
  it('pulling back up below the threshold disarms', () => {
    expect(pullView(120).state).toBe('armed');
    expect(pullView(50).state).toBe('pulling');
    expect(pullView(0).state).toBe('idle');
  });
});

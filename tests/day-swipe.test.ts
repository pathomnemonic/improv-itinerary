import { describe, expect, it } from 'vitest';
import { daySwipeDirection, DAY_SWIPE_PX } from '../src/ui/day-swipe';

describe('daySwipeDirection', () => {
  it('left past the threshold looks ahead, right comes back', () => {
    expect(daySwipeDirection(-DAY_SWIPE_PX)).toBe('next');
    expect(daySwipeDirection(DAY_SWIPE_PX + 10)).toBe('back');
  });
  it('short drags do nothing', () => {
    expect(daySwipeDirection(-20)).toBeNull();
    expect(daySwipeDirection(0)).toBeNull();
  });
});

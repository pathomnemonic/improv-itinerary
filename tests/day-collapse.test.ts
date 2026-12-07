import { describe, expect, it } from 'vitest';
import { dayCollapseDirection } from '../src/core/day-collapse';
import { dayCollapseButtonHtml, isDayCollapsed } from '../src/ui/day-collapse';

describe('day collapse', () => {
  it('reads an up swipe as fold and a down swipe as open', () => {
    expect(dayCollapseDirection(-60)).toBe('collapse');
    expect(dayCollapseDirection(60)).toBe('expand');
    expect(dayCollapseDirection(-10)).toBeNull();
  });
  it('has a labelled button as the mouse and keyboard way', () => {
    expect(isDayCollapsed('d1')).toBe(false);
    const h = dayCollapseButtonHtml('d1');
    expect(h).toContain('aria-expanded="true"');
    expect(h).toContain('aria-label="Fold this day"');
  });
});

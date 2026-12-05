import { describe, expect, it } from 'vitest';
import { swipeAxis, swipeDamp, swipeDecision, SWIPE_COMMIT_PX } from '../src/ui/swipe-row';

describe('swipe row decisions', () => {
  it('waits to pick an axis until the finger has moved', () => {
    expect(swipeAxis(3, 2)).toBe('undecided');
  });

  it('only takes clearly horizontal gestures, so scrolling is never stolen', () => {
    expect(swipeAxis(30, 5)).toBe('x');
    expect(swipeAxis(30, 25)).toBe('y');
    expect(swipeAxis(2, 40)).toBe('y');
  });

  it('commits right and left past the threshold, nothing before it', () => {
    expect(swipeDecision(SWIPE_COMMIT_PX + 1, 400)).toBe('right');
    expect(swipeDecision(-SWIPE_COMMIT_PX - 1, 400)).toBe('left');
    expect(swipeDecision(20, 400)).toBe('none');
  });

  it('uses a fraction of a narrow row so it is never too stubborn', () => {
    expect(swipeDecision(80, 200)).toBe('right');
    expect(swipeDecision(60, 200)).toBe('none');
  });

  it('damps the drag past the commit point and keeps its sign', () => {
    expect(swipeDamp(40, 400)).toBe(40);
    expect(swipeDamp(300, 400)).toBeLessThan(300);
    expect(swipeDamp(-300, 400)).toBeLessThan(0);
    expect(Math.abs(swipeDamp(-300, 400))).toBeGreaterThan(SWIPE_COMMIT_PX);
  });
});

import { handPickerHtml, isHand } from '../src/ui/handedness';
describe('handedness', () => {
  it('validates and renders two choices', () => {
    expect(isHand('left')).toBe(true);
    expect(isHand('both')).toBe(false);
    const html = handPickerHtml('left');
    expect(html.match(/name="hand"/g)?.length).toBe(2);
    expect(html).toContain('value="left" checked');
  });
});

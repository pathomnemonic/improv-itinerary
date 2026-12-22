// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { createReviewBack } from '../src/ui/review-back';
import { closeTopOverlay } from '../src/ui/modal';

const popped = (): void => void window.dispatchEvent(new PopStateEvent('popstate'));

describe('a step that behaves like a place', () => {
  it('browser back closes it once and does not leave the page', () => {
    const rb = createReviewBack();
    const close = vi.fn();
    const before = history.length;
    rb.open(close);
    expect(history.length).toBe(before + 1);
    expect(rb.isOpen).toBe(true);
    popped();
    expect(close).toHaveBeenCalledTimes(1);
    expect(rb.isOpen).toBe(false);
    popped();
    expect(close).toHaveBeenCalledTimes(1);
  });
  it('the system back button closes it through the overlay stack', () => {
    const rb = createReviewBack();
    const close = vi.fn();
    rb.open(close);
    expect(closeTopOverlay()).toBe(true);
    popped();
    expect(close).toHaveBeenCalledTimes(1);
  });
  it('the Back button goes through history so the entry is used up', () => {
    const rb = createReviewBack();
    const close = vi.fn();
    const spy = vi.spyOn(history, 'back').mockImplementation(() => popped());
    rb.open(close);
    rb.back();
    expect(spy).toHaveBeenCalled();
    expect(close).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
  it('a screen that is gone does not run its close', () => {
    const rb = createReviewBack(() => false);
    const close = vi.fn();
    rb.open(close);
    popped();
    expect(close).not.toHaveBeenCalled();
  });
});

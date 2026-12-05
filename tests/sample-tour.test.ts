import { describe, expect, it } from 'vitest';
import { TOUR_STEPS, tourCardHtml } from '../src/ui/sample-tour';

describe('sample trip tour', () => {
  it('has one pointer per tab, in tab order', () => {
    expect(TOUR_STEPS.map((s) => s.title)).toEqual(['Today', 'Itinerary', 'Wallet', 'Explore', 'Trip']);
  });
  it('offers Next until the last step, which offers to make it real', () => {
    expect(tourCardHtml(0)).toContain('data-tour="next"');
    expect(tourCardHtml(0)).toContain('data-tour="close"');
    const last = tourCardHtml(TOUR_STEPS.length - 1);
    expect(last).toContain('data-tour="real"');
    expect(last).not.toContain('data-tour="next"');
  });
});

import { afterEach, describe, expect, it } from 'vitest';
import { mealFindings } from '../src/core/meal-gaps';
import { resetPrefs, setPrefsForTest } from '../src/core/prefs';

afterEach(() => resetPrefs());

const stop = (title: string, s: number, e: number, extra: Record<string, unknown> = {}) =>
  ({ id: title + s, title, kind: 'anchor', status: 'planned', startMin: s, endMin: e, durationMin: e - s, booking: null, ...extra }) as never;

describe('meal gaps', () => {
  it('flags a day that runs straight through lunch', () => {
    const f = mealFindings([stop('Museum', 540, 700), stop('Tour', 700, 840), stop('Garden', 840, 960)]);
    expect(f.map((x) => x.meal)).toContain('lunch');
    expect(f[0].text).toContain('No room for lunch');
  });
  it('is quiet when there is a gap of 40 minutes or more in the window', () => {
    expect(mealFindings([stop('Museum', 540, 700), stop('Garden', 780, 900)]).some((x) => x.meal === 'lunch')).toBe(false);
  });
  it('counts a stop that is plainly about eating as the meal', () => {
    expect(mealFindings([stop('Museum', 540, 700), stop('Lunch at the market', 700, 840), stop('Garden', 840, 960)]).some((x) => x.meal === 'lunch')).toBe(false);
  });
  it('does not judge a day that does not reach the meal, or has one stop', () => {
    expect(mealFindings([stop('Morning walk', 480, 600), stop('Coffee stop', 600, 660)])).toEqual([]);
    expect(mealFindings([stop('All day hike', 480, 1080)])).toEqual([]);
  });
  it('follows the traveler\'s own meal times', () => {
    const day = [stop('A', 540, 660), stop('B', 660, 840), stop('C', 840, 1000)];
    expect(mealFindings(day).some((x) => x.meal === 'lunch')).toBe(true);
    setPrefsForTest({ lunchMin: 11 * 60 + 30 });
    expect(mealFindings(day).some((x) => x.meal === 'lunch')).toBe(true);
    setPrefsForTest({ lunchMin: 15 * 60 });
    expect(mealFindings([stop('A', 540, 660), stop('B', 720, 800)]).some((x) => x.meal === 'lunch')).toBe(false);
  });
  it('ignores dropped stops and hotels', () => {
    const f = mealFindings([stop('Museum', 540, 700), stop('Dropped thing', 700, 840, { status: 'dropped' }), stop('Garden', 840, 960)]);
    expect(f.some((x) => x.meal === 'lunch')).toBe(false);
  });
});

describe('meal gaps and the clock', () => {
  it('drops a meal whose window has already passed', () => {
    const day = [stop('Museum', 540, 700), stop('Tour', 700, 840), stop('Garden', 840, 960)];
    expect(mealFindings(day, 600).some((x) => x.meal === 'lunch')).toBe(true);
    expect(mealFindings(day, 15 * 60).some((x) => x.meal === 'lunch')).toBe(false);
  });
});

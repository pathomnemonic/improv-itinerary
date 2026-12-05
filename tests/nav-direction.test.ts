import { describe, expect, it } from 'vitest';
import { navDirection, tabIndexForHash } from '../src/ui/nav-direction';

describe('nav direction', () => {
  it('indexes the five tabs', () => {
    expect(tabIndexForHash('#/trip/t1/today')).toBe(0);
    expect(tabIndexForHash('#/trip/t1')).toBe(1);
    expect(tabIndexForHash('#/trip/t1/kit')).toBe(2);
    expect(tabIndexForHash('#/trip/t1/highlights')).toBe(3);
    expect(tabIndexForHash('#/trip/t1/trip')).toBe(4);
    expect(tabIndexForHash('#/trip/t1/checks')).toBe(-1);
    expect(tabIndexForHash('#/settings')).toBe(-1);
  });
  it('slides toward the tab you pick', () => {
    expect(navDirection('#/trip/t1/today', '#/trip/t1/kit')).toBe('fwd');
    expect(navDirection('#/trip/t1/trip', '#/trip/t1')).toBe('back');
    expect(navDirection('#/trip/t1/kit', '#/trip/t1/kit')).toBe('none');
    expect(navDirection('#/trip/t1/kit', '#/trip/t2/trip')).toBe('none');
    expect(navDirection('#/', '#/trip/t1')).toBe('none');
  });
});

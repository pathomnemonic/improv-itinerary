import { describe, it, expect } from 'vitest';
import { dayIsFolded, wholeDayLabel } from '../src/core/day-fold';

describe('day fold', () => {
  it('folds while today has something now or next', () => {
    expect(dayIsFolded({ isToday: true, hasNowOrNext: true, userOpen: null })).toBe(true);
  });
  it('stays open for other days and finished days', () => {
    expect(dayIsFolded({ isToday: false, hasNowOrNext: true, userOpen: null })).toBe(false);
    expect(dayIsFolded({ isToday: true, hasNowOrNext: false, userOpen: null })).toBe(false);
  });
  it('the traveler choice wins', () => {
    expect(dayIsFolded({ isToday: true, hasNowOrNext: true, userOpen: true })).toBe(false);
    expect(dayIsFolded({ isToday: false, hasNowOrNext: false, userOpen: false })).toBe(true);
  });
  it('labels the count in plain words', () => {
    expect(wholeDayLabel(0)).toBe('The whole day');
    expect(wholeDayLabel(1)).toBe('The whole day · 1 stop');
    expect(wholeDayLabel(6)).toBe('The whole day · 6 stops');
  });
});

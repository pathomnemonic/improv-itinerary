import { describe, expect, it } from 'vitest';
import { lightForHour } from '../src/ui/daylight';

describe('lightForHour', () => {
  it('moves through the day', () => {
    expect(lightForHour(5)).toBe('dawn');
    expect(lightForHour(7)).toBe('dawn');
    expect(lightForHour(8)).toBe('day');
    expect(lightForHour(16)).toBe('day');
    expect(lightForHour(17)).toBe('dusk');
    expect(lightForHour(20)).toBe('dusk');
    expect(lightForHour(21)).toBe('night');
    expect(lightForHour(3)).toBe('night');
  });
});

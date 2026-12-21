import { describe, expect, it } from 'vitest';
import { storyBigSize } from '../src/ui/wrapped';

describe('storyBigSize', () => {
  it('keeps the full size for a number or a percent', () => {
    expect(storyBigSize('4')).toBe('');
    expect(storyBigSize('0%')).toBe('');
    expect(storyBigSize('12 days')).toBe('');
  });
  it('scales a duration down so it wraps on whole words', () => {
    expect(storyBigSize('12 hours 50 minutes')).toBe(' wrapped__story-big--medium');
  });
  it('scales a trip name down the most', () => {
    expect(storyBigSize('Lisbon and Porto long weekend (sample)')).toBe(' wrapped__story-big--long');
  });
});

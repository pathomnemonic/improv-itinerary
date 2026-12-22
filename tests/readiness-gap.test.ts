import { describe, expect, it } from 'vitest';
import { countriesWithoutReadiness, readinessGapLine } from '../src/core/readiness-families-gen';
import type { ReadinessRule } from '../src/data/readiness-rules';

describe('readiness gap (R66-1)', () => {
  it('the line is empty with no gaps and names one, two or three countries plainly', () => {
    expect(readinessGapLine([])).toBe('');
    expect(readinessGapLine(['Japan'])).toContain('for Japan yet');
    expect(readinessGapLine(['Japan', 'Peru'])).toContain('for Japan and Peru yet');
    expect(readinessGapLine(['A', 'B', 'C'])).toContain('for A, B and C yet');
    expect(readinessGapLine(['Japan'])).toContain('official sources');
  });
  it('a trip with no days has no gaps', () => {
    const rules: ReadinessRule[] = [];
    expect(countriesWithoutReadiness([], [], rules)).toEqual([]);
  });
});

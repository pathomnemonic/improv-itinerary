import { describe, expect, it } from 'vitest';
import type { Check } from '../src/core/types';
import { buildReadinessContext } from '../src/core/replan-readiness-context';

let seq = 0;
function check(over: Partial<Check> = {}): Check {
  seq += 1;
  return {
    id: 'rchk_' + seq,
    tripId: 'trip_1',
    dayId: null,
    itemId: null,
    title: 'Check ' + seq,
    deadline: '2027-12-28',
    done: false,
    createdBy: 'user_1',
    createdAtISO: '2026-11-28T00:00:00.000Z',
    generated: true,
    sourceRef: 'vax-th-hepab',
    country: 'Thailand',
    ...over,
  };
}

describe('buildReadinessContext', () => {
  it('returns lines for countries with open items', () => {
    const checks = [
      check({ sourceRef: 'vax-th-hepab', country: 'Thailand', done: false }),
      check({ sourceRef: 'cash-th-baht', country: 'Thailand', done: false }),
      check({ sourceRef: 'vax-th-typhoid', country: 'Thailand', done: true }),
      check({ sourceRef: 'vax-kh-hepab', country: 'Cambodia', done: false }),
    ];
    const ctx = buildReadinessContext(checks, 'trip_1');
    expect(ctx.countries).toContain('Thailand');
    expect(ctx.countries).toContain('Cambodia');
    expect(ctx.lines.length).toBe(2);
    expect(ctx.lines[0]).toContain('Cambodia');
    expect(ctx.lines[1]).toContain('Thailand');
    expect(ctx.lines[1]).toContain('2 open');
  });

  it('omits countries with all items done', () => {
    const checks = [
      check({ sourceRef: 'vax-th-hepab', country: 'Thailand', done: true }),
      check({ sourceRef: 'cash-th-baht', country: 'Thailand', done: true }),
    ];
    const ctx = buildReadinessContext(checks, 'trip_1');
    expect(ctx.lines).toEqual([]);
    expect(ctx.countries).toContain('Thailand');
  });

  it('recognises entry-rule sourceRefs as Entry forms', () => {
    const checks = [
      check({ sourceRef: 'th-tdac', country: 'Thailand', done: false }),
    ];
    const ctx = buildReadinessContext(checks, 'trip_1');
    expect(ctx.lines[0]).toContain('Entry forms');
  });
});

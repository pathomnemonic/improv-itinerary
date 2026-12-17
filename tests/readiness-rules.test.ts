import { describe, expect, it } from 'vitest';
import {
  READINESS_RULES,
  readinessRuleAgeDays,
  readinessRuleStaleness,
  seasonMatches,
  FREE_FAMILIES,
  PRO_FAMILIES,
  ALL_FAMILIES,
  type ReadinessRule,
} from '../src/data/readiness-rules';

describe('readiness-rules dataset', () => {
  it('has rules for all six seed countries', () => {
    const countries = new Set(READINESS_RULES.map((r) => r.country));
    expect(countries).toContain('Thailand');
    expect(countries).toContain('Cambodia');
    expect(countries).toContain('Vietnam');
    expect(countries).toContain('India');
    expect(countries).toContain('Japan');
    expect(countries).toContain('Mexico');
  });

  it('every rule has a unique id', () => {
    const ids = READINESS_RULES.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('every rule has a valid family', () => {
    for (const r of READINESS_RULES) {
      expect(ALL_FAMILIES).toContain(r.family);
    }
  });

  it('every rule has a checkedAt date', () => {
    for (const r of READINESS_RULES) {
      expect(r.checkedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('FREE_FAMILIES and PRO_FAMILIES together equal ALL_FAMILIES', () => {
    expect([...FREE_FAMILIES, ...PRO_FAMILIES].sort()).toEqual(
      [...ALL_FAMILIES].sort(),
    );
  });
});

describe('readiness rule staleness', () => {
  const rule: ReadinessRule = {
    ...READINESS_RULES[0],
    checkedAt: '2026-01-01',
  };

  it('ages rules in whole days with 90 and 180 day boundaries', () => {
    expect(readinessRuleAgeDays(rule, '2026-04-01')).toBe(90);
    expect(readinessRuleStaleness(rule, '2026-04-01')).toBe('fresh');
    expect(readinessRuleStaleness(rule, '2026-04-02')).toBe('stale');
    expect(readinessRuleAgeDays(rule, '2026-06-30')).toBe(180);
    expect(readinessRuleStaleness(rule, '2026-06-30')).toBe('stale');
    expect(readinessRuleStaleness(rule, '2026-07-01')).toBe('expired');
  });

  it('returns Infinity for an unparseable date', () => {
    const bad = { ...rule, checkedAt: 'not-a-date' };
    expect(readinessRuleAgeDays(bad, '2026-11-28')).toBe(
      Number.POSITIVE_INFINITY,
    );
    expect(readinessRuleStaleness(bad, '2026-11-28')).toBe('expired');
  });
});

describe('seasonMatches', () => {
  const anyRule: ReadinessRule = {
    ...READINESS_RULES[0],
    season: 'any',
  };
  const summerRule: ReadinessRule = {
    ...READINESS_RULES[0],
    season: '6,7,8',
  };

  it('returns true for season "any"', () => {
    expect(seasonMatches(anyRule, '2027-01-15')).toBe(true);
    expect(seasonMatches(anyRule, '2027-07-15')).toBe(true);
  });

  it('returns true when the month matches', () => {
    expect(seasonMatches(summerRule, '2027-06-01')).toBe(true);
    expect(seasonMatches(summerRule, '2027-08-31')).toBe(true);
  });

  it('returns false when the month does not match', () => {
    expect(seasonMatches(summerRule, '2027-01-15')).toBe(false);
    expect(seasonMatches(summerRule, '2027-12-25')).toBe(false);
  });

  it('returns true for an empty or unparseable season', () => {
    const empty = { ...READINESS_RULES[0], season: '' };
    expect(seasonMatches(empty, '2027-03-01')).toBe(true);
  });
});

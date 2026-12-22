import { describe, it, expect } from 'vitest';
import { arrivalKey, shouldRise, markSeen } from '../src/core/arrival-ceremony';

describe('arrival ceremony', () => {
  it('keys by trip and folded city', () => {
    expect(arrivalKey('t1', ' Lisbon ')).toBe('t1|lisbon');
  });
  it('rises once per arrival', () => {
    const k = arrivalKey('t1', 'Porto');
    expect(shouldRise({ arrivalActive: true, key: k, seen: [] })).toBe(true);
    expect(shouldRise({ arrivalActive: true, key: k, seen: [k] })).toBe(false);
    expect(shouldRise({ arrivalActive: false, key: k, seen: [] })).toBe(false);
  });
  it('keeps a bounded seen list', () => {
    let s: string[] = [];
    for (let i = 0; i < 60; i++) s = markSeen(s, 'k' + i);
    expect(s.length).toBe(40);
    expect(markSeen(['a'], 'a')).toEqual(['a']);
  });
});

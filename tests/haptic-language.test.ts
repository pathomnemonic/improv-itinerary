import { describe, expect, it } from 'vitest';
import { HAPTIC_LANGUAGE, vibratePattern } from '../src/core/haptic-language';

describe('haptic language', () => {
  it('every name is distinct and the first step never waits', () => {
    const keys = Object.keys(HAPTIC_LANGUAGE) as (keyof typeof HAPTIC_LANGUAGE)[];
    expect(new Set(keys.map((k) => JSON.stringify(HAPTIC_LANGUAGE[k]))).size).toBe(keys.length);
    for (const k of keys) expect(HAPTIC_LANGUAGE[k][0].waitMs).toBe(0);
  });
  it('vibrate pattern alternates buzz and pause', () => {
    expect(vibratePattern('done')).toEqual([16]);
    expect(vibratePattern('warning')).toEqual([30, 110, 30]);
    expect(vibratePattern('leaveNow').length).toBe(5);
  });
});

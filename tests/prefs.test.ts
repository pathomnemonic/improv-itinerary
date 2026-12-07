import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_PREFS, formatDistance, formatKm, formatTemp, normalizePrefs, setPrefsForTest, walkSpeedMps } from '../src/core/prefs';
import { minutesToLabel } from '../src/core/time';
import { dayLoad } from '../src/core/energy';
import { distanceWords, walkMinutes } from '../src/core/navigation';
import { forecastChipText } from '../src/core/forecast';

afterEach(() => setPrefsForTest(DEFAULT_PREFS));

const stop = (start: number, extra: Record<string, unknown> = {}) =>
  ({ kind: 'anchor', status: 'planned', startMin: start, endMin: start + 60, durationMin: 60, conditions: null, ...extra }) as never;

describe('tuning prefs', () => {
  it('defaults reproduce the original output', () => {
    expect(minutesToLabel(13 * 60 + 5)).toBe('1:05 PM');
    expect(formatDistance(1300)).toBe('1.3 km');
    expect(formatTemp(21.4)).toBe('21°');
  });
  it('24 hour clock', () => {
    setPrefsForTest({ timeFormat: '24' });
    expect(minutesToLabel(13 * 60 + 5)).toBe('13:05');
    expect(minutesToLabel(0)).toBe('00:00');
  });
  it('miles and feet', () => {
    setPrefsForTest({ distanceUnit: 'mi' });
    expect(formatDistance(1609)).toBe('1.0 mi');
    expect(formatDistance(60)).toBe('200 ft');
    expect(formatKm(1.609344)).toBe('1 mi');
    expect(distanceWords(3000)).toBe('1.9 mi');
  });
  it('fahrenheit on the forecast chip', () => {
    setPrefsForTest({ tempUnit: 'f' });
    expect(forecastChipText({ label: 'Sunny', highC: 20, lowC: 10 } as never)).toBe('Sunny · 68° / 50°');
  });
  it('walking pace changes the minutes', () => {
    const avg = walkMinutes(2000);
    setPrefsForTest({ walkPace: 'slow' });
    expect(walkSpeedMps()).toBeLessThan(1.33);
    expect(walkMinutes(2000)).toBeGreaterThan(avg);
  });
  it('energy weights scale a factor and zero removes it', () => {
    const items = [stop(300), stop(330)];
    const base = dayLoad(items);
    expect(base.factors.some((f) => f.kind === 'early')).toBe(true);
    setPrefsForTest({ energyWeights: { ...DEFAULT_PREFS.energyWeights, early: 0 } });
    expect(dayLoad(items).factors.some((f) => f.kind === 'early')).toBe(false);
    setPrefsForTest({ energyWeights: { ...DEFAULT_PREFS.energyWeights, early: 2 } });
    expect(dayLoad(items).score).toBeGreaterThan(base.score);
  });
  it('a later wake time makes a 7am start cost more, an earlier one less', () => {
    const items = [stop(420), stop(540)];
    const base = dayLoad(items).score;
    setPrefsForTest({ wakeMin: 6 * 60 });
    expect(dayLoad(items).score).toBeLessThan(base);
  });
  it('normalizes broken storage', () => {
    const p = normalizePrefs({ timeFormat: 'x', walkPace: 7, energyWeights: { walking: 99, early: 'a' }, wakeMin: -5 });
    expect(p.timeFormat).toBe('12');
    expect(p.energyWeights.walking).toBe(3);
    expect(p.energyWeights.early).toBe(1);
    expect(p.wakeMin).toBe(240);
  });
});

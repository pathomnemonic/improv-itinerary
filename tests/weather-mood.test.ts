import { describe, expect, it } from 'vitest';
import { heatForHigh, skyForCode, weatherMood } from '../src/core/weather-mood';
import type { DailyForecast } from '../src/core/forecast';

const f = (weatherCode: number, highC: number): DailyForecast => ({ date: '2027-05-15', place: 'Lisbon', highC, lowC: highC - 6, weatherCode, label: 'x' });

describe('weather mood', () => {
  it('reads WMO codes into a sky and ignores the unknown', () => {
    expect(skyForCode(0)).toBe('clear');
    expect(skyForCode(61)).toBe('rain');
    expect(skyForCode(95)).toBe('storm');
    expect(skyForCode(73)).toBe('snow');
    expect(skyForCode(1234)).toBeNull();
    expect(weatherMood(f(1234, 20))).toBeNull();
    expect(weatherMood(null)).toBeNull();
  });
  it('bands the heat', () => {
    expect([0, 8, 18, 27, 33].map(heatForHigh)).toEqual(['cold', 'cool', 'mild', 'warm', 'hot']);
  });
  it('picks gear that makes sense together', () => {
    expect(weatherMood(f(63, 16))!.gear).toEqual(['umbrella']);
    expect(weatherMood(f(63, 9))!.gear).toEqual(['umbrella', 'jacket']);
    expect(weatherMood(f(0, 33))!.gear).toEqual(['sweat']);
    expect(weatherMood(f(65, 33))!.gear).toEqual(['umbrella']);
    expect(weatherMood(f(0, 20))!.gear).toEqual([]);
    expect(weatherMood(f(73, 1))!.gear).toEqual(['jacket']);
  });
  it('says it in a sentence', () => {
    expect(weatherMood(f(63, 9))!.words).toBe('Rain, about 9°. Take an umbrella and a jacket.');
    expect(weatherMood(f(0, 33))!.words).toContain('hot');
    expect(weatherMood(f(65, 14))!.heavy).toBe(true);
  });
});

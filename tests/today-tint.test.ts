import { describe, expect, it } from 'vitest';
import {
  AFTERNOON_START_MIN,
  EVENING_START_MIN,
  MORNING_START_MIN,
  NIGHT_START_MIN,
  timeOfDayBand,
} from '../src/ui/today-tint';

describe('timeOfDayBand (UI phase 3)', () => {
  it('bands the day at 5 AM, noon, 5 PM, and 9 PM', () => {
    expect(timeOfDayBand(0)).toBe('night');
    expect(timeOfDayBand(299)).toBe('night');
    expect(timeOfDayBand(300)).toBe('morning');
    expect(timeOfDayBand(719)).toBe('morning');
    expect(timeOfDayBand(720)).toBe('afternoon');
    expect(timeOfDayBand(1019)).toBe('afternoon');
    expect(timeOfDayBand(1020)).toBe('evening');
    expect(timeOfDayBand(1259)).toBe('evening');
    expect(timeOfDayBand(1260)).toBe('night');
    expect(timeOfDayBand(1439)).toBe('night');
  });

  it('wraps out of range minutes instead of throwing', () => {
    expect(timeOfDayBand(1440)).toBe('night');
    expect(timeOfDayBand(-60)).toBe('night');
    expect(timeOfDayBand(560.9)).toBe('morning');
  });

  it('rejects non finite minutes instead of calling them night', () => {
    expect(timeOfDayBand(Number.NaN)).toBeNull();
    expect(timeOfDayBand(Number.POSITIVE_INFINITY)).toBeNull();
    expect(timeOfDayBand(Number.NEGATIVE_INFINITY)).toBeNull();
  });

  it('names the band boundaries it bands by', () => {
    expect(MORNING_START_MIN).toBe(300);
    expect(AFTERNOON_START_MIN).toBe(720);
    expect(EVENING_START_MIN).toBe(1020);
    expect(NIGHT_START_MIN).toBe(1260);
    expect(timeOfDayBand(MORNING_START_MIN)).toBe('morning');
    expect(timeOfDayBand(AFTERNOON_START_MIN)).toBe('afternoon');
    expect(timeOfDayBand(EVENING_START_MIN)).toBe('evening');
    expect(timeOfDayBand(NIGHT_START_MIN)).toBe('night');
  });
});

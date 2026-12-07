import { describe, expect, it } from 'vitest';
import { dayPartFor, greetingFor } from '../src/core/greeting';

describe('greeting', () => {
  it('maps the hour to a part of the day', () => {
    expect(dayPartFor(2 * 60)).toBe('night');
    expect(dayPartFor(6 * 60)).toBe('early');
    expect(dayPartFor(9 * 60)).toBe('morning');
    expect(dayPartFor(13 * 60)).toBe('afternoon');
    expect(dayPartFor(19 * 60)).toBe('evening');
    expect(dayPartFor(23 * 60)).toBe('night');
  });
  it('wraps odd minutes', () => {
    expect(dayPartFor(-60)).toBe('night');
    expect(dayPartFor(1440 + 540)).toBe('morning');
  });
  it('names the city when known', () => {
    expect(greetingFor(9 * 60, 'Lisbon')).toBe('Good morning, Lisbon');
    expect(greetingFor(9 * 60, '  ')).toBe('Good morning');
    expect(greetingFor(9 * 60, null)).toBe('Good morning');
  });
});

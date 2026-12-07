import { expect, test } from 'vitest';
import { benchContextForDay } from '../src/core/bench-context';

const f = (label: string) => ({ date: '2027-01-01', place: 'X', highC: 20, lowC: 10, weatherCode: 0, label });
const load = (level: 'light' | 'steady' | 'full' | 'over') =>
  ({ level, score: 0, budget: 1, ratio: 0, walkKm: 0, factors: [] }) as never;

test('rain forecast and a full day rank for rain and low energy', () => {
  expect(benchContextForDay({ forecast: f('Rain'), load: load('full') })).toEqual({ energy: 'low', weather: 'rain', indoorsOnly: false });
});
test('no forecast stays unknown; light day allows a stretch', () => {
  expect(benchContextForDay({ forecast: null, load: load('light') })).toEqual({ energy: 'high', weather: 'unknown', indoorsOnly: false });
  expect(benchContextForDay({ forecast: f('Clear'), load: null }).weather).toBe('clear');
});

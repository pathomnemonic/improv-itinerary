// The bench ranking context for a day, from inputs the app already computes: the day's forecast
// (weather) and the day's energy load (energy). Pure. A missing forecast leaves weather 'unknown'
// and a day with no placed stops leaves energy 'medium': unknown stays unknown, never guessed.

import type { BenchContext, ContextWeather } from './bench';
import type { DayLoad } from './energy';
import type { DailyForecast } from './forecast';
import { forecastContextWeather } from './weather-swap';

export function benchContextForDay(input: {
  forecast: DailyForecast | null;
  load: DayLoad | null;
}): BenchContext {
  let weather: ContextWeather = 'unknown';
  if (input.forecast) weather = forecastContextWeather(input.forecast) ?? 'clear';
  // A full or over-full day wants restful ideas; a light day can take a stretch.
  const level = input.load?.level;
  const energy = level === 'over' || level === 'full' ? 'low' : level === 'light' ? 'high' : 'medium';
  return { energy, weather, indoorsOnly: false };
}

// Weather mood: turns a day's forecast into the few things the interface
// can show quietly, never as numbers on top of the plan. A sky (what is
// falling or hanging in it), a heat band, and the gear the traveler would
// reach for. Pure: the same forecast always gives the same mood, and a
// forecast we cannot read gives none, so nothing is ever invented.

import type { DailyForecast } from './forecast';
import { formatTemp } from './prefs';

export type Sky = 'clear' | 'partly' | 'cloud' | 'fog' | 'drizzle' | 'rain' | 'storm' | 'snow';
export type Heat = 'cold' | 'cool' | 'mild' | 'warm' | 'hot';
export type Gear = 'umbrella' | 'jacket' | 'sweat';

export interface WeatherMood {
  sky: Sky;
  heat: Heat;
  /** Small things the traveler wears or shows, in drawing order. */
  gear: Gear[];
  /** Falling harder than usual (heavy rain, a storm, snow showers). */
  heavy: boolean;
  /** One plain sentence for people who cannot see the scene. */
  words: string;
}

export function skyForCode(code: number): Sky | null {
  if (code === 0 || code === 1) return 'clear';
  if (code === 2) return 'partly';
  if (code === 3) return 'cloud';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 57) return 'drizzle';
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95 && code <= 99) return 'storm';
  return null;
}

export function heatForHigh(highC: number): Heat {
  if (highC < 3) return 'cold';
  if (highC < 12) return 'cool';
  if (highC < 24) return 'mild';
  if (highC < 30) return 'warm';
  return 'hot';
}

const SKY_WORDS: Record<Sky, string> = {
  clear: 'Clear skies',
  partly: 'Some cloud',
  cloud: 'Overcast',
  fog: 'Foggy',
  drizzle: 'A little drizzle',
  rain: 'Rain',
  storm: 'Thunderstorms',
  snow: 'Snow',
};

export function weatherMood(f: DailyForecast | null): WeatherMood | null {
  if (!f || !Number.isFinite(f.highC)) return null;
  const sky = skyForCode(f.weatherCode);
  if (sky === null) return null;
  const heat = heatForHigh(f.highC);
  const gear: Gear[] = [];
  if (sky === 'drizzle' || sky === 'rain' || sky === 'storm') gear.push('umbrella');
  if (heat === 'cold' || heat === 'cool' || sky === 'snow') gear.push('jacket');
  if (heat === 'hot' && sky !== 'rain' && sky !== 'storm' && sky !== 'snow') gear.push('sweat');
  const heavy = sky === 'storm' || sky === 'snow' || f.weatherCode === 65 || f.weatherCode === 67 || f.weatherCode === 82 || f.weatherCode === 75;
  const bring = gear
    .filter((g) => g !== 'sweat')
    .map((g) => (g === 'umbrella' ? 'an umbrella' : 'a jacket'));
  const words =
    SKY_WORDS[sky] +
    ', about ' + formatTemp(f.highC) + '.' +
    (bring.length ? ' Take ' + bring.join(' and ') + '.' : '') +
    (gear.includes('sweat') ? ' It will be hot: water and shade.' : '');
  return { sky, heat, gear, heavy, words };
}

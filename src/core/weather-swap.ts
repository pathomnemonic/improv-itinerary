// Weather swap proposals: when adverse weather is forecast for a
// day, an outdoor anchor on that day is at risk, and an indoor bench
// idea that fits the same slot can be proposed as a swap. The
// proposal is pure data: nothing here applies anything. Applying
// goes through the normal proposed versus applied change review
// (core/change-review.ts buildWeatherSwapReview) and the apply
// service (services/apply-weather-swap.ts).
//
// Evidence rules, no fabrication: an item is outdoor only when a
// source in the app says so (its own conditions say it needs dry
// weather, or its catalog place is marked outdoor), and indoor only
// when a source says so (its conditions say rain ready, which the
// bench treats as indoor, or its catalog place is marked indoor).
// An item with no evidence either way is never proposed about:
// unknown stays unknown.

import {
  DEFAULT_BENCH_DURATION_MIN,
  DEFAULT_DAILY_PROMOTION_CAP,
  rankBench,
  type ContextWeather,
} from './bench';
import type { DailyForecast } from './forecast';
import { catalogPlaceForItem } from './location-line';
import { minutesToLabel } from './time';
import type { Day, Item } from './types';

export interface WeatherSwapProposal {
  dayId: string;
  outdoorItemId: string;
  outdoorTitle: string;
  alternativeItemId: string;
  alternativeTitle: string;
  startMin: number;
  endMin: number;
  /** The forecast label verbatim from the DailyForecast. */
  forecastLabel: string;
  /** One plain sentence naming the forecast and the swap. */
  line: string;
}

/**
 * The bench context weather a forecast maps to, or null when the
 * forecast is no reason to swap anything. Precipitation labels
 * (rain, drizzle, thunderstorms, hail storms, snow) all land in the
 * bench weather axis's adverse bucket, 'rain': snow is precipitation
 * and ruins the same outdoor plans. Clear, overcast, fog and every
 * other label map to null: they are never stretched into a swap
 * reason.
 */
export function forecastContextWeather(forecast: DailyForecast): ContextWeather | null {
  switch (forecast.label) {
    case 'Rain':
    case 'Drizzle':
    case 'Thunderstorms':
    case 'Storms with hail':
    case 'Snow':
      return 'rain';
    default:
      return null;
  }
}

/**
 * Outdoor evidence for one item, the same rule planWeatherSwaps
 * uses: the item's own conditions say it needs dry weather, or its
 * catalog place is marked outdoor. Exported so the pivot card
 * (core/pivot.ts) classifies fork sides by exactly this evidence and
 * never by a second, divergent rule. No evidence either way is not
 * outdoor: unknown stays unknown.
 */
export function itemIsOutdoor(item: Item): boolean {
  if (item.conditions?.weather === 'dry') return true;
  return catalogPlaceForItem(item)?.indoor === false;
}

/**
 * Indoor evidence for one item: its conditions say rain ready (which
 * the bench treats as indoor), or its catalog place is marked
 * indoor. The pivot card's wet side rests on this evidence alone.
 */
export function itemIsIndoor(item: Item): boolean {
  if (item.conditions?.weather === 'rain') return true;
  return catalogPlaceForItem(item)?.indoor === true;
}

function isOutdoor(item: Item): boolean {
  return itemIsOutdoor(item);
}

function isIndoor(item: Item): boolean {
  return itemIsIndoor(item);
}

function effectiveDurationMin(item: Item): number {
  return item.durationMin ?? DEFAULT_BENCH_DURATION_MIN;
}

/**
 * The weather swap proposals for one day, best first per outdoor
 * item, outdoor items in day order (startMin, then sortOrder).
 * Empty when the forecast is not adverse, or is for another date.
 * Each indoor alternative is proposed for at most one outdoor item,
 * and the day's proposals are capped at the app's daily promotion
 * cap: a swap is a promotion. Pure and deterministic; the inputs
 * are never mutated.
 */
export function planWeatherSwaps(input: {
  day: Day;
  items: readonly Item[];
  forecast: DailyForecast;
}): WeatherSwapProposal[] {
  const { day, items, forecast } = input;
  if (forecastContextWeather(forecast) === null) return [];
  if (forecast.date !== day.date) return [];

  const dayItems = items.filter((i) => i.dayId === day.id);
  const outdoorItems = dayItems
    .filter(
      (i) =>
        i.kind === 'anchor' &&
        i.status === 'planned' &&
        i.startMin !== null &&
        i.endMin !== null &&
        i.endMin > i.startMin &&
        isOutdoor(i),
    )
    .sort(
      (a, b) =>
        (a.startMin as number) - (b.startMin as number) || a.sortOrder - b.sortOrder,
    );
  if (outdoorItems.length === 0) return [];
  const alternatives = dayItems.filter(
    (i) => i.kind === 'bench' && i.status === 'planned' && isIndoor(i),
  );
  if (alternatives.length === 0) return [];

  const usedAlternativeIds = new Set<string>();
  const proposals: WeatherSwapProposal[] = [];
  for (const outdoor of outdoorItems) {
    if (proposals.length >= DEFAULT_DAILY_PROMOTION_CAP) break;
    const startMin = outdoor.startMin as number;
    const endMin = outdoor.endMin as number;
    const slotMin = endMin - startMin;
    const fitting = alternatives.filter(
      (a) => !usedAlternativeIds.has(a.id) && effectiveDurationMin(a) <= slotMin,
    );
    if (fitting.length === 0) continue;
    const ranked = rankBench(fitting, slotMin, {
      weather: 'rain',
      energy: 'medium',
      indoorsOnly: true,
    }).filter((m) => m.verdict !== 'does-not-fit');
    const best = ranked[0];
    if (!best) continue;
    const alternative = best.item;
    usedAlternativeIds.add(alternative.id);
    proposals.push({
      dayId: day.id,
      outdoorItemId: outdoor.id,
      outdoorTitle: outdoor.title,
      alternativeItemId: alternative.id,
      alternativeTitle: alternative.title,
      startMin,
      endMin,
      forecastLabel: forecast.label,
      line:
        forecast.label +
        ' is forecast: ' +
        outdoor.title +
        ' is an outdoor plan, and ' +
        alternative.title +
        ' is indoors and fits the same time, ' +
        minutesToLabel(startMin) +
        ' to ' +
        minutesToLabel(endMin) +
        '.',
    });
  }
  return proposals;
}

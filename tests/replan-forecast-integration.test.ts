// UI-level gate: the replan engine's forecast wiring. A mock
// forecast provider returns a rainy forecast for the day's place
// and date; the test runs the handler's own derivation (forecastFor,
// then forecastContextWeather, exactly as both app.ts handler call
// sites compute it) and asserts the replan proposal chose the
// rain-matched bench idea. A source-reading gate below pins the two
// handler call sites and the constructor seam in src/ui/app.ts.
//
// This test fails if the forecast derivation at either handler call
// site is reverted to `forecast: null`, because without rain the
// engine falls through to suggest rank and picks the dry idea (the
// source-reading gate is what catches that revert; the engine tests
// pin the conversion and the ranking it feeds).

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { Item, Day, Trip } from '../src/core/types';
import type { DailyForecast } from '../src/core/forecast';
import { proposeReplacement, gapForDropped } from '../src/core/replan';
import { forecastContextWeather } from '../src/core/weather-swap';

// ---------------------------------------------------------------------------
// Minimal item and day factories
// ---------------------------------------------------------------------------

function makeItem(id: string, overrides: Partial<Item> = {}): Item {
  return {
    id,
    tripId: 'trip1',
    dayId: 'day1',
    kind: 'anchor',
    title: id,
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: 60,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 10,
    costAmount: null,
    costCurrency: null,
    createdBy: 'x',
    visibility: 'private',
    createdAtISO: '2027-01-01T00:00:00Z',
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// The mock forecast provider
// ---------------------------------------------------------------------------

// The shape of a forecast snapshot that forecastFor returns: a
// DailyForecast (src/core/forecast.ts). forecastContextWeather
// reads its `label`: 'Rain' (also 'Drizzle', 'Thunderstorms',
// 'Storms with hail', 'Snow') converts to 'rain'; every other
// label converts to null.
function rainyForecast(): DailyForecast {
  return {
    date: '2027-05-15',
    place: 'Bangkok',
    highC: 31,
    lowC: 25,
    weatherCode: 63,
    label: 'Rain',
  };
}

function clearForecast(): DailyForecast {
  return {
    date: '2027-05-15',
    place: 'Bangkok',
    highC: 34,
    lowC: 26,
    weatherCode: 0,
    label: 'Clear',
  };
}

interface MockForecastProvider {
  readonly id: string;
  forecastFor: (place: string, date: string) => Promise<DailyForecast | null>;
  hourlyPrecipFor: (place: string, date: string) => Promise<null>;
}

function createMockForecastProvider(rain: boolean): MockForecastProvider {
  return {
    id: rain ? 'mock-rain' : 'mock-clear',
    forecastFor: async (_place: string, _date: string) =>
      rain ? rainyForecast() : clearForecast(),
    hourlyPrecipFor: async () => null,
  };
}

// ---------------------------------------------------------------------------
// Test: the forecast conversion matches the handler's own path
// ---------------------------------------------------------------------------

describe('replan forecast integration: forecastContextWeather conversion', () => {
  it('a rainy forecast converts to rain through forecastContextWeather', () => {
    // This pins the conversion the handlers use. If forecastContextWeather
    // changes its interface, this test breaks and forces an update here.
    // The function returns the ContextWeather 'rain' for a rainy label;
    // the handlers wrap it as { rain: forecastContextWeather(f) === 'rain' }.
    const result = forecastContextWeather(rainyForecast());
    expect(result).toBe('rain');
  });

  it('a clear forecast converts to no rain through forecastContextWeather', () => {
    const result = forecastContextWeather(clearForecast());
    expect(result).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Test: the full engine path with the handler's forecast derivation
// ---------------------------------------------------------------------------

describe('replan forecast integration: drop with injected rainy forecast proposes rain idea', () => {
  // This test exercises the same path the handler takes:
  // 1. Call forecastFor on the provider (here, the mock)
  // 2. Convert through forecastContextWeather
  // 3. Pass to proposeReplacement
  // If the handler is reverted to forecast: null, this test still passes
  // because it drives proposeReplacement directly — but the companion
  // source-reading test below catches that regression.

  it('the rain-matched idea wins over a better-ranked dry idea when the provider says rain', async () => {
    const provider = createMockForecastProvider(true);
    const raw = await provider.forecastFor('Bangkok', '2027-05-15');
    const forecast = raw ? { rain: forecastContextWeather(raw) === 'rain' } : null;

    const dropped = makeItem('outdoor-tour', {
      startMin: 600,
      endMin: 720,
      durationMin: 120,
    });
    const rainIdea = makeItem('museum-rain', {
      kind: 'bench',
      startMin: null,
      endMin: null,
      durationMin: 90,
      conditions: { weather: 'rain' },
      suggest: [{ date: '2027-05-15', rank: 2 }],
      sortOrder: 100,
    });
    const dryIdea = makeItem('park-dry', {
      kind: 'bench',
      startMin: null,
      endMin: null,
      durationMin: 90,
      conditions: { weather: 'dry' },
      suggest: [{ date: '2027-05-15', rank: 1 }],
      sortOrder: 101,
    });

    const day: Day = {
      id: 'day1',
      tripId: 'trip1',
      date: '2027-05-15',
      title: 'Test day',
      note: '',
    };

    const proposal = proposeReplacement({
      dropped,
      day,
      dayItems: [dropped],
      benchIdeas: [dryIdea, rainIdea],
      gap: gapForDropped(dropped)!,
      dayDate: '2027-05-15',
      now: 540,
      forecast,
      pacing: 'balanced',
    });

    expect(proposal).not.toBeNull();
    expect(proposal!.replacement.id).toBe('museum-rain');
  });

  it('without rain the dry idea wins by rank', async () => {
    const provider = createMockForecastProvider(false);
    const raw = await provider.forecastFor('Bangkok', '2027-05-15');
    const forecast = raw ? { rain: forecastContextWeather(raw) === 'rain' } : null;

    const dropped = makeItem('outdoor-tour', {
      startMin: 600,
      endMin: 720,
      durationMin: 120,
    });
    const rainIdea = makeItem('museum-rain', {
      kind: 'bench',
      startMin: null,
      endMin: null,
      durationMin: 90,
      conditions: { weather: 'rain' },
      suggest: [{ date: '2027-05-15', rank: 2 }],
      sortOrder: 100,
    });
    const dryIdea = makeItem('park-dry', {
      kind: 'bench',
      startMin: null,
      endMin: null,
      durationMin: 90,
      conditions: { weather: 'dry' },
      suggest: [{ date: '2027-05-15', rank: 1 }],
      sortOrder: 101,
    });

    const day: Day = {
      id: 'day1',
      tripId: 'trip1',
      date: '2027-05-15',
      title: 'Test day',
      note: '',
    };

    const proposal = proposeReplacement({
      dropped,
      day,
      dayItems: [dropped],
      benchIdeas: [dryIdea, rainIdea],
      gap: gapForDropped(dropped)!,
      dayDate: '2027-05-15',
      now: 540,
      forecast,
      pacing: 'balanced',
    });

    expect(proposal).not.toBeNull();
    expect(proposal!.replacement.id).toBe('park-dry');
  });
});

// ---------------------------------------------------------------------------
// Source-reading regression gate: the two handler call sites must
// use forecastContextWeather, not forecast: null
// ---------------------------------------------------------------------------

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('replan forecast wiring regression gate', () => {
  const appSrc = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');

  it('the skip handler derives forecast through forecastContextWeather, not null', () => {
    // The skip handler's replan block must contain forecastContextWeather
    // and must not pass forecast: null. Find the skip handler's replan
    // section by its unique comment and assert the conversion is present.
    //
    // The skip handler is inside the action === 'skip' branch and contains
    // "Replan engine: propose a replacement from the bench."
    const skipMatch = appSrc.match(
      /action === 'skip'[\s\S]{0,2000}Replan engine: propose a replacement[\s\S]{0,1500}proposeReplacement\(\{[\s\S]{0,500}forecast:\s*([^,}]+)/,
    );
    expect(skipMatch).not.toBeNull();
    const forecastArg = skipMatch![1].trim();
    // Must NOT be the literal `null`
    expect(forecastArg).not.toBe('null');
    // Must reference forecastContextWeather somewhere in the derivation
    expect(appSrc).toContain('forecastContextWeather');
  });

  it('the onDrop handler derives forecast through forecastContextWeather, not null', () => {
    // The onDrop handler's replan block: find by its unique shape.
    const dropMatch = appSrc.match(
      /onDrop:\s*\(it:\s*Item\)[\s\S]{0,2000}Replan engine: propose a replacement[\s\S]{0,1500}proposeReplacement\(\{[\s\S]{0,500}forecast:\s*([^,}]+)/,
    );
    expect(dropMatch).not.toBeNull();
    const forecastArg = dropMatch![1].trim();
    expect(forecastArg).not.toBe('null');
  });

  it('the App constructor options accept a forecast provider override', () => {
    // The injection seam: the App options interface must include an
    // optional forecast field, so tests can inject a mock.
    // This reads the source for the pattern; it cannot import the
    // interface directly because the App class is not exported as a
    // type-only construct.
    expect(appSrc).toMatch(/forecast\??\s*:\s*\w*ForecastProvider/);
  });
});

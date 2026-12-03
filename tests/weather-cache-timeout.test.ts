// Slice 17a weather bridge fixes (record: Claude 10.1 and 10.2,
// GPT 46 and 47): the daily forecast cache is TTL bound on the
// hourly cache's pattern and never stores a null, both Open-Meteo
// requests carry a timeout so a stall becomes the promised null,
// and a slow response never overwrites a fresher cache entry.
// Every fetch is a stub; no live network anywhere in this file.

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DAILY_CACHE_TTL_MS,
  OpenMeteoForecastProvider,
  type FetchLike,
} from '../src/services/weather';

const DATE = '2027-03-12';
const T0 = 1_800_000_000_000;

function dailyBody(code = 0, high = 31.4, low = 24.6, date: string = DATE) {
  return {
    daily: {
      time: [date],
      weather_code: [code],
      temperature_2m_max: [high],
      temperature_2m_min: [low],
    },
  };
}

function hourlyBody(probability: number) {
  return {
    hourly: {
      time: [DATE + 'T14:00'],
      precipitation_probability: [probability],
    },
  };
}

type FetchResult = { ok: boolean; json: () => Promise<unknown> };
const okWith = (body: unknown): FetchResult => ({ ok: true, json: async () => body });

// A fetch whose responses the test settles by hand, in call order.
function deferredFetch(): {
  fetchFn: FetchLike;
  pending: { resolve: (v: FetchResult) => void }[];
} {
  const pending: { resolve: (v: FetchResult) => void }[] = [];
  const fetchFn: FetchLike = () =>
    new Promise<FetchResult>((resolve) => {
      pending.push({ resolve });
    });
  return { fetchFn, pending };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('daily forecast cache', () => {
  it('does not cache a failed fetch: the next ask retries and can succeed', async () => {
    let calls = 0;
    const provider = new OpenMeteoForecastProvider(async () => {
      calls++;
      if (calls === 1) throw new Error('offline');
      return okWith(dailyBody(61, 29, 23));
    });
    expect(await provider.forecastFor('Bangkok', DATE)).toBeNull();
    const second = await provider.forecastFor('Bangkok', DATE);
    expect(second?.label).toBe('Rain');
    expect(calls).toBe(2);
    // The success is cached: a third ask inside the TTL fetches nothing.
    expect(await provider.forecastFor('Bangkok', DATE)).toEqual(second);
    expect(calls).toBe(2);
  });

  it('does not cache an out of range answer either', async () => {
    let calls = 0;
    const provider = new OpenMeteoForecastProvider(async () => {
      calls++;
      return okWith(calls === 1 ? dailyBody(0, 31, 24, '2027-03-20') : dailyBody(0));
    });
    expect(await provider.forecastFor('Bangkok', DATE)).toBeNull();
    expect((await provider.forecastFor('Bangkok', DATE))?.label).toBe('Clear');
    expect(calls).toBe(2);
  });

  it('serves a cached forecast inside its TTL and refetches after it', async () => {
    let now = T0;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    let calls = 0;
    const provider = new OpenMeteoForecastProvider(async () => {
      calls++;
      return okWith(calls === 1 ? dailyBody(0) : dailyBody(61, 29, 23));
    });
    expect((await provider.forecastFor('Bangkok', DATE))?.label).toBe('Clear');
    now += DAILY_CACHE_TTL_MS - 1;
    expect((await provider.forecastFor('Bangkok', DATE))?.label).toBe('Clear');
    expect(calls).toBe(1);
    now += 2;
    expect((await provider.forecastFor('Bangkok', DATE))?.label).toBe('Rain');
    expect(calls).toBe(2);
  });

  it('a slow daily response does not overwrite a fresher cache entry', async () => {
    let now = T0;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const { fetchFn, pending } = deferredFetch();
    const provider = new OpenMeteoForecastProvider(fetchFn);
    const slow = provider.forecastFor('Bangkok', DATE);
    now += 1000;
    const fast = provider.forecastFor('Bangkok', DATE);
    expect(pending).toHaveLength(2);
    pending[1].resolve(okWith(dailyBody(61, 29, 23)));
    expect((await fast)?.label).toBe('Rain');
    pending[0].resolve(okWith(dailyBody(0)));
    // The slow caller still gets its own answer...
    expect((await slow)?.label).toBe('Clear');
    // ...but the cache kept the fresher one.
    now += 1000;
    expect((await provider.forecastFor('Bangkok', DATE))?.label).toBe('Rain');
    expect(pending).toHaveLength(2);
  });
});

describe('weather request timeout', () => {
  it('a stalled daily request resolves null at the timeout, and the next ask retries', async () => {
    let calls = 0;
    const provider = new OpenMeteoForecastProvider(
      async () => {
        calls++;
        if (calls === 1) return new Promise<FetchResult>(() => {});
        return okWith(dailyBody(0));
      },
      { timeoutMs: 25 },
    );
    expect(await provider.forecastFor('Bangkok', DATE)).toBeNull();
    expect((await provider.forecastFor('Bangkok', DATE))?.label).toBe('Clear');
    expect(calls).toBe(2);
  });

  it('a stalled hourly request resolves null at the timeout', async () => {
    const provider = new OpenMeteoForecastProvider(
      async () => new Promise<FetchResult>(() => {}),
      { timeoutMs: 25 },
    );
    expect(await provider.hourlyPrecipFor('Bangkok', DATE)).toBeNull();
  });
});

describe('hourly snapshot cache', () => {
  it('a slow hourly response does not overwrite a fresher cache entry', async () => {
    let now = T0;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const { fetchFn, pending } = deferredFetch();
    const provider = new OpenMeteoForecastProvider(fetchFn);
    const slow = provider.hourlyPrecipFor('Bangkok', DATE);
    now += 1000;
    const fast = provider.hourlyPrecipFor('Bangkok', DATE);
    expect(pending).toHaveLength(2);
    pending[1].resolve(okWith(hourlyBody(65)));
    const fastSnapshot = await fast;
    expect(fastSnapshot?.hours).toEqual([{ startMin: 840, probability: 0.65 }]);
    expect(fastSnapshot?.fetchedAtISO).toBe(new Date(T0 + 1000).toISOString());
    pending[0].resolve(okWith(hourlyBody(10)));
    // The slow caller still gets its own (older) snapshot...
    const slowSnapshot = await slow;
    expect(slowSnapshot?.hours).toEqual([{ startMin: 840, probability: 0.1 }]);
    // ...but the cache kept the fresher entry, fetch time included:
    // the pivot settling rule compares snapshots by that time, so a
    // cache that moved backwards would corrupt its reasoning.
    now += 1000;
    const cached = await provider.hourlyPrecipFor('Bangkok', DATE);
    expect(cached?.fetchedAtISO).toBe(new Date(T0 + 1000).toISOString());
    expect(cached?.hours).toEqual([{ startMin: 840, probability: 0.65 }]);
    expect(pending).toHaveLength(2);
  });
});

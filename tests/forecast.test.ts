import { describe, expect, it } from 'vitest';
import {
  coordinatesForPlace,
  forecastChipText,
  forecastFromOpenMeteo,
  weatherCodeLabel,
} from '../src/core/forecast';
import { OpenMeteoForecastProvider, type FetchLike } from '../src/services/weather';
import { mount as mountForecastChip } from '../src/ui/forecast-chip';
import { FakeElement, installFakeDocument } from './fake-dom';

// Forecast chip: pure code mapping, catalog coordinates (no geocoding
// call), and the Open-Meteo provider behind an injected fake fetch.
// No live network anywhere in this file: every fetch is a stub.

const DATE = '2027-03-12';

function openMeteoBody(date: string, code = 0, high = 31.4, low = 24.6) {
  return {
    daily: {
      time: [date],
      weather_code: [code],
      temperature_2m_max: [high],
      temperature_2m_min: [low],
    },
  };
}

describe('forecast core', () => {
  it('maps WMO weather codes to short labels, and unknown codes to nothing', () => {
    expect(weatherCodeLabel(0)).toBe('Clear');
    expect(weatherCodeLabel(2)).toBe('Partly cloudy');
    expect(weatherCodeLabel(61)).toBe('Rain');
    expect(weatherCodeLabel(71)).toBe('Snow');
    expect(weatherCodeLabel(95)).toBe('Thunderstorms');
    expect(weatherCodeLabel(999)).toBeNull();
  });

  it('resolves catalog places to coordinates from the places data', () => {
    const bangkok = coordinatesForPlace('Bangkok');
    expect(bangkok?.city).toBe('Bangkok');
    expect(bangkok?.lat).toBeCloseTo(13.75, 1);
    expect(bangkok?.lng).toBeCloseTo(100.5, 1);
    // A day title that names the city resolves to the same place.
    expect(coordinatesForPlace('Bangkok arrival')?.city).toBe('Bangkok');
    expect(coordinatesForPlace('lisbon')?.city).toBe('Lisbon');
    expect(coordinatesForPlace('Fictional Falls')).toBeNull();
    expect(coordinatesForPlace('')).toBeNull();
  });

  it('reads one day out of an Open-Meteo daily response', () => {
    const forecast = forecastFromOpenMeteo(openMeteoBody(DATE), 'Bangkok', DATE);
    expect(forecast).toMatchObject({ date: DATE, place: 'Bangkok', weatherCode: 0, label: 'Clear' });
    expect(forecast?.highC).toBeCloseTo(31.4);
    expect(forecastChipText(forecast!)).toBe('Clear · 31° / 25°');
    // A date the response does not cover (out of forecast range) is null.
    expect(forecastFromOpenMeteo(openMeteoBody(DATE), 'Bangkok', '2027-04-01')).toBeNull();
    // An unmapped weather code is null, never a fabricated label.
    expect(forecastFromOpenMeteo(openMeteoBody(DATE, 999), 'Bangkok', DATE)).toBeNull();
    expect(forecastFromOpenMeteo(null, 'Bangkok', DATE)).toBeNull();
    expect(forecastFromOpenMeteo({}, 'Bangkok', DATE)).toBeNull();
  });
});

describe('Open-Meteo forecast provider', () => {
  it('fetches the day for the catalog coordinates and caches per place and date', async () => {
    const urls: string[] = [];
    const fetchFn: FetchLike = async (url) => {
      urls.push(url);
      return { ok: true, json: async () => openMeteoBody(DATE, 61, 29, 23) };
    };
    const provider = new OpenMeteoForecastProvider(fetchFn);
    const first = await provider.forecastFor('Bangkok', DATE);
    expect(first?.label).toBe('Rain');
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain('https://api.open-meteo.com/v1/forecast?');
    expect(urls[0]).toContain('latitude=13.');
    expect(urls[0]).toContain('longitude=100.');
    expect(urls[0]).toContain('start_date=' + DATE);
    const second = await provider.forecastFor('Bangkok', DATE);
    expect(second).toEqual(first);
    expect(urls).toHaveLength(1);
  });

  it('returns no forecast for an unknown place, without any fetch', async () => {
    let calls = 0;
    const fetchFn: FetchLike = async () => {
      calls++;
      return { ok: true, json: async () => openMeteoBody(DATE) };
    };
    const provider = new OpenMeteoForecastProvider(fetchFn);
    expect(await provider.forecastFor('Fictional Falls', DATE)).toBeNull();
    expect(calls).toBe(0);
  });

  it('returns no forecast when offline, on an error response, or out of range', async () => {
    const offline = new OpenMeteoForecastProvider(async () => {
      throw new Error('offline');
    });
    expect(await offline.forecastFor('Bangkok', DATE)).toBeNull();

    const failing = new OpenMeteoForecastProvider(async () => ({
      ok: false,
      json: async () => ({}),
    }));
    expect(await failing.forecastFor('Bangkok', DATE)).toBeNull();

    const outOfRange = new OpenMeteoForecastProvider(async () => ({
      ok: true,
      json: async () => openMeteoBody('2027-03-20'),
    }));
    expect(await outOfRange.forecastFor('Bangkok', DATE)).toBeNull();
  });
});

describe('forecast chip view', () => {
  it('renders the chip text when a forecast exists', async () => {
    installFakeDocument();
    const container = new FakeElement('div');
    mountForecastChip(container as unknown as HTMLElement, {
      provider: {
        id: 'fake',
        forecastFor: async () => ({
          date: DATE,
          place: 'Bangkok',
          highC: 31.4,
          lowC: 24.6,
          weatherCode: 0,
          label: 'Clear',
        }),
      },
      place: 'Bangkok',
      dateISO: DATE,
    });
    await new Promise((r) => setTimeout(r, 0));
    const chip = container.children[0];
    expect(chip.className).toBe('forecast-chip');
    expect(chip.hidden).toBe(false);
    expect(chip.textContent).toBe('Clear · 31° / 25°');
  });

  it('renders nothing visible when there is no forecast or no place', async () => {
    installFakeDocument();
    const container = new FakeElement('div');
    mountForecastChip(container as unknown as HTMLElement, {
      provider: { id: 'fake', forecastFor: async () => null },
      place: 'Bangkok',
      dateISO: DATE,
    });
    const noPlace = new FakeElement('div');
    mountForecastChip(noPlace as unknown as HTMLElement, {
      provider: {
        id: 'fake',
        forecastFor: async () => {
          throw new Error('must not be called');
        },
      },
      place: null,
      dateISO: DATE,
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(container.children[0].hidden).toBe(true);
    expect(container.children[0].textContent).toBe('');
    expect(noPlace.children[0].hidden).toBe(true);
  });

  it('returns a handle and hides the chip when the provider throws synchronously', async () => {
    installFakeDocument();
    const container = new FakeElement('div');
    // Provider whose forecastFor throws synchronously (not a rejected promise).
    const handle = mountForecastChip(container as unknown as HTMLElement, {
      provider: {
        id: 'sync-throw',
        forecastFor() {
          throw new Error('synchronous kaboom');
        },
      },
      place: 'Bangkok',
      dateISO: DATE,
    });
    // mount must return a handle even though the provider threw.
    expect(handle).toBeDefined();
    expect(typeof handle.destroy).toBe('function');
    // Let the microtask queue flush so the .catch() runs.
    await new Promise((r) => setTimeout(r, 0));
    // The chip must stay hidden — no stranded visible element.
    const chip = container.children[0];
    expect(chip.hidden).toBe(true);
    expect(chip.textContent).toBe('');
    // destroy must still work cleanly.
    handle.destroy();
  });
});

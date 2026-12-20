import { describe, expect, it } from 'vitest';
import { LastGoodForecastStore, LAST_GOOD_MAX_AGE_MS, asOfLabel } from '../src/services/forecast-last-good';
import { RoutedForecastProvider } from '../src/services/weather';
import { mount } from '../src/ui/forecast-chip';

const F = { date: '2027-03-12', place: 'Lisbon', highC: 20, lowC: 12, weatherCode: 61, label: 'Rain' };
const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

describe('last good forecast', () => {
  it('stores, serves inside the age limit, and expires after it', () => {
    let now = 1_000_000;
    const s = new LastGoodForecastStore(mem(), () => now);
    s.record('Lisbon', F.date, F);
    expect(s.lastGoodFor('Lisbon', F.date)?.forecast.label).toBe('Rain');
    now += LAST_GOOD_MAX_AGE_MS + 1;
    expect(s.lastGoodFor('Lisbon', F.date)).toBeNull();
  });
  it('survives corrupt storage and a null storage', () => {
    const bad = { getItem: () => '{nope', setItem: () => { throw new Error('full'); } };
    const s = new LastGoodForecastStore(bad);
    expect(() => s.record('A', 'd', F)).not.toThrow();
    expect(s.lastGoodFor('A', 'd')).toBeNull();
    expect(new LastGoodForecastStore(null).lastGoodFor('A', 'd')).toBeNull();
  });
  it('labels age honestly', () => {
    expect(asOfLabel(0, 30 * 60_000)).toBe('as of just now');
    expect(asOfLabel(0, 5 * 3_600_000)).toBe('as of 5 hours ago');
    expect(asOfLabel(0, 49 * 3_600_000)).toBe('as of 2 days ago');
  });
  it('the routed provider records successes, serves nothing fresh when offline, and the chip labels the old one', async () => {
    const store = new LastGoodForecastStore(mem());
    const ok = { ok: true, json: async () => ({ daily: { time: [F.date], weather_code: [61], temperature_2m_max: [20], temperature_2m_min: [12] } }) };
    const online = new RoutedForecastProvider(async () => ok, { lastGood: store });
    expect(await online.forecastFor('Lisbon', F.date)).not.toBeNull();
    const offline = new RoutedForecastProvider(async () => { throw new Error('offline'); }, { lastGood: store });
    expect(await offline.forecastFor('Lisbon', F.date)).toBeNull();
    expect(offline.lastGoodFor('Lisbon', F.date)).not.toBeNull();
  });
});

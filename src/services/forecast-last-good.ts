// Last good forecast: the most recent forecast that actually arrived for a
// place and date, kept on the device so the day header can still say
// something useful with no signal, honestly labelled with when it was
// fetched. A stored forecast is never served as fresh: callers get it only
// from lastGoodFor, and only when the live ask returned nothing.

import type { DailyForecast } from '../core/forecast';

export const LAST_GOOD_KEY = 'improv.forecast.last-good.v1';
/** Older than this and a stored forecast says nothing worth showing. */
export const LAST_GOOD_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 80;

export interface StoredForecast {
  forecast: DailyForecast;
  fetchedAtMs: number;
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export class LastGoodForecastStore {
  constructor(
    private readonly storage: StorageLike | null,
    private readonly now: () => number = Date.now,
  ) {}

  private read(): Record<string, StoredForecast> {
    if (!this.storage) return {};
    try {
      const raw = this.storage.getItem(LAST_GOOD_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, StoredForecast>) : {};
    } catch {
      return {};
    }
  }

  record(place: string, dateISO: string, forecast: DailyForecast): void {
    if (!this.storage) return;
    const all = this.read();
    all[place + '|' + dateISO] = { forecast, fetchedAtMs: this.now() };
    const keys = Object.keys(all);
    if (keys.length > MAX_ENTRIES) {
      keys
        .sort((a, b) => (all[a]?.fetchedAtMs ?? 0) - (all[b]?.fetchedAtMs ?? 0))
        .slice(0, keys.length - MAX_ENTRIES)
        .forEach((k) => delete all[k]);
    }
    try {
      this.storage.setItem(LAST_GOOD_KEY, JSON.stringify(all));
    } catch {
      // Storage full or blocked: the live forecast still works.
    }
  }

  lastGoodFor(place: string, dateISO: string): StoredForecast | null {
    const hit = this.read()[place + '|' + dateISO];
    if (!hit || typeof hit.fetchedAtMs !== 'number' || !hit.forecast) return null;
    if (this.now() - hit.fetchedAtMs > LAST_GOOD_MAX_AGE_MS) return null;
    return hit;
  }
}

/** "as of Dec 20" style label for a stored forecast. */
export function asOfLabel(fetchedAtMs: number, nowMs: number): string {
  const ms = Math.max(0, nowMs - fetchedAtMs);
  if (ms < 45 * 60_000) return 'as of just now';
  const hours = Math.max(1, Math.round(ms / 3_600_000));
  if (hours < 24) return 'as of ' + hours + (hours === 1 ? ' hour ago' : ' hours ago');
  const days = Math.round(hours / 24);
  return 'as of ' + days + (days === 1 ? ' day ago' : ' days ago');
}

// Forecast chip view: one compact chip in a day header for that day's
// place (UI-SPEC.md, "Homes for the handbook content"). Standalone
// module in the packing view idiom: it asks the ForecastProvider for
// the day and renders the answer, or renders nothing at all. Absence
// is the graceful state: offline, out of forecast range, or an
// unknown place all leave the header exactly as it was, with no
// placeholder and no fabricated reading.

import { forecastChipText, type DailyForecast } from '../core/forecast';
import type { ForecastProvider } from '../services/weather';
import { asOfLabel, type StoredForecast } from '../services/forecast-last-good';

export interface ForecastChipOptions {
  provider: ForecastProvider;
  /** The day's place, as the day itself names it. */
  place: string | null;
  /** The day's ISO date (yyyy-mm-dd). */
  dateISO: string;
  /** Called once with the forecast when there is one (for the ambience). */
  onForecast?: (forecast: DailyForecast) => void;
}

export interface ForecastChipHandle {
  destroy: () => void;
}

export function mount(
  container: HTMLElement,
  options: ForecastChipOptions,
): ForecastChipHandle {
  let destroyed = false;
  const chip = document.createElement('span');
  chip.className = 'forecast-chip';
  chip.hidden = true;
  container.appendChild(chip);

  if (options.place !== null && options.place.trim() !== '') {
    const place = options.place;
    // The provider is invoked inside a promise continuation so a
    // synchronous throw takes the same no chip path as a rejection,
    // instead of escaping mount after the hidden chip is appended
    // and before the handle is returned.
    void Promise.resolve()
      .then(() => options.provider.forecastFor(place, options.dateISO))
      .then((forecast: DailyForecast | null) => {
        if (destroyed) return;
        if (forecast === null) {
          // Offline or failed: show the last forecast that did arrive, plainly labelled.
          const stale = (options.provider as { lastGoodFor?: (p: string, d: string) => StoredForecast | null })
            .lastGoodFor?.(place, options.dateISO);
          if (!stale) return;
          chip.textContent = forecastChipText(stale.forecast) + ' · ' + asOfLabel(stale.fetchedAtMs, Date.now());
          chip.classList.add('forecast-chip--stale');
          chip.hidden = false;
          return;
        }
        chip.textContent = forecastChipText(forecast);
        chip.hidden = false;
        try {
          options.onForecast?.(forecast);
        } catch {
          // The ambience is decoration: it never breaks the chip.
        }
      })
      .catch(() => {
        // A provider that throws anyway still means no chip.
      });
  }

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      chip.remove();
    },
  };
}

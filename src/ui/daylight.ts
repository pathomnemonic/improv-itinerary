// Time-of-day light: the app's atmosphere follows the sun a little. A soft
// wash at the top of the screen warms at dawn, glows amber at dusk, and
// goes away at night. It is only a data attribute here; the look is in the
// stylesheet and is switched off by calm mode and reduced transparency.

export type Light = 'dawn' | 'day' | 'dusk' | 'night';

/** Pure: the light for a local hour. */
export function lightForHour(hour: number): Light {
  if (hour >= 5 && hour < 8) return 'dawn';
  if (hour >= 8 && hour < 17) return 'day';
  if (hour >= 17 && hour < 21) return 'dusk';
  return 'night';
}

export function applyDaylight(now: Date = new Date()): Light {
  const light = lightForHour(now.getHours());
  const doc = (globalThis as { document?: Document }).document;
  doc?.documentElement.setAttribute('data-light', light);
  return light;
}

export function watchDaylight(): void {
  applyDaylight();
  try {
    globalThis.setInterval?.(() => applyDaylight(), 5 * 60_000);
  } catch {
    // No timers: the light is set once on open.
  }
}

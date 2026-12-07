// Home screen widget privacy preference: a device local setting
// only, in the pacing setting's pattern (ui/pacing-settings.ts).
// One localStorage record, try/catch throughout, and a device that
// refuses storage simply keeps the default.
//
// The glance payload leaves the app: it sits in a file the native
// widgets read and shows on the home screen to anyone holding the
// unlocked phone. Item titles are user authored and can carry
// addresses, booking references, or personal appointments, so the
// payload names blocks by a plain kind label (Booking, Stop,
// Idea) and shows only their times unless the traveler chooses
// otherwise. The default hides titles (the panel review's
// conservative default, Dec 3, 2026): showing titles is an
// explicit opt in, recorded as hideTitles false. The setting never
// syncs and never enters a share or edition payload; it only
// shapes what computeGlance hands the widget bridge.

export const GLANCE_SETTINGS_KEY = 'improv-itinerary.glance-settings';

export function readGlanceHideTitles(): boolean {
  try {
    const store = (globalThis as { localStorage?: Storage }).localStorage;
    if (!store) return true;
    const raw = store.getItem(GLANCE_SETTINGS_KEY);
    if (!raw) return true;
    const parsed = JSON.parse(raw) as { hideTitles?: unknown };
    return parsed.hideTitles !== false;
  } catch {
    return true;
  }
}

/** Saves the choice and says whether it stuck. A device that refuses
 *  storage keeps whatever was stored (the default, hide, when nothing
 *  was), and the caller must show that value, not the one asked for. */
export function setGlanceHideTitles(hideTitles: boolean): boolean {
  try {
    const store = (globalThis as { localStorage?: Storage }).localStorage;
    if (!store) return false;
    store.setItem(GLANCE_SETTINGS_KEY, JSON.stringify({ hideTitles }));
    return readGlanceHideTitles() === hideTitles;
  } catch {
    return false;
  }
}

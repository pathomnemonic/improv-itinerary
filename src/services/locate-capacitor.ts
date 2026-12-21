// LocateService over @capacitor/geolocation, plus the existing maps link-out.
// placeUrl/directionsUrl delegate to MapsLinkLocateService unchanged (no key,
// no bundled map). currentPosition is an additive capability. On web, the
// plugin uses navigator.geolocation, so the same code path works in the browser.
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { MapsLinkLocateService } from './capabilities';
import { getErrorLog } from './error-log';
import { showToast } from '../ui/toast';
import type { LocateService } from './capabilities';

export interface CurrentPosition {
  lat: number;
  lng: number;
  accuracyM: number;
  atISO: string;
}

export interface PositionLocateService extends LocateService {
  // Resolves null when permission is denied, location is unavailable, or it times out.
  currentPosition(): Promise<CurrentPosition | null>;
}

/**
 * The in app explanation shown before the system permission prompt on
 * native platforms. Plain everyday words, no hyphens or em dashes, says
 * what happens and what the user can do next.
 */
export const LOCATION_EXPLANATION =
  'This app uses your exact location to point you to your stay, ' +
  'show where you are on the map, and work out when to leave. ' +
  'Your position stays on this device and is never saved or shared. ' +
  'You can allow approximate location instead, or say no.';

/**
 * Whether the runtime has fine (precise) location granted.
 * When only coarse is granted this returns false.
 */
export async function hasFinePermission(): Promise<boolean> {
  try {
    const status = await Geolocation.checkPermissions();
    return status.location === 'granted';
  } catch {
    return false;
  }
}

/**
 * Combined permission and capability table.
 *
 * | Requested | User grants | enableHighAccuracy | Result            |
 * |-----------|-------------|--------------------|-------------------|
 * | fine      | fine        | true               | precise fix       |
 * | fine      | coarse only | false (fallback)   | approximate fix   |
 * | fine      | denied both | —                  | null (no fix)     |
 *
 * On web the browser handles its own prompt; the plugin's permission
 * APIs are native only, so ensurePermission is skipped on web.
 */
export class CapacitorLocateService implements PositionLocateService {
  private readonly links: LocateService;
  private readonly isNative: () => boolean;
  private readonly showExplanation: (message: string) => Promise<void>;

  constructor(
    links: LocateService = new MapsLinkLocateService(),
    isNative: () => boolean = () => Capacitor.isNativePlatform(),
    showExplanation: (message: string) => Promise<void> = defaultShowExplanation,
  ) {
    this.links = links;
    this.isNative = isNative;
    this.showExplanation = showExplanation;
  }

  placeUrl(query: string): string {
    return this.links.placeUrl(query);
  }

  directionsUrl(query: string): string {
    return this.links.directionsUrl(query);
  }

  async currentPosition(): Promise<CurrentPosition | null> {
    try {
      // On web, the browser prompts on its own. The plugin's permission APIs
      // are native-only.
      let useFine = true;
      if (this.isNative()) {
        const granted = await this.ensurePermission();
        if (!granted) return null;
        // After the permission round, check whether we actually have fine.
        useFine = await hasFinePermission();
      }
      const pos = await Geolocation.getCurrentPosition({
        enableHighAccuracy: useFine,
        timeout: 10_000,
        maximumAge: 60_000,
      });
      return {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracyM: pos.coords.accuracy,
        atISO: new Date(pos.timestamp).toISOString(),
      };
    } catch (err) {
      // The traveler still gets the plain null result, but the reason is
      // kept in the on device error log instead of being swallowed.
      getErrorLog().record('error', err, 'locate currentPosition');
      return null;
    }
  }

  private async ensurePermission(): Promise<boolean> {
    // "granted" on either channel means we can proceed.
    const anyGranted = (s: { location: string; coarseLocation: string }): boolean =>
      s.location === 'granted' || s.coarseLocation === 'granted';

    let status = await Geolocation.checkPermissions();
    if (anyGranted(status)) return true;

    // Both denied means the OS will not show a prompt again.
    if (status.location === 'denied' && status.coarseLocation === 'denied') return false;

    // Show a plain in app explanation before the system prompt so the
    // traveler knows why the app is asking and what happens with the data.
    await this.showExplanation(LOCATION_EXPLANATION);

    // Request fine and coarse together. On Android 12+ the system prompt
    // offers "Precise" and "Approximate" choices when both are requested.
    // If the user picks approximate, coarseLocation comes back granted
    // while location stays prompt-with-rationale or denied; the fallback
    // path in currentPosition then uses enableHighAccuracy: false.
    status = await Geolocation.requestPermissions({
      permissions: ['location', 'coarseLocation'],
    });
    return anyGranted(status);
  }
}

/**
 * Default in app explanation: the shared toast. Callers can inject a
 * custom UI (a bottom sheet, a modal) through the constructor.
 */
async function defaultShowExplanation(message: string): Promise<void> {
  showToast({ message, ms: 9000 });
}

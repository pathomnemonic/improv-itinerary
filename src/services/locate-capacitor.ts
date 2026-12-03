// LocateService over @capacitor/geolocation, plus the existing maps link-out.
// placeUrl/directionsUrl delegate to MapsLinkLocateService unchanged (no key,
// no bundled map). currentPosition is an additive capability. On web, the
// plugin uses navigator.geolocation, so the same code path works in the browser.
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { MapsLinkLocateService } from './capabilities';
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

export class CapacitorLocateService implements PositionLocateService {
  private readonly links: LocateService;
  private readonly isNative: () => boolean;

  constructor(
    links: LocateService = new MapsLinkLocateService(),
    isNative: () => boolean = () => Capacitor.isNativePlatform(),
  ) {
    this.links = links;
    this.isNative = isNative;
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
      if (this.isNative() && !(await this.ensurePermission())) return null;
      const pos = await Geolocation.getCurrentPosition({
        enableHighAccuracy: false,
        timeout: 10_000,
        maximumAge: 60_000,
      });
      return {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracyM: pos.coords.accuracy,
        atISO: new Date(pos.timestamp).toISOString(),
      };
    } catch {
      return null;
    }
  }

  private async ensurePermission(): Promise<boolean> {
    const granted = (s: { location: string; coarseLocation: string }) =>
      s.location === 'granted' || s.coarseLocation === 'granted';
    let status = await Geolocation.checkPermissions();
    if (granted(status)) return true;
    if (status.location === 'denied' && status.coarseLocation === 'denied') return false;
    status = await Geolocation.requestPermissions({ permissions: ['location', 'coarseLocation'] });
    return granted(status);
  }
}

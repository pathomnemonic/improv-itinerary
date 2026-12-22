// The phone's photo library, behind a seam. A native plugin (Orion installs
// one in the iOS and Android projects and registers it as
// Capacitor.Plugins.TripMediaLibrary) can list the photos taken between two
// moments with their capture time and position. Without it, the gallery import
// falls back to the traveler choosing photos in the system picker.
//
// The scan is one time per trip, started by the traveler with a button, and
// reads the library only for the trip's dates (plus a day either side). Photos
// are read on the device and never uploaded.

export interface MediaAsset {
  id: string;
  name: string;
  /** Local wall clock capture time, "YYYY-MM-DDTHH:mm:ss". */
  takenAtISO?: string;
  lat?: number;
  lng?: number;
  /** The image bytes, fetched only for assets the traveler keeps. */
  getFile(): Promise<File>;
}

export interface MediaLibrary {
  isSupported(): boolean;
  /** Asks the system for read access; true when granted. */
  requestAccess(): Promise<boolean>;
  listBetween(fromISO: string, toISO: string): Promise<MediaAsset[]>;
}

interface PluginPort {
  requestPermission(): Promise<{ granted: boolean }>;
  list(options: { from: string; to: string; limit: number }): Promise<{
    assets: { id: string; name?: string; takenAt?: string; lat?: number; lng?: number }[];
  }>;
  read(options: { id: string }): Promise<{ base64: string; mimeType: string }>;
  pick?(options: { multiple: boolean }): Promise<{
    assets: { id: string; name?: string; takenAt?: string; lat?: number; lng?: number }[];
  }>;
}

function pluginPort(): PluginPort | undefined {
  const cap = (globalThis as { Capacitor?: { Plugins?: Record<string, unknown> } }).Capacitor;
  const p = cap?.Plugins?.['TripMediaLibrary'] as PluginPort | undefined;
  return p && typeof p.list === 'function' ? p : undefined;
}

export const MEDIA_SCAN_LIMIT = 400;

export class PluginMediaLibrary implements MediaLibrary {
  private readonly port: PluginPort | undefined;
  constructor(port?: PluginPort) {
    this.port = port ?? pluginPort();
  }
  isSupported(): boolean {
    return this.port !== undefined;
  }
  async requestAccess(): Promise<boolean> {
    try {
      return (await this.port?.requestPermission())?.granted === true;
    } catch {
      return false;
    }
  }
  async listBetween(fromISO: string, toISO: string): Promise<MediaAsset[]> {
    const port = this.port;
    if (!port) return [];
    const { assets } = await port.list({ from: fromISO, to: toISO, limit: MEDIA_SCAN_LIMIT });
    return assets.slice(0, MEDIA_SCAN_LIMIT).map((a) => ({
      id: a.id,
      name: a.name ?? 'Photo',
      takenAtISO: a.takenAt,
      lat: typeof a.lat === 'number' ? a.lat : undefined,
      lng: typeof a.lng === 'number' ? a.lng : undefined,
      async getFile() {
        const r = await port.read({ id: a.id });
        const bin = atob(r.base64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new File([bytes], a.name ?? 'photo.jpg', { type: r.mimeType || 'image/jpeg' });
      },
    }));
  }
}

/** The trip's scan window: its first day minus one, its last day plus one. */
export function tripScanWindow(firstDate: string, lastDate: string): { from: string; to: string } {
  const shift = (d: string, days: number): string => {
    const t = new Date(d + 'T00:00:00Z');
    t.setUTCDate(t.getUTCDate() + days);
    return t.toISOString().slice(0, 10);
  };
  return { from: shift(firstDate, -1) + 'T00:00:00', to: shift(lastDate, 1) + 'T23:59:59' };
}

const SCANNED_KEY = 'improv-itinerary.gallery-scanned.';

export function galleryScannedAt(tripId: string): string | null {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage?.getItem(SCANNED_KEY + tripId) ?? null;
  } catch {
    return null;
  }
}

export function markGalleryScanned(tripId: string, atISO: string): void {
  try {
    (globalThis as { localStorage?: Storage }).localStorage?.setItem(SCANNED_KEY + tripId, atISO);
  } catch {
    // The scan still happened; the button just stays offered.
  }
}

// ---------------------------------------------------------------------------
// PhotoLibraryPort (F11, C7). The system photo picker and a recent photos
// query, both on device. No image leaves the device.

export interface PickedPhoto {
  id: string;
  takenAtISO?: string;
  lat?: number;
  lon?: number;
  getBlob(): Promise<Blob>;
}

export interface PhotoLibraryPort {
  pick(opts: { multiple: boolean }): Promise<PickedPhoto[]>;
  recent(opts: { sinceISO: string; limit: number }): Promise<PickedPhoto[]>;
}

/** Adapt a raw plugin asset into a PickedPhoto using the plugin's read method. */
function rawAssetToPickedPhoto(
  raw: { id: string; name?: string; takenAt?: string; lat?: number; lng?: number },
  port: PluginPort,
): PickedPhoto {
  return {
    id: raw.id,
    takenAtISO: raw.takenAt,
    lat: typeof raw.lat === 'number' ? raw.lat : undefined,
    lon: typeof raw.lng === 'number' ? raw.lng : undefined,
    async getBlob(): Promise<Blob> {
      const r = await port.read({ id: raw.id });
      const bin = atob(r.base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new Blob([bytes], { type: r.mimeType || 'image/jpeg' });
    },
  };
}

export class PluginPhotoLibrary implements PhotoLibraryPort {
  private readonly port: PluginPort | undefined;

  constructor(port?: PluginPort) {
    this.port = port ?? pluginPort();
  }

  async pick(opts: { multiple: boolean }): Promise<PickedPhoto[]> {
    const port = this.port;
    // Native path: the plugin exposes a pick method.
    if (port && typeof port.pick === 'function') {
      try {
        const result = await port.pick({ multiple: opts.multiple });
        const picked = (result.assets || []).map((a) => rawAssetToPickedPhoto(a, port));
        if (!opts.multiple) return picked.slice(0, 1);
        return picked;
      } catch {
        // Cancelled or failed: empty array.
        return [];
      }
    }
    // Web fallback: file input.
    return new Promise<PickedPhoto[]>((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      if (opts.multiple) input.multiple = true;
      input.onchange = () => {
        const files = input.files;
        if (!files || files.length === 0) {
          resolve([]);
          return;
        }
        const photos: PickedPhoto[] = [];
        const count = opts.multiple ? files.length : 1;
        for (let i = 0; i < count; i++) {
          const file = files[i];
          photos.push({
            id: `web-pick-${Date.now()}-${i}`,
            async getBlob(): Promise<Blob> {
              return file;
            },
          });
        }
        resolve(photos);
      };
      // Cancelling a file input fires no change event in most browsers;
      // listen for focus returning to the page as a heuristic.
      const onFocus = () => {
        setTimeout(() => {
          if (!input.files || input.files.length === 0) resolve([]);
          window.removeEventListener('focus', onFocus);
        }, 300);
      };
      window.addEventListener('focus', onFocus);
      input.click();
    });
  }

  async recent(opts: { sinceISO: string; limit: number }): Promise<PickedPhoto[]> {
    const port = this.port;
    if (!port) return [];
    const nowISO = new Date().toISOString().slice(0, 19);
    const effectiveLimit = Math.min(opts.limit, MEDIA_SCAN_LIMIT);
    const { assets } = await port.list({
      from: opts.sinceISO,
      to: nowISO,
      limit: effectiveLimit,
    });
    // Slice to the caller's limit, never above MEDIA_SCAN_LIMIT.
    // The plugin returns newest last (ascending by takenAt). recent()
    // returns newest first so the caller sees the most recent photos
    // at the top.
    return assets
      .slice(0, effectiveLimit)
      .reverse()
      .map((a) => rawAssetToPickedPhoto(a, port));
  }
}

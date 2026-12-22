// Scanner bridge: connects the ScannerPort and LiveTextPort interfaces
// to the app local ScannerPlugin registered on Android and iOS. The web
// fallback offers a file input for scanDocument, resolves null for
// scanCode (no bundled decoder), and uses the platform text detector
// (the same route photo-text.ts ships) for readFrame. No image leaves
// the device; no frame is kept after the call returns.

import { registerPlugin } from '@capacitor/core';
import type { ScannerPort, LiveTextPort } from './capabilities';
import { getErrorLog } from './error-log';

// Errors from the native plugin are recorded in the shared on device
// error log (src/services/error-log.ts, the pattern the notify and
// locate services use) and never thrown to the caller: a failed scan
// resolves null.

// ---------------------------------------------------------------------------
// Plugin port types. The native halves resolve these shapes.
// ---------------------------------------------------------------------------

export interface ScannerPluginPort {
  scanDocument(): Promise<{
    base64: string;
    mimeType: string;
    corners?: number[];
  } | null>;
  scanCode(): Promise<{
    format: string;
    text: string;
  } | null>;
  readFrame(options: { base64: string }): Promise<{
    text: string;
    blocks: { text: string; x: number; y: number; w: number; h: number }[];
  }>;
}

// ---------------------------------------------------------------------------
// registerPlugin with a WebPlugin stub, following the background
// geolocation bridge pattern.
// ---------------------------------------------------------------------------

class ScannerPluginWeb {
  async scanDocument(): Promise<null> {
    return null;
  }
  async scanCode(): Promise<null> {
    return null;
  }
  async readFrame(): Promise<{ text: string; blocks: never[] }> {
    return { text: '', blocks: [] };
  }
}

const plugin = registerPlugin<ScannerPluginPort>('Scanner', {
  web: new ScannerPluginWeb() as unknown as ScannerPluginPort,
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mimeType });
}

function isNative(): boolean {
  try {
    const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
    return cap?.isNativePlatform?.() === true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Web text detector, reusing photo-text.ts reading order.
// ---------------------------------------------------------------------------

interface DetectedText {
  rawValue: string;
  boundingBox?: { x: number; y: number; width: number; height: number };
}
interface TextDetectorLike {
  detect(image: ImageBitmap): Promise<DetectedText[]>;
}
type TextDetectorCtor = new () => TextDetectorLike;

function detectorCtor(): TextDetectorCtor | null {
  const g = globalThis as { TextDetector?: TextDetectorCtor };
  return typeof g.TextDetector === 'function' ? g.TextDetector : null;
}

// ---------------------------------------------------------------------------
// ScannerPort implementation
// ---------------------------------------------------------------------------

export class NativeScannerService implements ScannerPort {
  private readonly port: ScannerPluginPort;

  constructor(port?: ScannerPluginPort) {
    this.port = port ?? plugin;
  }

  async scanDocument(): Promise<{ image: Blob; corners?: number[] } | null> {
    if (!isNative()) {
      // Web fallback: file input accepting an image.
      return new Promise<{ image: Blob; corners?: number[] } | null>((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';
        // On mobile web, capture offers the camera when the platform supports it.
        input.setAttribute('capture', 'environment');
        input.onchange = () => {
          const file = input.files?.[0];
          if (!file) {
            resolve(null);
            return;
          }
          resolve({ image: file, corners: undefined });
        };
        const onFocus = () => {
          setTimeout(() => {
            if (!input.files || input.files.length === 0) resolve(null);
            window.removeEventListener('focus', onFocus);
          }, 300);
        };
        window.addEventListener('focus', onFocus);
        input.click();
      });
    }
    try {
      const result = await this.port.scanDocument();
      // A native cancel resolves an empty object rather than null (the
      // Capacitor bridge has no null result), so a result carrying no
      // image is a cancel, not an error.
      if (!result || !result.base64) return null;
      const blob = base64ToBlob(result.base64, result.mimeType);
      return { image: blob, corners: result.corners };
    } catch (err) {
      getErrorLog().record('error', err, 'scanner scan document');
      return null;
    }
  }

  async scanCode(): Promise<{ format: string; text: string } | null> {
    if (!isNative()) {
      // Web: no bundled decoder. Returns null.
      return null;
    }
    try {
      const result = await this.port.scanCode();
      // Same empty object cancel as scanDocument: no format, no scan.
      if (!result || !result.format) return null;
      return { format: result.format, text: result.text };
    } catch (err) {
      getErrorLog().record('error', err, 'scanner scan code');
      return null;
    }
  }
}

// ---------------------------------------------------------------------------
// LiveTextPort implementation
// ---------------------------------------------------------------------------

export class NativeLiveTextService implements LiveTextPort {
  private readonly port: ScannerPluginPort;

  constructor(port?: ScannerPluginPort) {
    this.port = port ?? plugin;
  }

  async readFrame(image: Blob): Promise<{
    text: string;
    boxes: { text: string; x: number; y: number; w: number; h: number }[];
  }> {
    if (!isNative()) {
      // Web: use the platform text detector (same route photo-text.ts ships).
      const Ctor = detectorCtor();
      if (!Ctor || typeof createImageBitmap !== 'function') {
        throw new Error('This device cannot read text from a photo.');
      }
      const bitmap = await createImageBitmap(image);
      const imgW = bitmap.width;
      const imgH = bitmap.height;
      try {
        const found = await new Ctor().detect(bitmap);
        const withBox = found.filter((f) => f.rawValue.trim() !== '');
        const sorted = [...withBox].sort((a, b) => {
          const ay = a.boundingBox?.y ?? 0;
          const by = b.boundingBox?.y ?? 0;
          const tol = Math.max(a.boundingBox?.height ?? 0, b.boundingBox?.height ?? 0) / 2;
          if (Math.abs(ay - by) > tol) return ay - by;
          return (a.boundingBox?.x ?? 0) - (b.boundingBox?.x ?? 0);
        });
        const lines: string[] = [];
        const boxes: { text: string; x: number; y: number; w: number; h: number }[] = [];
        let lastY = -1e9;
        for (const f of sorted) {
          const y = f.boundingBox?.y ?? lines.length;
          const h = f.boundingBox?.height ?? 0;
          if (lines.length && Math.abs(y - lastY) <= h / 2) {
            lines[lines.length - 1] += ' ' + f.rawValue.trim();
          } else {
            lines.push(f.rawValue.trim());
          }
          lastY = y;
          // Boxes in the image's own pixel coordinates. The web TextDetector
          // already returns pixel coordinates, so no conversion needed.
          boxes.push({
            text: f.rawValue.trim(),
            x: f.boundingBox?.x ?? 0,
            y: f.boundingBox?.y ?? 0,
            w: f.boundingBox?.width ?? 0,
            h: f.boundingBox?.height ?? 0,
          });
        }
        return { text: lines.join('\n'), boxes };
      } finally {
        bitmap.close?.();
      }
    }
    // Native path.
    const b64 = await blobToBase64(image);
    const result = await this.port.readFrame({ base64: b64 });
    // Native may return normalized coordinates (0 to 1). Detect and
    // convert to pixel coordinates. We need the image dimensions.
    const bitmap = await createImageBitmap(image);
    const imgW = bitmap.width;
    const imgH = bitmap.height;
    bitmap.close?.();
    const boxes = result.blocks.map((b) => {
      // If all coordinates are between 0 and 1 (inclusive), they are
      // normalized; convert to pixels.
      const isNormalized =
        b.x >= 0 && b.x <= 1 && b.y >= 0 && b.y <= 1 &&
        b.w >= 0 && b.w <= 1 && b.h >= 0 && b.h <= 1 &&
        (b.x + b.w) <= 1.001 && (b.y + b.h) <= 1.001;
      if (isNormalized && imgW > 1 && imgH > 1) {
        return {
          text: b.text,
          x: Math.round(b.x * imgW),
          y: Math.round(b.y * imgH),
          w: Math.round(b.w * imgW),
          h: Math.round(b.h * imgH),
        };
      }
      return { text: b.text, x: b.x, y: b.y, w: b.w, h: b.h };
    });
    return { text: result.text, boxes };
  }
}

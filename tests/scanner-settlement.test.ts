import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  NativeScannerService,
  NativeLiveTextService,
} from '../src/services/scanner-native';
import type { ScannerPluginPort } from '../src/services/scanner-native';
import { getErrorLog } from '../src/services/error-log';

// Settlement suite for the F10/F11 landing (leg 43). The delivered
// tests/scanner.test.ts exercises several gates against the fake plugin
// port directly, because the services choose their native branch by
// reading Capacitor.isNativePlatform and the delivered file never stubs
// it. This suite stubs it and drives the production services, so the
// G3 mapping, the G4 normalized conversion on the native path, and the
// G5 no keeping rule are pinned where they actually live.

// The shared error log reads localStorage; give it an in memory store
// before the first record, in the shape other suites in this repo use.
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};

const g = globalThis as {
  Capacitor?: { isNativePlatform?: () => boolean };
  createImageBitmap?: unknown;
  document?: unknown;
  window?: unknown;
};

function nativeOn() {
  g.Capacitor = { isNativePlatform: () => true };
}
function nativeOff() {
  delete g.Capacitor;
}

function port(over: Partial<ScannerPluginPort>): ScannerPluginPort {
  return {
    scanDocument: async () => null,
    scanCode: async () => null,
    readFrame: async () => ({ text: '', blocks: [] }),
    ...over,
  };
}

beforeEach(() => {
  mem.clear();
  getErrorLog().clear();
});
afterEach(() => {
  nativeOff();
  delete g.createImageBitmap;
  delete g.document;
  delete g.window;
});

describe('settlement: native scanDocument through the service (G3)', () => {
  it('maps a scan result to { image, corners } with the corners untouched', async () => {
    nativeOn();
    const corners = [10, 20, 100, 20, 100, 200, 10, 200];
    const svc = new NativeScannerService(
      port({
        scanDocument: async () => ({
          base64: btoa('testimage'),
          mimeType: 'image/png',
          corners,
        }),
      }),
    );
    const result = await svc.scanDocument();
    expect(result).not.toBeNull();
    expect(result!.corners).toEqual(corners);
    expect(result!.image).toBeInstanceOf(Blob);
    expect(result!.image.type).toBe('image/png');
    expect(await result!.image.text()).toBe('testimage');
  });

  it('a plugin cancel (null) maps to null', async () => {
    nativeOn();
    const svc = new NativeScannerService(port({ scanDocument: async () => null }));
    expect(await svc.scanDocument()).toBeNull();
  });

  it('a native cancel resolving an empty object maps to null and logs no error', async () => {
    nativeOn();
    // Both native halves resolve an empty object on cancel: the
    // Capacitor bridge has no null result. That is a cancel, not a
    // failure, so nothing may land in the error log.
    const empty = {} as unknown as { base64: string; mimeType: string };
    const svc = new NativeScannerService(port({ scanDocument: async () => empty }));
    expect(await svc.scanDocument()).toBeNull();
    expect(getErrorLog().entries()).toEqual([]);
  });

  it('a plugin error maps to null and is recorded in the shared error log', async () => {
    nativeOn();
    const svc = new NativeScannerService(
      port({
        scanDocument: async () => {
          throw new Error('camera not available');
        },
      }),
    );
    expect(await svc.scanDocument()).toBeNull();
    const entries = getErrorLog().entries();
    expect(entries.length).toBe(1);
    expect(entries[0].context).toBe('scanner scan document');
    expect(entries[0].message).toContain('camera not available');
  });
});

describe('settlement: native scanCode through the service (G3)', () => {
  it('maps a code result through untouched', async () => {
    nativeOn();
    const svc = new NativeScannerService(
      port({ scanCode: async () => ({ format: 'QR_CODE', text: 'ABC123' }) }),
    );
    expect(await svc.scanCode()).toEqual({ format: 'QR_CODE', text: 'ABC123' });
  });

  it('a native cancel resolving an empty object maps to null', async () => {
    nativeOn();
    const empty = {} as unknown as { format: string; text: string };
    const svc = new NativeScannerService(port({ scanCode: async () => empty }));
    expect(await svc.scanCode()).toBeNull();
    expect(getErrorLog().entries()).toEqual([]);
  });

  it('a plugin error maps to null and is recorded in the shared error log', async () => {
    nativeOn();
    const svc = new NativeScannerService(
      port({
        scanCode: async () => {
          throw new Error('no barcode reader');
        },
      }),
    );
    expect(await svc.scanCode()).toBeNull();
    const entries = getErrorLog().entries();
    expect(entries.length).toBe(1);
    expect(entries[0].context).toBe('scanner scan code');
  });
});

describe('settlement: native readFrame box conversion (G4)', () => {
  it('converts normalized boxes to image pixel coordinates', async () => {
    nativeOn();
    g.createImageBitmap = async () => ({ width: 1000, height: 500, close() {} });
    const svc = new NativeLiveTextService(
      port({
        readFrame: async () => ({
          text: 'Hello',
          blocks: [{ text: 'Hello', x: 0.1, y: 0.2, w: 0.5, h: 0.1 }],
        }),
      }),
    );
    const result = await svc.readFrame(new Blob(['img'], { type: 'image/png' }));
    expect(result.text).toBe('Hello');
    expect(result.boxes).toEqual([{ text: 'Hello', x: 100, y: 100, w: 500, h: 50 }]);
  });

  it('passes pixel boxes through unchanged', async () => {
    nativeOn();
    g.createImageBitmap = async () => ({ width: 1000, height: 500, close() {} });
    const svc = new NativeLiveTextService(
      port({
        readFrame: async () => ({
          text: 'Gate C4',
          blocks: [{ text: 'Gate C4', x: 120, y: 40, w: 300, h: 60 }],
        }),
      }),
    );
    const result = await svc.readFrame(new Blob(['img'], { type: 'image/png' }));
    expect(result.boxes).toEqual([{ text: 'Gate C4', x: 120, y: 40, w: 300, h: 60 }]);
  });
});

describe('settlement: no keeping through the service (G5)', () => {
  it('a second scanDocument call asks the plugin again and returns the new frame', async () => {
    nativeOn();
    let calls = 0;
    const svc = new NativeScannerService(
      port({
        scanDocument: async () => {
          calls++;
          return { base64: btoa('frame' + calls), mimeType: 'image/jpeg' };
        },
      }),
    );
    const first = await svc.scanDocument();
    const second = await svc.scanDocument();
    expect(calls).toBe(2);
    expect(await first!.image.text()).toBe('frame1');
    expect(await second!.image.text()).toBe('frame2');
  });
});

describe('settlement: web scanDocument through the service (G2)', () => {
  it('choosing a file resolves { image } with corners undefined', async () => {
    nativeOff();
    const file = new File(['scanned'], 'scan.jpg', { type: 'image/jpeg' });
    const input: Record<string, unknown> = {
      type: '',
      accept: '',
      files: [file],
      setAttribute() {},
      click() {
        (input.onchange as () => void)?.();
      },
    };
    g.document = { createElement: () => input };
    g.window = { addEventListener() {}, removeEventListener() {} };
    const svc = new NativeScannerService(port({}));
    const result = await svc.scanDocument();
    expect(result).not.toBeNull();
    expect(result!.image).toBe(file);
    expect(result!.corners).toBeUndefined();
  });
});

// NFC bridge (F12, sensors and system surfaces): tap to share and
// tap to read, one NDEF text record. Three implementations: web,
// fake, and native bridge behind an app local Capacitor plugin.
//
// - On Android the plugin uses the platform NFC adapter and NDEF.
//   A device with no NFC or NFC off gives the unavailable answers.
// - On iOS, Core NFC can read NDEF where the entitlement is held;
//   shareText on iOS resolves false (iOS has no NDEF write route).
// - On web, Web NFC (NDEFReader) is used only where the browser
//   actually offers it; everywhere else the unavailable answers.
//
// The payload is exactly the text the caller passes, byte for byte.

import { registerPlugin, WebPlugin } from '@capacitor/core';
import type { NfcPort } from './capabilities';

// ---------------------------------------------------------------------------
// Native plugin interface (Capacitor shape).
// ---------------------------------------------------------------------------
interface NfcBridgePlugin {
  shareText(options: { text: string }): Promise<{ written: boolean }>;
  readText(): Promise<{ text: string | null }>;
}

class NfcBridgeWeb extends WebPlugin implements NfcBridgePlugin {
  shareText(): Promise<{ written: boolean }> {
    return Promise.resolve({ written: false });
  }
  readText(): Promise<{ text: string | null }> {
    return Promise.resolve({ text: null });
  }
}

const NfcBridge = registerPlugin<NfcBridgePlugin>('NfcBridge', {
  web: () => new NfcBridgeWeb(),
});

// ---------------------------------------------------------------------------
// Detect platform.
// ---------------------------------------------------------------------------
function isNativePlatform(): boolean {
  const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return typeof cap?.isNativePlatform === 'function' && cap.isNativePlatform();
}

// ---------------------------------------------------------------------------
// Web NFC type (NDEFReader). Only available in some Chromium builds.
// ---------------------------------------------------------------------------
interface NDEFRecord {
  recordType: string;
  data?: ArrayBuffer | DataView;
}

interface NDEFMessage {
  records: NDEFRecord[];
}

interface NDEFReadingEvent {
  message: NDEFMessage;
}

interface NDEFReaderLike {
  write(message: { records: { recordType: string; data: string }[] }): Promise<void>;
  scan(): Promise<void>;
  onreading: ((event: NDEFReadingEvent) => void) | null;
  onerror: ((event: unknown) => void) | null;
}

function webNfcAvailable(): boolean {
  return typeof globalThis !== 'undefined' && 'NDEFReader' in globalThis;
}

function createNDEFReader(): NDEFReaderLike | null {
  if (!webNfcAvailable()) return null;
  try {
    const Ctor = (globalThis as unknown as { NDEFReader: new () => NDEFReaderLike }).NDEFReader;
    return new Ctor();
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Web implementation.
// ---------------------------------------------------------------------------
export class WebNfcPort implements NfcPort {
  async shareText(text: string): Promise<boolean> {
    const reader = createNDEFReader();
    if (!reader) return false;
    try {
      await reader.write({
        records: [{ recordType: 'text', data: text }],
      });
      return true;
    } catch {
      return false;
    }
  }

  async readText(): Promise<string | null> {
    const reader = createNDEFReader();
    if (!reader) return null;
    return new Promise<string | null>((resolve) => {
      let settled = false;
      reader.onreading = (event: NDEFReadingEvent) => {
        if (settled) return;
        for (const record of event.message.records) {
          if (record.recordType === 'text' && record.data) {
            settled = true;
            const decoder = new TextDecoder();
            const buf = record.data instanceof ArrayBuffer ? record.data : record.data.buffer;
            const text = decoder.decode(buf);
            if (text.length === 0) {
              resolve(null);
            } else {
              resolve(text);
            }
            return;
          }
        }
        // No text record found.
        settled = true;
        resolve(null);
      };
      reader.onerror = () => {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      };
      reader.scan().catch(() => {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      });
    });
  }
}

// ---------------------------------------------------------------------------
// Native implementation.
// ---------------------------------------------------------------------------
export class NativeNfcPort implements NfcPort {
  async shareText(text: string): Promise<boolean> {
    try {
      const result = await NfcBridge.shareText({ text });
      return result.written === true;
    } catch {
      // Plugin absent, refused, errored, or no NFC hardware.
      return false;
    }
  }

  async readText(): Promise<string | null> {
    try {
      const result = await NfcBridge.readText();
      if (result.text === null || result.text === undefined) return null;
      if (typeof result.text !== 'string') return null;
      if (result.text.length === 0) return null;
      return result.text;
    } catch {
      // Plugin absent, refused, errored, or cancelled read.
      return null;
    }
  }
}

// ---------------------------------------------------------------------------
// Fake implementation (scripted answers for tests).
// ---------------------------------------------------------------------------
export class FakeNfcPort implements NfcPort {
  /** Scripted share answer. */
  scriptedShareResult = false;
  /** Scripted read answer. */
  scriptedReadText: string | null = null;
  /** Records what was passed to shareText for payload honesty checks. */
  lastSharedText: string | null = null;
  /** Records whether readText was called. */
  readTextCalled = false;

  async shareText(text: string): Promise<boolean> {
    this.lastSharedText = text;
    return this.scriptedShareResult;
  }

  async readText(): Promise<string | null> {
    this.readTextCalled = true;
    return this.scriptedReadText;
  }
}

// ---------------------------------------------------------------------------
// Factory.
// ---------------------------------------------------------------------------
export function createNfcPort(): NfcPort {
  if (isNativePlatform()) return new NativeNfcPort();
  return new WebNfcPort();
}

// Wallet pass bridge (F12, sensors and system surfaces): adds an
// already formed pass to Apple Wallet or Google Wallet through the
// native plugin. On web, add() resolves false for every payload.
//
// - On iOS the native half presents the system's add a pass sheet
//   (PassKit) for a pkpass Blob and resolves true when accepted.
// - On Android the native half opens the Google Wallet save flow
//   for a JWT string and resolves true on the platform's success.
// - A payload of the wrong kind for the platform resolves false.
// - Forming or signing a pass is NOT part of this build.

import { registerPlugin, WebPlugin } from '@capacitor/core';
import type { WalletPassPort } from './capabilities';

// ---------------------------------------------------------------------------
// Native plugin interface (Capacitor shape).
// ---------------------------------------------------------------------------
interface WalletPassBridgePlugin {
  addPkpass(options: { base64: string }): Promise<{ accepted: boolean }>;
  addGoogleJwt(options: { jwt: string }): Promise<{ accepted: boolean }>;
}

class WalletPassBridgeWeb extends WebPlugin implements WalletPassBridgePlugin {
  addPkpass(): Promise<{ accepted: boolean }> {
    return Promise.resolve({ accepted: false });
  }
  addGoogleJwt(): Promise<{ accepted: boolean }> {
    return Promise.resolve({ accepted: false });
  }
}

const WalletPassBridge = registerPlugin<WalletPassBridgePlugin>('WalletPassBridge', {
  web: () => new WalletPassBridgeWeb(),
});

// ---------------------------------------------------------------------------
// Detect platform.
// ---------------------------------------------------------------------------
function platformName(): 'ios' | 'android' | 'web' {
  const cap = (globalThis as {
    Capacitor?: { getPlatform?: () => string; isNativePlatform?: () => boolean };
  }).Capacitor;
  if (cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) {
    const p = typeof cap.getPlatform === 'function' ? cap.getPlatform() : '';
    if (p === 'ios') return 'ios';
    if (p === 'android') return 'android';
  }
  return 'web';
}

// ---------------------------------------------------------------------------
// Blob to base64 helper (for passing pkpass bytes to the native side).
// ---------------------------------------------------------------------------
async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

// ---------------------------------------------------------------------------
// Web implementation.
// ---------------------------------------------------------------------------
export class WebWalletPassPort implements WalletPassPort {
  async add(_pkpassOrJwt: Blob | string): Promise<boolean> {
    // The web has no wallet surface.
    return false;
  }
}

// ---------------------------------------------------------------------------
// Native implementation.
// ---------------------------------------------------------------------------
export class NativeWalletPassPort implements WalletPassPort {
  async add(pkpassOrJwt: Blob | string): Promise<boolean> {
    const platform = platformName();
    if (platform === 'ios') {
      // iOS accepts a pkpass Blob only.
      if (typeof pkpassOrJwt === 'string') return false;
      try {
        const base64 = await blobToBase64(pkpassOrJwt);
        const result = await WalletPassBridge.addPkpass({ base64 });
        return result.accepted === true;
      } catch {
        return false;
      }
    }
    if (platform === 'android') {
      // Android accepts a Google Wallet JWT string only.
      if (typeof pkpassOrJwt !== 'string') return false;
      try {
        const result = await WalletPassBridge.addGoogleJwt({ jwt: pkpassOrJwt });
        return result.accepted === true;
      } catch {
        return false;
      }
    }
    return false;
  }
}

// ---------------------------------------------------------------------------
// Fake implementation (scripted answers for tests).
// ---------------------------------------------------------------------------
export class FakeWalletPassPort implements WalletPassPort {
  /** Set before calling add() to control the scripted answer. */
  scriptedAccepted = false;
  /** Records what was passed for verification. */
  lastPayload: Blob | string | null = null;

  async add(pkpassOrJwt: Blob | string): Promise<boolean> {
    this.lastPayload = pkpassOrJwt;
    return this.scriptedAccepted;
  }
}

// ---------------------------------------------------------------------------
// Factory.
// ---------------------------------------------------------------------------
export function createWalletPassPort(): WalletPassPort {
  const platform = platformName();
  if (platform === 'ios' || platform === 'android') return new NativeWalletPassPort();
  return new WebWalletPassPort();
}

// The native biometric gate (Face ID, Touch ID, fingerprint, face unlock) for the
// documents vault, ahead of the PIN fallback. The plugin sits behind a small owned
// interface so tests inject a fake and no wrapper detail leaks into core code.
//
// Device passcode is NOT accepted here (allowDeviceCredential false): this gate is
// the biometric check; when it is unavailable, unenrolled, locked out or times out,
// PinFallbackGate (vault-pin.ts) asks for the app's own PIN instead.

import { BiometricAuth } from '@aparajita/capacitor-biometric-auth';
import type { BiometricGate, UnlockResult } from './vault-lock';
import { UnlockCancelled } from './vault-pin';

export interface NativeBiometricPlugin {
  /** True when the device has biometry enrolled and usable. */
  check(): Promise<boolean>;
  /** Resolves when the person passes the check; rejects on cancel, failure or lockout. */
  authenticate(reason: string): Promise<void>;
}

export function capacitorBiometricPlugin(): NativeBiometricPlugin {
  return {
    async check() {
      const r = await BiometricAuth.checkBiometry();
      return r.isAvailable;
    },
    async authenticate(reason: string) {
      await BiometricAuth.authenticate({
        reason,
        cancelTitle: 'Use PIN',
        allowDeviceCredential: false,
        iosFallbackTitle: 'Use PIN',
        androidTitle: 'Unlock your documents',
        androidSubtitle: reason,
      });
    },
  };
}

export class NativeBiometricGate implements BiometricGate {
  constructor(private readonly plugin: NativeBiometricPlugin = capacitorBiometricPlugin()) {}

  async isAvailable(): Promise<boolean> {
    try {
      return await this.plugin.check();
    } catch {
      return false;
    }
  }

  async unlock(): Promise<UnlockResult> {
    if (!(await this.isAvailable())) return { method: 'none' };
    try {
      await this.plugin.authenticate('Unlock your documents and tickets');
    } catch {
      // Cancelled, failed or locked out: the vault stays locked here and the PIN gate takes over.
      throw new UnlockCancelled();
    }
    return { method: 'biometric' };
  }
}

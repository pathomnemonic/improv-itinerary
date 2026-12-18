// The native biometric gate (Face ID, Touch ID, fingerprint, face unlock) for the
// documents vault, ahead of the PIN fallback. The plugin sits behind a small owned
// interface so tests inject a fake and no wrapper detail leaks into core code.
//
// Device passcode is NOT accepted here (allowDeviceCredential false): this gate is
// the biometric check; when it is unavailable, unenrolled, locked out or times out,
// PinFallbackGate (vault-pin.ts) asks for the app's own PIN instead.
//
// Defect 14 fix: the plugin's checkBiometry returns isAvailable, biometryType,
// deviceIsSecure, reason and code. The old code discarded everything but
// isAvailable, then caught every error to false. A Galaxy S25 Ultra with working
// biometrics that fails at the bridge layer appeared as "not available on this
// device." Now the full result is preserved through BiometricStatus and surfaced
// in the UI and diagnostics.

import { BiometricAuth } from '@aparajita/capacitor-biometric-auth';
import type { BiometricGate, BiometricStatus, UnlockResult } from './vault-lock';
import { UnlockCancelled } from './vault-pin';

/**
 * The status the plugin returns. Fields match @aparajita/capacitor-biometric-auth
 * CheckBiometryResult, narrowed to what the gate needs.
 */
export interface CheckBiometryResult {
  isAvailable: boolean;
  /** e.g. 'touchId', 'faceId', 'fingerprintAuthentication', 'faceAuthentication', 'irisAuthentication', 'none' */
  biometryType: string;
  /** True when the device has a passcode, PIN, pattern or password set. */
  deviceIsSecure: boolean;
  /** Human readable reason from the plugin when isAvailable is false. */
  reason: string;
  /** Machine readable code from the plugin. */
  code: string;
}

export interface NativeBiometricPlugin {
  /** Full biometry check preserving reason and code. */
  check(): Promise<CheckBiometryResult>;
  /** Resolves when the person passes the check; rejects on cancel, failure or lockout. */
  authenticate(reason: string): Promise<void>;
}

export function capacitorBiometricPlugin(): NativeBiometricPlugin {
  return {
    async check() {
      const r = await BiometricAuth.checkBiometry();
      return {
        isAvailable: r.isAvailable,
        biometryType: String((r as unknown as Record<string, unknown>).biometryType ?? 'none'),
        deviceIsSecure: !!(r as unknown as Record<string, unknown>).deviceIsSecure,
        reason: String((r as unknown as Record<string, unknown>).reason ?? ''),
        code: String((r as unknown as Record<string, unknown>).code ?? ''),
      };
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

/** Classify the plugin result into a UI state the vault view can act on. */
function classifyBiometryResult(r: CheckBiometryResult): BiometricStatus {
  if (r.isAvailable) {
    return { state: 'available', biometryType: r.biometryType, reason: '', code: '' };
  }
  // The code values come from the plugin. Known values include:
  //   'biometryNotAvailable'  — no hardware
  //   'biometryNotEnrolled'   — hardware present, nothing enrolled
  //   'biometryLockedOut'     — too many failures
  //   'biometryNotSupported'  — OS too old
  // Anything else is a bridge or OS error that should NOT produce
  // a definitive "not available on this device" claim.
  const code = r.code;
  if (code === 'biometryNotAvailable' || code === 'biometryNotSupported') {
    return { state: 'no_hardware', biometryType: r.biometryType, reason: r.reason, code };
  }
  if (code === 'biometryNotEnrolled') {
    return { state: 'not_enrolled', biometryType: r.biometryType, reason: r.reason, code };
  }
  if (code === 'biometryLockedOut') {
    return { state: 'locked_out', biometryType: r.biometryType, reason: r.reason, code };
  }
  // Every other code (empty string from a bridge failure, an unknown code)
  // is inconclusive: the hardware may be present but the check did not complete.
  return { state: 'unavailable', biometryType: r.biometryType, reason: r.reason, code };
}

export class NativeBiometricGate implements BiometricGate {
  constructor(private readonly plugin: NativeBiometricPlugin = capacitorBiometricPlugin()) {}

  async isAvailable(): Promise<boolean> {
    try {
      const r = await this.plugin.check();
      return r.isAvailable;
    } catch {
      return false;
    }
  }

  async biometricStatus(): Promise<BiometricStatus> {
    try {
      const r = await this.plugin.check();
      return classifyBiometryResult(r);
    } catch (err) {
      // A bridge error is never conclusive.
      return {
        state: 'bridge_error',
        biometryType: 'none',
        reason: err instanceof Error ? err.message : 'The biometric bridge did not respond.',
        code: 'bridgeException',
      };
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

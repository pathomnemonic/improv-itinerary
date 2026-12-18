import { describe, expect, it } from 'vitest';
import { NativeBiometricGate, type NativeBiometricPlugin, type CheckBiometryResult } from '../src/services/vault-biometric-native';
import { PinFallbackGate, PinStore } from '../src/services/vault-pin';
import { UnlockCancelled } from '../src/services/vault-pin';
import type { BiometricStatus } from '../src/services/vault-lock';

/** Build a fake plugin from a full CheckBiometryResult and a pass flag. */
const pluginFull = (result: CheckBiometryResult, pass: boolean): NativeBiometricPlugin => ({
  check: async () => result,
  authenticate: async () => {
    if (!pass) throw new Error('cancelled');
  },
});

/** Shorthand: available + pass. */
const plugin = (available: boolean, pass: boolean): NativeBiometricPlugin =>
  pluginFull(
    {
      isAvailable: available,
      biometryType: available ? 'fingerprintAuthentication' : 'none',
      deviceIsSecure: true,
      reason: available ? '' : 'No biometrics enrolled',
      code: available ? '' : 'biometryNotEnrolled',
    },
    pass,
  );

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } as unknown as Storage;
};

describe('native biometric gate', () => {
  it('unlocks with biometric when the check passes', async () => {
    expect(await new NativeBiometricGate(plugin(true, true)).unlock()).toEqual({ method: 'biometric' });
  });
  it('reports none when biometry is not enrolled', async () => {
    const g = new NativeBiometricGate(plugin(false, true));
    expect(await g.isAvailable()).toBe(false);
    expect(await g.unlock()).toEqual({ method: 'none' });
  });
  it('a failed or cancelled check leaves the vault locked', async () => {
    await expect(new NativeBiometricGate(plugin(true, false)).unlock()).rejects.toBeInstanceOf(UnlockCancelled);
  });
  it('falls through to the PIN when biometrics fail, and does not when they pass', async () => {
    let prompts = 0;
    const prompt = async () => {
      prompts++;
      return '4821';
    };
    const failing = new PinFallbackGate(new NativeBiometricGate(plugin(true, false)), new PinStore(mem()), prompt as never);
    expect((await failing.unlock()).method).toBe('pin');
    expect(prompts).toBe(1);
    const passing = new PinFallbackGate(new NativeBiometricGate(plugin(true, true)), new PinStore(mem()), prompt as never);
    expect((await passing.unlock()).method).toBe('biometric');
    expect(prompts).toBe(1);
  });
});

describe('native biometric gate: biometricStatus (defect 14)', () => {
  it('reports available when the plugin says isAvailable', async () => {
    const g = new NativeBiometricGate(pluginFull({
      isAvailable: true,
      biometryType: 'faceAuthentication',
      deviceIsSecure: true,
      reason: '',
      code: '',
    }, true));
    const s = await g.biometricStatus();
    expect(s.state).toBe('available');
    expect(s.biometryType).toBe('faceAuthentication');
  });

  it('reports no_hardware when the code is biometryNotAvailable', async () => {
    const g = new NativeBiometricGate(pluginFull({
      isAvailable: false,
      biometryType: 'none',
      deviceIsSecure: true,
      reason: 'No biometric hardware.',
      code: 'biometryNotAvailable',
    }, false));
    const s = await g.biometricStatus();
    expect(s.state).toBe('no_hardware');
    expect(s.reason).toBe('No biometric hardware.');
    expect(s.code).toBe('biometryNotAvailable');
  });

  it('reports no_hardware when the code is biometryNotSupported', async () => {
    const g = new NativeBiometricGate(pluginFull({
      isAvailable: false,
      biometryType: 'none',
      deviceIsSecure: false,
      reason: 'OS too old.',
      code: 'biometryNotSupported',
    }, false));
    expect((await g.biometricStatus()).state).toBe('no_hardware');
  });

  it('reports not_enrolled when the code is biometryNotEnrolled', async () => {
    const g = new NativeBiometricGate(pluginFull({
      isAvailable: false,
      biometryType: 'fingerprintAuthentication',
      deviceIsSecure: true,
      reason: 'No fingerprints enrolled.',
      code: 'biometryNotEnrolled',
    }, false));
    const s = await g.biometricStatus();
    expect(s.state).toBe('not_enrolled');
    expect(s.biometryType).toBe('fingerprintAuthentication');
  });

  it('reports locked_out when the code is biometryLockedOut', async () => {
    const g = new NativeBiometricGate(pluginFull({
      isAvailable: false,
      biometryType: 'faceAuthentication',
      deviceIsSecure: true,
      reason: 'Too many attempts.',
      code: 'biometryLockedOut',
    }, false));
    const s = await g.biometricStatus();
    expect(s.state).toBe('locked_out');
  });

  it('reports unavailable (not no_hardware) for an unknown code', async () => {
    const g = new NativeBiometricGate(pluginFull({
      isAvailable: false,
      biometryType: 'fingerprintAuthentication',
      deviceIsSecure: true,
      reason: 'Something unexpected.',
      code: 'unknownPluginCode',
    }, false));
    const s = await g.biometricStatus();
    // The old code would have returned false and the UI would have
    // printed "not available on this device." Now it must NOT be
    // classified as no_hardware.
    expect(s.state).toBe('unavailable');
    expect(s.state).not.toBe('no_hardware');
  });

  it('reports unavailable for an empty code (bridge silent failure)', async () => {
    const g = new NativeBiometricGate(pluginFull({
      isAvailable: false,
      biometryType: 'none',
      deviceIsSecure: false,
      reason: '',
      code: '',
    }, false));
    const s = await g.biometricStatus();
    expect(s.state).toBe('unavailable');
    expect(s.state).not.toBe('no_hardware');
  });

  it('reports bridge_error when the plugin throws', async () => {
    const throwing: NativeBiometricPlugin = {
      check: async () => { throw new Error('Capacitor bridge not ready'); },
      authenticate: async () => { throw new Error('nope'); },
    };
    const g = new NativeBiometricGate(throwing);
    const s = await g.biometricStatus();
    expect(s.state).toBe('bridge_error');
    expect(s.reason).toBe('Capacitor bridge not ready');
    expect(s.code).toBe('bridgeException');
  });

  it('isAvailable catches bridge throws to false (backward compat)', async () => {
    const throwing: NativeBiometricPlugin = {
      check: async () => { throw new Error('bridge dead'); },
      authenticate: async () => { throw new Error('nope'); },
    };
    const g = new NativeBiometricGate(throwing);
    expect(await g.isAvailable()).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { NativeBiometricGate, type NativeBiometricPlugin } from '../src/services/vault-biometric-native';
import { PinFallbackGate, PinStore } from '../src/services/vault-pin';
import { UnlockCancelled } from '../src/services/vault-pin';

const plugin = (available: boolean, pass: boolean): NativeBiometricPlugin => ({
  check: async () => available,
  authenticate: async () => {
    if (!pass) throw new Error('cancelled');
  },
});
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

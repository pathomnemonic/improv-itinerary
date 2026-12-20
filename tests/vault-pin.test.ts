import { describe, expect, it } from 'vitest';
import { PinFallbackGate, PinStore, UnlockCancelled, validPin } from '../src/services/vault-pin';
import type { BiometricGate, BiometricStatus } from '../src/services/vault-lock';

const availableStatus: BiometricStatus = { state: 'available', biometryType: 'fingerprint', reason: '', code: '' };
const noHardwareStatus: BiometricStatus = { state: 'no_hardware', biometryType: 'none', reason: '', code: '' };

function mem() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}
const never: BiometricGate = { isAvailable: async () => true, biometricStatus: async () => availableStatus, unlock: () => new Promise(() => undefined) };
const absent: BiometricGate = { isAvailable: async () => false, biometricStatus: async () => noHardwareStatus, unlock: async () => ({ method: 'none' }) };
const works: BiometricGate = { isAvailable: async () => true, biometricStatus: async () => availableStatus, unlock: async () => ({ method: 'biometric' }) };

describe('pin store', () => {
  it('validates, hashes, verifies and clears', async () => {
    expect(validPin('1234')).toBe(true);
    expect(validPin('12')).toBe(false);
    expect(validPin('12a4')).toBe(false);
    const s = new PinStore(mem());
    expect(s.has()).toBe(false);
    await s.set('4821');
    expect(s.has()).toBe(true);
    expect(await s.verify('4821')).toBe(true);
    expect(await s.verify('4822')).toBe(false);
    s.clear();
    expect(s.has()).toBe(false);
    await expect(s.set('1')).rejects.toThrow();
  });
  it('never stores the PIN itself', async () => {
    const st = mem();
    await new PinStore(st).set('4821');
    expect([...JSON.stringify(st.getItem('improv-itinerary.vault-pin'))].join('')).not.toContain('4821');
  });
});

describe('the gate', () => {
  it('uses the biometric when it answers', async () => {
    const g = new PinFallbackGate(works, new PinStore(mem()), async () => { throw new Error('no prompt expected'); });
    expect((await g.unlock()).method).toBe('biometric');
  });
  it('sets a PIN first time when there is no biometric, then asks for it', async () => {
    const pins = new PinStore(mem());
    const prompts: string[] = [];
    const g = new PinFallbackGate(absent, pins, async (o) => { prompts.push(o.mode); return o.mode === 'set' ? '4821' : (await o.verify!('4821')) ? '4821' : null; });
    expect((await g.unlock()).method).toBe('pin');
    expect((await g.unlock()).method).toBe('pin');
    expect(prompts).toEqual(['set', 'enter']);
  });
  it('a biometric prompt that never answers falls to the PIN instead of hanging', async () => {
    const g = new PinFallbackGate(never, new PinStore(mem()), async () => '4821', 20);
    expect((await g.unlock()).method).toBe('pin');
  });
  it('cancelling the pad leaves it locked, with an error the screen can show', async () => {
    const g = new PinFallbackGate(absent, new PinStore(mem()), async () => null);
    await expect(g.unlock()).rejects.toBeInstanceOf(UnlockCancelled);
  });
  it('a wrong PIN is not accepted by the enter flow', async () => {
    const pins = new PinStore(mem());
    await pins.set('4821');
    const g = new PinFallbackGate(absent, pins, async (o) => ((await o.verify!('0000')) ? '0000' : null));
    await expect(g.unlock()).rejects.toBeInstanceOf(UnlockCancelled);
  });
});

import { beforeAll, describe, expect, it } from 'vitest';
import { EngineVaultService, type StoredBlob, type VaultDocument, type VaultEngine } from '../src/services/vault';
import { LazyVaultService } from '../src/services/vault-lazy';
import { LockingVaultService, isVaultLockedError, type BiometricGate, type BiometricStatus, type UnlockResult } from '../src/services/vault-lock';
import { mount as mountVault } from '../src/ui/vault';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// Debug pass H2: the boot fallback wraps a LOCKING vault in the lazy wrapper.
// The wrapper used to drop the lock interface, so the vault could never be
// unlocked for the whole session.

beforeAll(() => installFakeDocument());

class MemoryVaultEngine implements VaultEngine {
  entries = new Map<string, { doc: VaultDocument; data: StoredBlob }>();
  async put(doc: VaultDocument, data: StoredBlob): Promise<void> { this.entries.set(doc.id, { doc: { ...doc }, data: { bytes: data.bytes.slice(0), type: data.type } }); }
  async get(id: string) { const e = this.entries.get(id); return e ? { doc: { ...e.doc }, data: { ...e.data } } : null; }
  async listByTrip(tripId: string) { return [...this.entries.values()].filter((e) => e.doc.tripId === tripId).map((e) => ({ ...e.doc })); }
  async remove(id: string) { this.entries.delete(id); }
}

class Gate implements BiometricGate {
  async isAvailable() { return true; }
  async biometricStatus(): Promise<BiometricStatus> { return { state: 'available', biometryType: 'face', reason: '', code: '' }; }
  async unlock(): Promise<UnlockResult> { return { method: 'biometric' }; }
}

const lazyLocked = () =>
  new LazyVaultService(async () => new LockingVaultService(new EngineVaultService({ engine: new MemoryVaultEngine(), storage: undefined }), { gate: new Gate() }));

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('lazy vault keeps the lock interface', () => {
  it('reads as locked, refuses data while locked, and exposes unlock', async () => {
    const vault = lazyLocked();
    expect(typeof vault.unlock).toBe('function');
    expect(typeof vault.isUnlocked).toBe('function');
    expect(vault.isUnlocked()).toBe(false);
    await expect(vault.list({ tripId: 't1' })).rejects.toSatisfy(isVaultLockedError);
  });

  it('unlock() unlocks the inner service and data calls then succeed', async () => {
    const vault = lazyLocked();
    const r = await vault.unlock();
    expect(r.method).toBe('biometric');
    expect(vault.isUnlocked()).toBe(true);
    expect(vault.unlockMethod()).toBe('biometric');
    await expect(vault.list({ tripId: 't1' })).resolves.toEqual([]);
    vault.lock();
    expect(vault.isUnlocked()).toBe(false);
  });

  it('a factory that fails can be retried on the next unlock', async () => {
    let fail = true;
    const vault = new LazyVaultService(async () => {
      if (fail) throw new Error('engine not ready');
      return new LockingVaultService(new EngineVaultService({ engine: new MemoryVaultEngine(), storage: undefined }), { gate: new Gate() });
    });
    await expect(vault.unlock()).rejects.toThrow('engine not ready');
    fail = false;
    await expect(vault.unlock()).resolves.toEqual({ method: 'biometric' });
  });

  it('the vault view unlocks through the wrapper (the Unlock button is not dead)', async () => {
    const vault = lazyLocked();
    const container = new FakeElement('div');
    mountVault(container as unknown as HTMLElement, vault, 'trip_1', { createdBy: 'u' });
    await tick(); await tick();
    const btn = findAll(container, 'button').filter((n) => n.className.split(/\s+/).includes('vault-unlock'));
    expect(btn).toHaveLength(1);
    btn[0].dispatch('click', {});
    await tick(); await tick(); await tick();
    expect(vault.isUnlocked()).toBe(true);
    expect(findAll(container, 'button').some((n) => n.className.split(/\s+/).includes('vault-lock'))).toBe(true);
  });
});

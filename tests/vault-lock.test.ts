import { describe, it, expect } from 'vitest';
import type {
  AttachInput,
  StorageStatus,
  VaultDocument,
  VaultQuery,
  VaultService,
} from '../src/services/vault';
import {
  LockingVaultService,
  VaultLockedError,
  type BiometricGate,
  type BiometricStatus,
  type UnlockResult,
} from '../src/services/vault-lock';

// A gate whose unlock can be held open, so a test can land a lock()
// while the biometric prompt is still pending.
class StubGate implements BiometricGate {
  hang = false;
  private release: (() => void) | null = null;

  async isAvailable(): Promise<boolean> {
    return true;
  }

  async biometricStatus(): Promise<BiometricStatus> {
    return { state: 'available', biometryType: 'fingerprint', reason: '', code: '' };
  }

  async unlock(): Promise<UnlockResult> {
    if (this.hang) {
      await new Promise<void>((resolve) => {
        this.release = resolve;
      });
    }
    return { method: 'biometric' };
  }

  releaseUnlock(): void {
    this.release?.();
    this.release = null;
  }
}

// An inner service whose open can be held in flight, so a test can
// land a lock() while a guarded operation is mid await.
class StubInner implements VaultService {
  hangOpen = false;
  hangAttach = false;
  deleted: string[] = [];
  hangDelete = false;
  hangLink = false;
  hangDocForItem = false;
  private releaseCallback: (() => void) | null = null;

  async attach(_file: Blob, _input: AttachInput): Promise<VaultDocument> {
    if (this.hangAttach) {
      await new Promise<void>((resolve) => {
        this.releaseCallback = resolve;
      });
    }
    return {
      id: 'doc_att',
      tripId: 'trip_1',
      dayId: null,
      itemId: null,
      name: 'attached.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 128,
      createdBy: 'u',
      createdAtISO: '2027-01-01T00:00:00Z',
    };
  }

  async list(_query: VaultQuery): Promise<VaultDocument[]> {
    return [];
  }

  async open(_id: string): Promise<Blob> {
    if (this.hangOpen) {
      await new Promise<void>((resolve) => {
        this.releaseCallback = resolve;
      });
    }
    return new Blob(['ticket']);
  }

  async delete(_id: string): Promise<void> {
    this.deleted.push(_id);
    if (this.hangDelete) {
      await new Promise<void>((resolve) => {
        this.releaseCallback = resolve;
      });
    }
  }

  async linkDocumentToItem(): Promise<VaultDocument> {
    if (this.hangLink) {
      await new Promise<void>((resolve) => {
        this.releaseCallback = resolve;
      });
    }
    return {
      id: 'doc_link',
      tripId: 'trip_1',
      dayId: null,
      itemId: 'item_1',
      name: 'linked.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 128,
      createdBy: 'u',
      createdAtISO: '2027-01-01T00:00:00Z',
    };
  }

  async documentForItem(): Promise<VaultDocument | null> {
    if (this.hangDocForItem) {
      await new Promise<void>((resolve) => {
        this.releaseCallback = resolve;
      });
    }
    return null;
  }

  async storageStatus(): Promise<StorageStatus> {
    return {
      supported: false,
      persisted: false,
      persistRequested: false,
      usageBytes: null,
      quotaBytes: null,
    };
  }

  releaseOpen(): void {
    this.releaseCallback?.();
    this.releaseCallback = null;
  }

  releaseHang(): void {
    this.releaseCallback?.();
    this.releaseCallback = null;
  }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup() {
  const gate = new StubGate();
  const inner = new StubInner();
  const vault = new LockingVaultService(inner, { gate });
  return { gate, inner, vault };
}

describe('LockingVaultService session generation', () => {
  it('an open in flight when lock() lands rejects instead of handing back the blob', async () => {
    const { inner, vault } = setup();
    await vault.unlock();
    inner.hangOpen = true;
    const pending = vault.open('doc_1');
    await tick(); // the call is now awaiting inside the inner service
    vault.lock();
    inner.releaseOpen();
    await expect(pending).rejects.toBeInstanceOf(VaultLockedError);
    expect(vault.isUnlocked()).toBe(false);
  });

  it('a lock issued during the unlock prompt wins over the pending unlock', async () => {
    const { gate, vault } = setup();
    gate.hang = true;
    const pending = vault.unlock();
    await tick(); // the gate prompt is now open
    vault.lock();
    gate.releaseUnlock();
    await expect(pending).rejects.toBeInstanceOf(VaultLockedError);
    expect(vault.isUnlocked()).toBe(false);
    expect(vault.unlockMethod()).toBeNull();
  });

  it('an unlock with no lock landing during the prompt still succeeds', async () => {
    const { gate, vault } = setup();
    gate.hang = true;
    const pending = vault.unlock();
    await tick();
    gate.releaseUnlock();
    await expect(pending).resolves.toEqual({ method: 'biometric' });
    expect(vault.isUnlocked()).toBe(true);
  });

  it('guarded calls complete normally while no lock lands', async () => {
    const { vault } = setup();
    await vault.unlock();
    const blob = await vault.open('doc_1');
    expect(await blob.text()).toBe('ticket');
    expect(vault.isUnlocked()).toBe(true);
  });

  it('a fresh unlock after a mid prompt lock starts a working session', async () => {
    const { gate, vault } = setup();
    gate.hang = true;
    const pending = vault.unlock();
    await tick();
    vault.lock();
    gate.releaseUnlock();
    await expect(pending).rejects.toBeInstanceOf(VaultLockedError);
    gate.hang = false;
    await vault.unlock();
    const blob = await vault.open('doc_1');
    expect(await blob.text()).toBe('ticket');
  });
});

describe('LockingVaultService idle exit checks on every guarded method', () => {
  it('an attach whose inner write crosses the idle window rejects', async () => {
    let nowMs = 1_000_000;
    const gate = new StubGate();
    const inner = new StubInner();
    const vault = new LockingVaultService(inner, {
      gate,
      idleLockMs: 5 * 60 * 1000,
      nowMs: () => nowMs,
    });
    await vault.unlock();
    inner.hangAttach = true;
    const pending = vault.attach(new Blob(['x']), {
      tripId: 'trip_1',
      name: 'test.pdf',
      createdBy: 'u',
    });
    await tick();
    // Advance clock past the idle window while the inner attach is in flight.
    nowMs += 5 * 60 * 1000 + 1;
    inner.releaseHang();
    await expect(pending).rejects.toBeInstanceOf(VaultLockedError);
    // The write that landed under the lock is taken back (debug pass M13).
    expect(inner.deleted).toEqual(['doc_att']);
  });

  it('an open whose inner read crosses the idle window rejects', async () => {
    let nowMs = 1_000_000;
    const gate = new StubGate();
    const inner = new StubInner();
    const vault = new LockingVaultService(inner, {
      gate,
      idleLockMs: 5 * 60 * 1000,
      nowMs: () => nowMs,
    });
    await vault.unlock();
    inner.hangOpen = true;
    const pending = vault.open('doc_1');
    await tick();
    nowMs += 5 * 60 * 1000 + 1;
    inner.releaseHang();
    await expect(pending).rejects.toBeInstanceOf(VaultLockedError);
  });

  it('a delete whose inner call crosses the idle window still reports done (it happened)', async () => {
    let nowMs = 1_000_000;
    const gate = new StubGate();
    const inner = new StubInner();
    const vault = new LockingVaultService(inner, {
      gate,
      idleLockMs: 5 * 60 * 1000,
      nowMs: () => nowMs,
    });
    await vault.unlock();
    inner.hangDelete = true;
    const pending = vault.delete('doc_1');
    await tick();
    nowMs += 5 * 60 * 1000 + 1;
    inner.releaseHang();
    await expect(pending).resolves.toBeUndefined();
  });

  it('a linkDocumentToItem whose inner call crosses the idle window rejects', async () => {
    let nowMs = 1_000_000;
    const gate = new StubGate();
    const inner = new StubInner();
    const vault = new LockingVaultService(inner, {
      gate,
      idleLockMs: 5 * 60 * 1000,
      nowMs: () => nowMs,
    });
    await vault.unlock();
    inner.hangLink = true;
    const pending = vault.linkDocumentToItem('doc_1', 'item_1');
    await tick();
    nowMs += 5 * 60 * 1000 + 1;
    inner.releaseHang();
    await expect(pending).rejects.toBeInstanceOf(VaultLockedError);
  });

  it('a documentForItem whose inner call crosses the idle window rejects', async () => {
    let nowMs = 1_000_000;
    const gate = new StubGate();
    const inner = new StubInner();
    const vault = new LockingVaultService(inner, {
      gate,
      idleLockMs: 5 * 60 * 1000,
      nowMs: () => nowMs,
    });
    await vault.unlock();
    inner.hangDocForItem = true;
    const pending = vault.documentForItem('trip_1', 'item_1');
    await tick();
    nowMs += 5 * 60 * 1000 + 1;
    inner.releaseHang();
    await expect(pending).rejects.toBeInstanceOf(VaultLockedError);
  });

  it('all guarded methods complete normally when idle window has not passed', async () => {
    let nowMs = 1_000_000;
    const gate = new StubGate();
    const inner = new StubInner();
    const vault = new LockingVaultService(inner, {
      gate,
      idleLockMs: 5 * 60 * 1000,
      nowMs: () => nowMs,
    });
    await vault.unlock();
    // All calls within the idle window should succeed.
    const blob = await vault.open('doc_1');
    expect(await blob.text()).toBe('ticket');
    await vault.delete('doc_1');
    const linked = await vault.linkDocumentToItem('doc_1', 'item_1');
    expect(linked).toBeDefined();
    const found = await vault.documentForItem('trip_1', 'item_1');
    expect(found).toBeNull();
    expect(vault.isUnlocked()).toBe(true);
  });
});

describe('vault background lock (G-E7)', () => {
  it('a background transition locks an unlocked vault', async () => {
    const { vault } = setup();
    await vault.unlock();
    expect(vault.isUnlocked()).toBe(true);
    // Simulate going to background.
    vault.lock();
    expect(vault.isUnlocked()).toBe(false);
  });

  it('a background transition does nothing to a locked vault', () => {
    const { vault } = setup();
    expect(vault.isUnlocked()).toBe(false);
    // Calling lock on an already locked vault is harmless.
    vault.lock();
    expect(vault.isUnlocked()).toBe(false);
  });

  it('source pin: app.ts wires a background appStateChange listener that calls vault.lock', () => {
    const { readFileSync } = require('node:fs');
    const { resolve } = require('node:path');
    const appSrc = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');
    // The listener must check !isActive and call lock().
    expect(appSrc).toContain('!isActive');
    expect(appSrc).toContain('vault');
    expect(appSrc).toContain('.lock()');
    // Find the E7 region: a registerAppStateChange that locks the vault.
    const e7Region = appSrc.slice(appSrc.indexOf('E7'));
    expect(e7Region).toContain('registerAppStateChange');
    expect(e7Region).toContain('.isUnlocked()');
    expect(e7Region).toContain('.lock()');
  });
});

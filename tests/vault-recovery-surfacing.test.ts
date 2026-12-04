import { describe, it, expect } from 'vitest';
import { Directory, type Encoding } from '@capacitor/filesystem';
import {
  NativeFilesystemVaultEngine,
  type VaultFilesystem,
} from '../src/services/vault-native';
import {
  EngineVaultService,
  type StoredBlob,
  type VaultDocument,
  type VaultEngine,
} from '../src/services/vault';
import { EncryptedVaultEngine, KeyVault, MemoryVaultKeyStore } from '../src/services/vault-crypto';
import { LockingVaultService, UnavailableGate } from '../src/services/vault-lock';

// Round 2 item 21 (fix/vault-recovery-surfacing): the native engine's
// recoveryInfo() existed with no reader in src. These tests pin the
// surfacing: engine -> EngineVaultService -> LockingVaultService, plus
// the EncryptedVaultEngine wrapper, so a caller above the service
// layer can finally read the torn-index signal.

class FakeFilesystem implements VaultFilesystem {
  files = new Map<string, string>();
  private key(path: string, directory: Directory): string {
    return directory + ':' + path;
  }
  async writeFile(options: { path: string; data: string; directory: Directory; encoding?: Encoding; recursive?: boolean }): Promise<{ uri: string }> {
    this.files.set(this.key(options.path, options.directory), options.data);
    return { uri: 'fake://' + options.path };
  }
  async readFile(options: { path: string; directory: Directory; encoding?: Encoding }): Promise<{ data: string }> {
    const data = this.files.get(this.key(options.path, options.directory));
    if (data === undefined) throw new Error('File does not exist: ' + options.path);
    return { data };
  }
  async deleteFile(options: { path: string; directory: Directory }): Promise<void> {
    const key = this.key(options.path, options.directory);
    if (!this.files.has(key)) throw new Error('File does not exist: ' + options.path);
    this.files.delete(key);
  }
}

function doc(id: string, tripId: string): VaultDocument {
  return {
    id, tripId, dayId: null, itemId: null, name: id + '.pdf',
    mimeType: 'application/pdf', sizeBytes: 4, createdBy: 'tester',
    createdAtISO: '2026-01-01T00:00:00.000Z',
  };
}
function blobOf(bytes: number[]): StoredBlob {
  return { bytes: new Uint8Array(bytes).buffer, type: 'application/pdf' };
}
const INDEX_KEY = Directory.Data + ':vault/index.json';
const TORN = '[{"id": 7}]';

function tornNativeService() {
  const fs = new FakeFilesystem();
  fs.files.set(INDEX_KEY, TORN);
  const engine = new NativeFilesystemVaultEngine(fs);
  return { fs, engine, service: new EngineVaultService({ engine, storage: undefined }) };
}

describe('item 21: vault recovery signal surfaces through the service layers', () => {
  it('EngineVaultService surfaces a torn native index, with quarantine path after the next write', async () => {
    const { fs, service } = tornNativeService();
    await expect(service.list({ tripId: 'trip_1' })).resolves.toEqual([]);
    const info = service.vaultRecoveryInfo();
    expect(info).not.toBeNull();
    expect(info!.reason).toBe('torn-index');
    expect(info!.byteLength).toBe(TORN.length);
    expect(info!.quarantinePath).toBeNull();
    await service.attach(new Blob([new Uint8Array([1, 2])], { type: 'application/pdf' }), {
      tripId: 'trip_1', name: 'new.pdf', createdBy: 'tester',
    });
    const afterWrite = service.vaultRecoveryInfo();
    expect(afterWrite!.quarantinePath).toEqual(expect.any(String));
    expect(afterWrite!.quarantinePath).not.toBe('');
    // Panel merge A: the quarantined file holds the torn index text itself.
    expect(fs.files.get(Directory.Data + ':' + afterWrite!.quarantinePath!)).toBe(TORN);
  });

  it('surfaces an unparseable torn index and quarantines its contents after the next write', async () => {
    // Panel merge B: '{broken index' is a second torn shape (unparseable
    // text), complementary to the malformed-entry shape in TORN above.
    const BROKEN = '{broken index';
    const fs = new FakeFilesystem();
    fs.files.set(INDEX_KEY, BROKEN);
    const service = new EngineVaultService({
      engine: new NativeFilesystemVaultEngine(fs),
      storage: undefined,
    });
    await expect(service.list({ tripId: 'trip_1' })).resolves.toEqual([]);
    const info = service.vaultRecoveryInfo();
    expect(info).not.toBeNull();
    expect(info!.reason).toBe('torn-index');
    expect(info!.byteLength).toBe(BROKEN.length);
    expect(info!.quarantinePath).toBeNull();
    await service.attach(new Blob([new Uint8Array([1, 2])], { type: 'application/pdf' }), {
      tripId: 'trip_1', name: 'new.pdf', createdBy: 'tester',
    });
    const afterWrite = service.vaultRecoveryInfo();
    expect(afterWrite!.quarantinePath).toEqual(expect.any(String));
    expect(afterWrite!.quarantinePath).not.toBe('');
    expect(fs.files.get(Directory.Data + ':' + afterWrite!.quarantinePath!)).toBe(BROKEN);
  });

  it('negative control: clean native vault surfaces null through the service', async () => {
    const engine = new NativeFilesystemVaultEngine(new FakeFilesystem());
    const service = new EngineVaultService({ engine, storage: undefined });
    await engine.put(doc('doc_1', 'trip_1'), blobOf([1]));
    expect(service.vaultRecoveryInfo()).toBeNull();
  });

  it('negative control: an engine with no recoveryInfo surfaces null, never throws', () => {
    const bare: VaultEngine = {
      async put() {}, async get() { return null; },
      async listByTrip() { return []; }, async remove() {},
    };
    const service = new EngineVaultService({ engine: bare, storage: undefined });
    expect(service.vaultRecoveryInfo()).toBeNull();
  });

  it('EncryptedVaultEngine passes the inner engine signal through', () => {
    const inner: VaultEngine = {
      async put() {}, async get() { return null; },
      async listByTrip() { return []; }, async remove() {},
      recoveryInfo() {
        return { reason: 'torn-index', detectedAtISO: '2026-01-01T00:00:00.000Z', byteLength: 3, quarantinePath: null };
      },
    };
    const engine = new EncryptedVaultEngine(inner, new KeyVault(new MemoryVaultKeyStore()));
    expect(engine.recoveryInfo()!.reason).toBe('torn-index');
    const service = new EngineVaultService({ engine, storage: undefined });
    expect(service.vaultRecoveryInfo()!.byteLength).toBe(3);
  });

  it('LockingVaultService surfaces the signal while still locked', async () => {
    const { service } = tornNativeService();
    await service.list({ tripId: 'trip_1' });
    const locked = new LockingVaultService(service, { gate: new UnavailableGate() });
    expect(locked.isUnlocked()).toBe(false);
    const info = locked.vaultRecoveryInfo();
    expect(info).not.toBeNull();
    expect(info!.reason).toBe('torn-index');
  });
});

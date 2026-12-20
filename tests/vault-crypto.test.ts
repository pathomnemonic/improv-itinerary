import { describe, it, expect, beforeEach } from 'vitest';
import {
  EngineVaultService,
  type StoredBlob,
  type VaultDocument,
  type VaultEngine,
} from '../src/services/vault';
import {
  EncryptedVaultEngine,
  IndexedDbVaultKeyStore,
  KeyVault,
  MemoryVaultKeyStore,
  decryptBytes,
  encryptBytes,
  isEncryptedBytes,
} from '../src/services/vault-crypto';
import {
  LockingVaultService,
  VaultLockedError,
  type BiometricGate,
  type BiometricStatus,
  type UnlockResult,
} from '../src/services/vault-lock';

class MemoryVaultEngine implements VaultEngine {
  entries = new Map<string, { doc: VaultDocument; data: StoredBlob }>();
  async put(doc: VaultDocument, data: StoredBlob): Promise<void> {
    this.entries.set(doc.id, {
      doc: { ...doc },
      data: { bytes: data.bytes.slice(0), type: data.type },
    });
  }
  async get(id: string): Promise<{ doc: VaultDocument; data: StoredBlob } | null> {
    const e = this.entries.get(id);
    if (!e) return null;
    return { doc: { ...e.doc }, data: { bytes: e.data.bytes.slice(0), type: e.data.type } };
  }
  async listByTrip(tripId: string): Promise<VaultDocument[]> {
    return [...this.entries.values()].filter((e) => e.doc.tripId === tripId).map((e) => ({ ...e.doc }));
  }
  async remove(id: string): Promise<void> {
    this.entries.delete(id);
  }
}

class FakeGate implements BiometricGate {
  available = true;
  method: UnlockResult['method'] = 'biometric';
  fail = false;
  unlockCalls = 0;
  async isAvailable(): Promise<boolean> {
    return this.available;
  }
  async biometricStatus(): Promise<BiometricStatus> {
    return this.available
      ? { state: 'available', biometryType: 'fingerprint', reason: '', code: '' }
      : { state: 'no_hardware', biometryType: 'none', reason: '', code: '' };
  }
  async unlock(): Promise<UnlockResult> {
    this.unlockCalls++;
    if (this.fail) throw new Error('cancelled');
    return { method: this.available ? this.method : 'none' };
  }
}

function doc(id: string): VaultDocument {
  return {
    id,
    tripId: 'trip_a',
    dayId: null,
    itemId: null,
    name: id + '.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 0,
    createdBy: 'u',
    createdAtISO: '2026-01-01T00:00:00Z',
  };
}

// Minimal IndexedDB fake carrying the one property the key store's
// atomicity relies on: transactions run one at a time in creation
// order, and a transaction's reads observe every write committed
// before it started. Requests complete on microtasks, like the real
// event-driven API.
class FakeIDBRequest {
  result: unknown = undefined;
  error: unknown = null;
  onsuccess: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onupgradeneeded: (() => void) | null = null;
}

class FakeIDBTransaction {
  oncomplete: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  error: unknown = null;
  private jobs: Array<() => void> = [];
  private finished = false;

  constructor(
    private readonly db: FakeIDBDatabase,
    private readonly storeName: string,
  ) {}

  objectStore(name: string): FakeIDBObjectStore {
    return new FakeIDBObjectStore(this.db.dataFor(name), this);
  }

  enqueue(job: () => void): void {
    this.jobs.push(job);
  }

  run(): void {
    const job = this.jobs.shift();
    if (job) {
      job();
      queueMicrotask(() => this.run());
    } else if (!this.finished) {
      this.finished = true;
      this.oncomplete?.();
      this.db.transactionFinished(this);
    }
  }
}

class FakeIDBObjectStore {
  constructor(
    private readonly data: Map<string, unknown>,
    private readonly tx: FakeIDBTransaction,
  ) {}

  get(key: string): FakeIDBRequest {
    const req = new FakeIDBRequest();
    this.tx.enqueue(() => {
      req.result = this.data.get(key);
      req.onsuccess?.();
    });
    return req;
  }

  put(value: unknown, key: string): FakeIDBRequest {
    const req = new FakeIDBRequest();
    this.tx.enqueue(() => {
      this.data.set(key, value);
      req.result = key;
      req.onsuccess?.();
    });
    return req;
  }
}

class FakeIDBDatabase {
  readonly objectStoreNames = {
    contains: (name: string): boolean => this.stores.has(name),
  };
  private readonly stores = new Map<string, Map<string, unknown>>();
  private readonly txQueue: FakeIDBTransaction[] = [];
  private active: FakeIDBTransaction | null = null;

  createObjectStore(name: string): void {
    if (!this.stores.has(name)) this.stores.set(name, new Map());
  }

  dataFor(name: string): Map<string, unknown> {
    return this.stores.get(name)!;
  }

  transaction(storeName: string): FakeIDBTransaction {
    const tx = new FakeIDBTransaction(this, storeName);
    this.txQueue.push(tx);
    this.pump();
    return tx;
  }

  transactionFinished(tx: FakeIDBTransaction): void {
    if (this.active === tx) this.active = null;
    this.pump();
  }

  close(): void {}

  private pump(): void {
    if (this.active) return;
    const next = this.txQueue.shift();
    if (!next) return;
    this.active = next;
    queueMicrotask(() => next.run());
  }
}

class FakeIDBFactory {
  private readonly dbs = new Map<string, FakeIDBDatabase>();

  open(name: string): FakeIDBRequest {
    const req = new FakeIDBRequest();
    const isNew = !this.dbs.has(name);
    if (isNew) this.dbs.set(name, new FakeIDBDatabase());
    req.result = this.dbs.get(name)!;
    queueMicrotask(() => {
      if (isNew) req.onupgradeneeded?.();
      req.onsuccess?.();
    });
    return req;
  }
}

function containsBytes(haystack: ArrayBuffer, needle: number[]): boolean {
  const h = new Uint8Array(haystack);
  outer: for (let i = 0; i + needle.length <= h.length; i++) {
    for (let j = 0; j < needle.length; j++) if (h[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
}

describe('vault crypto', () => {
  let keys: KeyVault;
  beforeEach(() => {
    keys = new KeyVault(new MemoryVaultKeyStore());
  });

  it('round trips encrypt and decrypt', async () => {
    const key = await keys.key();
    const plain = new Uint8Array([0, 1, 2, 250, 255, 37, 80, 68, 70]).buffer;
    const encrypted = await encryptBytes(key, plain);
    expect(isEncryptedBytes(encrypted)).toBe(true);
    expect(new Uint8Array(await decryptBytes(key, encrypted))).toEqual(new Uint8Array(plain));
  });

  it('rejects bytes that carry the magic but an unknown format version', async () => {
    const key = await keys.key();
    const plain = new Uint8Array([37, 80, 68, 70, 1, 2, 3]).buffer;
    const encrypted = await encryptBytes(key, plain);
    const tampered = new Uint8Array(encrypted.slice(0));
    tampered[4] = 99; // a version this build does not know
    expect(isEncryptedBytes(tampered.buffer)).toBe(false);
    // Fail closed: the ciphertext must not come back as "plaintext".
    await expect(decryptBytes(key, tampered.buffer)).rejects.toThrow(
      'unrecognised encryption header',
    );
  });

  it('rejects a truncated header that carries only the magic', async () => {
    const key = await keys.key();
    const magicOnly = new Uint8Array([0x44, 0x42, 0x56, 0x31]).buffer; // "DBV1"
    await expect(decryptBytes(key, magicOnly)).rejects.toThrow(
      'unrecognised encryption header',
    );
  });

  it('returns true legacy plaintext (no magic) unchanged', async () => {
    const key = await keys.key();
    const plain = new Uint8Array([37, 80, 68, 70, 9, 8, 7]).buffer; // %PDF...
    expect(new Uint8Array(await decryptBytes(key, plain))).toEqual(new Uint8Array(plain));
  });

  it('reuses one persisted key across KeyVault instances sharing a store', async () => {
    const store = new MemoryVaultKeyStore();
    const a = await new KeyVault(store).key();
    const b = await new KeyVault(store).key();
    expect(a).toBe(b);
    expect(a.extractable).toBe(false);
  });

  it('racing KeyVault instances sharing one store end up with the SAME key', async () => {
    const store = new MemoryVaultKeyStore();
    const a = new KeyVault(store);
    const b = new KeyVault(store);
    const [keyA, keyB] = await Promise.all([a.key(), b.key()]);
    expect(keyA).toBe(keyB);
    // A document encrypted under instance A's key decrypts under B's.
    const plain = new Uint8Array([9, 8, 7, 6, 5]).buffer;
    const encrypted = await encryptBytes(keyA, plain);
    expect(new Uint8Array(await decryptBytes(keyB, encrypted))).toEqual(new Uint8Array(plain));
  });

  it('IndexedDB store: racing instances on separate connections keep exactly one key', async () => {
    const factory = new FakeIDBFactory() as unknown as IDBFactory;
    const a = new KeyVault(new IndexedDbVaultKeyStore('race-db', factory));
    const b = new KeyVault(new IndexedDbVaultKeyStore('race-db', factory));
    const [keyA, keyB] = await Promise.all([a.key(), b.key()]);
    expect(keyA).toBe(keyB);
    const plain = new Uint8Array([1, 3, 5, 7, 9]).buffer;
    const encrypted = await encryptBytes(keyA, plain);
    expect(new Uint8Array(await decryptBytes(keyB, encrypted))).toEqual(new Uint8Array(plain));
    // A later instance loads the winning key, not a fresh one.
    const later = await new KeyVault(new IndexedDbVaultKeyStore('race-db', factory)).key();
    expect(later).toBe(keyA);
  });

  it('encrypted engine stores ciphertext only, different on every put', async () => {
    const inner = new MemoryVaultEngine();
    const engine = new EncryptedVaultEngine(inner, keys);
    const plain = [37, 80, 68, 70, 9, 9, 9, 42];
    await engine.put(doc('doc_1'), { bytes: new Uint8Array(plain).buffer, type: 'application/pdf' });
    await engine.put(doc('doc_2'), { bytes: new Uint8Array(plain).buffer, type: 'application/pdf' });

    const stored1 = inner.entries.get('doc_1')!.data.bytes;
    const stored2 = inner.entries.get('doc_2')!.data.bytes;
    expect(isEncryptedBytes(stored1)).toBe(true);
    expect(containsBytes(stored1, plain)).toBe(false);
    // Random IV per document: same plaintext, different ciphertext.
    expect(new Uint8Array(stored1)).not.toEqual(new Uint8Array(stored2));

    const opened = await engine.get('doc_1');
    expect(Array.from(new Uint8Array(opened!.data.bytes))).toEqual(plain);
  });

  it('opens a legacy plaintext record written before encryption', async () => {
    const inner = new MemoryVaultEngine();
    const plain = [1, 2, 3, 4, 5];
    await inner.put(doc('doc_legacy'), { bytes: new Uint8Array(plain).buffer, type: 'application/pdf' });
    const engine = new EncryptedVaultEngine(inner, keys);
    const opened = await engine.get('doc_legacy');
    expect(Array.from(new Uint8Array(opened!.data.bytes))).toEqual(plain);
  });

  it('service over the encrypted engine round trips a document', async () => {
    const inner = new MemoryVaultEngine();
    const service = new EngineVaultService({
      engine: new EncryptedVaultEngine(inner, keys),
      storage: undefined,
    });
    const original = [0, 1, 2, 250, 255, 37, 80, 68, 70];
    const attached = await service.attach(new Blob([new Uint8Array(original)], { type: 'application/pdf' }), {
      tripId: 'trip_a',
      name: 'pass.pdf',
      createdBy: 'u',
    });
    expect(containsBytes(inner.entries.get(attached.id)!.data.bytes, original)).toBe(false);
    const opened = await service.open(attached.id);
    expect(Array.from(new Uint8Array(await opened.arrayBuffer()))).toEqual(original);
    // linkDocumentToItem does a get then put through the engine: the
    // re-encrypted record must still open with the original bytes.
    await service.linkDocumentToItem(attached.id, 'item_1');
    const reopened = await service.open(attached.id);
    expect(Array.from(new Uint8Array(await reopened.arrayBuffer()))).toEqual(original);
  });
});

describe('locking vault service', () => {
  let inner: MemoryVaultEngine;
  let gate: FakeGate;
  let nowMs: number;
  let vault: LockingVaultService;

  beforeEach(() => {
    inner = new MemoryVaultEngine();
    gate = new FakeGate();
    nowMs = 1_000_000;
    const service = new EngineVaultService({
      engine: new EncryptedVaultEngine(inner, new KeyVault(new MemoryVaultKeyStore())),
      storage: undefined,
    });
    vault = new LockingVaultService(service, {
      gate,
      idleLockMs: 5 * 60 * 1000,
      nowMs: () => nowMs,
    });
  });

  const attachPass = () =>
    vault.attach(new Blob([new Uint8Array([37, 80, 68, 70, 1])], { type: 'application/pdf' }), {
      tripId: 'trip_a',
      name: 'pass.pdf',
      createdBy: 'u',
    });

  it('starts locked and rejects list, open and attach', async () => {
    expect(vault.isUnlocked()).toBe(false);
    await expect(vault.list({ tripId: 'trip_a' })).rejects.toBeInstanceOf(VaultLockedError);
    await expect(vault.open('doc_x')).rejects.toBeInstanceOf(VaultLockedError);
    await expect(attachPass()).rejects.toBeInstanceOf(VaultLockedError);
    // Storage status carries no document data and stays readable.
    await expect(vault.storageStatus()).resolves.toBeDefined();
  });

  it('fake gate unlock permits operations, lock blocks them again', async () => {
    const result = await vault.unlock();
    expect(result.method).toBe('biometric');
    expect(vault.unlockMethod()).toBe('biometric');
    const attached = await attachPass();
    expect(await vault.list({ tripId: 'trip_a' })).toHaveLength(1);
    expect(await vault.open(attached.id)).toBeInstanceOf(Blob);

    vault.lock();
    expect(vault.isUnlocked()).toBe(false);
    expect(vault.unlockMethod()).toBeNull();
    await expect(vault.list({ tripId: 'trip_a' })).rejects.toBeInstanceOf(VaultLockedError);
    await expect(vault.open(attached.id)).rejects.toBeInstanceOf(VaultLockedError);
  });

  it('a failed gate check leaves the vault locked', async () => {
    gate.fail = true;
    await expect(vault.unlock()).rejects.toThrow('cancelled');
    expect(vault.isUnlocked()).toBe(false);
  });

  it('reports method none honestly when the gate is unavailable', async () => {
    gate.available = false;
    expect(await vault.biometricAvailable()).toBe(false);
    const result = await vault.unlock();
    expect(result.method).toBe('none');
    expect(vault.unlockMethod()).toBe('none');
    await expect(attachPass()).resolves.toBeDefined();
  });

  it('auto relocks after the idle window', async () => {
    await vault.unlock();
    await attachPass();
    nowMs += 5 * 60 * 1000 + 1;
    expect(vault.isUnlocked()).toBe(false);
    await expect(vault.list({ tripId: 'trip_a' })).rejects.toBeInstanceOf(VaultLockedError);
    // Unlocking again restores access to the same documents.
    await vault.unlock();
    expect(await vault.list({ tripId: 'trip_a' })).toHaveLength(1);
  });
});

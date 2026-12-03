import { describe, it, expect } from 'vitest';
import { Directory, Encoding } from '@capacitor/filesystem';
import {
  NativeFilesystemVaultEngine,
  createVaultEngine,
  indexedDbVaultHasDocuments,
  type VaultFilesystem,
} from '../src/services/vault-native';
import {
  IndexedDbVaultEngine,
  VAULT_DB_NAME,
  type StoredBlob,
  type VaultDocument,
  type VaultEngine,
} from '../src/services/vault';

// In memory fake of the Filesystem plugin subset the engine uses.
// Files are keyed by directory + path, values are the exact strings the
// engine wrote (base64 for blobs, JSON text for the index).
class FakeFilesystem implements VaultFilesystem {
  files = new Map<string, string>();

  private key(path: string, directory: Directory): string {
    return directory + ':' + path;
  }

  async writeFile(options: {
    path: string;
    data: string;
    directory: Directory;
    encoding?: Encoding;
    recursive?: boolean;
  }): Promise<{ uri: string }> {
    this.files.set(this.key(options.path, options.directory), options.data);
    return { uri: 'fake://' + options.path };
  }

  async readFile(options: {
    path: string;
    directory: Directory;
    encoding?: Encoding;
  }): Promise<{ data: string }> {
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
    id,
    tripId,
    dayId: null,
    itemId: null,
    name: id + '.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 4,
    createdBy: 'tester',
    createdAtISO: '2026-01-01T00:00:00.000Z',
  };
}

function blobOf(bytes: number[], type = 'application/pdf'): StoredBlob {
  return { bytes: new Uint8Array(bytes).buffer, type };
}

async function bytesOf(data: StoredBlob): Promise<number[]> {
  return Array.from(new Uint8Array(data.bytes));
}

describe('NativeFilesystemVaultEngine', () => {
  it('put then get round trips metadata and bytes', async () => {
    const engine = new NativeFilesystemVaultEngine(new FakeFilesystem());
    const original = [0, 1, 2, 250, 255, 37, 80, 68, 70];
    await engine.put(doc('doc_1', 'trip_1'), blobOf(original));
    const found = await engine.get('doc_1');
    expect(found).not.toBeNull();
    expect(found!.doc).toEqual(doc('doc_1', 'trip_1'));
    expect(await bytesOf(found!.data)).toEqual(original);
    expect(found!.data.type).toBe('application/pdf');
  });

  it('stores bytes under the app private Data directory, one file per id', async () => {
    const fs = new FakeFilesystem();
    const engine = new NativeFilesystemVaultEngine(fs);
    await engine.put(doc('doc_1', 'trip_1'), blobOf([1, 2, 3]));
    const keys = [...fs.files.keys()];
    expect(keys).toContain(Directory.Data + ':vault/doc_1.bin');
    expect(keys).toContain(Directory.Data + ':vault/index.json');
  });

  it('listByTrip returns only that trip documents', async () => {
    const engine = new NativeFilesystemVaultEngine(new FakeFilesystem());
    await engine.put(doc('doc_1', 'trip_1'), blobOf([1]));
    await engine.put(doc('doc_2', 'trip_2'), blobOf([2]));
    await engine.put(doc('doc_3', 'trip_1'), blobOf([3]));
    const trip1 = await engine.listByTrip('trip_1');
    expect(trip1.map((d) => d.id).sort()).toEqual(['doc_1', 'doc_3']);
    expect(await engine.listByTrip('trip_none')).toEqual([]);
  });

  it('get of a missing id returns null', async () => {
    const engine = new NativeFilesystemVaultEngine(new FakeFilesystem());
    expect(await engine.get('doc_missing')).toBeNull();
  });

  it('remove is idempotent and removes bytes and metadata', async () => {
    const fs = new FakeFilesystem();
    const engine = new NativeFilesystemVaultEngine(fs);
    await engine.put(doc('doc_1', 'trip_1'), blobOf([1, 2]));
    await engine.remove('doc_1');
    expect(await engine.get('doc_1')).toBeNull();
    expect(fs.files.has(Directory.Data + ':vault/doc_1.bin')).toBe(false);
    // Removing again, and removing an id that never existed, are not errors.
    await engine.remove('doc_1');
    await engine.remove('doc_never');
  });

  it('put with the same id replaces bytes and keeps one index entry', async () => {
    const engine = new NativeFilesystemVaultEngine(new FakeFilesystem());
    await engine.put(doc('doc_1', 'trip_1'), blobOf([1]));
    await engine.put(doc('doc_1', 'trip_1'), blobOf([9, 9, 9]));
    const found = await engine.get('doc_1');
    expect(await bytesOf(found!.data)).toEqual([9, 9, 9]);
    expect(await engine.listByTrip('trip_1')).toHaveLength(1);
  });

  it('metadata survives a fresh engine instance over the same filesystem', async () => {
    const fs = new FakeFilesystem();
    const first = new NativeFilesystemVaultEngine(fs);
    await first.put(doc('doc_1', 'trip_1'), blobOf([7, 8, 9]));
    const second = new NativeFilesystemVaultEngine(fs);
    const found = await second.get('doc_1');
    expect(found).not.toBeNull();
    expect(found!.doc.name).toBe('doc_1.pdf');
    expect(await bytesOf(found!.data)).toEqual([7, 8, 9]);
    expect((await second.listByTrip('trip_1')).map((d) => d.id)).toEqual(['doc_1']);
  });
});

// Fault injecting wrapper over the in memory fake: each hook returns
// an error to throw for matching paths, or null to pass through.
class FlakyFilesystem implements VaultFilesystem {
  failRead: ((path: string) => Error | null) | null = null;
  failWrite: ((path: string) => Error | null) | null = null;
  failDelete: ((path: string) => Error | null) | null = null;

  constructor(readonly inner: FakeFilesystem) {}

  async writeFile(options: {
    path: string;
    data: string;
    directory: Directory;
    encoding?: Encoding;
    recursive?: boolean;
  }): Promise<unknown> {
    const err = this.failWrite?.(options.path);
    if (err) throw err;
    return this.inner.writeFile(options);
  }

  async readFile(options: {
    path: string;
    directory: Directory;
    encoding?: Encoding;
  }): Promise<{ data: string | Blob }> {
    const err = this.failRead?.(options.path);
    if (err) throw err;
    return this.inner.readFile(options);
  }

  async deleteFile(options: { path: string; directory: Directory }): Promise<void> {
    const err = this.failDelete?.(options.path);
    if (err) throw err;
    return this.inner.deleteFile(options);
  }
}

const INDEX_KEY = Directory.Data + ':vault/index.json';

describe('NativeFilesystemVaultEngine read and write failures', () => {
  it('a real index read error surfaces and the healthy index is never overwritten', async () => {
    const inner = new FakeFilesystem();
    const fs = new FlakyFilesystem(inner);
    const engine = new NativeFilesystemVaultEngine(fs);
    await engine.put(doc('doc_1', 'trip_1'), blobOf([1, 2, 3]));
    const healthyIndex = inner.files.get(INDEX_KEY);

    fs.failRead = (path) =>
      path === 'vault/index.json' ? new Error('Permission denied') : null;
    await expect(engine.listByTrip('trip_1')).rejects.toThrow('Permission denied');
    await expect(engine.get('doc_1')).rejects.toThrow('Permission denied');
    await expect(engine.put(doc('doc_2', 'trip_1'), blobOf([4]))).rejects.toThrow(
      'Permission denied',
    );

    // The failed put never reached an index write: the healthy index
    // is byte for byte intact, and no quarantine file appeared.
    expect(inner.files.get(INDEX_KEY)).toBe(healthyIndex);
    expect(inner.files.has(Directory.Data + ':vault/index.torn.json')).toBe(false);

    fs.failRead = null;
    expect((await engine.listByTrip('trip_1')).map((d) => d.id)).toEqual(['doc_1']);
  });

  it('a missing index file still reads as a fresh vault', async () => {
    const engine = new NativeFilesystemVaultEngine(new FakeFilesystem());
    await expect(engine.listByTrip('trip_1')).resolves.toEqual([]);
    await expect(engine.get('doc_1')).resolves.toBeNull();
  });

  it('an index write failure on a new document removes the new blob', async () => {
    const inner = new FakeFilesystem();
    const fs = new FlakyFilesystem(inner);
    const engine = new NativeFilesystemVaultEngine(fs);
    fs.failWrite = (path) =>
      path === 'vault/index.json' ? new Error('Disk full') : null;
    await expect(engine.put(doc('doc_1', 'trip_1'), blobOf([1, 2]))).rejects.toThrow(
      'Disk full',
    );
    // No orphan blob left behind, and nothing was indexed.
    expect(inner.files.has(Directory.Data + ':vault/doc_1.bin')).toBe(false);
    fs.failWrite = null;
    expect(await engine.get('doc_1')).toBeNull();
    expect(await engine.listByTrip('trip_1')).toEqual([]);
  });

  it('an index write failure on a replacement restores the prior bytes and metadata', async () => {
    const inner = new FakeFilesystem();
    const fs = new FlakyFilesystem(inner);
    const engine = new NativeFilesystemVaultEngine(fs);
    await engine.put(doc('doc_1', 'trip_1'), blobOf([1, 2, 3]));
    fs.failWrite = (path) =>
      path === 'vault/index.json' ? new Error('Disk full') : null;
    const renamed = { ...doc('doc_1', 'trip_1'), name: 'renamed.pdf' };
    await expect(engine.put(renamed, blobOf([9, 9, 9]))).rejects.toThrow('Disk full');
    fs.failWrite = null;
    const found = await engine.get('doc_1');
    expect(found).not.toBeNull();
    // Old bytes under the old metadata: the failed put left no trace.
    expect(await bytesOf(found!.data)).toEqual([1, 2, 3]);
    expect(found!.doc.name).toBe('doc_1.pdf');
  });

  it('an index write failure on a replacement whose prior bytes are unreadable leaves the new blob (rollback guard)', async () => {
    // This is the GPT 17 defect scenario: the document exists, its prior
    // bytes cannot be read (blob read fails), the new blob is written,
    // then the index write fails. Before the fix the rollback would
    // delete the new blob, leaving the surviving old index entry pointing
    // at nothing. After the fix the new blob stays so get() still serves
    // the document.
    const inner = new FakeFilesystem();
    const fs = new FlakyFilesystem(inner);
    const engine = new NativeFilesystemVaultEngine(fs);
    await engine.put(doc('doc_1', 'trip_1'), blobOf([1, 2, 3]));

    // Make the prior blob unreadable, then also fail the index write.
    fs.failRead = (path) =>
      path === 'vault/doc_1.bin' ? new Error('I/O error') : null;
    fs.failWrite = (path) =>
      path === 'vault/index.json' ? new Error('Disk full') : null;

    await expect(engine.put(doc('doc_1', 'trip_1'), blobOf([9, 9, 9]))).rejects.toThrow(
      'Disk full',
    );

    // The new blob must still be on disk: the rollback guard left it
    // in place because the prior bytes were unreadable.
    expect(inner.files.has(Directory.Data + ':vault/doc_1.bin')).toBe(true);

    // Clear faults: the old index survived (index write failed), so
    // get() should find doc_1 and serve whatever bytes are on disk.
    fs.failRead = null;
    fs.failWrite = null;
    const found = await engine.get('doc_1');
    expect(found).not.toBeNull();
    // The bytes are the new ones (the old ones were unreadable and the
    // new blob was kept), which is fine: an orphan of newer bytes under
    // the old metadata is recoverable.
    expect(found!.doc.name).toBe('doc_1.pdf');
  });

  it('remove surfaces a real blob delete failure instead of reporting success', async () => {
    const inner = new FakeFilesystem();
    const fs = new FlakyFilesystem(inner);
    const engine = new NativeFilesystemVaultEngine(fs);
    await engine.put(doc('doc_1', 'trip_1'), blobOf([1, 2]));
    fs.failDelete = (path) =>
      path === 'vault/doc_1.bin' ? new Error('Permission denied') : null;
    await expect(engine.remove('doc_1')).rejects.toThrow('Permission denied');
    // The bytes are still on disk, which is exactly why it surfaced.
    expect(inner.files.has(Directory.Data + ':vault/doc_1.bin')).toBe(true);
    fs.failDelete = null;
    await engine.remove('doc_1');
    expect(inner.files.has(Directory.Data + ':vault/doc_1.bin')).toBe(false);
  });

  it('remove still succeeds when the blob is already gone', async () => {
    const inner = new FakeFilesystem();
    const engine = new NativeFilesystemVaultEngine(inner);
    await engine.put(doc('doc_1', 'trip_1'), blobOf([1, 2]));
    // The blob vanished out from under the index entry.
    inner.files.delete(Directory.Data + ':vault/doc_1.bin');
    await expect(engine.remove('doc_1')).resolves.toBeUndefined();
    expect(await engine.listByTrip('trip_1')).toEqual([]);
  });
});

describe('createVaultEngine selection', () => {
  const nativeMarker = new NativeFilesystemVaultEngine(new FakeFilesystem());
  const webMarker = { marker: 'web' } as unknown as VaultEngine;

  function options(overrides: Record<string, unknown>) {
    return {
      isNative: () => true,
      pluginAvailable: () => true,
      indexedDbHasDocuments: async () => false,
      nativeEngine: () => nativeMarker,
      webEngine: () => webMarker,
      ...overrides,
    };
  }

  it('native with the plugin and an empty IndexedDB vault picks native', async () => {
    const engine = await createVaultEngine(options({}));
    expect(engine).toBe(nativeMarker);
  });

  it('web picks the IndexedDB engine', async () => {
    const engine = await createVaultEngine(options({ isNative: () => false }));
    expect(engine).toBe(webMarker);
  });

  it('native without the plugin picks the IndexedDB engine', async () => {
    const engine = await createVaultEngine(options({ pluginAvailable: () => false }));
    expect(engine).toBe(webMarker);
  });

  it('native with existing IndexedDB documents keeps IndexedDB (no silent switch)', async () => {
    const engine = await createVaultEngine(
      options({ indexedDbHasDocuments: async () => true }),
    );
    expect(engine).toBe(webMarker);
  });

  it('quarantines a torn index before the next put overwrites it', async () => {
    const fs = new FakeFilesystem();
    const first = new NativeFilesystemVaultEngine(fs);
    await first.put(doc('doc_1', 'trip_1'), blobOf([1]));
    // Simulate a torn index write on disk.
    fs.files.set(Directory.Data + ':vault/index.json', '{not json');
    const second = new NativeFilesystemVaultEngine(fs);
    expect(await second.listByTrip('trip_1')).toEqual([]);
    await second.put(doc('doc_2', 'trip_1'), blobOf([2]));
    const quarantineKeys = [...fs.files.keys()].filter((k) =>
      k.startsWith(Directory.Data + ':vault/index.torn.'),
    );
    expect(quarantineKeys).toHaveLength(1);
    expect(fs.files.get(quarantineKeys[0])).toBe('{not json');
    expect((await second.listByTrip('trip_1')).map((d) => d.id)).toEqual(['doc_2']);
  });

  it('the default web engine is the IndexedDB engine', async () => {
    // The IndexedDB engine constructor reads the global eagerly; node
    // has none, so stand one in for this construction only.
    (globalThis as { indexedDB?: unknown }).indexedDB = {};
    const engine = await createVaultEngine({
      isNative: () => false,
      pluginAvailable: () => false,
      indexedDbHasDocuments: async () => false,
    });
    expect(engine).toBeInstanceOf(IndexedDbVaultEngine);
  });
});

// Minimal scripted IndexedDB fake, just enough surface for the real
// probe: open with its three handlers, an upgrade transaction with
// abort, a documents store count, and deleteDatabase.
class FakeIdbRequest {
  result: unknown = undefined;
  error: unknown = null;
  transaction: { abort(): void } | null = null;
  onsuccess: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onupgradeneeded: (() => void) | null = null;
  onblocked: (() => void) | null = null;
}

interface FakeDbScript {
  kind: 'error' | 'fresh' | 'existing';
  // For 'existing': null means the database has no documents store,
  // otherwise it is the count result.
  storeCount?: number | null;
  countError?: boolean;
}

class FakeIndexedDb {
  deletedNames: string[] = [];
  upgradeAborted = false;

  constructor(private readonly script: FakeDbScript) {}

  open(_name: string): IDBOpenDBRequest {
    const req = new FakeIdbRequest();
    const script = this.script;
    if (script.kind === 'fresh') {
      req.transaction = {
        abort: () => {
          this.upgradeAborted = true;
        },
      };
    }
    queueMicrotask(() => {
      if (script.kind === 'error') {
        req.error = new Error('open failed');
        req.onerror?.();
        return;
      }
      if (script.kind === 'fresh') {
        // No database existed: the upgrade fires, the probe aborts it,
        // and an aborted creation fails the open request.
        req.onupgradeneeded?.();
        req.error = new Error('AbortError');
        req.onerror?.();
        return;
      }
      req.result = {
        objectStoreNames: {
          contains: (n: string) => script.storeCount != null && n === 'documents',
        },
        transaction: () => ({
          objectStore: () => ({
            count: () => {
              const countReq = new FakeIdbRequest();
              queueMicrotask(() => {
                if (script.countError) {
                  countReq.error = new Error('count failed');
                  countReq.onerror?.();
                } else {
                  countReq.result = script.storeCount;
                  countReq.onsuccess?.();
                }
              });
              return countReq;
            },
          }),
        }),
        close: () => undefined,
      };
      req.onsuccess?.();
    });
    return req as unknown as IDBOpenDBRequest;
  }

  deleteDatabase(name: string): IDBOpenDBRequest {
    this.deletedNames.push(name);
    return new FakeIdbRequest() as unknown as IDBOpenDBRequest;
  }
}

describe('indexedDbVaultHasDocuments (real probe, scripted fake)', () => {
  it('a probe error resolves true (fail safe to IndexedDB)', async () => {
    const fake = new FakeIndexedDb({ kind: 'error' });
    await expect(indexedDbVaultHasDocuments(VAULT_DB_NAME, fake)).resolves.toBe(true);
  });

  it('a clean count of exactly 0 resolves false', async () => {
    const fake = new FakeIndexedDb({ kind: 'existing', storeCount: 0 });
    await expect(indexedDbVaultHasDocuments(VAULT_DB_NAME, fake)).resolves.toBe(false);
  });

  it('a count above 0 resolves true', async () => {
    const fake = new FakeIndexedDb({ kind: 'existing', storeCount: 3 });
    await expect(indexedDbVaultHasDocuments(VAULT_DB_NAME, fake)).resolves.toBe(true);
  });

  it('a count error resolves true', async () => {
    const fake = new FakeIndexedDb({ kind: 'existing', storeCount: 0, countError: true });
    await expect(indexedDbVaultHasDocuments(VAULT_DB_NAME, fake)).resolves.toBe(true);
  });

  it('an existing database without the documents store resolves true', async () => {
    const fake = new FakeIndexedDb({ kind: 'existing', storeCount: null });
    await expect(indexedDbVaultHasDocuments(VAULT_DB_NAME, fake)).resolves.toBe(true);
  });

  it('fresh install: resolves false and leaves no created database behind', async () => {
    const fake = new FakeIndexedDb({ kind: 'fresh' });
    await expect(indexedDbVaultHasDocuments(VAULT_DB_NAME, fake)).resolves.toBe(false);
    // The probe aborted its own creation upgrade and deleted the shell,
    // so the real engine's version 1 initialization can still run.
    expect(fake.upgradeAborted).toBe(true);
    expect(fake.deletedNames).toEqual([VAULT_DB_NAME]);
  });
});

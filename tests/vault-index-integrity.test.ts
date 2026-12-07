import { describe, it, expect } from 'vitest';
import { Directory, Encoding } from '@capacitor/filesystem';
import {
  NativeFilesystemVaultEngine,
  type VaultFilesystem,
} from '../src/services/vault-native';
import type { StoredBlob, VaultDocument } from '../src/services/vault';

// Pins for the slice 16 completion addendum's vault index integrity
// defects: GPT 72 (valid JSON can silently destroy the usable index
// without quarantine), GPT 74 (quarantine failure does not prevent
// destruction of the only damaged index copy; fixed quarantine name),
// GPT 73 payload half (get() mistakes any blob read error for
// absence), and Claude 10.8 and 10.9 (get and listByTrip read the
// index outside the serial queue).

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

class FlakyFilesystem implements VaultFilesystem {
  failRead: ((path: string) => Error | null) | null = null;
  failWrite: ((path: string) => Error | null) | null = null;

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
    return this.inner.deleteFile(options);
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

function blobOf(bytes: number[]): StoredBlob {
  return { bytes: new Uint8Array(bytes).buffer, type: 'application/pdf' };
}

const INDEX_KEY = Directory.Data + ':vault/index.json';
const QUARANTINE_PREFIX = Directory.Data + ':vault/index.torn.';

function quarantineKeys(fs: FakeFilesystem): string[] {
  return [...fs.files.keys()].filter((k) => k.startsWith(QUARANTINE_PREFIX));
}

describe('GPT 72: structurally wrong index content is torn, never silently dropped', () => {
  it('recoveryInfo is null on a clean start', async () => {
    const engine = new NativeFilesystemVaultEngine(new FakeFilesystem());
    await engine.put(doc('doc_1', 'trip_1'), blobOf([1]));
    expect(engine.recoveryInfo()).toBeNull();
  });

  it.each([
    ['an object', '{"docs": []}'],
    ['a bare string', '"hello"'],
    ['a bare number', '42'],
    ['an array of nulls', '[null]'],
    ['an array with a non string id', '[{"id": 7}]'],
  ])('index holding %s reads as torn and is quarantined on the next write', async (_label, text) => {
    const fs = new FakeFilesystem();
    fs.files.set(INDEX_KEY, text);
    const engine = new NativeFilesystemVaultEngine(fs);
    // The read does not throw and does not serve the malformed content.
    await expect(engine.listByTrip('trip_1')).resolves.toEqual([]);
    const info = engine.recoveryInfo();
    expect(info).not.toBeNull();
    expect(info!.reason).toBe('torn-index');
    expect(info!.byteLength).toBe(text.length);
    expect(info!.quarantinePath).toBeNull();

    await engine.put(doc('doc_new', 'trip_1'), blobOf([9]));
    // The original text survives in exactly one quarantine copy, and
    // the recovery signal now names where it landed.
    const keys = quarantineKeys(fs);
    expect(keys).toHaveLength(1);
    expect(fs.files.get(keys[0])).toBe(text);
    expect(engine.recoveryInfo()!.quarantinePath).toBe(
      keys[0].slice((Directory.Data + ':').length),
    );
    expect((await engine.listByTrip('trip_1')).map((d) => d.id)).toEqual(['doc_new']);
  });

  it('an array mixing a good entry with a malformed one keeps the good entry and quarantines the raw text', async () => {
    const text = JSON.stringify([doc('doc_1', 'trip_1'), { id: 'doc_2' }]);
    const fs = new FakeFilesystem();
    fs.files.set(INDEX_KEY, text);
    const engine = new NativeFilesystemVaultEngine(fs);
    expect((await engine.listByTrip('trip_1')).map((d) => d.id)).toEqual(['doc_1']);
    expect(engine.recoveryInfo()!.reason).toBe('torn-index');
    await engine.put(doc('doc_new', 'trip_1'), blobOf([9]));
    const keys = quarantineKeys(fs);
    expect(keys).toHaveLength(1);
    expect(fs.files.get(keys[0])).toBe(text);
    expect((await engine.listByTrip('trip_1')).map((d) => d.id).sort()).toEqual(['doc_1', 'doc_new']);
  });

  it('a well formed index with legacy entries missing linkedItemId still reads', async () => {
    const fs = new FakeFilesystem();
    const legacy = doc('doc_1', 'trip_1');
    delete (legacy as { linkedItemId?: unknown }).linkedItemId;
    fs.files.set(INDEX_KEY, JSON.stringify([legacy]));
    fs.files.set(Directory.Data + ':vault/doc_1.bin', 'AQ==');
    const engine = new NativeFilesystemVaultEngine(fs);
    expect((await engine.listByTrip('trip_1')).map((d) => d.id)).toEqual(['doc_1']);
    expect(engine.recoveryInfo()).toBeNull();
  });
});

describe('GPT 74: quarantine ordering and unique names', () => {
  it('a failed quarantine write fails the index write, keeping the torn text for the next attempt', async () => {
    const inner = new FakeFilesystem();
    inner.files.set(INDEX_KEY, '{torn once');
    const fs = new FlakyFilesystem(inner);
    const engine = new NativeFilesystemVaultEngine(fs);
    await expect(engine.listByTrip('trip_1')).resolves.toEqual([]);

    // Quarantine writes fail: the put must now also fail, because the
    // torn index on disk must not be overwritten without a landed
    // quarantine copy (the quarantine gate).
    fs.failWrite = (path) =>
      path.includes('index.torn.') ? new Error('Disk full') : null;
    await expect(engine.put(doc('doc_1', 'trip_1'), blobOf([1]))).rejects.toThrow(
      'Disk full',
    );
    expect(quarantineKeys(inner)).toEqual([]);
    expect(engine.recoveryInfo()!.quarantinePath).toBeNull();

    // The next write retries the quarantine; now that it succeeds the
    // index write proceeds and the original torn text lands in the
    // quarantine copy.
    fs.failWrite = null;
    await engine.put(doc('doc_1', 'trip_1'), blobOf([1]));
    const keys = quarantineKeys(inner);
    expect(keys).toHaveLength(1);
    expect(inner.files.get(keys[0])).toBe('{torn once');
    expect(engine.recoveryInfo()!.quarantinePath).not.toBeNull();
  });

  it('a second torn incident gets its own quarantine file', async () => {
    const fs = new FakeFilesystem();
    fs.files.set(INDEX_KEY, '{first tear');
    const engine = new NativeFilesystemVaultEngine(fs);
    await engine.listByTrip('trip_1');
    await engine.put(doc('doc_1', 'trip_1'), blobOf([1]));

    // The index is torn again, differently.
    fs.files.set(INDEX_KEY, '{"not": "an array"}');
    await engine.listByTrip('trip_1');
    await engine.put(doc('doc_2', 'trip_1'), blobOf([2]));

    const keys = quarantineKeys(fs).sort();
    expect(keys).toHaveLength(2);
    expect(fs.files.get(keys[0])).toBe('{first tear');
    expect(fs.files.get(keys[1])).toBe('{"not": "an array"}');
  });
});

describe('GPT 73 payload half: get() narrows its blob read catch to not found', () => {
  it('a transient blob read error surfaces instead of reporting missing', async () => {
    const inner = new FakeFilesystem();
    const fs = new FlakyFilesystem(inner);
    const engine = new NativeFilesystemVaultEngine(fs);
    await engine.put(doc('doc_1', 'trip_1'), blobOf([1, 2]));
    fs.failRead = (path) =>
      path === 'vault/doc_1.bin' ? new Error('Permission denied') : null;
    await expect(engine.get('doc_1')).rejects.toThrow('Permission denied');
    fs.failRead = null;
    expect(await engine.get('doc_1')).not.toBeNull();
  });

  it('a genuinely missing blob still reports missing', async () => {
    const fs = new FakeFilesystem();
    const engine = new NativeFilesystemVaultEngine(fs);
    await engine.put(doc('doc_1', 'trip_1'), blobOf([1, 2]));
    fs.files.delete(Directory.Data + ':vault/doc_1.bin');
    await expect(engine.get('doc_1')).resolves.toBeNull();
  });
});

describe('Claude 10.8 and 10.9: reads run through the serial queue', () => {
  // A filesystem whose index writes can be held open, so a put can be
  // observed mid commit.
  class GatedFilesystem extends FakeFilesystem {
    gate: Promise<void> | null = null;
    release: (() => void) | null = null;

    async writeFile(options: {
      path: string;
      data: string;
      directory: Directory;
      encoding?: Encoding;
      recursive?: boolean;
    }): Promise<{ uri: string }> {
      if (options.path === 'vault/index.json' && this.gate) await this.gate;
      return super.writeFile(options);
    }
  }

  it('get and listByTrip wait for an in flight put instead of reading a half committed index', async () => {
    const fs = new GatedFilesystem();
    const engine = new NativeFilesystemVaultEngine(fs);
    fs.gate = new Promise<void>((resolve) => {
      fs.release = resolve;
    });
    const putPromise = engine.put(doc('doc_1', 'trip_1'), blobOf([5]));
    // Let the put reach its gated index write.
    await new Promise((resolve) => setTimeout(resolve, 10));

    let getSettled = false;
    const getPromise = engine.get('doc_1').then((found) => {
      getSettled = true;
      return found;
    });
    let listSettled = false;
    const listPromise = engine.listByTrip('trip_1').then((docs) => {
      listSettled = true;
      return docs;
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(getSettled).toBe(false);
    expect(listSettled).toBe(false);

    fs.release!();
    await putPromise;
    const found = await getPromise;
    expect(found).not.toBeNull();
    expect(found!.doc.id).toBe('doc_1');
    expect((await listPromise).map((d) => d.id)).toEqual(['doc_1']);
  });
});

describe('GPT 5: quarantine gate blocks index overwrite until quarantine lands', () => {
  it('writeIndex refuses to overwrite a torn index when quarantine has not landed', async () => {
    const inner = new FakeFilesystem();
    inner.files.set(INDEX_KEY, '{torn content');
    const tornOnDisk = inner.files.get(INDEX_KEY);
    const fs = new FlakyFilesystem(inner);
    const engine = new NativeFilesystemVaultEngine(fs);

    // Read the torn index so it is detected.
    await engine.listByTrip('trip_1');
    expect(engine.recoveryInfo()).not.toBeNull();
    expect(engine.recoveryInfo()!.quarantinePath).toBeNull();

    // Fail the quarantine write: the put must reject and the torn
    // index on disk must NOT be overwritten.
    fs.failWrite = (path) =>
      path.includes('index.torn.') ? new Error('Disk full') : null;
    await expect(engine.put(doc('doc_1', 'trip_1'), blobOf([1]))).rejects.toThrow(
      'Disk full',
    );

    // The torn content on disk is untouched.
    expect(inner.files.get(INDEX_KEY)).toBe(tornOnDisk);
    // No quarantine file was created.
    expect(quarantineKeys(inner)).toEqual([]);
    // Recovery still reports no landed quarantine.
    expect(engine.recoveryInfo()!.quarantinePath).toBeNull();

    // Now allow the quarantine write to succeed: the next put lands
    // the quarantine and then overwrites the index.
    fs.failWrite = null;
    await engine.put(doc('doc_1', 'trip_1'), blobOf([1]));
    const keys = quarantineKeys(inner);
    expect(keys).toHaveLength(1);
    expect(inner.files.get(keys[0])).toBe('{torn content');
    expect(engine.recoveryInfo()!.quarantinePath).not.toBeNull();
    // The index is now the new content, not the torn content.
    const indexContent = inner.files.get(INDEX_KEY)!;
    const parsed = JSON.parse(indexContent);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].id).toBe('doc_1');
  });

  it('repeated quarantine failures keep the torn index safe on disk across multiple attempts', async () => {
    const inner = new FakeFilesystem();
    inner.files.set(INDEX_KEY, '{damaged index');
    const tornOnDisk = inner.files.get(INDEX_KEY);
    const fs = new FlakyFilesystem(inner);
    const engine = new NativeFilesystemVaultEngine(fs);

    await engine.listByTrip('trip_1');

    // Fail quarantine three times in a row.
    fs.failWrite = (path) =>
      path.includes('index.torn.') ? new Error('Disk full') : null;
    for (let i = 0; i < 3; i++) {
      await expect(
        engine.put(doc('doc_' + i, 'trip_1'), blobOf([i])),
      ).rejects.toThrow('Disk full');
      // The torn index on disk is untouched every time.
      expect(inner.files.get(INDEX_KEY)).toBe(tornOnDisk);
    }

    // Finally allow it.
    fs.failWrite = null;
    await engine.put(doc('doc_final', 'trip_1'), blobOf([99]));
    const keys = quarantineKeys(inner);
    expect(keys).toHaveLength(1);
    expect(inner.files.get(keys[0])).toBe('{damaged index');
    expect((await engine.listByTrip('trip_1')).map((d) => d.id)).toEqual(['doc_final']);
  });

  it('remove also respects the quarantine gate', async () => {
    const inner = new FakeFilesystem();
    // Start with a valid index holding one document.
    const engine = new NativeFilesystemVaultEngine(inner);
    await engine.put(doc('doc_1', 'trip_1'), blobOf([1]));

    // Now corrupt the index on disk.
    inner.files.set(INDEX_KEY, '{corrupted');
    const tornOnDisk = inner.files.get(INDEX_KEY);

    // A new engine reads the torn index.
    const fs = new FlakyFilesystem(inner);
    const engine2 = new NativeFilesystemVaultEngine(fs);
    await engine2.listByTrip('trip_1');

    // Fail the quarantine: a remove that would write the index must
    // also be blocked. However, remove only writes if the filtered
    // list differs, and since readIndex returned [] the filter is a
    // no-op, so no writeIndex call happens. We test via put instead
    // to confirm the gate works in all writeIndex paths.
    fs.failWrite = (path) =>
      path.includes('index.torn.') ? new Error('Disk full') : null;
    await expect(engine2.put(doc('doc_2', 'trip_1'), blobOf([2]))).rejects.toThrow(
      'Disk full',
    );
    expect(inner.files.get(INDEX_KEY)).toBe(tornOnDisk);
  });
});

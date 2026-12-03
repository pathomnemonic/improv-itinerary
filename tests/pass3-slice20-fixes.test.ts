import { describe, it, expect } from 'vitest';
import { Directory, type Encoding } from '@capacitor/filesystem';
import {
  NativeFilesystemVaultEngine,
  type VaultFilesystem,
} from '../src/services/vault-native';
import type { StoredBlob, VaultDocument } from '../src/services/vault';
import { MemoryStore, type CollectionName } from '../src/services/store';
import { UndoHistory } from '../src/services/undo-history';
import { unifiedEntryForReflowUndo, type UnifiedUndoEntry } from '../src/core/undo';
import type { ReflowUndo } from '../src/core/reflow';

// Pass 3 slice 20 fixes. All data fictional.

// A filesystem fake whose blob deletions can be held open by the
// test, so a remove and a put of the same id can be interleaved
// exactly the way the race needs.
class GatedFilesystem implements VaultFilesystem {
  files = new Map<string, string>();
  private gate: { promise: Promise<void>; release: () => void } | null = null;

  private key(path: string, directory: Directory): string {
    return directory + ':' + path;
  }

  armDeleteGate(): void {
    let release!: () => void;
    const promise = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.gate = { promise, release };
  }

  releaseDelete(): void {
    this.gate?.release();
    this.gate = null;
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
    if (options.path.endsWith('.bin') && this.gate) await this.gate.promise;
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

function blobOf(bytes: number[]): StoredBlob {
  return { bytes: new Uint8Array(bytes).buffer, type: 'application/pdf' };
}

describe('NativeFilesystemVaultEngine remove/put race (pass 3 slice 20, critical)', () => {
  it('a put of the same id landing during a remove keeps its new bytes', async () => {
    const fs = new GatedFilesystem();
    const engine = new NativeFilesystemVaultEngine(fs);
    await engine.put(doc('doc_1', 'trip_1'), blobOf([1, 2, 3]));

    // Hold the removal's blob deletion open, then replace the
    // document. On the unfixed engine the removal's index update ran
    // inside the serial queue but its deletion ran after it, so the
    // replacement wrote fresh bytes the stale deletion then removed:
    // the index kept the new entry and get() reported it missing.
    fs.armDeleteGate();
    const removal = engine.remove('doc_1');
    const replacement = engine.put(doc('doc_1', 'trip_1'), blobOf([9, 9, 9]));
    // Let every step that is not gated run to completion.
    await new Promise((resolve) => setTimeout(resolve, 25));
    fs.releaseDelete();
    await removal;
    await replacement;

    const found = await engine.get('doc_1');
    expect(found).not.toBeNull();
    expect(Array.from(new Uint8Array(found!.data.bytes))).toEqual([9, 9, 9]);
  });

  it('a plain remove still deletes index entry and blob', async () => {
    const fs = new GatedFilesystem();
    const engine = new NativeFilesystemVaultEngine(fs);
    await engine.put(doc('doc_1', 'trip_1'), blobOf([1, 2, 3]));
    await engine.remove('doc_1');
    expect(await engine.get('doc_1')).toBeNull();
    expect(fs.files.has(Directory.Data + ':vault/doc_1.bin')).toBe(false);
  });
});

class CountingStore extends MemoryStore {
  undoAllCalls = 0;

  override async all<T extends { id: string }>(collection: CollectionName): Promise<T[]> {
    if (collection === 'undoEntries') this.undoAllCalls++;
    return super.all<T>(collection);
  }
}

const reflowUndo: ReflowUndo = {
  dayId: 'day_undo',
  delayMinutes: 30,
  kind: 'delay',
  entries: [
    {
      itemId: 'item_1',
      startMin: 600,
      endMin: 660,
      status: 'planned',
      after: { startMin: 630, endMin: 690, status: 'planned' },
    },
  ],
};

function reflowEntry(id: string): UnifiedUndoEntry {
  const entry = unifiedEntryForReflowUndo(
    'trip_undo',
    'disruption',
    'Disruption change',
    reflowUndo,
    '2027-01-01T00:00:00.000Z',
  );
  return { ...entry, id };
}

describe('UndoHistory.record collection scans (pass 3 slice 20)', () => {
  it('reads the undoEntries collection once per record, not twice', async () => {
    const store = new CountingStore();
    await store.init();
    const history = new UndoHistory(store);
    await history.record(reflowEntry('undo_1'));
    // The unfixed record() scanned the collection itself and then
    // again through list() to enforce the cap: two full reads of
    // every trip's entries for one write.
    expect(store.undoAllCalls).toBe(1);
    const entries = await history.list('trip_undo');
    expect(entries.map((e) => e.id)).toEqual(['undo_1']);
    expect(entries[0]!.seq).toBe(1);
  });

  it('still enforces the per trip cap and sequence order', async () => {
    const store = new CountingStore();
    await store.init();
    const history = new UndoHistory(store);
    for (let i = 1; i <= 55; i++) {
      await history.record(reflowEntry('undo_' + i));
    }
    const entries = await history.list('trip_undo');
    expect(entries).toHaveLength(50);
    expect(entries[0]!.id).toBe('undo_55');
    expect(entries[entries.length - 1]!.id).toBe('undo_6');
    expect(store.undoAllCalls).toBe(55 + 1);
  });
});

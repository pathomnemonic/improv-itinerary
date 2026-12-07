// Native filesystem vault engine: VaultEngine over @capacitor/filesystem.
//
// Storage location: the app's private Data directory (Filesystem
// Directory.Data). On Android that is the app's internal files directory;
// on iOS it is the app's Documents directory. Either way it is on phone
// storage only, private to this app, deleted when the app is uninstalled,
// and involves no cloud service and no paid storage of any kind. That is
// the owner approved shape for native vault storage (Nov 29, 2026).
//
// Layout inside Directory.Data:
//   vault/index.json   metadata index: a JSON array of VaultDocument
//   vault/<id>.bin     the document bytes, one file per document id
//                      (written base64, which is what the v8 Filesystem
//                      API expects when no text encoding is given)
//
// The engine implements the exact VaultEngine interface from vault.ts, so
// it stays composable: an encryption wrapper engine can sit on top of it
// (or under it) without either side knowing. All operations are
// idempotent in the same way the IndexedDB engine's are; removing a
// missing id is not an error.
//
// Engine selection (createVaultService below):
//   native platform + Filesystem plugin available -> this engine,
//   EXCEPT the no silent switch rule: if this install already holds
//   documents in the IndexedDB vault, the IndexedDB engine stays in
//   charge for that install. Existing IndexedDB documents are never
//   migrated, copied, or deleted silently; a native install only starts
//   on the filesystem engine when its IndexedDB vault is empty (every
//   fresh install, and every install that never stored a document).
//   Anything else (web, plugin missing) -> the IndexedDB engine, so web
//   behavior is byte for byte unchanged.
//
// storageStatus note: EngineVaultService computes it from
// navigator.storage regardless of engine, exactly as before. On native
// that reports the WebView's storage estimate, not filesystem usage;
// it keeps working (no crash, same shape), it just does not measure the
// .bin files. Accepted for now; the status UI treats both numbers as
// advisory.
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import {
  EngineVaultService,
  IndexedDbVaultEngine,
  VAULT_DB_NAME,
  type StoredBlob,
  type VaultDocument,
  type VaultEngine,
  type VaultService,
} from './vault';

// The subset of the Filesystem plugin this engine uses. The real plugin
// satisfies it structurally; tests inject an in memory fake.
export interface VaultFilesystem {
  writeFile(options: {
    path: string;
    data: string;
    directory: Directory;
    encoding?: Encoding;
    recursive?: boolean;
  }): Promise<unknown>;
  readFile(options: {
    path: string;
    directory: Directory;
    encoding?: Encoding;
  }): Promise<{ data: string | Blob }>;
  deleteFile(options: { path: string; directory: Directory }): Promise<void>;
}

const VAULT_DIR = 'vault';
const INDEX_PATH = VAULT_DIR + '/index.json';

// The Filesystem plugin reports a missing file with a "does not
// exist" style message (the in memory fake in the tests uses the same
// wording). Only that failure may be read as "no file yet"; anything
// else is a real error the caller must see, never a fresh vault.
function isNotFoundError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /does not exist|no such file|not found/i.test(message);
}

/** Recovery signal for a torn native index, mirroring SqliteStore's
 *  recoveryInfo shape: non null only when readIndex met index text it
 *  could not use (unparseable, not an array, or holding entries that
 *  are not document shaped). The torn text is kept in memory and a
 *  copy is written under quarantinePath before the index is next
 *  overwritten; quarantinePath stays null until that write lands. */
export interface NativeVaultRecoveryInfo {
  /** Which fallback happened. */
  reason: 'torn-index';
  /** ISO time the torn text was detected. */
  detectedAtISO: string;
  /** Length of the torn index text, in characters. */
  byteLength: number;
  /** Vault relative path of the quarantine copy, once written. */
  quarantinePath: string | null;
}

// The minimum shape an index entry must have to be a VaultDocument.
// An entry failing this is not a document the engine can serve: reads
// that trust it detonate later inside listByTrip's filter or put's
// some(), so readIndex treats the whole index as torn instead.
function isDocumentShaped(entry: unknown): entry is VaultDocument {
  if (typeof entry !== 'object' || entry === null) return false;
  const d = entry as Record<string, unknown>;
  const nullableString = (v: unknown) => v === null || typeof v === 'string';
  return (
    typeof d.id === 'string' &&
    typeof d.tripId === 'string' &&
    nullableString(d.dayId) &&
    nullableString(d.itemId) &&
    (d.linkedItemId === undefined || nullableString(d.linkedItemId)) &&
    typeof d.name === 'string' &&
    typeof d.mimeType === 'string' &&
    typeof d.sizeBytes === 'number' &&
    typeof d.createdBy === 'string' &&
    typeof d.createdAtISO === 'string'
  );
}

// Document ids come from newId (prefix + uuid), so they are already file
// name safe; this guard keeps a foreign or legacy id from escaping the
// vault directory through path separators.
function blobPath(id: string): string {
  const safe = id.replace(/[^A-Za-z0-9_-]/g, '_');
  return VAULT_DIR + '/' + safe + '.bin';
}

// ArrayBuffer <-> base64, chunked so a 15 MB document does not blow the
// argument limit of String.fromCharCode.
function bytesToBase64(bytes: ArrayBuffer): string {
  const view = new Uint8Array(bytes);
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < view.length; i += CHUNK) {
    binary += String.fromCharCode(...view.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const view = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) view[i] = binary.charCodeAt(i);
  return view.buffer;
}

/** Pull every complete, document shaped object out of damaged index text by
 *  scanning top level objects of the array and parsing each on its own. */
export function salvageIndexEntries(text: string): VaultDocument[] {
  const out: VaultDocument[] = [];
  const seen = new Set<string>();
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === '{') {
      if (depth === 0) start = i;
      depth++;
    } else if (c === '}' && depth > 0) {
      depth--;
      if (depth === 0 && start >= 0) {
        try {
          const entry: unknown = JSON.parse(text.slice(start, i + 1));
          if (isDocumentShaped(entry) && !seen.has(entry.id)) {
            seen.add(entry.id);
            out.push(entry);
          }
        } catch {
          // A broken entry is skipped; the quarantine copy keeps it.
        }
        start = -1;
      }
    }
  }
  return out;
}

export class NativeFilesystemVaultEngine implements VaultEngine {
  private readonly fs: VaultFilesystem;
  // Serializes index read modify write cycles inside this instance, so
  // two puts in flight cannot lose each other's index entries.
  private queue: Promise<void> = Promise.resolve();
  // Raw text of an index that failed to parse, kept so the next index
  // write can quarantine a copy before overwriting it (see writeIndex).
  private tornIndexText: string | null = null;
  private recovery: NativeVaultRecoveryInfo | null = null;
  // Counts torn incidents this instance has quarantined, so each
  // quarantine file name is unique per incident.
  private tornIncidentCount = 0;

  constructor(fs: VaultFilesystem = Filesystem) {
    this.fs = fs;
  }

  /** Non null only when readIndex met a torn index (see
   *  NativeVaultRecoveryInfo); null on a clean start. */
  recoveryInfo(): NativeVaultRecoveryInfo | null {
    return this.recovery ? { ...this.recovery } : null;
  }

  async put(doc: VaultDocument, data: StoredBlob): Promise<void> {
    const encoded = bytesToBase64(data.bytes);
    await this.serial(async () => {
      const docs = await this.readIndex();
      // When replacing an existing document, capture the bytes
      // currently stored under this id first, so an index write
      // failure can put them back (see the rollback below). A blob
      // that cannot be read counts as no prior bytes.
      let priorBytes: string | null = null;
      const existed = docs.some((d) => d.id === doc.id);
      if (existed) {
        try {
          const raw = (
            await this.fs.readFile({ path: blobPath(doc.id), directory: Directory.Data })
          ).data;
          priorBytes = typeof raw === 'string' ? raw : await raw.text();
        } catch {
          priorBytes = null;
        }
      }
      // Bytes first, then the index entry that points at them. A crash
      // between the two leaves an orphan .bin no index entry names, which
      // nothing reads; the reverse order could leave an index entry whose
      // bytes do not exist, which get() would have to explain.
      await this.fs.writeFile({
        path: blobPath(doc.id),
        data: encoded,
        directory: Directory.Data,
        recursive: true,
      });
      const next = docs.filter((d) => d.id !== doc.id);
      next.push({ ...doc });
      try {
        await this.writeIndex(next);
      } catch (err) {
        // The index still holds the old state, so roll the blob back
        // to match it: restore the prior bytes, or remove the new
        // blob when there was no prior document. Without this, new
        // bytes would sit paired with old metadata (or with no
        // metadata at all) while the put reports failure the caller
        // cannot reconcile. Rollback is best effort; the index
        // failure itself is what the caller hears about.
        //
        // Guard (fix/vault-native-put-rollback-guard): when the
        // document already existed but its prior bytes could not be
        // read, the rollback must NOT delete the new blob. Deleting
        // it would leave the old index entry (which survived because
        // the index write failed) pointing at bytes that no longer
        // exist, making get() report the document as missing. An
        // orphan blob is recoverable; a deleted only copy is not.
        try {
          if (priorBytes !== null) {
            await this.fs.writeFile({
              path: blobPath(doc.id),
              data: priorBytes,
              directory: Directory.Data,
              recursive: true,
            });
          } else if (!existed) {
            await this.fs.deleteFile({ path: blobPath(doc.id), directory: Directory.Data });
          }
          // When existed && priorBytes === null: the document existed
          // but its prior bytes were unreadable. Leave the new blob
          // in place so the surviving old index entry still has bytes
          // to serve. The caller still sees the index write error.
        } catch {
          // Best effort; the original index error still propagates.
        }
        throw err;
      }
    });
  }

  async get(id: string): Promise<{ doc: VaultDocument; data: StoredBlob } | null> {
    // The index read runs inside the serial queue, like the writes:
    // a get racing a put of the same id must not pair the index state
    // from one side of the write with the blob from the other, or miss
    // a document whose blob is written but whose index entry is not
    // yet committed.
    return this.serial(async () => {
      const docs = await this.readIndex();
      const doc = docs.find((d) => d.id === id);
      if (!doc) return null;
      let raw: string | Blob;
      try {
        raw = (await this.fs.readFile({ path: blobPath(id), directory: Directory.Data })).data;
      } catch (err) {
        if (isNotFoundError(err)) {
          // Index entry without its bytes: report missing, like the
          // IndexedDB engine does when either of its two stores lacks the id.
          return null;
        }
        // A real read failure must surface. Reporting it as missing
        // would tell the caller an existing document is gone.
        throw err;
      }
      const base64 = typeof raw === 'string' ? raw : await raw.text();
      return { doc: { ...doc }, data: { bytes: base64ToBytes(base64), type: doc.mimeType } };
    });
  }

  async listByTrip(tripId: string): Promise<VaultDocument[]> {
    // Serialized with the writes for the same reason as get(): a list
    // must not observe a half committed put.
    return this.serial(async () => {
      const docs = await this.readIndex();
      return docs.filter((d) => d.tripId === tripId).map((d) => ({ ...d }));
    });
  }

  async remove(id: string): Promise<void> {
    // The blob deletion runs inside the serial queue, together with
    // the index update (pass 3 slice 20, critical): when it ran after
    // the queue, a put of the same id landing between the index
    // update and the deletion wrote fresh bytes that the stale
    // deletion then removed, leaving the new index entry pointing at
    // a blob that no longer exists. Inside the queue, the put cannot
    // interleave: it runs wholly before or wholly after the removal.
    await this.serial(async () => {
      const docs = await this.readIndex();
      const next = docs.filter((d) => d.id !== id);
      if (next.length !== docs.length) await this.writeIndex(next);
      try {
        await this.fs.deleteFile({ path: blobPath(id), directory: Directory.Data });
      } catch (err) {
        if (isNotFoundError(err)) {
          // Already gone (or never written). Removal is idempotent.
          return;
        }
        // A real deletion failure must surface: the bytes are still on
        // disk, now unindexed, and resolving as success would tell the
        // caller the document is gone when it is not.
        throw err;
      }
    });
  }

  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async readIndex(): Promise<VaultDocument[]> {
    let raw: string | Blob;
    try {
      raw = (
        await this.fs.readFile({
          path: INDEX_PATH,
          directory: Directory.Data,
          encoding: Encoding.UTF8,
        })
      ).data;
    } catch (err) {
      if (isNotFoundError(err)) {
        // No index file yet: a fresh vault.
        return [];
      }
      // A real read failure must surface. Returning [] here would
      // let the next put overwrite a healthy index with only the new
      // document, silently orphaning everything already stored; the
      // torn index defense below cannot cover this case, because the
      // bytes never arrived to be quarantined.
      throw err;
    }
    const text = typeof raw === 'string' ? raw : await raw.text();
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = undefined;
    }
    if (Array.isArray(parsed) && parsed.every(isDocumentShaped)) {
      return parsed as VaultDocument[];
    }
    // Torn content, in any of its three shapes: unparseable text, valid
    // JSON that is not an array, or an array holding entries that are
    // not document shaped. None of it may be silently dropped: keep the
    // raw text so the next writeIndex quarantines a copy before
    // overwriting, and record the recovery signal. Returning [] here
    // without the quarantine would be the one destruction path in this
    // engine with no recovery artifact, and trusting malformed entries
    // would detonate later reads instead.
    this.tornIndexText = text;
    this.recovery = {
      reason: 'torn-index',
      detectedAtISO: new Date().toISOString(),
      byteLength: text.length,
      quarantinePath: null,
    };
    // Reconcile: the damage is usually a cut off tail or one bad entry, and
    // every complete entry before it still names a blob that survives. Keep
    // those, so the next put does not hide every earlier document. The raw
    // text is still quarantined whole before the index is rewritten.
    return salvageIndexEntries(text);
  }

  private async writeIndex(docs: VaultDocument[]): Promise<void> {
    if (this.tornIndexText !== null) {
      const torn = this.tornIndexText;
      // Unique per incident: a fixed name would let a second torn
      // index overwrite the first incident's recovery copy.
      this.tornIncidentCount += 1;
      const stamp =
        new Date().toISOString().replace(/[^0-9]/g, '') + '-' + this.tornIncidentCount;
      const quarantinePath = VAULT_DIR + '/index.torn.' + stamp + '.json';
      try {
        await this.fs.writeFile({
          path: quarantinePath,
          data: torn,
          directory: Directory.Data,
          encoding: Encoding.UTF8,
          recursive: true,
        });
        // Only once the quarantine copy has landed may the in memory
        // text go: clearing it first would discard the only copy of
        // the damaged index at the same moment the file is replaced
        // whenever the quarantine write itself fails.
        this.tornIndexText = null;
        if (this.recovery) {
          this.recovery = { ...this.recovery, quarantinePath };
        }
      } catch (quarantineErr) {
        // Quarantine failed: the torn index on disk must not be
        // overwritten while its only copy is the in memory text,
        // because an app death would then lose the one recovery
        // artifact. Fail the entire write instead; the in memory
        // text stays so the next writeIndex retries the quarantine.
        throw quarantineErr;
      }
    }
    await this.fs.writeFile({
      path: INDEX_PATH,
      data: JSON.stringify(docs),
      directory: Directory.Data,
      encoding: Encoding.UTF8,
      recursive: true,
    });
  }
}

// The opener subset the probe uses. The real IDBFactory satisfies it;
// tests inject a scripted fake.
export interface IndexedDbOpener {
  open(name: string): IDBOpenDBRequest;
  deleteDatabase(name: string): IDBOpenDBRequest;
}

// True when the existing IndexedDB vault already holds at least one
// document. The probe fails safe toward IndexedDB: ANY error, block, or
// ambiguity resolves true (stay on the IndexedDB engine, which already
// owns whatever documents exist). Only a clean open followed by a
// successful count of exactly 0 resolves false. The asymmetry is the
// point: a false "has documents" merely keeps a working engine, while
// a false "empty" would silently switch engines and strand real
// documents in IndexedDB where the native engine never looks.
//
// Creation hazard: opening without a version still CREATES the
// database (version 1, no stores) when none exists, and the real
// IndexedDbVaultEngine initializes its stores in its own version 1
// upgrade, which would then never fire, breaking the fallback forever.
// So when the upgrade event fires (proof the database did not exist),
// the probe aborts its own upgrade transaction and deletes the created
// database, leaving a fresh install exactly as it was: no daybench
// vault database at all. That path resolves false, because the upgrade
// event is positive proof there were no documents to strand.
export async function indexedDbVaultHasDocuments(
  dbName: string = VAULT_DB_NAME,
  opener?: IndexedDbOpener,
): Promise<boolean> {
  const idb = opener ?? (typeof indexedDB !== 'undefined' ? indexedDB : undefined);
  // No IndexedDB to probe is itself an ambiguity: fail safe.
  if (!idb) return true;
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const done = (value: boolean) => {
      if (!settled) {
        settled = true;
        resolve(value);
      }
    };
    let createdHere = false;
    try {
      const open = idb.open(dbName);
      open.onupgradeneeded = () => {
        createdHere = true;
        try {
          open.transaction?.abort();
        } catch {
          // The deleteDatabase in the error path still cleans up.
        }
      };
      open.onblocked = () => done(true);
      open.onerror = () => {
        if (createdHere) {
          // Our own creation, aborted above: remove the empty shell so
          // the real engine's version 1 upgrade can still run later.
          try {
            idb.deleteDatabase(dbName);
          } catch {
            // Best effort; the aborted upgrade already rolled back.
          }
          done(false);
          return;
        }
        done(true);
      };
      open.onsuccess = () => {
        const db = open.result;
        try {
          if (!db.objectStoreNames.contains('documents')) {
            // A database exists but not in the shape the vault engine
            // makes: ambiguous, fail safe.
            db.close();
            done(true);
            return;
          }
          const count = db
            .transaction('documents', 'readonly')
            .objectStore('documents')
            .count();
          count.onsuccess = () => {
            const has = !(count.result === 0);
            db.close();
            done(has);
          };
          count.onerror = () => {
            db.close();
            done(true);
          };
        } catch {
          try {
            db.close();
          } catch {
            // Already closed.
          }
          done(true);
        }
      };
    } catch {
      done(true);
    }
  });
}

export interface CreateVaultEngineOptions {
  // Injected for tests, following the locate/notify capacitor pattern.
  isNative?: () => boolean;
  pluginAvailable?: () => boolean;
  indexedDbHasDocuments?: () => Promise<boolean>;
  nativeEngine?: () => VaultEngine;
  webEngine?: () => VaultEngine;
}

// Picks the vault engine for this install. See the no silent switch rule
// in the header: native uses the filesystem engine only when the
// IndexedDB vault is empty.
export async function createVaultEngine(
  options: CreateVaultEngineOptions = {},
): Promise<VaultEngine> {
  const isNative = options.isNative ?? (() => Capacitor.isNativePlatform());
  const pluginAvailable =
    options.pluginAvailable ?? (() => Capacitor.isPluginAvailable('Filesystem'));
  const webEngine = options.webEngine ?? (() => new IndexedDbVaultEngine());
  if (!isNative() || !pluginAvailable()) return webEngine();
  const hasDocuments =
    await (options.indexedDbHasDocuments ?? (() => indexedDbVaultHasDocuments()))();
  if (hasDocuments) return webEngine();
  return (options.nativeEngine ?? (() => new NativeFilesystemVaultEngine()))();
}

export async function createVaultService(
  options: CreateVaultEngineOptions = {},
): Promise<VaultService> {
  return new EngineVaultService({ engine: await createVaultEngine(options) });
}

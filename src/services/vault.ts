// Offline documents vault. Its own module behind its own interface.
// The VaultService holds the logic. A VaultEngine holds the bytes and
// metadata, so a native filesystem plugin can replace the IndexedDB engine
// without touching callers. Blobs live in a dedicated IndexedDB database and
// never inside the SQLite app database.

import { newId } from '../core/types';

// Metadata shape. It follows the conventions in core/types.ts.
export interface VaultDocument {
  id: string;
  tripId: string;
  dayId: string | null;
  itemId: string | null;
  // Explicit ticket link: the item this document is the pass or ticket
  // for. Optional and absent on documents stored before the field
  // existed; documentForItem falls back to itemId for those.
  linkedItemId?: string | null;
  name: string;
  mimeType: string;
  sizeBytes: number;
  createdBy: string;
  createdAtISO: string;
}

export interface AttachInput {
  tripId: string;
  dayId?: string | null;
  itemId?: string | null;
  linkedItemId?: string | null;
  // Overrides File.name. Required in practice for a bare Blob.
  name?: string;
  createdBy: string;
}

export interface VaultQuery {
  tripId: string;
  dayId?: string;
  itemId?: string;
}

export interface StorageStatus {
  // The platform exposes a persistence API at all.
  supported: boolean;
  // The browser granted persistent storage, so it will not evict under pressure.
  persisted: boolean;
  // This service has asked for persistence at least once.
  persistRequested: boolean;
  usageBytes: number | null;
  quotaBytes: number | null;
}

/** Recovery signal an engine can surface when it met stored metadata
 *  it could not use and fell back (for the native engine: a torn
 *  index, see NativeVaultRecoveryInfo in vault-native.ts, whose shape
 *  this generalises). Carries no document content: reason, detection
 *  time, torn text length, and the quarantine copy's path once one
 *  was written. Null means no recovery happened. */
export interface VaultRecoveryInfo {
  reason: string;
  detectedAtISO: string;
  byteLength: number;
  quarantinePath: string | null;
}

export interface VaultService {
  attach(file: Blob, input: AttachInput): Promise<VaultDocument>;
  // Optional: services over an engine that can detect a torn store
  // surface its recovery signal here, so a caller (startup, Settings)
  // can say the vault started empty and why, instead of the documents
  // silently vanishing. Absent or null both mean no recovery to report.
  vaultRecoveryInfo?(): VaultRecoveryInfo | null;
  list(query: VaultQuery): Promise<VaultDocument[]>;
  open(id: string): Promise<Blob>;
  delete(id: string): Promise<void>;
  // Sets (or clears, with null) the document's explicit item link and
  // returns the updated metadata. The bytes are not touched. The
  // optional placement also updates the document's own trip, day and
  // item fields (only the fields present in the object), for moves
  // that change where the document is filed.
  linkDocumentToItem(
    id: string,
    itemId: string | null,
    placement?: { tripId?: string; dayId?: string | null; itemId?: string | null },
  ): Promise<VaultDocument>;
  // The document that is the ticket for an item: an explicit linkedItemId
  // match wins; a document attached with itemId set is the fallback, so
  // documents stored before linkedItemId existed still resolve.
  documentForItem(tripId: string, itemId: string): Promise<VaultDocument | null>;
  storageStatus(): Promise<StorageStatus>;
}

// Engine layer. Swap this out for a native filesystem plugin later.

export interface StoredBlob {
  bytes: ArrayBuffer;
  type: string;
}

export interface VaultEngine {
  // Optional recovery signal (see VaultRecoveryInfo). Engines that
  // cannot detect a torn store omit it; readers treat that as null.
  recoveryInfo?(): VaultRecoveryInfo | null;
  // Writes metadata and bytes together. Atomic where the engine allows it.
  put(doc: VaultDocument, data: StoredBlob): Promise<void>;
  get(id: string): Promise<{ doc: VaultDocument; data: StoredBlob } | null>;
  listByTrip(tripId: string): Promise<VaultDocument[]>;
  // Idempotent. Removing a missing id is not an error.
  remove(id: string): Promise<void>;
}

// The subset of navigator.storage the vault uses. Injected for tests.
export interface StoragePort {
  persist?(): Promise<boolean>;
  persisted?(): Promise<boolean>;
  estimate?(): Promise<{ usage?: number; quota?: number }>;
}

function defaultStorage(): StoragePort | undefined {
  if (typeof navigator !== 'undefined' && navigator.storage) return navigator.storage;
  return undefined;
}

export interface EngineVaultServiceOptions {
  engine: VaultEngine;
  // Omit to use navigator.storage. Pass undefined explicitly for none.
  storage?: StoragePort;
  now?: () => string;
}

// Attach hardening (threat model, panel 22). The vault UI opens a
// document by navigating a new tab to its blob URL, and a blob URL
// inherits the app's origin: an HTML or SVG file stored under a script
// capable type would execute with the app's own privileges and reach
// the local stores. So attach refuses script capable types outright,
// refuses anything whose bytes sniff as markup whatever its declared
// type, caps the size, and stores the sniffed type when the bytes carry
// a known signature (the declared type is user supplied and lies).
export const MAX_DOCUMENT_BYTES = 15 * 1024 * 1024;

const SCRIPT_CAPABLE_TYPES: ReadonlySet<string> = new Set([
  'text/html',
  'application/xhtml+xml',
  'image/svg+xml',
  'text/javascript',
  'application/javascript',
]);

function baseType(mime: string): string {
  return mime.toLowerCase().split(';')[0].trim();
}

export function isScriptCapableType(mime: string): boolean {
  return SCRIPT_CAPABLE_TYPES.has(baseType(mime));
}

// Entry names at the root of a ZIP container, read from the local
// file headers. Null when the bytes are not a readable ZIP sequence.
// Streaming writers zero the compressed size in the header and append
// a data descriptor instead; for those, the walk resumes at the next
// local header signature.
/** A plausible local file header at i: signature, a sane version, flags with no
 *  reserved bits, a non empty name that is printable and fits. Used to reject a
 *  false PK signature that happens to sit inside compressed data. */
function plausibleLocalHeader(bytes: Uint8Array, i: number): boolean {
  if (i + 30 > bytes.length) return false;
  if (bytes[i] !== 0x50 || bytes[i + 1] !== 0x4b || bytes[i + 2] !== 0x03 || bytes[i + 3] !== 0x04) return false;
  const version = bytes[i + 4] | (bytes[i + 5] << 8);
  if (version > 100) return false;
  const method = bytes[i + 8] | (bytes[i + 9] << 8);
  if (method !== 0 && method !== 8 && method !== 9 && method !== 12 && method !== 14 && method !== 93 && method !== 98) return false;
  const nameLen = bytes[i + 26] | (bytes[i + 27] << 8);
  if (nameLen === 0 || i + 30 + nameLen > bytes.length) return false;
  for (let k = 0; k < nameLen; k++) {
    const c = bytes[i + 30 + k];
    if (c < 0x20 || c === 0x7f) return false;
  }
  return true;
}

/** The ZIP64 compressed size from an entry's extra field, when the 32 bit
 *  field holds the 0xFFFFFFFF sentinel. Returns 0 when it cannot be read. */
function zip64CompressedSize(bytes: Uint8Array, extraStart: number, extraLen: number, uncompressedIsSentinel: boolean): number {
  let p = extraStart;
  const end = Math.min(bytes.length, extraStart + extraLen);
  while (p + 4 <= end) {
    const id = bytes[p] | (bytes[p + 1] << 8);
    const len = bytes[p + 2] | (bytes[p + 3] << 8);
    if (id === 0x0001) {
      let q = p + 4 + (uncompressedIsSentinel ? 8 : 0);
      if (q + 8 > end) return 0;
      let v = 0;
      for (let k = 7; k >= 0; k--) v = v * 256 + bytes[q + k];
      return Number.isSafeInteger(v) ? v : 0;
    }
    p += 4 + len;
  }
  return 0;
}

function zipEntryNames(bytes: Uint8Array): string[] | null {
  const names: string[] = [];
  let offset = 0;
  while (offset + 30 <= bytes.length) {
    if (
      bytes[offset] !== 0x50 ||
      bytes[offset + 1] !== 0x4b ||
      bytes[offset + 2] !== 0x03 ||
      bytes[offset + 3] !== 0x04
    ) {
      break;
    }
    const nameLen = bytes[offset + 26] | (bytes[offset + 27] << 8);
    const extraLen = bytes[offset + 28] | (bytes[offset + 29] << 8);
    const compSize =
      (bytes[offset + 18] |
        (bytes[offset + 19] << 8) |
        (bytes[offset + 20] << 16) |
        (bytes[offset + 21] << 24)) >>>
      0;
    const nameStart = offset + 30;
    if (nameStart + nameLen > bytes.length) break;
    let name = '';
    for (let i = 0; i < nameLen; i++) name += String.fromCharCode(bytes[nameStart + i]);
    names.push(name);
    const dataStart = nameStart + nameLen + extraLen;
    let size = compSize;
    if (compSize === 0xffffffff) {
      const uncomp =
        ((bytes[offset + 22] | (bytes[offset + 23] << 8) | (bytes[offset + 24] << 16) | (bytes[offset + 25] << 24)) >>> 0);
      size = zip64CompressedSize(bytes, nameStart + nameLen, extraLen, uncomp === 0xffffffff);
      if (size === 0) break;
    }
    if (size > 0) {
      offset = dataStart + size;
    } else {
      let next = -1;
      for (let i = dataStart; i + 4 <= bytes.length; i++) {
        if (plausibleLocalHeader(bytes, i)) {
          next = i;
          break;
        }
      }
      if (next < 0) break;
      offset = next;
    }
  }
  return names.length ? names : null;
}

// The type the bytes themselves declare, for the formats a boarding
// pass or ticket actually arrives in. Null when no signature matches.
export function sniffDocumentType(bytes: Uint8Array): string | null {
  if (bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
    return 'application/pdf';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (bytes.length >= 4 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    return 'image/gif';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
    // ZIP container: office documents ride in one, and so do Wallet
    // passes. A pass carries manifest.json and pass.json at the zip
    // root; name it a pass so it is stored and served back as one,
    // not as a zip archive the traveler can only download.
    const names = zipEntryNames(bytes);
    if (names && names.includes('manifest.json') && names.includes('pass.json')) {
      return 'application/vnd.apple.pkpass';
    }
    return 'application/zip';
  }
  return null;
}

// True when the bytes begin (after an optional BOM and whitespace) with
// '<': HTML, SVG, and XML all do, and none of them is a document the
// vault may serve back under a navigable type.
export function looksLikeMarkup(bytes: Uint8Array): boolean {
  // A UTF-16 document announces itself with a two byte BOM, and its
  // '<' is a two byte code unit the byte-wise test below can never
  // see, so the test runs over code units in that endianness instead.
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return utf16LooksLikeMarkup(bytes, true);
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) return utf16LooksLikeMarkup(bytes, false);
  let i = 0;
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) i = 3;
  while (i < bytes.length && (bytes[i] === 0x20 || bytes[i] === 0x09 || bytes[i] === 0x0a || bytes[i] === 0x0d)) i++;
  return i < bytes.length && bytes[i] === 0x3c;
}

// The looksLikeMarkup test over the UTF-16 code units after the BOM:
// skip whitespace units, then test the first other unit for '<'.
function utf16LooksLikeMarkup(bytes: Uint8Array, littleEndian: boolean): boolean {
  const unitAt = (offset: number): number =>
    littleEndian ? bytes[offset] | (bytes[offset + 1] << 8) : (bytes[offset] << 8) | bytes[offset + 1];
  let i = 2;
  while (i + 1 < bytes.length) {
    const unit = unitAt(i);
    if (unit === 0x20 || unit === 0x09 || unit === 0x0a || unit === 0x0d) {
      i += 2;
      continue;
    }
    return unit === 0x3c;
  }
  return false;
}

// A stored document name is displayed in lists and dialogs. Control and
// bidi override characters can spoof what a name says (a reversed
// extension, an invisible suffix), so they are stripped, and the name
// is capped at a displayable length.
// eslint-disable-next-line no-control-regex
const NAME_UNSAFE_CHARS = /[\u0000-\u001F\u007F-\u009F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

export function sanitizeDocumentName(raw: string): string {
  const cleaned = raw.replace(NAME_UNSAFE_CHARS, ' ').replace(/\s+/g, ' ').trim();
  // Cap by code points, not UTF-16 code units: a unit-wise slice can
  // split a surrogate pair and leave a lone surrogate in the name.
  const capped = [...cleaned].slice(0, 120).join('');
  return capped || 'Untitled document';
}

export class EngineVaultService implements VaultService {
  private readonly engine: VaultEngine;
  private readonly storage: StoragePort | undefined;
  private readonly now: () => string;
  private persistPromise: Promise<void> | null = null;
  private persistRequested = false;

  constructor(options: EngineVaultServiceOptions) {
    this.engine = options.engine;
    this.storage = 'storage' in options ? options.storage : defaultStorage();
    this.now = options.now ?? (() => new Date().toISOString());
  }

  async attach(file: Blob, input: AttachInput): Promise<VaultDocument> {
    if (!input.tripId) throw new Error('Vault attach requires a tripId');
    // Start the persistence request before any await. Some browsers only
    // prompt while the user gesture that triggered attach is still active.
    const persisting = this.requestPersistOnce();

    const fileName =
      typeof File !== 'undefined' && file instanceof File ? file.name : '';
    const name = sanitizeDocumentName(input.name ?? fileName);
    const bytes = await file.arrayBuffer();
    if (bytes.byteLength > MAX_DOCUMENT_BYTES) {
      throw new Error(
        'Document is too large for the vault (over ' + MAX_DOCUMENT_BYTES / (1024 * 1024) + ' MB)',
      );
    }
    const declared = baseType(file.type || '');
    if (isScriptCapableType(declared)) {
      throw new Error('That file type cannot be stored in the documents vault');
    }
    const view = new Uint8Array(bytes);
    if (looksLikeMarkup(view)) {
      throw new Error('That file looks like a web page, not a document');
    }
    // The sniffed type wins over the declared one: the declared type is
    // whatever the file's source claimed, the bytes are what will open.
    const mimeType = sniffDocumentType(view) ?? (declared || 'application/octet-stream');

    const doc: VaultDocument = {
      id: newId('doc'),
      tripId: input.tripId,
      dayId: input.dayId ?? null,
      itemId: input.itemId ?? null,
      linkedItemId: input.linkedItemId ?? null,
      name,
      mimeType,
      sizeBytes: bytes.byteLength,
      createdBy: input.createdBy,
      createdAtISO: this.now(),
    };

    await this.engine.put(doc, { bytes, type: doc.mimeType });
    await persisting;
    return { ...doc };
  }

  async list(query: VaultQuery): Promise<VaultDocument[]> {
    const docs = await this.engine.listByTrip(query.tripId);
    return docs
      .filter((d) => d.tripId === query.tripId)
      .filter((d) => query.dayId === undefined || d.dayId === query.dayId)
      .filter((d) => query.itemId === undefined || d.itemId === query.itemId)
      .sort(
        (a, b) =>
          a.createdAtISO.localeCompare(b.createdAtISO) || a.name.localeCompare(b.name),
      )
      .map((d) => ({ ...d }));
  }

  async open(id: string): Promise<Blob> {
    const found = await this.engine.get(id);
    if (!found) throw new Error('Vault document not found: ' + id);
    // Defense in depth for documents stored before the attach checks
    // existed, or written by a path that bypassed them: the read gate
    // runs the same byte level markup check attach() runs, not only
    // the stored type check. A script capable stored type, or bytes
    // that sniff as markup under any stored type, is served back as a
    // plain download type, never as a navigable page.
    const type =
      isScriptCapableType(found.data.type) || looksLikeMarkup(new Uint8Array(found.data.bytes))
        ? 'application/octet-stream'
        : found.data.type;
    return new Blob([found.data.bytes], { type });
  }

  async delete(id: string): Promise<void> {
    await this.engine.remove(id);
  }

  async linkDocumentToItem(
    id: string,
    itemId: string | null,
    placement?: { tripId?: string; dayId?: string | null; itemId?: string | null },
  ): Promise<VaultDocument> {
    const found = await this.engine.get(id);
    if (!found) throw new Error('Vault document not found: ' + id);
    const doc: VaultDocument = {
      ...found.doc,
      linkedItemId: itemId,
      ...(placement && 'tripId' in placement ? { tripId: placement.tripId ?? found.doc.tripId } : {}),
      ...(placement && 'dayId' in placement ? { dayId: placement.dayId ?? null } : {}),
      ...(placement && 'itemId' in placement ? { itemId: placement.itemId ?? null } : {}),
    };
    await this.engine.put(doc, found.data);
    return { ...doc };
  }

  async documentForItem(tripId: string, itemId: string): Promise<VaultDocument | null> {
    // list() sorts by creation time, so the first match is the earliest
    // document linked to the item.
    const docs = await this.list({ tripId });
    const explicit = docs.find((d) => d.linkedItemId != null && d.linkedItemId === itemId);
    if (explicit) return explicit;
    // The itemId fallback must not hand back a document that has since
    // been linked to a different item: its linkedItemId names where it
    // belongs now, whatever its original itemId says.
    return docs.find((d) => d.itemId === itemId && (d.linkedItemId == null || d.linkedItemId === itemId)) ?? null;
  }

  vaultRecoveryInfo(): VaultRecoveryInfo | null {
    const info = this.engine.recoveryInfo?.() ?? null;
    return info ? { ...info } : null;
  }

  async storageStatus(): Promise<StorageStatus> {
    const s = this.storage;
    const status: StorageStatus = {
      supported: !!s && typeof s.persist === 'function',
      persisted: false,
      persistRequested: this.persistRequested,
      usageBytes: null,
      quotaBytes: null,
    };
    if (!s) return status;
    try {
      if (typeof s.persisted === 'function') status.persisted = await s.persisted();
    } catch {
      // Report not persisted.
    }
    try {
      if (typeof s.estimate === 'function') {
        const e = await s.estimate();
        status.usageBytes = e.usage ?? null;
        status.quotaBytes = e.quota ?? null;
      }
    } catch {
      // Estimates are optional.
    }
    return status;
  }

  // Asks for persistent storage once per service instance. A refusal or an
  // error never fails the attach.
  private requestPersistOnce(): Promise<void> {
    if (!this.persistPromise) {
      const s = this.storage;
      if (!s || typeof s.persist !== 'function') {
        this.persistPromise = Promise.resolve();
      } else {
        this.persistRequested = true;
        this.persistPromise = s.persist().then(
          () => undefined,
          () => undefined,
        );
      }
    }
    return this.persistPromise;
  }
}

// IndexedDB engine, in its own database.

export const VAULT_DB_NAME = 'daybench-vault';
const VAULT_DB_VERSION = 1;
const META_STORE = 'documents';
const BLOB_STORE = 'blobs';

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Vault transaction aborted'));
  });
}

export class IndexedDbVaultEngine implements VaultEngine {
  private readonly dbName: string;
  private readonly factory: IDBFactory;
  private dbPromise: Promise<IDBDatabase> | null = null;

  constructor(dbName: string = VAULT_DB_NAME, factory?: IDBFactory) {
    this.dbName = dbName;
    this.factory = factory ?? indexedDB;
  }

  async put(doc: VaultDocument, data: StoredBlob): Promise<void> {
    const db = await this.db();
    const tx = db.transaction([META_STORE, BLOB_STORE], 'readwrite');
    const done = transactionDone(tx);
    tx.objectStore(META_STORE).put(doc);
    tx.objectStore(BLOB_STORE).put(data, doc.id);
    await done;
  }

  async get(id: string): Promise<{ doc: VaultDocument; data: StoredBlob } | null> {
    const db = await this.db();
    const tx = db.transaction([META_STORE, BLOB_STORE], 'readonly');
    const [doc, data] = await Promise.all([
      requestToPromise(tx.objectStore(META_STORE).get(id)) as Promise<VaultDocument | undefined>,
      requestToPromise(tx.objectStore(BLOB_STORE).get(id)) as Promise<StoredBlob | undefined>,
    ]);
    if (!doc || !data) return null;
    return { doc, data };
  }

  async listByTrip(tripId: string): Promise<VaultDocument[]> {
    const db = await this.db();
    const tx = db.transaction(META_STORE, 'readonly');
    const index = tx.objectStore(META_STORE).index('tripId');
    return (await requestToPromise(index.getAll(tripId))) as VaultDocument[];
  }

  async remove(id: string): Promise<void> {
    const db = await this.db();
    const tx = db.transaction([META_STORE, BLOB_STORE], 'readwrite');
    const done = transactionDone(tx);
    tx.objectStore(META_STORE).delete(id);
    tx.objectStore(BLOB_STORE).delete(id);
    await done;
  }

  private db(): Promise<IDBDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
        const open = this.factory.open(this.dbName, VAULT_DB_VERSION);
        open.onupgradeneeded = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains(META_STORE)) {
            const meta = db.createObjectStore(META_STORE, { keyPath: 'id' });
            meta.createIndex('tripId', 'tripId', { unique: false });
            meta.createIndex('itemId', 'itemId', { unique: false });
          }
          if (!db.objectStoreNames.contains(BLOB_STORE)) {
            db.createObjectStore(BLOB_STORE);
          }
        };
        open.onsuccess = () => {
          const db = open.result;
          db.onversionchange = () => {
            db.close();
            this.dbPromise = null;
          };
          resolve(db);
        };
        open.onerror = () => {
          this.dbPromise = null;
          reject(open.error);
        };
      });
    }
    return this.dbPromise;
  }
}

export function createIndexedDbVault(): VaultService {
  return new EngineVaultService({ engine: new IndexedDbVaultEngine() });
}

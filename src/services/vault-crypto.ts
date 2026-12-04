// Vault encryption at rest (owner approved Nov 29, 2026).
//
// Threat model, stated honestly:
// - Every document's BYTES are encrypted with AES-GCM before they reach
//   the underlying VaultEngine, so the IndexedDB blob store, and any
//   copy or export of that database on its own, holds only ciphertext.
// - The data key is a non-extractable CryptoKey generated once and kept
//   in a SEPARATE small IndexedDB database. Non-extractable means code
//   can ask the platform to use the key but can never read its bytes
//   out, so the key cannot be exfiltrated by serialising it.
// - This does NOT protect against an attacker who can run code in the
//   app's own origin while the vault is unlocked: such code already has
//   the app's privileges (the same reason attach() refuses script
//   capable documents). It also does not protect the document METADATA
//   (names, trip links, sizes), which the engine indexes in plaintext.
// - The biometric gate (vault-lock.ts) is a presence and identity gate
//   for releasing access through the app for a session. WebAuthn does
//   NOT derive or wrap this key; do not read "biometric unlock" as
//   "the fingerprint is the key".
//
// Stored format, self describing:
//   bytes 0..3  magic "DBV1"
//   byte  4     format version (1)
//   byte  5     IV length in bytes (12 for AES-GCM)
//   bytes 6..   IV, then the AES-GCM ciphertext (tag included)
// Records written before encryption existed carry no magic and are
// treated as legacy plaintext on read, so old documents still open.
// New writes are always encrypted. A legacy record whose bytes happen
// to begin with the magic is vanishingly unlikely (real documents start
// with their own signatures: %PDF, JPEG SOI, PNG, ZIP), and such a
// record is rejected at header validation rather than opened as
// garbage: bytes carrying the magic but failing validation fail
// closed in decryptBytes, never fall back to the plaintext path.

import type { StoredBlob, VaultDocument, VaultEngine } from './vault';

const MAGIC = [0x44, 0x42, 0x56, 0x31]; // "DBV1"
const FORMAT_VERSION = 1;
const IV_BYTES = 12;
const HEADER_BYTES = 6;

function subtle(): SubtleCrypto {
  const c = globalThis.crypto;
  if (!c || !c.subtle) throw new Error('WebCrypto is not available on this device');
  return c.subtle;
}

function hasVaultMagic(view: Uint8Array): boolean {
  return (
    view.length >= MAGIC.length &&
    view[0] === MAGIC[0] &&
    view[1] === MAGIC[1] &&
    view[2] === MAGIC[2] &&
    view[3] === MAGIC[3]
  );
}

export function isEncryptedBytes(bytes: ArrayBuffer | Uint8Array): boolean {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return (
    view.length >= HEADER_BYTES &&
    hasVaultMagic(view) &&
    view[4] === FORMAT_VERSION
  );
}

export async function encryptBytes(key: CryptoKey, bytes: ArrayBuffer): Promise<ArrayBuffer> {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const ciphertext = await subtle().encrypt({ name: 'AES-GCM', iv }, key, bytes);
  const out = new Uint8Array(HEADER_BYTES + iv.length + ciphertext.byteLength);
  out.set(MAGIC, 0);
  out[4] = FORMAT_VERSION;
  out[5] = iv.length;
  out.set(iv, HEADER_BYTES);
  out.set(new Uint8Array(ciphertext), HEADER_BYTES + iv.length);
  return out.buffer;
}

export async function decryptBytes(key: CryptoKey, bytes: ArrayBuffer): Promise<ArrayBuffer> {
  const view = new Uint8Array(bytes);
  if (!hasVaultMagic(view)) {
    // Legacy plaintext record, written before encryption at rest.
    // True legacy records carry no magic at all.
    return bytes.slice(0);
  }
  if (!isEncryptedBytes(bytes)) {
    // The record carries the encrypted format's magic, so it claims
    // to be encrypted, but its header fails validation (an unknown
    // version, or a truncated header). Fail closed: falling back to
    // the plaintext path here would serve raw ciphertext as if it
    // were the document, bypassing the GCM integrity check the
    // format exists for.
    throw new Error('Vault document has an unrecognised encryption header');
  }
  const ivLength = view[5];
  const iv = view.slice(HEADER_BYTES, HEADER_BYTES + ivLength);
  const ciphertext = view.slice(HEADER_BYTES + ivLength);
  return subtle().decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
}

// Key persistence. The store holds the CryptoKey object itself;
// IndexedDB structured clone supports CryptoKey, and a non-extractable
// key clones as a usable handle, never as raw key material.
//
// Load-or-create is a single operation, never a separate load then
// save: two KeyVault instances (two tabs on first launch) doing
// load-then-save can both observe "no key", generate different keys,
// and the later save orphans ciphertext written under the earlier
// key. loadOrCreate makes the check and the conditional store atomic,
// so concurrent instances serialize and exactly one key wins.
export interface VaultKeyStore {
  loadOrCreate(generate: () => Promise<CryptoKey>): Promise<CryptoKey>;
}

export class MemoryVaultKeyStore implements VaultKeyStore {
  private key: CryptoKey | null = null;
  private pending: Promise<CryptoKey> | null = null;

  loadOrCreate(generate: () => Promise<CryptoKey>): Promise<CryptoKey> {
    if (this.key) return Promise.resolve(this.key);
    if (!this.pending) {
      // The check and the claim of the in-flight creation happen in
      // one synchronous step, so concurrent callers share the single
      // creation instead of racing to generate their own keys.
      this.pending = (async () => {
        const created = await generate();
        this.key = created;
        return created;
      })();
      // A failed generation must not poison the store for the session.
      this.pending.catch(() => {
        this.pending = null;
      });
    }
    return this.pending;
  }
}

export const VAULT_KEY_DB_NAME = 'daybench-vault-key';
const KEY_STORE = 'keys';
const KEY_ID = 'dataKey';

export class IndexedDbVaultKeyStore implements VaultKeyStore {
  private readonly dbName: string;
  private readonly factory: IDBFactory;

  constructor(dbName: string = VAULT_KEY_DB_NAME, factory?: IDBFactory) {
    this.dbName = dbName;
    this.factory = factory ?? indexedDB;
  }

  async loadOrCreate(generate: () => Promise<CryptoKey>): Promise<CryptoKey> {
    // Generate the candidate up front: key generation is not an
    // IndexedDB request, and awaiting it inside the transaction would
    // let the transaction go inactive and commit before the put. The
    // candidate is simply discarded when another instance's key is
    // already stored.
    const candidate = await generate();
    const db = await this.openDb();
    try {
      return await new Promise<CryptoKey>((resolve, reject) => {
        // ONE readwrite transaction on ONE connection: the get and
        // the conditional put are atomic. Readwrite transactions with
        // overlapping scope serialize across connections, so two
        // instances racing on first launch cannot both see "no key":
        // the second transaction's get observes the first's committed
        // put, and exactly one key wins.
        const tx = db.transaction(KEY_STORE, 'readwrite');
        const store = tx.objectStore(KEY_STORE);
        const req = store.get(KEY_ID);
        let winner: CryptoKey | null = null;
        req.onsuccess = () => {
          const existing = (req.result as CryptoKey | undefined) ?? null;
          if (existing) {
            winner = existing;
          } else {
            store.put(candidate, KEY_ID);
            winner = candidate;
          }
        };
        req.onerror = () => reject(req.error);
        tx.oncomplete = () => {
          if (winner) resolve(winner);
          else reject(new Error('Vault key transaction completed without a key'));
        };
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error('Vault key transaction aborted'));
      });
    } finally {
      db.close();
    }
  }

  private openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const open = this.factory.open(this.dbName, 1);
      open.onupgradeneeded = () => {
        if (!open.result.objectStoreNames.contains(KEY_STORE)) {
          open.result.createObjectStore(KEY_STORE);
        }
      };
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
  }
}

// Load or create the vault data key, once per instance.
export class KeyVault {
  private readonly store: VaultKeyStore;
  private keyPromise: Promise<CryptoKey> | null = null;

  constructor(store: VaultKeyStore = new IndexedDbVaultKeyStore()) {
    this.store = store;
  }

  key(): Promise<CryptoKey> {
    if (!this.keyPromise) {
      this.keyPromise = this.store.loadOrCreate(() =>
        subtle().generateKey(
          { name: 'AES-GCM', length: 256 },
          false, // non-extractable: usable in place, never readable
          ['encrypt', 'decrypt'],
        ),
      );
      // A failed load must not poison the instance for the session.
      this.keyPromise.catch(() => {
        this.keyPromise = null;
      });
    }
    return this.keyPromise;
  }
}

// Engine wrapper: encrypts StoredBlob bytes on put, decrypts on get.
// Metadata passes through untouched (the inner engine indexes it).
export class EncryptedVaultEngine implements VaultEngine {
  private readonly inner: VaultEngine;
  private readonly keys: KeyVault;

  constructor(inner: VaultEngine, keys: KeyVault) {
    this.inner = inner;
    this.keys = keys;
  }

  async put(doc: VaultDocument, data: StoredBlob): Promise<void> {
    const key = await this.keys.key();
    const encrypted = await encryptBytes(key, data.bytes);
    await this.inner.put(doc, { bytes: encrypted, type: data.type });
  }

  async get(id: string): Promise<{ doc: VaultDocument; data: StoredBlob } | null> {
    const found = await this.inner.get(id);
    if (!found) return null;
    const key = await this.keys.key();
    const plain = await decryptBytes(key, found.data.bytes);
    return { doc: found.doc, data: { bytes: plain, type: found.data.type } };
  }

  recoveryInfo(): import('./vault').VaultRecoveryInfo | null {
    // Encryption wraps bytes only; a torn-store signal from the inner
    // engine passes through untouched.
    const info = this.inner.recoveryInfo?.() ?? null;
    return info ? { ...info } : null;
  }

  async listByTrip(tripId: string): Promise<VaultDocument[]> {
    return this.inner.listByTrip(tripId);
  }

  async remove(id: string): Promise<void> {
    return this.inner.remove(id);
  }
}

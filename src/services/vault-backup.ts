// Vault backup: the documents (passport scans, tickets, photos filed in the vault) in one file
// the traveler keeps, locked with a passphrase of their own. The vault's own key stays on the
// device and never leaves it, so this file is encrypted separately: PBKDF2 turns the passphrase
// into an AES-GCM key. Without the passphrase the file is unreadable, and nothing can recover
// a forgotten one, which the screen says plainly.
//
// Restore is additive like the trip backup: a document the vault already has (same trip, name
// and size) is left alone, so restoring on a phone in use cannot duplicate or replace anything.

import type { Store } from './store';
import type { VaultService } from './vault';

export const VAULT_BACKUP_FORMAT = 'improv-itinerary-vault-backup';
export const VAULT_BACKUP_VERSION = 1;
const PBKDF2_ITERATIONS = 250_000;
/** Total raw document bytes one file will carry. A phone builds the whole file in memory. */
export const VAULT_BACKUP_MAX_BYTES = 80 * 1024 * 1024;
export const MIN_PASSPHRASE = 8;

interface PackedDoc {
  tripId: string;
  dayId: string | null;
  itemId: string | null;
  linkedItemId: string | null;
  name: string;
  mimeType: string;
  sizeBytes: number;
  createdBy: string;
  b64: string;
}

interface Envelope {
  format: typeof VAULT_BACKUP_FORMAT;
  version: typeof VAULT_BACKUP_VERSION;
  createdISO: string;
  kdf: { name: 'PBKDF2-SHA256'; iterations: number; salt: string };
  iv: string;
  data: string;
}

export type VaultBackupResult =
  | { ok: true; json: string; filename: string; documents: number; bytes: number }
  | { ok: false; reason: string };

export type VaultRestoreResult =
  | { ok: true; added: number; kept: number; skipped: number }
  | { ok: false; reason: string };

function toB64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromB64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function deriveKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function createVaultBackup(
  vault: VaultService,
  store: Store,
  passphrase: string,
  now: Date = new Date(),
): Promise<VaultBackupResult> {
  if (passphrase.length < MIN_PASSPHRASE) return { ok: false, reason: 'Use a passphrase of at least ' + MIN_PASSPHRASE + ' characters.' };
  const trips = await store.all<{ id: string }>('trips');
  const packed: PackedDoc[] = [];
  let bytes = 0;
  for (const t of trips) {
    const docs = await vault.list({ tripId: t.id });
    for (const d of docs) {
      bytes += d.sizeBytes;
      if (bytes > VAULT_BACKUP_MAX_BYTES) {
        return { ok: false, reason: 'Your documents are too large for one file (over ' + VAULT_BACKUP_MAX_BYTES / 1024 / 1024 + ' MB). Keep your own copies of the biggest ones.' };
      }
      const blob = await vault.open(d.id);
      packed.push({
        tripId: d.tripId,
        dayId: d.dayId,
        itemId: d.itemId,
        linkedItemId: d.linkedItemId ?? null,
        name: d.name,
        mimeType: d.mimeType,
        sizeBytes: d.sizeBytes,
        createdBy: d.createdBy,
        b64: toB64(new Uint8Array(await blob.arrayBuffer())),
      });
    }
  }
  if (packed.length === 0) return { ok: false, reason: 'There are no documents in the vault to back up.' };
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, PBKDF2_ITERATIONS);
  const plain = new TextEncoder().encode(JSON.stringify({ docs: packed }));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, plain as BufferSource));
  const env: Envelope = {
    format: VAULT_BACKUP_FORMAT,
    version: VAULT_BACKUP_VERSION,
    createdISO: now.toISOString(),
    kdf: { name: 'PBKDF2-SHA256', iterations: PBKDF2_ITERATIONS, salt: toB64(salt) },
    iv: toB64(iv),
    data: toB64(cipher),
  };
  return {
    ok: true,
    json: JSON.stringify(env),
    filename: 'improv-itinerary-documents-' + now.toISOString().slice(0, 10) + '.json',
    documents: packed.length,
    bytes,
  };
}

export async function restoreVaultBackup(vault: VaultService, text: string, passphrase: string): Promise<VaultRestoreResult> {
  let env: Partial<Envelope>;
  try {
    env = JSON.parse(text) as Partial<Envelope>;
  } catch {
    return { ok: false, reason: 'That is not a documents backup from this app.' };
  }
  if (!env || env.format !== VAULT_BACKUP_FORMAT) return { ok: false, reason: 'That is not a documents backup from this app.' };
  if (env.version !== VAULT_BACKUP_VERSION) return { ok: false, reason: 'That backup was made by a newer version of the app.' };
  if (!env.kdf || !env.iv || !env.data || typeof env.kdf.salt !== 'string') return { ok: false, reason: 'The backup is damaged, so nothing was restored.' };
  let docs: PackedDoc[];
  try {
    const key = await deriveKey(passphrase, fromB64(env.kdf.salt), env.kdf.iterations);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(env.iv) as BufferSource }, key, fromB64(env.data) as BufferSource);
    docs = (JSON.parse(new TextDecoder().decode(plain)) as { docs: PackedDoc[] }).docs;
    if (!Array.isArray(docs)) throw new Error('shape');
  } catch {
    return { ok: false, reason: 'That passphrase does not open this backup, or the file is damaged. Nothing was restored.' };
  }
  let added = 0;
  let kept = 0;
  let skipped = 0;
  for (const d of docs) {
    const have = await vault.list({ tripId: d.tripId });
    if (have.some((h) => h.name === d.name && h.sizeBytes === d.sizeBytes)) {
      kept++;
      continue;
    }
    try {
      await vault.attach(new Blob([fromB64(d.b64) as BlobPart], { type: d.mimeType }), {
        tripId: d.tripId,
        dayId: d.dayId,
        itemId: d.itemId,
        linkedItemId: d.linkedItemId ?? null,
        name: d.name,
        createdBy: d.createdBy,
      });
      added++;
    } catch {
      skipped++;
    }
  }
  return { ok: true, added, kept, skipped };
}

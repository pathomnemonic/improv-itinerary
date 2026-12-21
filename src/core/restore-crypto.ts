// Restore file encryption (lost phone recovery, Dec 21, 2026).
//
// Self describing byte format, following the conventions of
// src/services/vault-crypto.ts. Differences from the vault format,
// all deliberate:
//   - The key is derived from the traveler's recovery code (PBKDF2),
//     not generated.
//   - The header carries a per file random salt (16 bytes) and the
//     derivation iteration count.
//   - Magic is "DBR1" (not "DBV1").
//
// Stored format:
//   bytes 0..3   magic "DBR1"
//   byte  4      format version (1)
//   byte  5      IV length in bytes (12)
//   bytes 6..7   iteration count as big endian uint16 divided by 1000
//                (so 100 = 100,000 iterations)
//   bytes 8..23  salt (16 bytes)
//   bytes 24..35 IV (12 bytes)
//   bytes 36..   AES-GCM ciphertext (tag included)
//
// The recovery code is 16 random bytes, shown as grouped lowercase
// hex (eight groups of four) for the printed card. It is never sent
// to the server, never stored server side, and never logged.

const MAGIC = [0x44, 0x42, 0x52, 0x31] as const; // "DBR1"
const FORMAT_VERSION = 1;
const IV_BYTES = 12;
const SALT_BYTES = 16;
/** Exact PBKDF2 iteration count. Named as a format constant. */
export const PBKDF2_ITERATIONS = 100_000;
/** Header: magic(4) + version(1) + ivLen(1) + iterDiv1000(2) + salt(16) = 24 */
const HEADER_BYTES = 24;

function subtle(): SubtleCrypto {
  const c = globalThis.crypto;
  if (!c || !c.subtle) throw new Error('WebCrypto is not available on this device');
  return c.subtle;
}

function hasRestoreMagic(view: Uint8Array): boolean {
  return (
    view.length >= MAGIC.length &&
    view[0] === MAGIC[0] &&
    view[1] === MAGIC[1] &&
    view[2] === MAGIC[2] &&
    view[3] === MAGIC[3]
  );
}

export function isRestoreEncrypted(bytes: ArrayBuffer | Uint8Array): boolean {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return (
    view.length >= HEADER_BYTES &&
    hasRestoreMagic(view) &&
    view[4] === FORMAT_VERSION
  );
}

/** Derive an AES-GCM-256 key from a recovery code and a salt. */
async function deriveKey(code: Uint8Array, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  // Settlement repair: this repo's TypeScript rejects a Uint8Array whose
  // buffer may be shared where WebCrypto wants an ArrayBuffer. Copy both
  // inputs into fresh ArrayBuffers first; the bytes are unchanged.
  const codeCopy = new Uint8Array(code);
  const saltCopy = new Uint8Array(salt);
  const baseKey = await subtle().importKey(
    'raw',
    codeCopy.buffer,
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return subtle().deriveKey(
    { name: 'PBKDF2', salt: saltCopy.buffer, iterations, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** Generate a 16 byte recovery code. */
export function generateRecoveryCode(): Uint8Array {
  return globalThis.crypto.getRandomValues(new Uint8Array(16));
}

/** Format a recovery code as grouped lowercase hex (eight groups of four). */
export function formatRecoveryCode(code: Uint8Array): string {
  const hex = Array.from(code, (b) => b.toString(16).padStart(2, '0')).join('');
  const groups: string[] = [];
  for (let i = 0; i < hex.length; i += 4) {
    groups.push(hex.slice(i, i + 4));
  }
  return groups.join(' ');
}

/** Parse a formatted recovery code back to bytes. */
export function parseRecoveryCode(formatted: string): Uint8Array | null {
  const hex = formatted.replace(/\s+/g, '');
  if (hex.length !== 32 || !/^[0-9a-f]{32}$/.test(hex)) return null;
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export async function encryptRestore(code: Uint8Array, plaintext: ArrayBuffer): Promise<ArrayBuffer> {
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveKey(code, salt, PBKDF2_ITERATIONS);
  const ciphertext = await subtle().encrypt({ name: 'AES-GCM', iv }, key, plaintext);

  const iterDiv1000 = PBKDF2_ITERATIONS / 1000;
  const out = new Uint8Array(HEADER_BYTES + IV_BYTES + ciphertext.byteLength);
  out.set(MAGIC, 0);
  out[4] = FORMAT_VERSION;
  out[5] = IV_BYTES;
  // Iteration count / 1000 as big endian uint16.
  out[6] = (iterDiv1000 >> 8) & 0xff;
  out[7] = iterDiv1000 & 0xff;
  out.set(salt, 8);
  out.set(iv, HEADER_BYTES);
  out.set(new Uint8Array(ciphertext), HEADER_BYTES + IV_BYTES);
  return out.buffer;
}

export async function decryptRestore(code: Uint8Array, bytes: ArrayBuffer): Promise<ArrayBuffer> {
  const view = new Uint8Array(bytes);

  if (!hasRestoreMagic(view)) {
    throw new Error('This is not a restore file');
  }
  if (!isRestoreEncrypted(bytes)) {
    // Carries the magic but fails validation (unknown version or
    // truncated header). Fail closed: never fall back to plaintext.
    throw new Error('Restore file has an unrecognised encryption header');
  }

  const ivLength = view[5];
  const iterDiv1000 = (view[6] << 8) | view[7];
  const iterations = iterDiv1000 * 1000;
  if (iterations < PBKDF2_ITERATIONS) {
    throw new Error('Restore file has an unrecognised encryption header');
  }

  const salt = view.slice(8, 8 + SALT_BYTES);
  const iv = view.slice(HEADER_BYTES, HEADER_BYTES + ivLength);
  const ciphertext = view.slice(HEADER_BYTES + ivLength);

  const key = await deriveKey(code, salt, iterations);

  try {
    return await subtle().decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
  } catch {
    throw new Error('Wrong recovery code');
  }
}

import { describe, expect, it } from 'vitest';
import {
  encryptRestore,
  decryptRestore,
  generateRecoveryCode,
  formatRecoveryCode,
  parseRecoveryCode,
  isRestoreEncrypted,
  PBKDF2_ITERATIONS,
} from '../src/core/restore-crypto';

// Fictional backup payload.
const FICTIONAL_BACKUP = JSON.stringify({
  format: 'improv-itinerary-backup',
  version: 1,
  createdISO: '2026-12-21T10:00:00.000Z',
  collections: {
    trips: [{ id: 'trip-fictional-001', title: 'Holiday in Testville' }],
  },
});

describe('restore crypto (G2)', () => {
  it('PBKDF2 iterations are at least 100,000', () => {
    expect(PBKDF2_ITERATIONS).toBeGreaterThanOrEqual(100_000);
  });

  it('encrypt then decrypt returns the payload byte for byte', async () => {
    const code = generateRecoveryCode();
    const plaintext = new TextEncoder().encode(FICTIONAL_BACKUP);
    const ciphertext = await encryptRestore(code, plaintext.buffer);
    const decrypted = await decryptRestore(code, ciphertext);
    const result = new TextDecoder().decode(decrypted);
    expect(result).toBe(FICTIONAL_BACKUP);
  });

  it('a wrong code fails', async () => {
    const code = generateRecoveryCode();
    const wrongCode = generateRecoveryCode();
    const plaintext = new TextEncoder().encode(FICTIONAL_BACKUP);
    const ciphertext = await encryptRestore(code, plaintext.buffer);
    await expect(decryptRestore(wrongCode, ciphertext)).rejects.toThrow('Wrong recovery code');
  });

  it('a header with the magic but wrong version fails closed', async () => {
    const code = generateRecoveryCode();
    const plaintext = new TextEncoder().encode(FICTIONAL_BACKUP);
    const ciphertext = await encryptRestore(code, plaintext.buffer);
    const tampered = new Uint8Array(ciphertext);
    tampered[4] = 99; // Wrong version.
    await expect(decryptRestore(code, tampered.buffer)).rejects.toThrow('unrecognised encryption header');
  });

  it('two encryptions of the same payload differ (fresh IV and salt)', async () => {
    const code = generateRecoveryCode();
    const plaintext = new TextEncoder().encode(FICTIONAL_BACKUP);
    const c1 = new Uint8Array(await encryptRestore(code, plaintext.buffer));
    const c2 = new Uint8Array(await encryptRestore(code, plaintext.buffer));
    // They must not be byte-identical.
    let same = c1.length === c2.length;
    if (same) {
      for (let i = 0; i < c1.length; i++) {
        if (c1[i] !== c2[i]) { same = false; break; }
      }
    }
    expect(same).toBe(false);
  });

  it('recovery code format: 32 hex chars in 8 groups of 4', () => {
    const code = generateRecoveryCode();
    const formatted = formatRecoveryCode(code);
    expect(formatted).toMatch(/^[0-9a-f]{4}( [0-9a-f]{4}){7}$/);
    const parsed = parseRecoveryCode(formatted);
    expect(parsed).not.toBeNull();
    expect(Array.from(parsed!)).toEqual(Array.from(code));
  });

  it('isRestoreEncrypted detects the format', async () => {
    const code = generateRecoveryCode();
    const plaintext = new TextEncoder().encode('test');
    const ciphertext = await encryptRestore(code, plaintext.buffer);
    expect(isRestoreEncrypted(ciphertext)).toBe(true);
    expect(isRestoreEncrypted(plaintext)).toBe(false);
  });
});

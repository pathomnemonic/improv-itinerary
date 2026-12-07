import { describe, expect, it } from 'vitest';
import { sanitizeDocumentName, sniffDocumentType } from '../src/services/vault';

function u16(n: number): number[] { return [n & 255, (n >> 8) & 255]; }
function u32(n: number): number[] { return [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255]; }
function ascii(s: string): number[] { return Array.from(s, (c) => c.charCodeAt(0)); }

function entry(name: string, data: number[], opts: { descriptor?: boolean; zip64?: boolean } = {}): number[] {
  const extra = opts.zip64 ? [...u16(1), ...u16(16), ...u32(0), ...u32(0), ...u32(data.length), ...u32(0)] : [];
  const sizeField = opts.descriptor ? 0 : opts.zip64 ? 0xffffffff : data.length;
  return [
    0x50, 0x4b, 3, 4, ...u16(20), ...u16(opts.descriptor ? 8 : 0), ...u16(0), ...u16(0), ...u16(0),
    ...u32(0), ...u32(sizeField), ...u32(opts.zip64 ? 0xffffffff : data.length),
    ...u16(name.length), ...u16(extra.length), ...ascii(name), ...extra, ...data,
  ];
}

describe('vault zip walking', () => {
  it('finds a pass whose compressed data holds a false PK signature', () => {
    const noisy = [1, 2, 0x50, 0x4b, 3, 4, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9];
    const bytes = new Uint8Array([
      ...entry('manifest.json', noisy, { descriptor: true }),
      ...entry('pass.json', ascii('{}')),
    ]);
    expect(sniffDocumentType(bytes)).toBe('application/vnd.apple.pkpass');
  });

  it('walks past a ZIP64 sentinel size', () => {
    const bytes = new Uint8Array([
      ...entry('manifest.json', ascii('{"a":1}'), { zip64: true }),
      ...entry('pass.json', ascii('{}')),
    ]);
    expect(sniffDocumentType(bytes)).toBe('application/vnd.apple.pkpass');
  });

  it('strips directional marks from names', () => {
    expect(sanitizeDocumentName('a‎b‏c؜d')).toBe('a b c d');
  });
});

import { salvageIndexEntries } from '../src/services/vault-native';

describe('native vault index salvage', () => {
  const doc = (id: string) => ({ id, tripId: 't', dayId: null, itemId: null, name: 'n "}" x', mimeType: 'application/pdf', sizeBytes: 3, createdBy: 'me', createdAtISO: '2026-12-01T00:00:00Z' });
  it('keeps the complete entries before a cut off tail', () => {
    const text = JSON.stringify([doc('a'), doc('b'), doc('c')]).slice(0, -40);
    expect(salvageIndexEntries(text).map((d) => d.id)).toEqual(['a', 'b']);
  });
  it('skips a malformed entry but keeps its neighbours', () => {
    const text = '[' + JSON.stringify(doc('a')) + ',{"id":5},' + JSON.stringify(doc('b')) + ']';
    expect(salvageIndexEntries(text).map((d) => d.id)).toEqual(['a', 'b']);
  });
});

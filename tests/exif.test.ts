import { describe, expect, it } from 'vitest';
import { readExif } from '../src/core/exif';

// Builds a tiny big-endian JPEG with an Exif block: DateTimeOriginal and GPS.
function jpegWith(date: string, lat: [number, number, number, string], lng: [number, number, number, string]): Uint8Array {
  const t: number[] = [];
  const w16 = (v: number) => t.push((v >> 8) & 255, v & 255);
  const w32 = (v: number) => t.push((v >>> 24) & 255, (v >> 16) & 255, (v >> 8) & 255, v & 255);
  // TIFF header (offset 0): MM, 42, IFD0 at 8
  t.push(0x4d, 0x4d); w16(42); w32(8);
  // IFD0 at 8: 2 entries (ExifIFD ptr, GPS ptr) = 2 + 24 + 4 = 30 bytes -> next at 38
  w16(2);
  w16(0x8769); w16(4); w32(1); w32(38);
  w16(0x8825); w16(4); w32(1); w32(38 + 2 + 12 + 4 + 20); // after exif IFD (18) + date string (20)
  w32(0);
  // Exif IFD at 38: 1 entry date (ascii 20 bytes at offset 56)
  w16(1); w16(0x9003); w16(2); w32(20); w32(38 + 2 + 12 + 4);
  w32(0);
  for (const ch of date) t.push(ch.charCodeAt(0));
  t.push(0);
  // GPS IFD at 38+18+20 = 76: 4 entries = 2 + 48 + 4 = 54 -> data at 130
  const gpsStart = t.length;
  w16(4);
  const dataAt = gpsStart + 2 + 48 + 4;
  w16(1); w16(2); w32(2); t.push(lat[3].charCodeAt(0), 0, 0, 0);
  w16(2); w16(5); w32(3); w32(dataAt);
  w16(3); w16(2); w32(2); t.push(lng[3].charCodeAt(0), 0, 0, 0);
  w16(4); w16(5); w32(3); w32(dataAt + 24);
  w32(0);
  for (const v of [lat[0], lat[1], lat[2], lng[0], lng[1], lng[2]]) { w32(v * 100); w32(100); }
  const exif = [0x45, 0x78, 0x69, 0x66, 0, 0, ...t];
  const len = exif.length + 2;
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, (len >> 8) & 255, len & 255, ...exif, 0xff, 0xd9]);
}

describe('reading EXIF from a gallery photo', () => {
  it('reads capture time and GPS with hemisphere signs', () => {
    const r = readExif(jpegWith('2027:05:15 11:42:09', [38, 41, 30, 'N'], [9, 12, 0, 'W']));
    expect(r.takenAtISO).toBe('2027-05-15T11:42:09');
    expect(r.lat).toBeCloseTo(38.6917, 3);
    expect(r.lng).toBeCloseTo(-9.2, 3);
  });
  it('returns nothing for non JPEG, empty or damaged input', () => {
    expect(readExif(new Uint8Array([1, 2, 3]))).toEqual({});
    expect(readExif(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 4, 0, 0]))).toEqual({});
    expect(readExif(new Uint8Array(0))).toEqual({});
  });
});

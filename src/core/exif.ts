// Reads the capture time and GPS position out of a JPEG's EXIF block, so a
// photo picked from the gallery can be matched to the place it was taken
// without the traveler filing it. Pure: bytes in, signals out. Anything it
// cannot read comes back absent (a photo with no EXIF, a PNG, a damaged
// block); it never throws.

export interface ExifSignals {
  /** Local wall clock time at the place, "YYYY-MM-DDTHH:mm:ss", no zone. */
  takenAtISO?: string;
  lat?: number;
  lng?: number;
}

const TAG_EXIF_IFD = 0x8769;
const TAG_GPS_IFD = 0x8825;
const TAG_DATE_ORIGINAL = 0x9003;
const TAG_DATE = 0x0132;

function typeSize(t: number): number {
  return t === 1 || t === 2 || t === 7 ? 1 : t === 3 ? 2 : t === 4 || t === 9 ? 4 : t === 5 || t === 10 ? 8 : 1;
}

export function readExif(bytes: Uint8Array): ExifSignals {
  try {
    if (bytes.length < 12 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return {};
    let p = 2;
    while (p + 4 < bytes.length) {
      if (bytes[p] !== 0xff) return {};
      const marker = bytes[p + 1];
      const len = (bytes[p + 2] << 8) | bytes[p + 3];
      if (marker === 0xe1 && String.fromCharCode(...bytes.subarray(p + 4, p + 8)) === 'Exif') {
        return parseTiff(bytes, p + 10);
      }
      if (marker === 0xda) return {};
      p += 2 + len;
    }
  } catch {
    // Unreadable EXIF is the same as none.
  }
  return {};
}

function parseTiff(bytes: Uint8Array, base: number): ExifSignals {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const little = bytes[base] === 0x49;
  const u16 = (o: number): number => view.getUint16(base + o, little);
  const u32 = (o: number): number => view.getUint32(base + o, little);
  type Entry = { type: number; count: number; valueOffset: number };
  const readIfd = (offset: number): Map<number, Entry> => {
    const out = new Map<number, Entry>();
    const n = u16(offset);
    for (let i = 0; i < n; i++) {
      const e = offset + 2 + i * 12;
      const type = u16(e + 2);
      const count = u32(e + 4);
      const size = typeSize(type) * count;
      out.set(u16(e), { type, count, valueOffset: size <= 4 ? e + 8 : u32(e + 8) });
    }
    return out;
  };
  const ascii = (e: Entry): string => {
    let s = '';
    for (let i = 0; i < e.count; i++) {
      const c = bytes[base + e.valueOffset + i];
      if (c === 0) break;
      s += String.fromCharCode(c);
    }
    return s;
  };
  const rationals = (e: Entry): number[] => {
    const out: number[] = [];
    for (let i = 0; i < e.count; i++) {
      const den = u32(e.valueOffset + i * 8 + 4);
      out.push(den === 0 ? 0 : u32(e.valueOffset + i * 8) / den);
    }
    return out;
  };

  const ifd0 = readIfd(u32(4));
  const result: ExifSignals = {};
  const exifPtr = ifd0.get(TAG_EXIF_IFD);
  const exif = exifPtr ? readIfd(u32(exifPtr.valueOffset)) : new Map<number, Entry>();
  const dateEntry = exif.get(TAG_DATE_ORIGINAL) ?? ifd0.get(TAG_DATE);
  if (dateEntry) {
    const m = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(ascii(dateEntry));
    if (m && m[1] !== '0000') result.takenAtISO = m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5] + ':' + m[6];
  }
  const gpsPtr = ifd0.get(TAG_GPS_IFD);
  if (gpsPtr) {
    const gps = readIfd(u32(gpsPtr.valueOffset));
    const latRef = gps.get(1);
    const lat = gps.get(2);
    const lngRef = gps.get(3);
    const lng = gps.get(4);
    if (latRef && lat && lngRef && lng && lat.count === 3 && lng.count === 3) {
      const [a, b, c] = rationals(lat);
      const [d, e, f] = rationals(lng);
      let la = a + b / 60 + c / 3600;
      let lo = d + e / 60 + f / 3600;
      if (ascii(latRef).startsWith('S')) la = -la;
      if (ascii(lngRef).startsWith('W')) lo = -lo;
      if (Number.isFinite(la) && Number.isFinite(lo) && !(la === 0 && lo === 0)) {
        result.lat = la;
        result.lng = lo;
      }
    }
  }
  return result;
}

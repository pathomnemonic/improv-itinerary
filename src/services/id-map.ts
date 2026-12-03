// The id seam between the app model and the remote schema.
//
// Decision 0001 (docs/decisions/0001-schema-shape.md, ACCEPTED) settles
// the remote shape as client generated canonical UUID ids in Postgres.
// The app model, which is the shipped and tested truth, mints string ids
// locally (see newId in core/types.ts: 'trip_<uuid>', 'item_<uuid>', and
// older legacy forms). Rather than rewriting the domain model, every id
// is translated here, at the sync store boundary, and only here:
//
//   local record id  --toRemoteId-->  envelope id / trip_id in Postgres
//   envelope row     --payload.id-->  local record id (payload is verbatim)
//
// The payload column always carries the record exactly as the app model
// holds it, legacy string id included, so a pulled row restores the local
// record unchanged. The envelope id is what RLS, membership, and foreign
// references use remotely.
//
// The mapping is deterministic: the same legacy id always maps to the
// same UUID, on every device, with no server round trip and no stored
// mapping table needed for records this device created. (The sync store
// still records a reverse map for tombstone rows, whose payload is only
// a marker and cannot be read back for its id.)
//
// The hash is cyrb53 run with four seeds to fill 16 bytes. The width
// is 128 bits, but at most 122 of those bits carry hash output: the
// version nibble in byte 6 (4 bits) and the variant bits in byte 8
// (2 bits) are overwritten with constants below. It is a distribution
// hash, not a cryptographic one: the goal is stable, well spread
// UUIDs for one user's records, not secrecy. The resulting UUID
// carries version 5 bits (name based) and the RFC 4122 variant,
// because it is derived from a name (the legacy id) rather than
// random.

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isCanonicalUuid(value: string): boolean {
  return UUID_RE.test(value);
}

function cyrb53(str: string, seed = 0): number {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0, ch; i < str.length; i++) {
    ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

function bytesOf(value: number, count: number, out: number[]): void {
  // Extract bytes from a 53 bit hash, low byte first, folding the high
  // bits back in so no byte is drawn from a short range.
  let v = value;
  for (let i = 0; i < count; i++) {
    out.push(Math.floor(v / 2 ** (8 * (i % 4))) % 256 ^ (Math.floor(v / 2 ** 32) >> (i % 3)) & 0xff);
    if (i % 4 === 3) v = cyrb53(String(value), i);
  }
}

/**
 * Map a local record id to its remote envelope UUID. Ids that are
 * already canonical UUIDs (records minted after any future move to
 * UUID ids in the model) pass through unchanged, lowercased.
 */
export function toRemoteId(legacyId: string): string {
  if (isCanonicalUuid(legacyId)) return legacyId.toLowerCase();
  const bytes: number[] = [];
  bytesOf(cyrb53(legacyId, 11), 4, bytes);
  bytesOf(cyrb53(legacyId, 71), 4, bytes);
  bytesOf(cyrb53(legacyId, 131), 4, bytes);
  bytesOf(cyrb53(legacyId, 197), 4, bytes);
  const b = bytes.slice(0, 16);
  b[6] = (b[6] & 0x0f) | 0x50; // version 5
  b[8] = (b[8] & 0x3f) | 0x80; // RFC 4122 variant
  const hex = b.map((x) => x.toString(16).padStart(2, '0')).join('');
  return (
    hex.slice(0, 8) +
    '-' +
    hex.slice(8, 12) +
    '-' +
    hex.slice(12, 16) +
    '-' +
    hex.slice(16, 20) +
    '-' +
    hex.slice(20, 32)
  );
}

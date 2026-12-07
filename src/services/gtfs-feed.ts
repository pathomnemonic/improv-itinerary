// GTFS feed service: registry lookup, a bounded fetch of the feed
// zip, a minimal local unzip, and the pure parse from core/gtfs.ts.
// Every failure (a city with no registered feed, offline, an error
// status, a zip that cannot be read, a stall past the timeout)
// resolves to null: the app shows no transit leg for that city,
// never a fabricated one. Successful feeds are cached per city in
// memory; failures are never cached, so a later ask can retry.

import { parseGtfsFiles, type GtfsFeed } from '../core/gtfs';
import { gtfsFeedForCity } from '../data/gtfs-registry';

/** The slice of fetch the service uses; injected so tests fake it. */
export type FetchLike = (
  url: string,
  init?: { signal?: AbortSignal },
) => Promise<{ ok: boolean; blob: () => Promise<Blob> }>;

// ---------- Minimal ZIP reader ----------

/**
 * Unzip a GTFS archive held in a Blob into its .txt file texts.
 * Reads the end of central directory record, walks the central
 * directory for entry names, methods, sizes and local header
 * offsets, then reads each entry's data from its local header.
 * Stored entries (method 0) are taken as is; deflated entries
 * (method 8) go through DecompressionStream('deflate-raw') when the
 * platform offers it. An entry that cannot be inflated is skipped,
 * and a blob that is not a readable zip yields an empty object.
 */
export async function unzipGtfs(
  blob: Blob,
): Promise<{ [name: string]: string }> {
  const out: { [name: string]: string } = {};
  let bytes: Uint8Array;
  let view: DataView;
  try {
    const buffer = await blob.arrayBuffer();
    bytes = new Uint8Array(buffer);
    view = new DataView(buffer);
  } catch {
    return out;
  }
  // Find the end of central directory record (signature 0x06054b50),
  // scanning backwards over the optional zip comment.
  let eocd = -1;
  const earliest = Math.max(0, bytes.length - 22 - 65535);
  for (let i = bytes.length - 22; i >= earliest; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return out;
  const entryCount = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);

  const decoder = new TextDecoder('utf-8');
  for (let n = 0; n < entryCount; n += 1) {
    if (offset + 46 > bytes.length) break;
    if (view.getUint32(offset, true) !== 0x02014b50) break;
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = decoder.decode(
      bytes.subarray(offset + 46, offset + 46 + nameLen),
    );
    offset += 46 + nameLen + extraLen + commentLen;
    if (!name.toLowerCase().endsWith('.txt')) continue;

    // The local header repeats the name and may carry a different
    // extra field length, so the data start comes from it, not from
    // the central directory entry.
    if (localOffset + 30 > bytes.length) continue;
    if (view.getUint32(localOffset, true) !== 0x04034b50) continue;
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    // The claimed compressed bytes must actually lie inside the
    // blob. A size past the end (a truncated or corrupt archive)
    // would make subarray silently hand back a shorter view, and
    // a stored entry would then decode as quietly truncated text.
    // The ZIP64 sentinel is skipped for the same reason: its real
    // size lives in an extra field this reader does not parse, so
    // the entry is unsupported, never half read.
    if (
      compressedSize === 0xffffffff ||
      dataStart + compressedSize > bytes.length
    ) {
      continue;
    }
    const compressed = bytes.subarray(dataStart, dataStart + compressedSize);

    let data: Uint8Array | null = null;
    if (method === 0) {
      data = compressed;
    } else if (method === 8 && typeof DecompressionStream !== 'undefined') {
      try {
        const stream = new Blob([new Uint8Array(compressed)])
          .stream()
          .pipeThrough(new DecompressionStream('deflate-raw'));
        data = new Uint8Array(await new Response(stream).arrayBuffer());
      } catch {
        data = null;
      }
    }
    if (data === null) continue;
    out[name] = decoder.decode(data);
  }
  return out;
}

// ---------- Service ----------

// The bound on one feed download: past it the request reads as the
// null the feed contract promises. Feeds are a few megabytes, so ten
// seconds is generous without letting a stall hang a render.
export const GTFS_FETCH_TIMEOUT_MS = 10_000;

export class GtfsFeedService {
  private readonly fetchFn: FetchLike;
  private readonly timeoutMs: number;
  // Successes only, keyed by the registry's canonical city name.
  private readonly cache = new Map<string, GtfsFeed>();

  constructor(
    fetchFn: FetchLike = (url, init) => fetch(url, init),
    options: { timeoutMs?: number } = {},
  ) {
    this.fetchFn = fetchFn;
    this.timeoutMs =
      options.timeoutMs !== undefined &&
      Number.isFinite(options.timeoutMs) &&
      options.timeoutMs > 0
        ? options.timeoutMs
        : GTFS_FETCH_TIMEOUT_MS;
  }

  /**
   * The parsed feed for a city, or null when the city has no
   * registered feed or the feed cannot be fetched and read.
   */
  async feedForCity(city: string): Promise<GtfsFeed | null> {
    const source = gtfsFeedForCity(city);
    if (source === null) return null;
    const cached = this.cache.get(source.city);
    if (cached) return cached;
    try {
      const blob = await this.fetchBlob(source.feedUrl, source.approxMb);
      if (blob === null) return null;
      const files = await unzipGtfs(blob);
      if (Object.keys(files).length === 0) return null;
      const feed = parseGtfsFiles(files);
      this.cache.set(source.city, feed);
      return feed;
    } catch {
      return null;
    }
  }

  // One bounded fetch: the response blob, or null on any failure,
  // including a stall past the timeout (the abort is attempted; a
  // fetch that ignores the signal settles into a discarded result).
  private async fetchBlob(url: string, approxMb?: number): Promise<Blob | null> {
    // A large extract gets time to download: 4 s per MB beyond the base allowance.
    const allowance = Math.max(this.timeoutMs, (approxMb ?? 0) * 4000);
    const controller =
      typeof AbortController !== 'undefined' ? new AbortController() : null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => {
        controller?.abort();
        resolve(null);
      }, allowance);
    });
    try {
      const work = (async (): Promise<Blob | null> => {
        const response = await this.fetchFn(
          url,
          controller ? { signal: controller.signal } : undefined,
        );
        if (!response || !response.ok) return null;
        return await response.blob();
      })();
      work.catch(() => undefined);
      return await Promise.race([work, timeout]);
    } catch {
      return null;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }
}

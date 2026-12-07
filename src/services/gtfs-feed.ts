// GTFS feed service: registry lookup, a bounded fetch of the feed
// zip, a minimal local unzip, and the pure parse from core/gtfs.ts.
// Every failure (a city with no registered feed, offline, an error
// status, a zip that cannot be read, a stall past the timeout)
// resolves to null: the app shows no transit leg for that city,
// never a fabricated one. Successful feeds are cached per city in
// memory (with a lifetime and a cap); a failure is remembered briefly so a
// broken feed is not refetched on every ask, then retried.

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
  return (await unzipGtfsDetailed(blob)).files;
}

/** Larger than this and a decompressed text file is refused, not decoded. */
export const GTFS_MAX_FILE_BYTES = 120 * 1024 * 1024;
/** Larger than this and the whole download is refused before unzipping. */
export const GTFS_MAX_BLOB_BYTES = 80 * 1024 * 1024;

/** The unzip with what it could not read: an entry that needs ZIP64, is
 *  encrypted, will not inflate or is too large is named in problems, so a
 *  caller can tell a partial archive from a whole one. */
export async function unzipGtfsDetailed(
  blob: Blob,
): Promise<{ files: { [name: string]: string }; problems: string[] }> {
  const out: { [name: string]: string } = {};
  const problems: string[] = [];
  const depth: { [name: string]: number } = {};
  if (blob.size > GTFS_MAX_BLOB_BYTES) {
    problems.push('archive too large');
    return { files: out, problems };
  }
  let bytes: Uint8Array;
  let view: DataView;
  try {
    const buffer = await blob.arrayBuffer();
    bytes = new Uint8Array(buffer);
    view = new DataView(buffer);
  } catch {
    problems.push('archive unreadable');
    return { files: out, problems };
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
  if (eocd < 0) {
    problems.push('not a zip archive');
    return { files: out, problems };
  }
  const entryCount = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);

  const decoder = new TextDecoder('utf-8');
  for (let n = 0; n < entryCount; n += 1) {
    if (offset + 46 > bytes.length) break;
    if (view.getUint32(offset, true) !== 0x02014b50) break;
    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const uncompressedSize = view.getUint32(offset + 24, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = decoder.decode(
      bytes.subarray(offset + 46, offset + 46 + nameLen),
    );
    offset += 46 + nameLen + extraLen + commentLen;
    if (!name.toLowerCase().endsWith('.txt')) continue;
    if (flags & 1) {
      problems.push(name + ': encrypted');
      continue;
    }
    if (uncompressedSize > GTFS_MAX_FILE_BYTES) {
      problems.push(name + ': too large');
      continue;
    }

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
      problems.push(name + (compressedSize === 0xffffffff ? ': needs ZIP64' : ': truncated'));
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
    if (data === null) {
      problems.push(name + ': could not be inflated');
      continue;
    }
    // Entries are matched by their bare lower case name, so STOPS.TXT and
    // feed/stops.txt both reach the parser's stops.txt. The shallower path
    // wins when two entries share a bare name.
    const parts = name.split('/');
    const bare = (parts[parts.length - 1] ?? name).toLowerCase();
    if (bare in out && (depth[bare] ?? 0) <= parts.length) continue;
    depth[bare] = parts.length;
    out[bare] = decoder.decode(data);
  }
  return { files: out, problems };
}

// ---------- Service ----------

// The bound on one feed download: past it the request reads as the
// null the feed contract promises. Feeds are a few megabytes, so ten
// seconds is generous without letting a stall hang a render.
export const GTFS_FETCH_TIMEOUT_MS = 10_000;

/** How long a fetched feed is trusted before it is fetched again. */
export const GTFS_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
/** How many cities stay cached at once. */
export const GTFS_CACHE_MAX_CITIES = 8;
/** After a failed fetch the same city is not asked again for this long. */
export const GTFS_FAILURE_BACKOFF_MS = 60 * 1000;
const REQUIRED_FILES = ['stops.txt'];

export class GtfsFeedService {
  private readonly fetchFn: FetchLike;
  private readonly timeoutMs: number;
  private readonly now: () => number;
  private readonly onError: ((message: string) => void) | null;
  // Successes only, keyed by the registry's canonical city name; the
  // oldest entry leaves first once the cap is reached.
  private readonly cache = new Map<string, { feed: GtfsFeed; atMs: number }>();
  private readonly failedAt = new Map<string, number>();
  private readonly inFlight = new Map<string, Promise<GtfsFeed | null>>();

  constructor(
    fetchFn: FetchLike = (url, init) => fetch(url, init),
    options: { timeoutMs?: number; now?: () => number; onError?: (message: string) => void } = {},
  ) {
    this.fetchFn = fetchFn;
    this.now = options.now ?? (() => Date.now());
    this.onError = options.onError ?? null;
    this.timeoutMs =
      options.timeoutMs !== undefined &&
      Number.isFinite(options.timeoutMs) &&
      options.timeoutMs > 0
        ? options.timeoutMs
        : GTFS_FETCH_TIMEOUT_MS;
  }

  /**
   * The parsed feed for a city, or null when the city has no
   * registered feed or the feed cannot be fetched and read. Two asks for
   * the same city at once share one download.
   */
  async feedForCity(city: string): Promise<GtfsFeed | null> {
    const source = gtfsFeedForCity(city);
    if (source === null) return null;
    const cached = this.cache.get(source.city);
    if (cached && this.now() - cached.atMs < GTFS_CACHE_TTL_MS) return cached.feed;
    const failed = this.failedAt.get(source.city);
    if (failed !== undefined && this.now() - failed < GTFS_FAILURE_BACKOFF_MS) return null;
    const running = this.inFlight.get(source.city);
    if (running) return running;
    const work = this.load(source).finally(() => this.inFlight.delete(source.city));
    this.inFlight.set(source.city, work);
    return work;
  }

  private async load(source: { city: string; feedUrl: string; approxMb?: number }): Promise<GtfsFeed | null> {
    const fail = (why: string): null => {
      this.failedAt.set(source.city, this.now());
      this.onError?.('Transit feed for ' + source.city + ': ' + why);
      return null;
    };
    try {
      const blob = await this.fetchBlob(source.feedUrl, source.approxMb);
      if (blob === null) return fail('could not be fetched');
      const { files, problems } = await unzipGtfsDetailed(blob);
      // A partial archive is never promoted to a cached success.
      const missing = REQUIRED_FILES.filter((f) => !(f in files));
      if (missing.length > 0) {
        return fail('missing ' + missing.join(', ') + (problems.length ? ' (' + problems.join('; ') + ')' : ''));
      }
      const feed = parseGtfsFiles(files);
      this.failedAt.delete(source.city);
      this.cache.delete(source.city);
      while (this.cache.size >= GTFS_CACHE_MAX_CITIES) {
        const oldest = this.cache.keys().next().value;
        if (oldest === undefined) break;
        this.cache.delete(oldest);
      }
      this.cache.set(source.city, { feed, atMs: this.now() });
      return feed;
    } catch (e) {
      return fail(e instanceof Error ? e.message : 'unreadable');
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

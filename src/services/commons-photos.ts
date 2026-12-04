// Photos for the places in a trip, found by the traveler's AI and fetched
// here from Wikimedia Commons, only when the traveler asks.
//
// The AI writes one line in an item's notes: "Photo: https://commons.
// wikimedia.org/wiki/File:Name.jpg". That is the only kind of photo link
// the app acts on. It never trusts the AI for the licence or the credit:
// both are read from Commons itself, and a file whose licence is not one
// of the open ones below is skipped. The bytes are copied
// (the device's photo cache, so the photo works offline and nothing is
// loaded from the web while travelling), with the credit and the source page stored beside them.
// The only host contacted is commons.wikimedia.org and its image server.

import type { Item } from '../core/types';
import type { Store } from './store';
import { attachCachedPhoto, browserPhotoCache, listPhotosForTrip, type PhotoCache } from './photos';

export interface CommonsInfo {
  title: string;
  thumbUrl: string;
  mime: string;
  license: string;
  credit: string;
  sourceUrl: string;
}

export type CommonsReject = 'not-found' | 'licence' | 'not-an-image' | 'too-large' | 'network' | 'save';

export type FetchLike = (url: string) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  blob(): Promise<Blob>;
}>;

const FILE_URL_RE = /https:\/\/commons\.wikimedia\.org\/wiki\/(File:[^\s<>"')\]]+)/g;
const IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
// CC0, public domain, CC BY and CC BY-SA: usable with attribution. No
// NonCommercial, NoDerivatives or unknown licences.
const OPEN_LICENSE_RE = /^(cc0|public domain|pd\b|cc[ -]by([ -]sa)?\b)(?![\s\S]*\b(nc|nd)\b)/i;
export const MAX_PHOTO_BYTES = 1_500_000;
export const THUMB_WIDTH = 900;

/** The Commons file title ("File:Name.jpg") in a Commons page address, or null. */
export function commonsTitleFromUrl(url: string): string | null {
  FILE_URL_RE.lastIndex = 0;
  const m = FILE_URL_RE.exec(url.trim());
  FILE_URL_RE.lastIndex = 0;
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]).replace(/_/g, ' ');
  } catch {
    return null;
  }
}

/** Every distinct Commons file title mentioned in a note, in order. */
export function commonsTitlesInText(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(FILE_URL_RE)) {
    const t = commonsTitleFromUrl(m[0].replace(/[.,;:!?]+$/, ''));
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}

function plainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isOpenLicense(shortName: string): boolean {
  const s = shortName.trim();
  if (!s) return false;
  return OPEN_LICENSE_RE.test(s);
}

/** Reads a Commons API response for one file. Never trusts anything the AI said. */
export function parseCommonsInfo(json: unknown, title: string): CommonsInfo | CommonsReject {
  const pages = (json as { query?: { pages?: Record<string, Record<string, unknown>> } })?.query?.pages;
  if (!pages) return 'not-found';
  const page = Object.values(pages)[0];
  if (!page || 'missing' in page) return 'not-found';
  const info = (page.imageinfo as Record<string, unknown>[] | undefined)?.[0];
  if (!info) return 'not-found';
  const mime = String(info.mime ?? '');
  if (!IMAGE_MIMES.has(mime)) return 'not-an-image';
  const meta = (info.extmetadata ?? {}) as Record<string, { value?: string }>;
  const license = plainText(meta.LicenseShortName?.value ?? '');
  if (!isOpenLicense(license)) return 'licence';
  const credit = plainText(meta.Artist?.value ?? '').slice(0, 140) || 'Wikimedia Commons contributor';
  const thumbUrl = String(info.thumburl ?? info.url ?? '');
  if (!thumbUrl.startsWith('https://upload.wikimedia.org/')) return 'not-found';
  return {
    title,
    thumbUrl,
    mime,
    license,
    credit,
    sourceUrl: String(info.descriptionurl ?? 'https://commons.wikimedia.org/wiki/' + encodeURIComponent(title.replace(/ /g, '_'))),
  };
}

export async function fetchCommonsInfo(title: string, fetchFn: FetchLike): Promise<CommonsInfo | CommonsReject> {
  const url =
    'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&prop=imageinfo' +
    '&iiprop=' + encodeURIComponent('url|mime|size|extmetadata') +
    '&iiurlwidth=' + THUMB_WIDTH +
    '&titles=' + encodeURIComponent(title);
  try {
    const res = await fetchFn(url);
    if (!res.ok) return 'network';
    return parseCommonsInfo(await res.json(), title);
  } catch {
    return 'network';
  }
}

class DownloadError extends Error {}

export interface CommonsRunResult {
  added: number;
  already: number;
  skipped: { title: string; reason: CommonsReject }[];
}

/** The Commons photos still to fetch in a trip: item, title pairs. */
export async function pendingCommonsPhotos(store: Store, tripId: string, items: readonly Item[]): Promise<{ item: Item; title: string }[]> {
  const have = new Set((await listPhotosForTrip(store, tripId)).map((p) => p.sourceUrl).filter(Boolean) as string[]);
  const out: { item: Item; title: string }[] = [];
  for (const item of items) {
    if (item.tripId !== tripId) continue;
    for (const title of commonsTitlesInText(item.notes ?? '')) {
      const page = 'https://commons.wikimedia.org/wiki/' + encodeURIComponent(title.replace(/ /g, '_'));
      if (![...have].some((s) => s === page || commonsTitleFromUrl(s) === title)) out.push({ item, title });
    }
  }
  return out;
}

/**
 * Downloads each pending photo into the vault, one at a time. At most
 * `limit` per run so a long trip does not hammer the server; the rest
 * wait for the next tap.
 */
export async function addCommonsPhotos(
  deps: { store: Store; fetchFn: FetchLike; cache?: PhotoCache | null },
  tripId: string,
  items: readonly Item[],
  opts: { limit?: number; onProgress?: (done: number, total: number) => void } = {},
): Promise<CommonsRunResult> {
  const cache = deps.cache === undefined ? browserPhotoCache() : deps.cache;
  const pending = (await pendingCommonsPhotos(deps.store, tripId, items)).slice(0, opts.limit ?? 30);
  const result: CommonsRunResult = { added: 0, already: 0, skipped: [] };
  let done = 0;
  for (const { item, title } of pending) {
    const info = await fetchCommonsInfo(title, deps.fetchFn);
    if (typeof info === 'string') {
      result.skipped.push({ title, reason: info });
    } else {
      try {
        let blob: Blob;
        try {
          const res = await deps.fetchFn(info.thumbUrl);
          if (!res.ok) throw new Error('http ' + res.status);
          blob = await res.blob();
        } catch {
          throw new DownloadError();
        }
        if (blob.size > MAX_PHOTO_BYTES) {
          result.skipped.push({ title, reason: 'too-large' });
        } else {
          if (!cache) throw new Error('No photo cache on this device');
          await attachCachedPhoto(deps.store, cache, item.id, blob, {
            name: title.replace(/^File:/, ''),
            cacheKey: info.thumbUrl,
            credit: info.credit,
            license: info.license,
            sourceUrl: info.sourceUrl,
          });
          result.added += 1;
        }
      } catch (err) {
        result.skipped.push({ title, reason: err instanceof DownloadError ? 'network' : 'save' });
      }
    }
    done += 1;
    opts.onProgress?.(done, pending.length);
  }
  return result;
}

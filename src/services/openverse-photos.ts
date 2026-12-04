// "Find a photo": a fallback for an item the traveler's AI gave no photo.
//
// The traveler taps Find a photo on an item, the app asks Openverse
// (api.openverse.org, an open index of Wikimedia and Flickr photos that
// carry a Creative Commons licence) for a few candidates, and the
// traveler picks one. Nothing is chosen for them. The same rules as the
// Commons path apply: only CC0, public domain, CC BY and CC BY-SA (no NC,
// no ND), the credit and source page are stored beside the bytes, the
// photo is copied into the device's photo cache and capped at 1.5 MB.
// Hosts contacted: api.openverse.org, and the image host a candidate lives on.

import type { Item } from '../core/types';
import type { Store } from './store';
import { attachCachedPhoto, browserPhotoCache, type PhotoCache } from './photos';
import { MAX_PHOTO_BYTES, isOpenLicense, type FetchLike } from './commons-photos';

export interface PhotoCandidate {
  id: string;
  title: string;
  thumbUrl: string;
  imageUrl: string;
  license: string;
  credit: string;
  sourceUrl: string;
}

const LICENSE_NAMES: Record<string, string> = {
  by: 'CC BY',
  'by-sa': 'CC BY-SA',
  cc0: 'CC0',
  pdm: 'Public domain',
};

/** Openverse's licence code and version as the short name the gate reads. */
export function licenseLabel(code: unknown, version: unknown): string {
  const base = LICENSE_NAMES[String(code ?? '').toLowerCase()];
  if (!base) return '';
  const v = typeof version === 'string' && /^\d/.test(version) && base.startsWith('CC BY') ? ' ' + version : '';
  return base + v;
}

export function parseOpenverse(json: unknown): PhotoCandidate[] {
  const results = (json as { results?: unknown })?.results;
  if (!Array.isArray(results)) return [];
  const out: PhotoCandidate[] = [];
  for (const r of results as Record<string, unknown>[]) {
    const license = licenseLabel(r.license, r.license_version);
    const imageUrl = String(r.thumbnail ?? r.url ?? '');
    const sourceUrl = String(r.foreign_landing_url ?? '');
    if (!license || !isOpenLicense(license)) continue;
    if (!/^https:\/\//.test(imageUrl) || !/^https:\/\//.test(sourceUrl)) continue;
    const creator = String(r.creator ?? '').trim();
    out.push({
      id: String(r.id ?? imageUrl),
      title: String(r.title ?? '').trim() || 'Untitled',
      thumbUrl: imageUrl,
      imageUrl,
      license,
      credit: creator || String(r.source ?? 'Unknown'),
      sourceUrl,
    });
  }
  return out;
}

export async function searchOpenversePhotos(query: string, fetchFn: FetchLike, limit = 6): Promise<PhotoCandidate[] | 'network'> {
  const q = query.trim();
  if (!q) return [];
  const url =
    'https://api.openverse.org/v1/images/?format=json&mature=false&category=photograph' +
    '&license=' + encodeURIComponent('cc0,pdm,by,by-sa') +
    '&page_size=' + Math.min(20, limit * 2) +
    '&q=' + encodeURIComponent(q);
  try {
    const res = await fetchFn(url);
    if (!res.ok) return 'network';
    return parseOpenverse(await res.json()).slice(0, limit);
  } catch {
    return 'network';
  }
}

export type AddCandidateResult = 'added' | 'too-large' | 'network' | 'save';

export async function addOpenversePhoto(
  deps: { store: Store; fetchFn: FetchLike; cache?: PhotoCache | null },
  item: Item,
  candidate: PhotoCandidate,
): Promise<AddCandidateResult> {
  const cache = deps.cache === undefined ? browserPhotoCache() : deps.cache;
  let blob: Blob;
  try {
    const res = await deps.fetchFn(candidate.imageUrl);
    if (!res.ok) return 'network';
    blob = await res.blob();
  } catch {
    return 'network';
  }
  if (blob.size > MAX_PHOTO_BYTES) return 'too-large';
  if (!cache || !/^image\/(jpeg|png|webp)$/.test(blob.type)) return 'save';
  try {
    await attachCachedPhoto(deps.store, cache, item.id, blob, {
      name: candidate.title,
      cacheKey: candidate.imageUrl,
      credit: candidate.credit,
      license: candidate.license,
      sourceUrl: candidate.sourceUrl,
    });
    return 'added';
  } catch {
    return 'save';
  }
}

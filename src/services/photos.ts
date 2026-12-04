// Photos on items. The bytes live in the vault's blob store (its own
// IndexedDB database, outside the SQLite app dump), exactly like any other
// vault document. The link between an item and its vault document, plus the
// capture metadata the vault document shape has no room for (taken at,
// coordinates), lives in a PhotoRecord in the store's 'photos' collection,
// following the same service plus record pattern as the vault itself.

import type { Day, Item } from '../core/types';
import { newId } from '../core/types';
import {
  rankPhotoMatchSuggestions,
  resolveConfirmedItemId,
  type PhotoMatchConfirmation,
  type PhotoMatchSuggestion,
} from '../core/photo-match';
import type { Store } from './store';
import type { VaultDocument, VaultService } from './vault';

export interface PhotoMeta {
  takenAtISO?: string | null;
  lat?: number | null;
  lng?: number | null;
  // Overrides the blob's own file name.
  name?: string;
  // Defaults to the item's createdBy.
  createdBy?: string;
  // For a photo found on Wikimedia Commons (services/commons-photos.ts):
  // the licence and author credit read off the Commons file page, and
  // that page's address. Absent on the traveler's own photos.
  credit?: string;
  license?: string;
  sourceUrl?: string;
}

export interface PhotoRecord {
  id: string;
  tripId: string;
  dayId: string;
  itemId: string;
  // The vault document holding the bytes.
  vaultDocumentId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  takenAtISO: string | null;
  lat: number | null;
  lng: number | null;
  createdBy: string;
  createdAtISO: string;
  // Set only on photos downloaded from Wikimedia Commons.
  credit?: string;
  license?: string;
  sourceUrl?: string;
  // Commons photos are public, so they are not kept in the locked vault:
  // the bytes sit in the device's Cache Storage under this key and
  // vaultDocumentId is ''.
  cacheKey?: string;
}

const COLLECTION = 'photos' as const;

/**
 * The local wall clock form of an instant, the same convention real
 * capture metadata carries: the date and time as written are the
 * local time in the device's timezone, followed by that timezone's
 * UTC offset (for example 2027-04-03T10:00:00+01:00). The matcher's
 * captureClock reads the written time as local wall time, so the UI
 * attach flow must format file.lastModified this way, never with
 * toISOString (which writes the UTC clock and shifts suggestions by
 * the UTC offset).
 */
export function formatLocalWallClockISO(epochMs: number): string {
  const d = new Date(epochMs);
  const pad = (n: number): string => String(n).padStart(2, '0');
  const offsetMin = -d.getTimezoneOffset();
  const sign = offsetMin < 0 ? '-' : '+';
  const abs = Math.abs(offsetMin);
  return (
    d.getFullYear() +
    '-' +
    pad(d.getMonth() + 1) +
    '-' +
    pad(d.getDate()) +
    'T' +
    pad(d.getHours()) +
    ':' +
    pad(d.getMinutes()) +
    ':' +
    pad(d.getSeconds()) +
    sign +
    pad(Math.floor(abs / 60)) +
    ':' +
    pad(abs % 60)
  );
}

// Capture times are local wall clock strings carrying the capturing
// timezone's offset (see formatLocalWallClockISO), so string order is
// not instant order across zones: 10:00 at +02:00 is 08:00 UTC and
// precedes 09:30 at +00:00. Compare parsed instants; when either
// timestamp of a pair does not parse, that pair falls back to the
// string order. Creation order, then id, breaks ties.
function byCaptureThenCreation(a: PhotoRecord, b: PhotoRecord): number {
  const at = a.takenAtISO ?? a.createdAtISO;
  const bt = b.takenAtISO ?? b.createdAtISO;
  const aMs = Date.parse(at);
  const bMs = Date.parse(bt);
  if (!Number.isNaN(aMs) && !Number.isNaN(bMs)) {
    if (aMs !== bMs) return aMs - bMs;
  } else {
    const byString = at.localeCompare(bt);
    if (byString !== 0) return byString;
  }
  return (
    a.createdAtISO.localeCompare(b.createdAtISO) ||
    a.id.localeCompare(b.id)
  );
}

export async function attachPhoto(
  store: Store,
  vault: VaultService,
  itemId: string,
  blob: Blob,
  meta: PhotoMeta = {},
): Promise<PhotoRecord> {
  const item = await store.get<Item>('items', itemId);
  if (!item) throw new Error('Cannot attach a photo to a missing item: ' + itemId);

  const doc = await vault.attach(blob, {
    tripId: item.tripId,
    dayId: item.dayId,
    itemId: item.id,
    name: meta.name,
    createdBy: meta.createdBy ?? item.createdBy,
  });

  const record: PhotoRecord = {
    id: newId('photo'),
    tripId: item.tripId,
    dayId: item.dayId,
    itemId: item.id,
    vaultDocumentId: doc.id,
    name: doc.name,
    mimeType: doc.mimeType,
    sizeBytes: doc.sizeBytes,
    takenAtISO: meta.takenAtISO ?? null,
    lat: meta.lat ?? null,
    lng: meta.lng ?? null,
    createdBy: doc.createdBy,
    createdAtISO: doc.createdAtISO,
    ...(meta.sourceUrl ? { credit: meta.credit ?? '', license: meta.license ?? '', sourceUrl: meta.sourceUrl } : {}),
  };
  try {
    await store.put(COLLECTION, record);
  } catch (err) {
    // The record is the only pointer to the vault document: if it
    // cannot be written, delete the just attached bytes rather than
    // strand a document no photo record can reach. A rollback failure
    // must not mask the original error.
    try {
      await vault.delete(doc.id);
    } catch {
      // The put error below is the one the caller needs.
    }
    throw err;
  }
  return { ...record };
}

export async function listPhotosForItem(
  store: Store,
  itemId: string,
): Promise<PhotoRecord[]> {
  const all = await store.all<PhotoRecord>(COLLECTION);
  return all.filter((p) => p.itemId === itemId).sort(byCaptureThenCreation);
}

export async function listPhotosForTrip(
  store: Store,
  tripId: string,
): Promise<PhotoRecord[]> {
  const all = await store.all<PhotoRecord>(COLLECTION);
  return all.filter((p) => p.tripId === tripId).sort(byCaptureThenCreation);
}

export async function listPhotosForDay(
  store: Store,
  dayId: string,
): Promise<PhotoRecord[]> {
  const all = await store.all<PhotoRecord>(COLLECTION);
  return all.filter((p) => p.dayId === dayId).sort(byCaptureThenCreation);
}

// Removes the vault bytes and then the index record. The bytes go
// first: if the delete fails (a locked vault above all), the record
// is still there naming the document, the error surfaces, and a
// retry can finish the removal, instead of the record disappearing
// and stranding bytes nothing can ever delete. Removing a photo id
// that does not exist is not an error.
export async function removePhoto(
  store: Store,
  vault: VaultService,
  photoId: string,
): Promise<void> {
  const record = await store.get<PhotoRecord>(COLLECTION, photoId);
  if (!record) return;
  if (record.cacheKey) await browserPhotoCache()?.delete(record.cacheKey);
  else await vault.delete(record.vaultDocumentId);
  await store.remove(COLLECTION, photoId);
}

export async function openPhoto(vault: VaultService, photo: PhotoRecord): Promise<Blob> {
  if (photo.cacheKey) {
    const blob = await browserPhotoCache()?.get(photo.cacheKey);
    if (!blob) throw new Error('Cached photo is missing: ' + photo.cacheKey);
    return blob;
  }
  return vault.open(photo.vaultDocumentId);
}

// Public photos (from Wikimedia Commons) live in Cache Storage, not the
// locked vault, so the day views can show them without an unlock. The
// device wipe already clears every cache.
export interface PhotoCache {
  put(key: string, blob: Blob): Promise<void>;
  get(key: string): Promise<Blob | null>;
  delete(key: string): Promise<void>;
}

const CACHE_NAME = 'improv-itinerary-photos';

export function browserPhotoCache(): PhotoCache | null {
  const c = (globalThis as { caches?: CacheStorage }).caches;
  if (!c) return null;
  return {
    async put(key, blob) {
      await (await c.open(CACHE_NAME)).put(key, new Response(blob, { headers: { 'content-type': blob.type || 'image/jpeg' } }));
    },
    async get(key) {
      const res = await (await c.open(CACHE_NAME)).match(key);
      return res ? await res.blob() : null;
    },
    async delete(key) {
      await (await c.open(CACHE_NAME)).delete(key);
    },
  };
}

/** Records a public photo for an item, with its bytes in the photo cache. */
export async function attachCachedPhoto(
  store: Store,
  cache: PhotoCache,
  itemId: string,
  blob: Blob,
  meta: { name: string; cacheKey: string; credit: string; license: string; sourceUrl: string },
): Promise<PhotoRecord> {
  const item = await store.get<Item>('items', itemId);
  if (!item) throw new Error('Cannot attach a photo to a missing item: ' + itemId);
  await cache.put(meta.cacheKey, blob);
  const record: PhotoRecord = {
    id: newId('photo'),
    tripId: item.tripId,
    dayId: item.dayId,
    itemId: item.id,
    vaultDocumentId: '',
    name: meta.name,
    mimeType: blob.type || 'image/jpeg',
    sizeBytes: blob.size,
    takenAtISO: null,
    lat: null,
    lng: null,
    createdBy: item.createdBy,
    createdAtISO: new Date().toISOString(),
    credit: meta.credit,
    license: meta.license,
    sourceUrl: meta.sourceUrl,
    cacheKey: meta.cacheKey,
  };
  try {
    await store.put(COLLECTION, record);
  } catch (err) {
    try {
      await cache.delete(meta.cacheKey);
    } catch {
      // The put error is the one the caller needs.
    }
    throw err;
  }
  return { ...record };
}

// --- Time and location matching (core/photo-match.ts) -----------------------
// The ranked suggestions for a photo that has not been filed yet,
// computed over the whole trip: the capture date picks the day for the
// time signal, the catalog coordinates carry the location signal.
// Purely an offer; nothing here attaches or moves anything.

export async function suggestItemsForPhotoMatch(
  store: Store,
  tripId: string,
  meta: PhotoMeta,
): Promise<PhotoMatchSuggestion[]> {
  const days = (await store.all<Day>('days')).filter((d) => d.tripId === tripId);
  const items = (await store.all<Item>('items')).filter((i) => i.tripId === tripId);
  return rankPhotoMatchSuggestions(
    { takenAtISO: meta.takenAtISO ?? null, lat: meta.lat ?? null, lng: meta.lng ?? null },
    days,
    items,
  );
}

// Attaches a photo the traveler has not chosen an item for. The best
// suggestion is only an offer: without the traveler's confirmation
// (confirm the suggestion, or move to an item they picked) this
// refuses and attaches nothing, bytes included. Photos stay local:
// the record and the vault bytes ride the same local only path as
// attachPhoto, never sync.
export async function attachPhotoToSuggestedItem(
  store: Store,
  vault: VaultService,
  tripId: string,
  blob: Blob,
  meta: PhotoMeta = {},
  confirmation?: PhotoMatchConfirmation | null,
): Promise<PhotoRecord> {
  const suggestions = await suggestItemsForPhotoMatch(store, tripId, meta);
  const itemId = resolveConfirmedItemId(suggestions, confirmation);
  if (itemId === null) {
    throw new Error(
      'A photo suggestion needs the traveler to confirm it or choose an item before the photo is attached',
    );
  }
  // A confirmed target id is not trusted on its own: a dropped item,
  // or an item from another trip, is never a valid attach target.
  const target = await store.get<Item>('items', itemId);
  if (!target) throw new Error('Cannot attach a photo to a missing item: ' + itemId);
  if (target.status === 'dropped') {
    throw new Error('Cannot attach a photo to a dropped item: ' + itemId);
  }
  if (target.tripId !== tripId) {
    throw new Error('Cannot attach a photo to an item from another trip: ' + itemId);
  }
  return attachPhoto(store, vault, itemId, blob, meta);
}

// Moves an already attached photo to another item. Moving is the
// traveler's call, never the matcher's: without an explicit
// confirmation this refuses and the record stays exactly where it
// was, so a suggestion can never silently reassign a filed photo.
export async function movePhoto(
  store: Store,
  vault: VaultService,
  photoId: string,
  targetItemId: string,
  options: { confirmed?: boolean } = {},
): Promise<PhotoRecord> {
  if (options.confirmed !== true) {
    throw new Error('Moving a photo to another item needs the traveler to confirm the move');
  }
  const record = await store.get<PhotoRecord>(COLLECTION, photoId);
  if (!record) throw new Error('Cannot move a missing photo: ' + photoId);
  const target = await store.get<Item>('items', targetItemId);
  if (!target) throw new Error('Cannot move a photo to a missing item: ' + targetItemId);
  if (target.status === 'dropped') {
    throw new Error('Cannot move a photo to a dropped item: ' + targetItemId);
  }
  if (target.tripId !== record.tripId) {
    throw new Error('Cannot move a photo to an item from another trip: ' + targetItemId);
  }
  const moved: PhotoRecord = {
    ...record,
    tripId: target.tripId,
    dayId: target.dayId,
    itemId: target.id,
  };
  // Vault first: its link and filing (trip, day, item) update before
  // the photo record is put, so a vault failure leaves the record
  // exactly where it was instead of pointing at a stale document.
  // Read the document's current link first, so the other direction
  // can be covered too: if the record put fails after the link has
  // moved, the link is restored to the record's item before the
  // error surfaces, and the two stores are not left disagreeing.
  // The read is only for rollback fidelity, so its failure is not
  // fatal: the link call below surfaces any real vault failure (a
  // locked vault rejects both), and a null docBefore just means the
  // rollback restores from the record instead of the document.
  let docBefore: VaultDocument | null = null;
  try {
    docBefore =
      (await vault.list({ tripId: record.tripId })).find(
        (d) => d.id === record.vaultDocumentId,
      ) ?? null;
  } catch {
    docBefore = null;
  }
  await vault.linkDocumentToItem(record.vaultDocumentId, target.id, {
    tripId: target.tripId,
    dayId: target.dayId,
    itemId: target.id,
  });
  try {
    await store.put(COLLECTION, moved);
  } catch (err) {
    try {
      await vault.linkDocumentToItem(
        record.vaultDocumentId,
        docBefore ? docBefore.linkedItemId ?? null : null,
        docBefore
          ? { tripId: docBefore.tripId, dayId: docBefore.dayId, itemId: docBefore.itemId }
          : { tripId: record.tripId, dayId: record.dayId, itemId: record.itemId },
      );
    } catch {
      // The put error below is the one the caller needs.
    }
    throw err;
  }
  return { ...moved };
}


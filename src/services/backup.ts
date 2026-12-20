// A full backup file: every trip and everything that lives only on this device (photos,
// expenses, packing, notes, emergency contacts, settings) as one JSON file the traveler keeps
// in their own files, email or cloud drive. Restoring is additive and never overwrites: a
// record the device already has is left alone, so restoring on a phone in use cannot lose a
// newer edit. The documents vault is encrypted with a key that stays on the device, so it is
// not in the file and the screen says so.

import { COLLECTIONS, type CollectionName, type Store } from './store';

export const BACKUP_FORMAT = 'improv-itinerary-backup';
export const BACKUP_VERSION = 1;
// Undo entries are short lived history, not data worth carrying to another phone.
const SKIPPED: readonly CollectionName[] = ['undoEntries'];
const MAX_BYTES = 200 * 1024 * 1024;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  createdISO: string;
  collections: Partial<Record<CollectionName, { id: string }[]>>;
}

export interface BackupCounts {
  trips: number;
  records: number;
}

export async function createBackup(store: Store, now: Date = new Date()): Promise<{ json: string; counts: BackupCounts; filename: string }> {
  const collections: BackupFile['collections'] = {};
  let records = 0;
  for (const name of COLLECTIONS) {
    if (SKIPPED.includes(name)) continue;
    let rows = await store.all<{ id: string }>(name);
    // Fog of war: location track records stay on the device and are
    // never included in backups. The privacy model promises tracks
    // never leave the phone; the backup is an export path. The
    // track-recording opt in records carry no position data (a
    // boolean and a trip id) and stay.
    if (name === 'settings') rows = rows.filter((record) => !record.id.startsWith('day-track:'));
    if (rows.length === 0) continue;
    collections[name] = rows;
    records += rows.length;
  }
  const file: BackupFile = { format: BACKUP_FORMAT, version: BACKUP_VERSION, createdISO: now.toISOString(), collections };
  return {
    json: JSON.stringify(file),
    counts: { trips: collections.trips?.length ?? 0, records },
    filename: 'improv-itinerary-backup-' + now.toISOString().slice(0, 10) + '.json',
  };
}

export type RestoreResult =
  | { ok: true; added: number; kept: number; trips: number }
  | { ok: false; reason: string };

export async function restoreBackup(store: Store, text: string): Promise<RestoreResult> {
  if (text.length > MAX_BYTES) return { ok: false, reason: 'That file is too large to be a backup.' };
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'That is not a backup file from this app.' };
  }
  if (typeof data !== 'object' || data === null) return { ok: false, reason: 'That is not a backup file from this app.' };
  const d = data as Record<string, unknown>;
  if (d.format !== BACKUP_FORMAT) return { ok: false, reason: 'That is not a backup file from this app.' };
  if (d.version !== BACKUP_VERSION) return { ok: false, reason: 'That backup was made by a newer version of the app.' };
  const cols = d.collections;
  if (typeof cols !== 'object' || cols === null || Array.isArray(cols)) return { ok: false, reason: 'The backup has no data in it.' };
  const entries = Object.entries(cols as Record<string, unknown>);
  // Check the whole file before writing anything, so a damaged file changes nothing.
  for (const [name, rows] of entries) {
    if (!(COLLECTIONS as string[]).includes(name) || SKIPPED.includes(name as CollectionName)) {
      return { ok: false, reason: 'The backup holds data this version does not know, so nothing was restored.' };
    }
    if (!Array.isArray(rows) || rows.some((r) => typeof r !== 'object' || r === null || typeof (r as { id?: unknown }).id !== 'string')) {
      return { ok: false, reason: 'The backup is damaged, so nothing was restored.' };
    }
  }
  let added = 0;
  let kept = 0;
  let trips = 0;
  for (const [name, rows] of entries) {
    const collection = name as CollectionName;
    for (const row of rows as { id: string }[]) {
      // Fog of war: strip day-track: records on restore, consistent
      // with createBackup which excludes them. An older backup made
      // before the filter was added can still contain them; they
      // must not be written to the store. Counted as neither added
      // nor kept.
      if (collection === 'settings' && row.id.startsWith('day-track:')) continue;
      if (await store.get(collection, row.id)) {
        kept++;
        continue;
      }
      await store.put(collection, row);
      added++;
      if (collection === 'trips') trips++;
    }
  }
  return { ok: true, added, kept, trips };
}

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

/** Settings records that belong to this device and never travel in a backup file:
 *  - day-track:  location tracks (the privacy model says they never leave the phone);
 *  - fog-cells: and fog-kept: the fog of war coverage cells, derived from the
 *    tracks at street level precision, so they stay on the device for the
 *    same reason the tracks do;
 *  - recording-background: one trip's background recording state and counters
 *    on this device, meaningless and misleading on another;
 *  - calfeed-    calendar feeds (the URL is a secret link) and their cached events;
 *  - account-sync the sync toggle, which must not be flipped on another device by a restore;
 *  - sync-journal: pending sync entries of this device's own offline session. */
export function isDeviceOnlySetting(id: string): boolean {
  return (
    id.startsWith('day-track:') ||
    id.startsWith('fog-cells:') ||
    id === 'fog-kept' ||
    id.startsWith('recording-background:') ||
    id.startsWith('calfeed-') ||
    id.startsWith('calsync-proposal-') ||
    id.startsWith('sync-journal:') ||
    id === 'account-sync'
  );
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
    if (name === 'settings') rows = rows.filter((record) => !isDeviceOnlySetting(record.id));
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
  // What this restore wrote, so a failure part way can put the device back as it was.
  const written: [CollectionName, string][] = [];
  try {
    for (const [name, rows] of entries) {
      const collection = name as CollectionName;
      for (const row of rows as { id: string }[]) {
        // Device-only settings are stripped on restore too: an older backup made
        // before the filter existed can still contain them, and they must not be
        // written. Counted as neither added nor kept.
        if (collection === 'settings' && isDeviceOnlySetting(row.id)) continue;
        if (await store.get(collection, row.id)) {
          kept++;
          continue;
        }
        await store.put(collection, row);
        written.push([collection, row.id]);
        added++;
        if (collection === 'trips') trips++;
      }
    }
  } catch {
    let undone = true;
    for (const [collection, id] of written.reverse()) {
      try {
        await store.remove(collection, id);
      } catch {
        undone = false;
      }
    }
    return {
      ok: false,
      reason: undone
        ? 'The restore stopped partway (the device may be out of storage), so nothing was changed. Free some space and try again.'
        : 'The restore stopped partway and some of it stayed. Free some space and restore the same file again to finish.',
    };
  }
  return { ok: true, added, kept, trips };
}

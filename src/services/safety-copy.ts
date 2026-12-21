// A rolling safety copy of every trip, kept in the app's own folder on the phone.
//
// The trip database lives in the WebView's storage, which an operating system can clear under
// storage pressure (and which a bad update or a failed write can corrupt). The app's own folder
// is not part of that. So the app keeps a recent copy there, and when the database comes up
// empty while a copy exists, it offers to bring the trips back instead of starting from nothing.
//
// Rules that make it safe:
//  - an empty database never replaces a copy (that is exactly the failure it guards against);
//  - the day's first write keeps yesterday's copy as "previous", so one bad write cannot take
//    both;
//  - it holds the same records as the trip backup (no location tracks, no undo history, no
//    vault documents, which have their own passphrase backup);
//  - restoring is additive and never overwrites a record the phone already has.

import { createBackup, restoreBackup, type RestoreResult } from './backup';
import type { Store } from './store';

export interface SafetyFs {
  write(name: string, text: string): Promise<void>;
  read(name: string): Promise<string | null>;
}

const LATEST = 'safety-copy-latest.json';
const PREVIOUS = 'safety-copy-previous.json';
/** Writes closer together than this are skipped, so a busy session does not grind the flash. */
export const MIN_WRITE_GAP_MS = 10 * 60 * 1000;

export type WriteOutcome = 'written' | 'skipped-empty' | 'skipped-recent';

export interface SafetyCopyInfo {
  json: string;
  createdISO: string;
  trips: number;
  records: number;
  slot: 'latest' | 'previous';
}

function peek(json: string): { createdISO: string; trips: number; records: number } | null {
  try {
    const d = JSON.parse(json) as { format?: string; createdISO?: string; collections?: Record<string, unknown[]> };
    if (d.format !== 'improv-itinerary-backup' || !d.collections) return null;
    const records = Object.values(d.collections).reduce((n, rows) => n + (Array.isArray(rows) ? rows.length : 0), 0);
    return { createdISO: String(d.createdISO ?? ''), trips: Array.isArray(d.collections.trips) ? d.collections.trips.length : 0, records };
  } catch {
    return null;
  }
}

let lastWriteMs = 0;
export function resetSafetyCopyClock(): void {
  lastWriteMs = 0;
}

export async function writeSafetyCopy(store: Store, fs: SafetyFs, now: Date = new Date()): Promise<WriteOutcome> {
  if (now.getTime() - lastWriteMs < MIN_WRITE_GAP_MS && lastWriteMs > 0) return 'skipped-recent';
  const made = await createBackup(store, now);
  if (made.counts.trips === 0) return 'skipped-empty';
  const existing = await fs.read(LATEST);
  const prev = existing ? peek(existing) : null;
  if (existing && prev && prev.createdISO.slice(0, 10) !== now.toISOString().slice(0, 10)) {
    await fs.write(PREVIOUS, existing);
  }
  await fs.write(LATEST, made.json);
  lastWriteMs = now.getTime();
  return 'written';
}

/** The best copy to offer: the latest if it holds trips, else the previous one. Null when none. */
export async function findSafetyCopy(fs: SafetyFs): Promise<SafetyCopyInfo | null> {
  for (const [name, slot] of [[LATEST, 'latest'], [PREVIOUS, 'previous']] as const) {
    let json: string | null = null;
    try {
      json = await fs.read(name);
    } catch {
      json = null;
    }
    const info = json ? peek(json) : null;
    if (json && info && info.trips > 0) return { json, slot, ...info };
  }
  return null;
}

export function restoreSafetyCopy(store: Store, info: SafetyCopyInfo): Promise<RestoreResult> {
  return restoreBackup(store, info.json);
}

/** The phone's own folder, or null off a phone (the web build has no such place). */
export async function nativeSafetyFs(): Promise<SafetyFs | null> {
  try {
    const { Capacitor } = await import('@capacitor/core');
    if (!Capacitor.isNativePlatform()) return null;
    const { Directory, Encoding, Filesystem } = await import('@capacitor/filesystem');
    return {
      async write(name, text) {
        await Filesystem.writeFile({ path: 'safety/' + name, data: text, directory: Directory.Data, encoding: Encoding.UTF8, recursive: true });
      },
      async read(name) {
        try {
          const r = await Filesystem.readFile({ path: 'safety/' + name, directory: Directory.Data, encoding: Encoding.UTF8 });
          return typeof r.data === 'string' ? r.data : null;
        } catch {
          return null;
        }
      },
    };
  } catch {
    return null;
  }
}

/** Keep the copy fresh: once soon after start, then whenever the app is put away. */
let safetyCopyStarted = false;

export function startSafetyCopy(store: Store, win: Pick<Window, 'addEventListener'> & { document: Pick<Document, 'visibilityState' | 'addEventListener'> }): void {
  // A boot retry calls this again; the first start keeps running.
  if (safetyCopyStarted) return;
  safetyCopyStarted = true;
  void (async () => {
    const fs = await nativeSafetyFs();
    if (!fs) return;
    const run = (): void => void writeSafetyCopy(store, fs).catch(() => undefined);
    setTimeout(run, 20_000);
    win.document.addEventListener('visibilitychange', () => {
      if (win.document.visibilityState === 'hidden') run();
    });
    win.addEventListener('pagehide', run);
  })();
}

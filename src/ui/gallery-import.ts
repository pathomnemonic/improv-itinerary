// "Add photos from your gallery": the traveler picks any number of photos,
// the app reads each one's capture time and position (core/exif.ts) and
// suggests the item it belongs to (core/photo-match.ts). Nothing is attached
// until the traveler confirms the list; a photo with no suggestion starts as
// Skip. Photos are read on the device and never uploaded.
// All text uses textContent: item titles are user content.

import { askThenRun } from './permission-ask';
import type { Day, Item } from '../core/types';
import { readExif } from '../core/exif';
import { rankPhotoMatchSuggestions, type PhotoMatchSuggestion } from '../core/photo-match';
import { formatLocalWallClockISO } from '../services/photos';
import { galleryScannedAt, markGalleryScanned, tripScanWindow, type MediaLibrary } from '../services/media-library';

export interface GalleryImportOptions {
  days: readonly Day[];
  items: readonly Item[];
  attach: (itemId: string, file: File, meta: { name?: string; takenAtISO?: string; lat?: number; lng?: number }) => Promise<unknown>;
  onDone: () => void;
  /** The phone's library, when a native plugin provides it: enables the one time trip scan. */
  library?: MediaLibrary;
  tripId?: string;
  /** First and last trip dates, YYYY-MM-DD, for the scan window. */
  tripDates?: { first: string; last: string };
}

interface Row {
  file: File;
  meta: { name?: string; takenAtISO?: string; lat?: number; lng?: number };
  suggestions: PhotoMatchSuggestion[];
  url: string;
  select: HTMLSelectElement;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function mountGalleryImport(host: HTMLElement, opts: GalleryImportOptions): () => void {
  const root = el('div', 'gallery-import');
  const pick = el('button', 'btn-secondary', 'Add photos from your gallery');
  pick.type = 'button';
  const input = el('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.multiple = true;
  input.className = 'sr-only';
  const status = el('p', 'muted gallery-import__status');
  status.setAttribute('role', 'status');
  const list = el('ul', 'plain gallery-import__list');
  const confirm = el('button', 'btn-primary', 'Add these photos');
  confirm.type = 'button';
  confirm.hidden = true;
  root.append(pick, input, status, list, confirm);
  host.appendChild(root);

  let rows: Row[] = [];
  const urls: string[] = [];

  const canScan = !!(opts.library?.isSupported() && opts.tripId && opts.tripDates);
  const scannedAt = opts.tripId ? galleryScannedAt(opts.tripId) : null;
  if (canScan && !scannedAt) pick.textContent = 'Find my trip photos';
  else if (scannedAt) pick.textContent = 'Add more photos';

  function addRow(file: File, meta: Row['meta']): void {
    const suggestions = rankPhotoMatchSuggestions({ takenAtISO: meta.takenAtISO, lat: meta.lat, lng: meta.lng }, opts.days, opts.items).slice(0, 4);
    const url = URL.createObjectURL(file);
    urls.push(url);
    const li = el('li', 'gallery-import__row');
    const img = el('img');
    img.src = url;
    img.alt = '';
    const select = el('select');
    select.setAttribute('aria-label', 'Where does ' + (file.name || 'this photo') + ' belong?');
    for (const s of suggestions) {
      const o = el('option', undefined, s.item.title + (s.reasons.includes('time') && s.reasons.includes('location') ? ' \u00B7 time + place' : s.reasons.includes('location') ? ' \u00B7 place' : ' \u00B7 time'));
      o.value = s.item.id;
      select.appendChild(o);
    }
    const skip = el('option', undefined, 'Skip this photo');
    skip.value = '';
    select.appendChild(skip);
    select.value = suggestions[0]?.item.id ?? '';
    li.append(img, select);
    list.appendChild(li);
    rows.push({ file, meta, suggestions, url, select });
  }
  function finishReading(): void {
    const matched = rows.filter((r) => r.select.value !== '').length;
    status.textContent = matched + ' of ' + rows.length + ' matched to a place by time or position. Check the list, then add.';
    confirm.hidden = rows.length === 0;
  }

  // The one time scan: ask the system for access, list the trip's dates,
  // keep only photos that match a place, and show them for confirmation.
  async function scanLibrary(): Promise<void> {
    const lib = opts.library!;
    let said = '';
    const got = await askThenRun('photos', () => lib.requestAccess(), (line) => { said = line; });
    if (!got.ok) {
      status.textContent = (said || 'Photo access was not allowed.') + ' You can still choose photos by hand.';
      input.click();
      return;
    }
    const w = tripScanWindow(opts.tripDates!.first, opts.tripDates!.last);
    status.textContent = 'Looking through your trip dates\u2026';
    const assets = await lib.listBetween(w.from, w.to);
    rows = [];
    list.replaceChildren();
    let skipped = 0;
    for (const a of assets) {
      const fits = rankPhotoMatchSuggestions({ takenAtISO: a.takenAtISO, lat: a.lat, lng: a.lng }, opts.days, opts.items).length > 0;
      if (!fits) {
        skipped += 1;
        continue;
      }
      try {
        addRow(await a.getFile(), { name: a.name, takenAtISO: a.takenAtISO, lat: a.lat, lng: a.lng });
      } catch {
        skipped += 1;
      }
    }
    markGalleryScanned(opts.tripId!, new Date().toISOString());
    pick.textContent = 'Add more photos';
    finishReading();
    if (rows.length === 0) status.textContent = 'No photos from your trip dates matched a place. You can choose photos by hand.';
    else if (skipped) status.textContent += ' ' + skipped + ' others did not match any place and were left out.';
  }

  pick.addEventListener('click', () => {
    if (canScan && !galleryScannedAt(opts.tripId!)) void scanLibrary().catch(() => (status.textContent = 'Could not read your photos. You can choose them by hand.'));
    else input.click();
  });
  input.addEventListener('change', () => {
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (files.length === 0) return;
    status.textContent = 'Reading ' + files.length + (files.length === 1 ? ' photo' : ' photos') + '\u2026';
    list.replaceChildren();
    confirm.hidden = true;
    void (async () => {
      rows = [];
      for (const file of files) {
        let exif = {} as ReturnType<typeof readExif>;
        try {
          exif = readExif(new Uint8Array(await file.slice(0, 262144).arrayBuffer()));
        } catch {
          // No EXIF: the file's own date is the signal.
        }
        addRow(file, {
          name: file.name || undefined,
          takenAtISO: exif.takenAtISO ?? (file.lastModified > 0 ? formatLocalWallClockISO(file.lastModified) : undefined),
          lat: exif.lat,
          lng: exif.lng,
        });
      }
      finishReading();
    })();
  });

  confirm.addEventListener('click', () => {
    confirm.disabled = true;
    void (async () => {
      let added = 0;
      let failed = 0;
      for (const r of rows) {
        if (r.select.value === '') continue;
        try {
          await opts.attach(r.select.value, r.file, r.meta);
          added += 1;
        } catch {
          failed += 1;
        }
      }
      status.textContent =
        added + (added === 1 ? ' photo added.' : ' photos added.') +
        (failed ? ' ' + failed + ' could not be saved (unlock your documents first).' : '');
      list.replaceChildren();
      confirm.hidden = true;
      confirm.disabled = false;
      rows = [];
      if (added > 0) opts.onDone();
    })();
  });

  return () => {
    for (const u of urls) URL.revokeObjectURL(u);
    root.remove();
  };
}

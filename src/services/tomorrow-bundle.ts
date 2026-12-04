// Tomorrow pack offline bundle: the assembly and verification step
// behind the pack manifest (core/tomorrow-pack.ts).
//
// The pack says what tomorrow needs offline. This module makes that
// claim true, and checks it: for every ticket entry in the pack it
// finds the item's ticket document in the vault, and for every photo
// recorded against tomorrow's items it takes the photo record's vault
// document. Both already live on device (the vault is a local blob
// store; photo bytes ride in it too), so the bundle copies nothing. It
// assembles the ids and blob references into one record and VERIFIES
// each referenced blob actually opens from the vault. A reference that
// does not resolve, or a ticket with no document at all, lands in
// `missing`, and the manifest line says so plainly instead of claiming
// coverage the device does not have. A LOCKED vault (the state at app
// start) never aborts the bundle: its references land in `missing`
// with reason 'vault-locked', which the manifest line reports as not
// checked, never as lost. A blob whose check itself fails (decryption,
// I/O, corruption) lands with reason 'blob-unreadable' and is reported
// as could not be read, which is all the code honestly knows.

import type { TomorrowPack } from '../core/tomorrow-pack';
import type { VaultDocument, VaultService } from './vault';
import { VaultLockedError } from './vault-lock';
import type { PhotoRecord } from './photos';

export interface BundleMissing {
  kind: 'ticket' | 'photo';
  // The pack item (ticket) or photo record (photo) that wanted a blob.
  refId: string;
  label: string;
  // The vault document that was expected, or null when a ticket has no
  // document linked to it at all.
  documentId: string | null;
  // 'vault-locked' means the reference could not even be checked: the
  // vault is locked, so the document may exist and be intact. It is
  // kept distinct from 'blob-missing' (checked, and the bytes are not
  // there) so a locked vault is never reported as lost documents.
  // 'blob-unreadable' means the check itself failed (decryption, I/O,
  // corruption): the bytes may exist, but this check could not read
  // them, which is its own state, never reported as a loss either.
  reason: 'no-document' | 'blob-missing' | 'vault-locked' | 'blob-unreadable';
}

export interface TomorrowBundle {
  tripId: string;
  dayId: string;
  date: string;
  // Referenced vault document ids for tomorrow's tickets, in pack
  // order. Referenced, not saved: an id stays listed even when its blob
  // failed verification (it is then also named in `missing`). The
  // verified only list is savedTicketDocumentIds.
  ticketDocumentIds: string[];
  // Vault document ids whose ticket blob verified as present on device.
  savedTicketDocumentIds: string[];
  // Photo record ids bundled, in the order the photos service listed.
  photoIds: string[];
  // The referenced vault blob ids behind those photos (photo
  // vaultDocumentId), including any whose blob failed verification.
  // The verified only list is savedPhotoDocumentIds.
  photoDocumentIds: string[];
  // Vault document ids whose photo blob verified as present on device.
  savedPhotoDocumentIds: string[];
  // Counts of references whose blob verified as present on device.
  ticketsSaved: number;
  photosSaved: number;
  // Totals the manifest counts against: pack ticket entries, and photo
  // records for the day.
  ticketsTotal: number;
  photosTotal: number;
  missing: BundleMissing[];
  // True only when every ticket and photo reference verified.
  complete: boolean;
  // The one line the pack card shows, built by bundleManifestLine.
  manifestLine: string;
}

export interface PrepareTomorrowBundleInput {
  pack: TomorrowPack;
  tripId: string;
  vault: VaultService;
  // Photo records for the pack's day (listPhotosForDay, or the trip's
  // records filtered to the day). Records for other days are ignored.
  photos: readonly PhotoRecord[];
}

function plural(count: number, noun: string): string {
  return count + ' ' + noun + (count === 1 ? '' : 's');
}

// The manifest line the pack card shows. It claims "saved for offline"
// only for what verified; anything missing is named as a count of what
// is not saved, never smoothed over.
export function bundleManifestLine(bundle: Omit<TomorrowBundle, 'manifestLine'>): string {
  const { ticketsSaved, ticketsTotal, photosSaved, photosTotal, missing } = bundle;
  if (ticketsTotal === 0 && photosTotal === 0) {
    return 'No tickets or photos to save for tomorrow.';
  }
  const saved =
    plural(ticketsSaved, 'ticket') + ', ' + plural(photosSaved, 'photo') + ' saved for offline';
  if (missing.length === 0) return saved + '.';
  const parts: string[] = [];
  const missingTickets = missing.filter(
    (m) => m.kind === 'ticket' && (m.reason === 'no-document' || m.reason === 'blob-missing'),
  ).length;
  const missingPhotos = missing.filter(
    (m) => m.kind === 'photo' && (m.reason === 'no-document' || m.reason === 'blob-missing'),
  ).length;
  if (missingTickets > 0) parts.push(plural(missingTickets, 'ticket') + ' not saved');
  if (missingPhotos > 0) parts.push(plural(missingPhotos, 'photo') + ' not saved');
  const unreadableTickets = missing.filter((m) => m.kind === 'ticket' && m.reason === 'blob-unreadable').length;
  const unreadablePhotos = missing.filter((m) => m.kind === 'photo' && m.reason === 'blob-unreadable').length;
  if (unreadableTickets + unreadablePhotos > 0) {
    const unreadableParts: string[] = [];
    if (unreadableTickets > 0) unreadableParts.push(plural(unreadableTickets, 'ticket'));
    if (unreadablePhotos > 0) unreadableParts.push(plural(unreadablePhotos, 'photo'));
    parts.push(unreadableParts.join(', ') + ' could not be read');
  }
  const lockedTickets = missing.filter((m) => m.kind === 'ticket' && m.reason === 'vault-locked').length;
  const lockedPhotos = missing.filter((m) => m.kind === 'photo' && m.reason === 'vault-locked').length;
  if (lockedTickets + lockedPhotos > 0) {
    const lockedParts: string[] = [];
    if (lockedTickets > 0) lockedParts.push(plural(lockedTickets, 'ticket'));
    if (lockedPhotos > 0) lockedParts.push(plural(lockedPhotos, 'photo'));
    parts.push(lockedParts.join(', ') + ' in the locked vault, not checked');
  }
  return saved + '; ' + parts.join(', ') + '.';
}

type BlobCheck = 'present' | 'missing' | 'locked' | 'unreadable';

async function checkBlob(vault: VaultService, documentId: string): Promise<BlobCheck> {
  try {
    await vault.open(documentId);
    return 'present';
  } catch (err) {
    // A locked vault makes the blob inaccessible, not missing: keep
    // the two apart so the manifest never reports a locked document
    // as lost.
    if (err instanceof VaultLockedError) return 'locked';
    // The vault service's one proven absence signal: open reports a
    // document "not found" only when it is not there. Every other
    // failure (decryption, I/O, corruption, a programming error) says
    // nothing about whether the bytes exist, so it reads as
    // unreadable rather than as a loss.
    if (err instanceof Error && /not found/i.test(err.message)) return 'missing';
    return 'unreadable';
  }
}

function missingReason(check: Exclude<BlobCheck, 'present'>): BundleMissing['reason'] {
  switch (check) {
    case 'locked':
      return 'vault-locked';
    case 'unreadable':
      return 'blob-unreadable';
    default:
      return 'blob-missing';
  }
}

export async function prepareTomorrowBundle(
  input: PrepareTomorrowBundleInput,
): Promise<TomorrowBundle> {
  const { pack, tripId, vault } = input;
  const missing: BundleMissing[] = [];

  const ticketDocumentIds: string[] = [];
  const savedTicketDocumentIds: string[] = [];
  let ticketsSaved = 0;
  const ticketEntries = pack.entries.filter((e) => e.kind === 'ticket');
  for (const entry of ticketEntries) {
    let doc: VaultDocument | null;
    try {
      doc = await vault.documentForItem(tripId, entry.refId);
    } catch (err) {
      // A locked vault (the state at app start, before unlock) means
      // "no document available right now", not a failed bundle: the
      // Today render calls this unguarded, so it must resolve. Only
      // VaultLockedError is absorbed; any other error keeps its old
      // behavior and propagates.
      if (!(err instanceof VaultLockedError)) throw err;
      missing.push({
        kind: 'ticket',
        refId: entry.refId,
        label: entry.label,
        documentId: null,
        reason: 'vault-locked',
      });
      continue;
    }
    if (!doc) {
      missing.push({
        kind: 'ticket',
        refId: entry.refId,
        label: entry.label,
        documentId: null,
        reason: 'no-document',
      });
      continue;
    }
    ticketDocumentIds.push(doc.id);
    const check = await checkBlob(vault, doc.id);
    if (check === 'present') {
      ticketsSaved += 1;
      savedTicketDocumentIds.push(doc.id);
    } else {
      missing.push({
        kind: 'ticket',
        refId: entry.refId,
        label: entry.label,
        documentId: doc.id,
        reason: missingReason(check),
      });
    }
  }

  const dayPhotos = input.photos.filter((p) => p.dayId === pack.dayId && p.tripId === tripId);
  const photoIds: string[] = [];
  const photoDocumentIds: string[] = [];
  const savedPhotoDocumentIds: string[] = [];
  let photosSaved = 0;
  for (const photo of dayPhotos) {
    photoIds.push(photo.id);
    photoDocumentIds.push(photo.vaultDocumentId);
    const check = await checkBlob(vault, photo.vaultDocumentId);
    if (check === 'present') {
      photosSaved += 1;
      savedPhotoDocumentIds.push(photo.vaultDocumentId);
    } else {
      missing.push({
        kind: 'photo',
        refId: photo.id,
        label: photo.name,
        documentId: photo.vaultDocumentId,
        reason: missingReason(check),
      });
    }
  }

  const partial: Omit<TomorrowBundle, 'manifestLine'> = {
    tripId,
    dayId: pack.dayId,
    date: pack.date,
    ticketDocumentIds,
    savedTicketDocumentIds,
    photoIds,
    photoDocumentIds,
    savedPhotoDocumentIds,
    ticketsSaved,
    photosSaved,
    ticketsTotal: ticketEntries.length,
    photosTotal: dayPhotos.length,
    missing,
    complete: missing.length === 0,
  };
  return { ...partial, manifestLine: bundleManifestLine(partial) };
}

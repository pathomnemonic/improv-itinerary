// Photos downloaded for individual items (services/commons-photos.ts),
// held as blob URLs for the session so the day views can ask for one
// synchronously, the same way they ask the place ledger. Each entry
// carries the licence and credit read from Commons, so the existing
// photo credits list shows it like any ledger photo.

import type { LicenseLedgerEntry } from '../core/album';

let photos = new Map<string, LicenseLedgerEntry>();

export function setItemPhotos(next: Map<string, LicenseLedgerEntry>): void {
  for (const old of photos.values()) {
    if (old.imageRef.startsWith('blob:') && !([...next.values()].some((e) => e.imageRef === old.imageRef))) {
      try {
        URL.revokeObjectURL(old.imageRef);
      } catch {
        // A URL that cannot be revoked is harmless.
      }
    }
  }
  photos = next;
}

export function itemPhotoFor(itemId: string): LicenseLedgerEntry | null {
  return photos.get(itemId) ?? null;
}

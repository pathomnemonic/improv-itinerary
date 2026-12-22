// Reads a stop's own photos into object URLs for the detail view. Pulled out of
// app.ts (ruling R78-1) so its rules can be tested: a photo that cannot be read is
// skipped, never fatal; nothing is read where object URLs do not exist; and a
// caller that has gone stale gets every URL it was given revoked.
import type { OwnPhoto } from './expansion';

export interface OwnPhotoRecord {
  id: string;
  name: string;
  credit?: string;
  license?: string;
  sourceUrl?: string;
}

export async function readOwnPhotos<R extends OwnPhotoRecord>(
  records: readonly R[],
  open: (record: R) => Promise<Blob>,
): Promise<OwnPhoto[]> {
  const out: OwnPhoto[] = [];
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return out;
  for (const record of records) {
    try {
      const blob = await open(record);
      out.push({
        id: record.id,
        url: URL.createObjectURL(blob),
        name: record.name,
        ...(record.sourceUrl ? { credit: record.credit, license: record.license, sourceUrl: record.sourceUrl } : {}),
      });
    } catch {
      // A photo that cannot be read is skipped, never fatal.
    }
  }
  return out;
}

export function revokeOwnPhotos(photos: readonly OwnPhoto[]): void {
  for (const photo of photos) URL.revokeObjectURL(photo.url);
}

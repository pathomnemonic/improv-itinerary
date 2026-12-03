// Text my coordinates (ideal form round 1, proposal 17): compose the
// one message a traveler in trouble sends from the Essentials screen:
// the latitude and longitude exactly as the locate interface reported
// them, plus the trip's current or next anchor (its name, and its
// stored address when one exists) so the person receiving it knows
// where the traveler is headed, not only where they are.
//
// Pure and offline: no network calls, no geocoding, no rounding or
// reformatting of the fix beyond how the number prints. No fix means
// no message at all (null): this module never composes coordinates
// it does not have, and never substitutes a catalog place's
// coordinates for a measured position.

import type { Item } from './types';
import { isValidPoint, type GeoPoint } from './location-line';

export interface WhereAmIAnchor {
  /** The anchor's name, as stored (the item's title). */
  name: string;
  /** The anchor's stored address, or null when it carries none. */
  address: string | null;
}

/**
 * The anchor a where am I message names: an item's title, plus its
 * booking's stored address when the booking carries one. Null when
 * there is no item, or its title is blank.
 */
export function whereAmIAnchorForItem(item: Item | null | undefined): WhereAmIAnchor | null {
  if (!item) return null;
  const name = item.title.trim();
  if (!name) return null;
  const stored = item.booking?.address?.trim() ?? '';
  return { name, address: stored === '' ? null : stored };
}

export const WHERE_AM_I_STRINGS = {
  /** Shown when the locate interface reports no position. */
  noFix: 'No location fix yet',
  message: (coords: string, anchor: WhereAmIAnchor | null): string =>
    'My location: ' +
    coords +
    (anchor
      ? '. Anchor: ' + anchor.name + (anchor.address ? ', ' + anchor.address : '') + '.'
      : '.'),
};

/**
 * The message body, or null when there is no honest message to send:
 * the fix is absent or not a valid point. Coordinates print exactly
 * as reported by the locate interface.
 */
export function composeWhereAmIMessage(
  fix: GeoPoint | null | undefined,
  anchor: WhereAmIAnchor | null,
): string | null {
  if (!isValidPoint(fix)) return null;
  return WHERE_AM_I_STRINGS.message(fix.lat + ', ' + fix.lng, anchor);
}

/** The sms: link that opens the traveler's messages app on the body. */
export function whereAmISmsUrl(message: string): string {
  return 'sms:?&body=' + encodeURIComponent(message);
}

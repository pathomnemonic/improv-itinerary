// Which way a move between tabs goes, so the screen change can slide the
// way the tab bar points: toward a later tab slides in from the right,
// toward an earlier tab from the left. Anything that is not a tab-to-tab
// move keeps the plain fade.

const TAB_SUFFIXES = ['/today', '', '/kit', '/highlights', '/trip'] as const;

/** Pure: the tab index for a route hash like "#/trip/abc/kit", or -1. */
export function tabIndexForHash(hash: string): number {
  const m = /^#\/trip\/([^/]+)(\/[^/]*)?$/.exec(hash);
  if (!m) return -1;
  return TAB_SUFFIXES.indexOf((m[2] ?? '') as (typeof TAB_SUFFIXES)[number]);
}

export type NavDirection = 'fwd' | 'back' | 'none';

export function navDirection(fromHash: string, toHash: string): NavDirection {
  const a = tabIndexForHash(fromHash);
  const b = tabIndexForHash(toHash);
  if (a < 0 || b < 0 || a === b) return 'none';
  // Only a move within the same trip slides.
  const tripOf = (h: string): string => h.split('/')[2] ?? '';
  if (tripOf(fromHash) !== tripOf(toHash)) return 'none';
  return b > a ? 'fwd' : 'back';
}

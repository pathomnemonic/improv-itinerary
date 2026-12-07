// Collapsing a day on the Itinerary: swipe up on its header to fold it to the
// title row, swipe down to open it again. The button on the header is the
// mouse and keyboard way.
export const DAY_COLLAPSE_PX = 48;

export function dayCollapseDirection(dy: number): 'collapse' | 'expand' | null {
  if (dy <= -DAY_COLLAPSE_PX) return 'collapse';
  if (dy >= DAY_COLLAPSE_PX) return 'expand';
  return null;
}

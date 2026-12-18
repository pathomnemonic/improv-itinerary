/**
 * Chrome restoration: ensures the full app shell (tab bar, header,
 * main content) is present after any flow that takes the traveller
 * away from the main UI and brings them back.
 *
 * The mechanism: mobile browsers can throttle or abort large DOM
 * writes when the app was recently backgrounded. When several
 * events fire at once on return (deep link, auth state change,
 * visibility change, online), overlapping render() calls can each
 * bail via the renderSeq staleness check, leaving the DOM in a
 * partial state — typically a skeleton with no tab bar. The fix is
 * a debounced restore that fires after the storm of events settles,
 * giving the browser a
 *
 * frame to finish its resumption housekeeping before the final
 * render writes the DOM.
 *
 * Every flow that leaves the main UI is listed in the class
 * inventory below and covered by the listeners wired in
 * wireResumeListeners.
 */

/**
 * Whether the tab bar or another expected chrome element is
 * present in the given root. A missing tab bar on a route that
 * should carry one is the signal that chrome was lost.
 */
export function chromeIntact(root: HTMLElement): boolean {
  // The tab bar is the most visible chrome element. Routes that
  // do not carry one (home, settings, onboarding, share views,
  // family links, location links, the builder, the glance page,
  // the startup flow, the traveler setup, the day snapshot, and
  // the navigate view) are identified by the absence of both the
  // tab bar spacer AND the route-specific header or main content.
  // For those routes, chrome is intact when the root has any
  // meaningful content at all (not just a skeleton).
  const hasTabBar = root.querySelector('.tab-bar') !== null;
  if (hasTabBar) return true;

  // Routes without a tab bar: check that the root has rendered
  // content beyond a bare skeleton.
  const hasHeader = root.querySelector('header') !== null;
  const hasMain = root.querySelector('main') !== null;
  const hasCard = root.querySelector('.card') !== null;
  return hasHeader || hasMain || hasCard;
}

/**
 * Routes that carry a tab bar: any hash starting with #/trip/
 * and not one of the tab-bar-free sub-routes.
 */
export function routeExpectsTabBar(hash: string): boolean {
  const path = hash.replace(/^#\/?/, '');
  if (!path.startsWith('trip/')) return false;
  const parts = path.split('/').filter(Boolean);
  // trip/<id>/go/<item> (navigate) and trip/<id>/family have no tab bar.
  if (parts[2] === 'go') return false;
  if (parts[2] === 'family') return false;
  if (parts[2] === 'arrive') return false;
  return true;
}

/**
 * Debounce token for chrome restoration: only the latest
 * scheduled restore runs.
 */
export type RestoreHandle = ReturnType<typeof setTimeout> | null;

/**
 * The delay before the restore render fires, in ms. Long enough
 * for overlapping resume events to coalesce and for the browser
 * to finish its own resumption, short enough that the traveller
 * never sees the broken state for more than a blink.
 */
export const RESTORE_DELAY_MS = 100;

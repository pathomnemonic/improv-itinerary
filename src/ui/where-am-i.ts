// Text my coordinates view for the Essentials screen: one action
// that opens an sms: link carrying the composed where am I message
// (core/where-am-i.ts). The fix comes through the locate interface
// the caller supplies (the same currentPosition seam the Today
// location line consumes). Until a fix exists the action is a
// disabled button; when the locate interface reports none, the
// honest state is shown instead: "No location fix yet", and no sms:
// link is ever rendered without a real fix behind it. The no fix
// state carries a retry, since a failed fix is often momentary.
// Framework free; all text is written with textContent, never
// innerHTML.

import {
  composeWhereAmIMessage,
  whereAmISmsUrl,
  WHERE_AM_I_STRINGS,
  type WhereAmIAnchor,
} from '../core/where-am-i';
import type { GeoPoint } from '../core/location-line';

export const WHERE_AM_I_UI_STRINGS = {
  heading: 'Text my coordinates',
  action: 'Text my coordinates',
  checking: 'Finding your location…',
  noFix: WHERE_AM_I_STRINGS.noFix,
  retry: 'Try again',
};

const S = WHERE_AM_I_UI_STRINGS;

export interface WhereAmIOptions {
  /** The locate seam: resolves the measured position, or null. */
  getFix: () => Promise<GeoPoint | null>;
  /** The trip's current or next anchor, or null when there is none. */
  anchor: WhereAmIAnchor | null;
}

export interface WhereAmIHandle {
  destroy: () => void;
}

export function mount(
  container: HTMLElement,
  options: WhereAmIOptions,
): WhereAmIHandle {
  const root = document.createElement('section');
  root.className = 'where-am-i';
  root.setAttribute('aria-label', S.heading);
  const body = document.createElement('div');
  root.appendChild(body);
  container.appendChild(root);
  let destroyed = false;

  function showPending(): void {
    body.replaceChildren();
    const button = document.createElement('button');
    button.className = 'btn-primary where-am-i__action';
    button.setAttribute('type', 'button');
    button.disabled = true;
    button.textContent = S.action;
    const status = document.createElement('p');
    status.className = 'where-am-i__status';
    status.textContent = S.checking;
    body.append(button, status);
  }

  function showNoFix(): void {
    body.replaceChildren();
    const status = document.createElement('p');
    status.className = 'where-am-i__status where-am-i__status--no-fix';
    status.textContent = S.noFix;
    // A failed fix is often momentary (indoors, cold start), and this
    // is the feature a lost traveler reaches for: offer a retry in
    // place instead of leaving the no fix state standing until the
    // traveler navigates away and back (code review pass 3, slice
    // 15, finding 9).
    const retry = document.createElement('button');
    retry.className = 'btn-secondary where-am-i__retry';
    retry.setAttribute('type', 'button');
    retry.textContent = S.retry;
    retry.addEventListener('click', () => {
      void attempt();
    });
    body.append(status, retry);
  }

  function showLink(message: string): void {
    body.replaceChildren();
    const link = document.createElement('a');
    link.className = 'btn-primary where-am-i__action';
    link.setAttribute('href', whereAmISmsUrl(message));
    link.textContent = S.action;
    body.appendChild(link);
  }

  async function attempt(): Promise<void> {
    showPending();
    let fix: GeoPoint | null = null;
    try {
      fix = await options.getFix();
    } catch {
      fix = null;
    }
    if (destroyed) return;
    const message = composeWhereAmIMessage(fix, options.anchor);
    if (message === null) showNoFix();
    else showLink(message);
  }

  void attempt();

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      root.remove();
    },
  };
}

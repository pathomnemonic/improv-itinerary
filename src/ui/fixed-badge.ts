// The one Fixed treatment (iteration 9, set J judging). Fixed used
// to wear three forms across the app: an uppercase lock badge on
// the startup flight card, plain kind text on the journey stop
// cards, and a word buried inside the plain list's sub lines. The
// settled form is the bookings' own: the lock mark beside the word
// Fixed, at label type, in the surface's kind text color where the
// surface colors by kind. Every surface that marks an item Fixed
// renders this badge and nothing else: the Plan day card, the
// plain list, and the Journey view. A qualifier the item carries
// (the lead of its notes, "Timed ticket" and its kin) is never
// folded into the badge; it follows the badge as plain text,
// through each surface's ordinary notes rendering.

export const FIXED_BADGE_CLASS = 'fixed-badge';
export const FIXED_LABEL = 'Fixed';
/** What the lock stands for, shown in the small popup on a tap or click. */
export const FIXED_TIP = 'Fixed: this is booked or set, so the app never moves it on its own.';

const LOCK_PATH = 'M3.5 5.5 V4 a2.5 2.5 0 0 1 5 0 v1.5';

/** The badge as an HTML string, for the string renderers (Plan). */
export function fixedBadgeHtml(opts: { inSummary?: boolean } = {}): string {
  // Inside a <summary> the badge cannot be its own button (a control nested in a control);
  // it reads as plain text there and the row's own toggle stays the one control.
  const control = opts.inSummary
    ? ' data-tip="' + FIXED_TIP + '"'
    : ' role="button" tabindex="0" data-tip="' + FIXED_TIP + '" aria-label="' + FIXED_LABEL + '. Tap for what it means"';
  return (
    '<span class="' +
    FIXED_BADGE_CLASS +
    '"' + control + '><svg class="fixed-badge__lock" viewBox="0 0 12 12" aria-hidden="true"><path d="' +
    LOCK_PATH +
    '" fill="none" stroke="currentColor" stroke-width="1.4"/><rect x="2.2" y="5.2" width="7.6" height="5.6" rx="1.2" fill="currentColor"/></svg>' +
    '<span class="visually-hidden">' +
    FIXED_LABEL +
    '</span></span>'
  );
}

/** The badge as an element, for the DOM renderers (journey, day list). */
export function fixedBadgeElement(): HTMLElement {
  const NS = 'http://www.w3.org/2000/svg';
  const badge = document.createElement('span');
  badge.className = FIXED_BADGE_CLASS;
  badge.setAttribute('role', 'button');
  badge.setAttribute('tabindex', '0');
  badge.setAttribute('data-tip', FIXED_TIP);
  badge.setAttribute('aria-label', FIXED_LABEL + '. Tap for what it means');
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 12 12');
  svg.setAttribute('class', 'fixed-badge__lock');
  svg.setAttribute('aria-hidden', 'true');
  const shackle = document.createElementNS(NS, 'path');
  shackle.setAttribute('d', LOCK_PATH);
  shackle.setAttribute('fill', 'none');
  shackle.setAttribute('stroke', 'currentColor');
  shackle.setAttribute('stroke-width', '1.4');
  const bodyRect = document.createElementNS(NS, 'rect');
  bodyRect.setAttribute('x', '2.2');
  bodyRect.setAttribute('y', '5.2');
  bodyRect.setAttribute('width', '7.6');
  bodyRect.setAttribute('height', '5.6');
  bodyRect.setAttribute('rx', '1.2');
  bodyRect.setAttribute('fill', 'currentColor');
  svg.append(shackle, bodyRect);
  badge.appendChild(svg);
  const word = document.createElement('span');
  word.className = 'visually-hidden';
  word.textContent = FIXED_LABEL;
  badge.appendChild(word);
  return badge;
}

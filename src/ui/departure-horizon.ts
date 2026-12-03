// Departure horizon bar: the render shell over
// core/departure-horizon.ts. Framework free, all text through
// textContent (the stop title is user content). The bar sits at the
// top of the day view; its fill width and color come straight from
// the core result's continuous interpolation, so between renders
// the CSS transition carries the growth smoothly rather than in
// steps. The pulse is an opacity oscillation at the core's period;
// prefers-reduced-motion stills it entirely, and the words and the
// fill length carry the meaning without it.
//
// Two layouts, both chosen by the core result, never here: the bar
// (a single strip; the timed and overdue states) and the block (the
// unknown state: a compact wrapping block whose status and reason
// lines wrap instead of clipping, with its action as a full size
// button inside the block). The block is the only surface for the
// unknown departure state; the large alert card that used to repeat
// it on Today is gone.
//
// Announcements: a visually hidden live region speaks when the
// phase itself changes (into hot, overdue, or unknown), never a
// per minute countdown, the same discipline as the Next card. Two
// refinements from code pass round 2, slice 2: a first render that
// is already overdue or unknown announces too (the bar's root is
// not focusable, so a screen reader traveler who never lands on
// it would otherwise hear nothing about a departure already
// missed), and an urgent phase resolving to cool or warm speaks
// the new phase's words as an all clear, so a traveler who heard
// "overdue" also hears the recovery. When a reannouncement would
// repeat the exact text the region already holds, the region is
// cleared first and then set, so the assignment is a real change
// and not a no op write of an identical string.

import {
  departureHorizon,
  type HorizonAction,
  type HorizonInput,
  type HorizonPhase,
  type HorizonResult,
} from '../core/departure-horizon';

export interface HorizonOptions extends HorizonInput {
  /** Called when the traveler taps the bar's offered action. */
  onAction?: (action: Exclude<HorizonAction, null>) => void;
}

export interface HorizonHandle {
  update: (next: HorizonOptions) => void;
  destroy: () => void;
}

/** Phases that count as urgent: their arrival is announced. */
function isUrgentPhase(phase: HorizonPhase): boolean {
  return phase === 'hot' || phase === 'overdue' || phase === 'unknown';
}

/**
 * Whether a phase change is worth a screen reader announcement:
 * arriving at an urgent phase, or leaving one for the calm of
 * cool or warm (the all clear). Resolving into dormant stays
 * silent: the bar has gone quiet because the moment passed or
 * the stop started, and the dormant result carries no words to
 * speak. Same phase is never a change.
 */
export function shouldAnnouncePhase(
  prev: HorizonPhase | null,
  next: HorizonPhase,
): boolean {
  if (prev === next) return false;
  if (isUrgentPhase(next)) return true;
  return (
    prev !== null &&
    isUrgentPhase(prev) &&
    (next === 'cool' || next === 'warm')
  );
}

export function mount(container: HTMLElement, options: HorizonOptions): HorizonHandle {
  let state: HorizonOptions = { ...options };
  const root = document.createElement('div');
  root.className = 'horizon';
  // The root carries the bar's accessible name (the core's
  // ariaLabel, set on every render). A name on a plain div is
  // not exposed to assistive technology, so the root takes the
  // group role, which carries a name without becoming a landmark
  // and without hiding the action buttons inside it.
  root.setAttribute('role', 'group');
  const fill = document.createElement('div');
  fill.className = 'horizon__fill';
  const label = document.createElement('span');
  label.className = 'horizon__label';
  const detail = document.createElement('span');
  detail.className = 'horizon__detail';
  const actions = document.createElement('span');
  actions.className = 'horizon__actions';
  const announcer = document.createElement('span');
  announcer.className = 'horizon__announcer';
  announcer.setAttribute('role', 'status');
  announcer.setAttribute('aria-live', 'polite');
  announcer.style.position = 'absolute';
  announcer.style.width = '1px';
  announcer.style.height = '1px';
  announcer.style.overflow = 'hidden';
  announcer.style.clipPath = 'inset(50%)';
  announcer.style.whiteSpace = 'nowrap';
  fill.append(label, detail, actions);
  root.append(fill, announcer);
  container.appendChild(root);
  let destroyed = false;
  let lastPhase: HorizonPhase | null = null;
  let firstRender = true;

  // The action buttons are pooled by the action they dispatch and
  // created once: a per minute render with an unchanged action set
  // must not destroy the node a keyboard or assistive technology
  // user is focused on. The click closures read the current state,
  // so a pooled button never goes stale, and destroy removes the
  // listeners explicitly so their lifetime is the mount's.
  interface PooledButton {
    btn: HTMLButtonElement;
    onClick: () => void;
  }
  const buttonPool = new Map<Exclude<HorizonAction, null>, PooledButton>();
  let renderedButtons: HTMLButtonElement[] = [];

  function actionButton(
    text: string,
    action: Exclude<HorizonAction, null>,
  ): HTMLButtonElement {
    const pooled = buttonPool.get(action);
    if (pooled) return pooled.btn;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'horizon__action';
    btn.textContent = text;
    const onClick = () => {
      state.onAction?.(action);
    };
    btn.addEventListener('click', onClick);
    buttonPool.set(action, { btn, onClick });
    return btn;
  }

  /** The buttons a result's action calls for, in display order. */
  function buttonsFor(action: HorizonAction): HTMLButtonElement[] {
    if (action === 'check-travel-time') {
      return [actionButton('Check the travel time', 'check-travel-time')];
    }
    if (action === 'skip') {
      return [
        actionButton('Skip this stop', 'skip'),
        actionButton('Work it out again', 'recalculate'),
      ];
    }
    return [];
  }

  function renderActions(action: HorizonAction): void {
    const next = buttonsFor(action);
    const unchanged =
      next.length === renderedButtons.length &&
      next.every((btn, i) => btn === renderedButtons[i]);
    if (unchanged) return;
    actions.replaceChildren(...next);
    renderedButtons = next;
  }

  /**
   * Speak a label through the live region. When the region
   * already holds the exact text (an urgent phase left and
   * returned with identical words), clear it first so the set is
   * a genuine change; a plain assignment of the identical string
   * can be read as no change at all and never reannounced.
   */
  function announce(text: string): void {
    if (announcer.textContent === text) announcer.textContent = '';
    announcer.textContent = text;
  }

  function render(): void {
    if (destroyed) return;
    const result: HorizonResult = departureHorizon(state);
    const isBlock = result.layout === 'block';
    root.dataset.phase = result.phase;
    root.setAttribute('aria-label', result.ariaLabel);
    // The bar takes the core's track height; the block sizes to
    // its wrapped content, so no fixed height is applied to it.
    root.style.height = isBlock ? '' : result.heightPx + 'px';
    root.className =
      'horizon horizon--' + result.phase + (isBlock ? ' horizon--block' : '');
    fill.style.width = result.widthPercent + '%';
    fill.style.background =
      'hsl(' +
      Math.round(result.hue) +
      ' ' +
      Math.round(result.saturation) +
      '% ' +
      Math.round(result.lightness) +
      '%)';
    fill.style.animationDuration =
      result.pulseSeconds !== null ? result.pulseSeconds + 's' : '';
    fill.className =
      'horizon__fill' +
      (result.pulseSeconds !== null ? ' horizon__fill--pulse' : '') +
      (isBlock ? ' horizon__fill--block' : '');
    // Text treatment at the dark end of the fill scale (accessibility
    // iteration 9, confirmed by measurement). The label and detail
    // words sit on the fill, whose color the core interpolates. The
    // stylesheet's dark ink (#1f1a2e) holds 4.5 to 1 or better
    // against every interpolated fill except the overdue fill
    // (hsl 0 70% 42%), where it measures 2.59 to 1 for the label and
    // 2.22 to 1 for the detail at its stylesheet opacity of 0.75:
    // both fail WCAG AA for this caption size text. The overdue
    // words therefore ride in white at full opacity, which measures
    // 6.52 to 1 on that fill. The hot end of the interpolation is
    // the detail's other failure: blended at 0.75 opacity it falls
    // to 3.37 to 1 at the endpoint, while the same ink at full
    // opacity holds 4.56 to 1 or better across the whole hot range,
    // so the hot detail renders at full opacity. Every other phase
    // clears the floor as styled and is left untouched. Inline
    // styles are set on every render, so a phase change restores
    // the stylesheet treatment exactly.
    label.style.color = result.phase === 'overdue' ? '#ffffff' : '';
    detail.style.color = result.phase === 'overdue' ? '#ffffff' : '';
    detail.style.opacity =
      result.phase === 'overdue' || result.phase === 'hot' ? '1' : '';
    label.textContent = result.label;
    detail.textContent = result.detail ?? '';
    renderActions(result.action);
    // The first render seeds the announcer's memory silently, the
    // Next card's rule: the traveler just opened the view and is
    // reading the bar itself. The one exception is a departure
    // already missed or unknowable on arrival (overdue or
    // unknown): the bar is not focusable, so without an
    // announcement a screen reader traveler may never learn of
    // it. Those two phases announce on the first render too.
    if (firstRender) {
      firstRender = false;
      if (result.phase === 'overdue' || result.phase === 'unknown') {
        announce(result.ariaLabel);
      }
    } else if (shouldAnnouncePhase(lastPhase, result.phase)) {
      announce(result.ariaLabel);
    }
    lastPhase = result.phase;
  }

  render();
  return {
    update(next) {
      if (destroyed) return;
      state = { ...next };
      render();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      for (const { btn, onClick } of buttonPool.values()) {
        btn.removeEventListener('click', onClick);
      }
      buttonPool.clear();
      renderedButtons = [];
      root.remove();
    },
  };
}

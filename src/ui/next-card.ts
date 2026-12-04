// Next card: a self contained leave by card. Framework free. All text
// is written with textContent, never innerHTML, because the item title is
// user content on shared trips.
//
// Not mounted on Today since iteration 6, leg A: the card repeated
// the departure horizon's state as a large alert (set G frame 17),
// so the horizon is now the single departure surface and Today no
// longer renders this card. The module and its tests remain; only
// nextCardBreakdownFor is still imported by app.ts, for the shared
// cushion figure.
//
// The card answers one question: what do I do next, and when do I leave.
// Its biggest element is the leave by time. It carries at most five text
// elements: the action line, the state line, the leave by time, the
// destination (title, with the start time folded in when a location line
// takes the sub line), and one sub line.
//
// State rules (nextState, pure and unit tested):
// - No next item, or the item is already done: 'done'. The card labels
//   this "Nothing scheduled next": a completed next item is a selection
//   artifact, not proof the day is over, and neither is an empty slot.
// - 'started': the item's start time has passed (nowMin >= startMin)
//   and the item is not done. minutes is the whole minutes elapsed
//   since the start. This state means only that the start time has
//   passed; it does NOT mean the traveler has arrived. The card never
//   claims presence: position is not measured here, so the label is
//   "Started N min ago". 'started' has no time cap and wins over
//   'late' for as long as this item is the next item: once the thing
//   has begun, counting up minutes against a leave by time that only
//   mattered before it began is noise, and the number would grow
//   without limit.
// - Otherwise the state is measured against a reference time: the leave
//   by time when it is known, and the item's start time when the travel
//   time is unknown (leaveByMin === null). Falling back to the start is
//   a state reference only; the card still displays the leave by time
//   itself as unknown, never as the start time or as zero.
//   nowMin < reference: 'leave-in', minutes = reference - nowMin.
//   nowMin === reference: 'leave-now', minutes = 0.
//   nowMin > reference: 'late', minutes = nowMin - reference.
// - An item with neither a start nor a leave by time is 'untimed': it
//   has no clock pressure, and the card shows the destination and
//   "Any time" with no countdown line and no leave by line.
// - When the travel time is unknown (leaveByMin === null) the state is
//   measured against the start, and the words say so (accessibility
//   audit): before the start the line reads "Starts in N min", after it
//   "Scheduled start was N min ago". At the exact reference minute, when
//   leaveByKnown is true the card says "Leave now"; when leaveByKnown
//   is false the card says "Happening now, per the plan", so it never
//   issues a leave instruction against a leave by time nobody computed.
//   The card never claims the traveler
//   is running late against a leave by time nobody computed.
// - Announcements: the visible state line is plain text. A separate
//   visually hidden live region announces state CHANGES only, so a
//   screen reader is not read a new countdown every minute.
//
// The location line is caller supplied. When locationIsInferred is true
// the position came from the plan (the last planned stop), not from a
// measured fix, and the line is labelled as plan based so the traveler
// never mistakes a guess for a measurement.

import type { Item } from '../core/types';
import { durationWords, minutesToLabel, minutesToLabelRelative } from '../core/time';
import {
  allInLeaveByBreakdown,
  placeQueryFor,
  type LeaveByBreakdown,
  type Pacing,
} from '../core/leaveby';

/**
 * The why line under the Next card's leave by time when the travel
 * time is unverified: states plainly that the travel time is not yet
 * verified and names the buffer the app adds, without calling the
 * open gap a cushion. The full sourced breakdown stays one tap away
 * on the leg card. A travel figure is never invented here.
 */
export function nextCardCushionLine(breakdown: LeaveByBreakdown): string {
  return (
    'Travel time is not yet verified. A buffer of ' +
    durationWords(breakdown.bufferMin) +
    ' is added.'
  );
}

export function nextCardWhyLine(
  breakdown: LeaveByBreakdown | null | undefined,
  leaveByMin: number | null,
): string | null {
  if (!breakdown || leaveByMin === null) return null;
  if (breakdown.travelMin === null) {
    return (
      'Travel time is not yet verified. A buffer of ' +
      durationWords(breakdown.bufferMin) +
      ' is added.'
    );
  }
  return (
    durationWords(breakdown.travelMin) +
    ' to get there, plus ' +
    durationWords(breakdown.bufferMin) +
    ' of cushion.'
  );
}

/**
 * The Next card's breakdown for one stop: buffer only (the card's
 * leave by derivation carries no travel figure, so travelMin is null
 * and the travel label states unknown). A non null leaveByBufferMin
 * only proves a buffer is set for this stop: the parser auto assigns
 * 120 to parsed flights and startup auto assigns 120 to startup
 * created flights, so the basis wording is neutral and never claims
 * the traveler set it.
 */
export function nextCardBreakdownFor(
  next: Item,
  pacing: Pacing,
  defaultBufferMin: number,
): LeaveByBreakdown {
  // The breakdown is built by the one all in lead derivation in
  // core/leaveby.ts (allInLeaveByBreakdown), the same derivation the
  // leg card's leave by comes from, so the two surfaces state the
  // same components for the same stop.
  return allInLeaveByBreakdown(next, defaultBufferMin, pacing);
}

/**
 * The flight essentials line for the Up Next card (UI phase 3): when
 * the next stop is a flight, the card face carries the flight number,
 * the route, the seat, and the booking reference at a glance, so the
 * traveler never opens the detail just to answer "which flight, which
 * seat". Fields the booking does not carry are simply absent; nothing
 * is invented. Null for any non flight next stop.
 */
export function nextCardFlightLine(next: Item): string | null {
  const b = next.booking;
  if (!b || b.subtype !== 'flight') return null;
  const parts: string[] = [];
  const flight = [b.carrier, b.flightNumber]
    .filter((p): p is string => typeof p === 'string' && p !== '')
    .join(' ');
  if (flight !== '') parts.push(flight);
  // An unresolved city is stored as '' (resolveFlightCity's distrust
  // signal), not null, so the fallback to the airport code must treat
  // '' as missing too: ?? alone suppressed the whole route line
  // (pass 3, slice 26).
  const from = b.fromCity || b.fromCode;
  const to = b.toCity || b.toCode;
  if (from && to) parts.push(from + ' → ' + to);
  if (b.seat) parts.push('Seat ' + b.seat);
  if (b.reference) parts.push('Ref ' + b.reference);
  return parts.length > 0 ? parts.join(' · ') : null;
}

export const NEXT_CARD_STRINGS = {
  heading: 'Up next',
  moveTo: (place: string) => 'Leave for ' + place,
  moveToItem: 'Leave for your next stop',
  leaveByLabel: 'Leave by',
  leaveByUnknown: 'Leave by unknown',
  checkTravelTime: 'Check the travel time',
  // "No set time" (iteration 8), the app's one phrase for an
  // untimed item; "Any time" read as the place's availability.
  anyTime: 'No set time',
  starts: (label: string) => 'Starts ' + label,
  started: (label: string) => 'Started ' + label,
  planBasedSuffix: ' (from your plan, not your live location)',
  nothingNext: 'Nothing scheduled next',
  // Durations spelled in words (iteration 8), the one system.
  leaveIn: (minutes: number) => 'Leave in ' + durationWords(minutes),
  leaveNow: 'Leave now',
  late: (minutes: number) => 'You are running ' + durationWords(minutes) + ' late',
  startedAgo: (minutes: number) => 'Started ' + durationWords(minutes) + ' ago',
  startsIn: (minutes: number) => 'Starts in ' + durationWords(minutes),
  startWasAgo: (minutes: number) =>
    'Scheduled start was ' + durationWords(minutes) + ' ago',
  happeningNow: 'Happening now, per the plan',
};

const S = NEXT_CARD_STRINGS;

export type NextStateKind = 'leave-in' | 'leave-now' | 'late' | 'started' | 'untimed' | 'done';

export interface NextState {
  kind: NextStateKind;
  minutes: number;
}

export function nextState(
  next: Item | null,
  leaveByMin: number | null,
  nowMin: number,
): NextState {
  if (next === null || next.status === 'done') {
    return { kind: 'done', minutes: 0 };
  }
  const start = next.startMin;
  // Once the start has passed, the state is 'started' for as long as
  // this item is the caller's next item. Never 'late': lateness is
  // measured against a leave by that only matters before the thing
  // begins. Minutes are whole: a fractional nowMin (callers may pass
  // one) floors here instead of printing raw.
  if (start !== null && nowMin >= start) {
    return { kind: 'started', minutes: Math.floor(nowMin - start) };
  }
  const reference = leaveByMin ?? start;
  if (reference === null) {
    return { kind: 'untimed', minutes: 0 };
  }
  // Whole minutes throughout, and 'leave-now' covers the whole minute
  // around the reference instead of requiring an exact equality a
  // fractional nowMin would almost never hit.
  const diff = reference - nowMin;
  if (diff >= 1) {
    return { kind: 'leave-in', minutes: Math.ceil(diff) };
  }
  if (diff > -1) {
    return { kind: 'leave-now', minutes: 0 };
  }
  return { kind: 'late', minutes: Math.floor(-diff) };
}

/**
 * The card's text color, set explicitly (accessibility audit). The
 * settled mockups carry cream words on a deep brick red; this cream
 * passes 4.5:1 at both ends of that gradient (about 4.6 and 5.9),
 * pinned by tests against the journey module's contrastRatio. The
 * earlier pink gradient (#ff7a59 to #ff5a76) forced near black text
 * and read as a different, flatter card.
 */
export const NEXT_CARD_TEXT_COLOR = '#fff4e2';

/**
 * The state line's words. leaveByKnown says whether the state was
 * measured against a real leave by time or only against the item's
 * start; the wording names its reference instead of borrowing the
 * leave by vocabulary for a start time.
 */
export function nextStateText(s: NextState, leaveByKnown: boolean): string {
  switch (s.kind) {
    case 'leave-in':
      return leaveByKnown ? S.leaveIn(s.minutes) : S.startsIn(s.minutes);
    case 'leave-now':
      return leaveByKnown ? S.leaveNow : S.happeningNow;
    case 'late':
      return leaveByKnown ? S.late(s.minutes) : S.startWasAgo(s.minutes);
    case 'started':
      return S.startedAgo(s.minutes);
    case 'untimed':
      return '';
    case 'done':
      return S.nothingNext;
  }
}

/** The live region speaks only when the state kind itself changes. */
export function shouldAnnounceState(
  prev: NextStateKind | null,
  next: NextStateKind,
): boolean {
  return prev !== next;
}

export interface NextCardOptions {
  next: Item | null;
  /** Minutes after local midnight, or null when the travel time is unknown. */
  leaveByMin: number | null;
  /**
   * Optional: the breakdown behind the leave by time, shown as one
   * quiet why line under it. Omit when the caller has no breakdown;
   * the card then renders exactly as before.
   */
  leaveByBreakdown?: LeaveByBreakdown | null;
  nowMin: number;
  /** Caller supplied location line, e.g. "Based on where you are: 12 min away". */
  locationLine?: string;
  /** True when the location was inferred from the plan, not measured. */
  locationIsInferred?: boolean;
  /**
   * Optional: builds a directions URL for a place query, turning the
   * action line into a one tap link. Only https URLs are honored; the
   * place text is shared trip user content, so anything else renders
   * as plain text.
   */
  directionsUrl?: (place: string) => string;
  /**
   * The active nextCard variant id (src/ui/variants.ts). 'standard'
   * is the settled default and renders exactly as before; the id is
   * carried on the root as a data attribute so a second variant
   * implementation can branch on it without changing callers.
   */
  variant?: string;
}

export interface NextCardHandle {
  update: (next: NextCardOptions) => void;
  destroy: () => void;
}

function toggleClass(el: HTMLElement, cls: string, force: boolean): void {
  const anyEl = el as unknown as {
    classList?: { toggle: (c: string, f?: boolean) => void };
    className: string;
  };
  if (anyEl.classList && typeof anyEl.classList.toggle === 'function') {
    anyEl.classList.toggle(cls, force);
    return;
  }
  const parts = anyEl.className.split(/\s+/).filter(Boolean).filter((c) => c !== cls);
  if (force) parts.push(cls);
  anyEl.className = parts.join(' ');
}

export function mount(container: HTMLElement, options: NextCardOptions): NextCardHandle {
  let state: NextCardOptions = { ...options };
  const root = document.createElement('section');
  root.className = 'next-card';
  root.dataset.variant = state.variant ?? 'standard';
  root.style.background = 'linear-gradient(150deg, #c93f13 0%, #ae310c 100%)';
  root.style.color = NEXT_CARD_TEXT_COLOR;
  root.setAttribute('aria-label', S.heading);
  const action = document.createElement('p');
  action.className = 'next-card__action';
  const leaveBy = document.createElement('p');
  leaveBy.className = 'next-card__leave-by';
  const why = document.createElement('p');
  why.className = 'next-card__why';
  // The meta line under the leave by time: the mockup band carries
  // three lines only (kicker, leave by, one combined subline), so
  // the countdown, the start phrase, and, when the kicker does not
  // already name the stop, the stop's name share this one line. The
  // earlier five line stack (state, leave by, title, starts) stood
  // twice the mockup's height and repeated the stop's name.
  const destination = document.createElement('p');
  destination.className = 'next-card__destination';
  const sub = document.createElement('p');
  sub.className = 'next-card__sub';
  // Visually hidden live region: announces state transitions only. The
  // visible countdown is deliberately NOT live, so it is never read out
  // once a minute (accessibility audit).
  const announcer = document.createElement('span');
  announcer.className = 'next-card__announcer';
  announcer.setAttribute('role', 'status');
  announcer.setAttribute('aria-live', 'polite');
  announcer.style.position = 'absolute';
  announcer.style.width = '1px';
  announcer.style.height = '1px';
  announcer.style.overflow = 'hidden';
  announcer.style.clipPath = 'inset(50%)';
  announcer.style.whiteSpace = 'nowrap';
  root.append(action, leaveBy, why, destination, sub, announcer);
  container.appendChild(root);
  let destroyed = false;
  let lastAnnouncedKind: NextStateKind | null = null;
  let announcedOnce = false;

  function render(): void {
    if (destroyed) return;
    const next = state.next;
    const s = nextState(next, state.leaveByMin, state.nowMin);
    const isDone = s.kind === 'done';
    toggleClass(root, 'next-card--calm', isDone);
    if (isDone) {
      root.style.background = '';
      root.style.color = '';
    } else {
      root.style.background = 'linear-gradient(150deg, #c93f13 0%, #ae310c 100%)';
      root.style.color = NEXT_CARD_TEXT_COLOR;
    }
    const breakdown = state.leaveByBreakdown ?? null;
    const isLeaveState =
      s.kind === 'leave-in' || s.kind === 'leave-now' || s.kind === 'late';
    const honesty =
      state.leaveByMin !== null && breakdown !== null && breakdown.travelMin === null && isLeaveState;
    const displayState = honesty ? nextState(next, null, state.nowMin) : s;
    const displayLeaveByKnown = honesty ? false : state.leaveByMin !== null;
    // The first render seeds the announcer's memory without speaking:
    // the traveler just opened the view and is reading the card itself.
    if (!announcedOnce) {
      announcedOnce = true;
      lastAnnouncedKind = displayState.kind;
    } else if (shouldAnnounceState(lastAnnouncedKind, displayState.kind)) {
      announcer.textContent =
        displayState.kind === 'done'
          ? S.nothingNext
          : nextStateText(displayState, displayLeaveByKnown);
      lastAnnouncedKind = displayState.kind;
    }
    if (next === null || s.kind === 'done') {
      action.textContent = S.nothingNext;
      leaveBy.textContent = '';
      why.textContent = '';
      destination.textContent = '';
      sub.textContent = '';
      return;
    }
    const place = placeQueryFor(next);
    // Once the stop has started, the departure instruction is over: the
    // action line says it is happening, and the leave by time is not
    // shown at all once the state is 'started' (accessibility audit).
    if (s.kind === 'started') {
      action.textContent = S.happeningNow;
    } else {
      const label = place !== null ? S.moveTo(place) : S.moveToItem;
      const href =
        place !== null && state.directionsUrl ? state.directionsUrl(place) : null;
      if (href !== null && href.startsWith('https://')) {
        const a = document.createElement('a');
        a.href = href;
        a.rel = 'noopener';
        a.textContent = label;
        action.replaceChildren(a);
      } else {
        action.textContent = label;
      }
    }
    // An untimed item has no countdown and no leave by to show; the
    // meta line and "Any time" carry the whole card.
    const stateText =
      s.kind === 'untimed' ? '' : nextStateText(displayState, displayLeaveByKnown);
    leaveBy.textContent =
      s.kind === 'untimed' || s.kind === 'started'
        ? ''
        : honesty
          ? S.checkTravelTime
          : state.leaveByMin !== null
            ? S.leaveByLabel + ' ' + minutesToLabelRelative(state.leaveByMin)
            : S.leaveByUnknown;
    // The why line follows the leave by time's own visibility: once
    // the stop has started, or when it is untimed, there is no leave
    // by left to explain.
    why.textContent =
      s.kind === 'untimed' || s.kind === 'started'
        ? ''
        : honesty && breakdown
          ? nextCardCushionLine(breakdown)
          : (nextCardWhyLine(state.leaveByBreakdown, state.leaveByMin) ?? '');
    const startLabel = next.startMin !== null ? minutesToLabel(next.startMin) : null;
    const startPhrase = (label: string): string =>
      s.kind === 'started' ? S.started(label) : S.starts(label);
    const hasLocation =
      typeof state.locationLine === 'string' && state.locationLine.trim() !== '';
    if (hasLocation) {
      // The location line is measured or plan based context the
      // traveler asked for; it keeps its own small line, and the meta
      // line names the stop with its state.
      destination.textContent =
        stateText !== '' ? next.title + ' · ' + stateText : next.title;
      sub.textContent =
        (state.locationLine as string) +
        (state.locationIsInferred ? S.planBasedSuffix : '');
    } else if (s.kind === 'started') {
      // The kicker is generic in this state, so the meta line names
      // the stop; its start time is already inside the state text.
      destination.textContent =
        stateText !== '' ? next.title + ' · ' + stateText : next.title;
      sub.textContent = '';
    } else if (s.kind === 'untimed') {
      // The untimed branch names the item in the destination line,
      // with 'No set time' as the secondary fact, matching the has
      // location and started branches, which already name the stop.
      // An untimed item's startLabel is always null, so the old form
      // showed only 'No set time' and the title appeared nowhere.
      destination.textContent = next.title + ' · ' + S.anyTime;
      sub.textContent = '';
    } else {
      // Leave states: the kicker already names the stop, so the meta
      // line is the countdown plus the start phrase, the mockup's
      // single subline. When the countdown itself is start based
      // ("Starts in 70 min"), the start time follows as the bare
      // label, never a second "Starts": the composed line "Starts
      // in 70 min · Starts 10:30 AM" said the same word twice for
      // one fact (set G frame 17). A flight's sub line carries its
      // essentials (number, route, seat, reference) instead of
      // staying empty.
      const startSuffix =
        startLabel === null
          ? null
          : stateText.startsWith('Starts')
            ? startLabel
            : startPhrase(startLabel);
      destination.textContent =
        stateText !== '' && startSuffix !== null
          ? stateText + ' · ' + startSuffix
          : stateText !== ''
            ? stateText
            : startLabel !== null
              ? startPhrase(startLabel)
              : S.anyTime;
      sub.textContent = nextCardFlightLine(next) ?? '';
    }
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
      root.remove();
    },
  };
}

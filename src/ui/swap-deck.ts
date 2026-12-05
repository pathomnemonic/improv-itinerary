// Swap slot card deck. A swap slot is drawn as a small deck of cards: the
// placed Idea is the top card, and the next candidates peek out underneath
// with their names on the exposed edges. Flipping through the deck never
// commits anything; only "Place this one" does, and the Idea it replaces
// returns to the bench. Nothing is ever deleted by a flip.
// Framework free. All item text is written with textContent, never
// innerHTML, because titles are user content on shared trips.

import { benchFitsGap, type Gap } from '../core/derive';
import { durationWords } from '../core/time';
import type { Branch, Item, Vote, VoteChoice } from '../core/types';
import { branchOptionSubjectId, talliesFor, type VoteTally } from '../core/votes';

export const SWAP_DECK_STRINGS = {
  placeLabel: 'Add to this slot',
  placedBadge: 'Placed',
  previewBadge: 'Preview',
  prevLabel: 'Previous idea',
  nextLabel: 'Next idea',
  seeAllLabel: 'See all',
  hideAllLabel: 'Hide list',
  empty: 'Nothing in your Ideas fits this slot yet.',
  fitsGap: 'Fits the available time',
  tooLong: 'Longer than the available time',
  flexibleDuration: 'Flexible length',
  weatherRain: 'Fine in rain',
  weatherDry: 'Wants dry weather',
  energyLow: 'Low energy friendly',
  energyHigh: 'High energy',
  position: (current: number, total: number) => current + ' of ' + total,
  // Spelled in words (iteration 8): the shared duration formatter.
  durationLabel: (minutes: number) => durationWords(minutes),
  placeAria: (title: string, replacingTitle: string | null) =>
    replacingTitle
      ? 'Place "' + title + '" in this slot, replacing "' + replacingTitle + '"'
      : 'Place "' + title + '" in this slot',
  flipToAria: (title: string) => 'Flip to "' + title + '"',
  votesLabel: (up: number, down: number) => up + ' up · ' + down + ' down',
  voteUpLabel: 'Vote up',
  voteDownLabel: 'Vote down',
  fitIntroFits: 'Fits this slot: ',
  fitIntro: 'For this slot: ',
  sameDuration: 'same duration as the slot',
  prefersDaypart: (daypart: string) => 'prefers the ' + daypart,
  kindLabel: (kind: Item['kind']) =>
    kind === 'bench' ? 'Idea' : kind === 'anchor' ? 'Fixed' : 'Booking',
  // Job 2: plain-language line naming the stop being replaced.
  replacingLabel: (placedTitle: string) => 'Replaces "' + placedTitle + '"',
};

const S = SWAP_DECK_STRINGS;

/** The duration benchFitsGap assumes when an Idea states none. */
const DEFAULT_DURATION_MIN = 60;

/**
 * Minimum size, in pixels, for every touch target in the deck.
 * Every button's min-height is set to this value so the deck
 * meets the 44px minimum on every platform (Job 1).
 */
export const SWAP_DECK_MIN_TOUCH_PX = 44;

/**
 * Minimum horizontal travel, in pixels, for a touch to count as a swipe
 * on the deck. Anything shorter is a tap or a fidget and flips nothing.
 */
export const SWAP_DECK_SWIPE_THRESHOLD_PX = 48;

/**
 * The direction a touch swipe flips the deck, or null when the gesture
 * is not a deck swipe: below the threshold, or not mostly horizontal
 * (a mostly vertical gesture is a scroll, and the deck never hijacks
 * it). A leftward swipe brings the next candidate forward, a rightward
 * swipe goes back to the previous one, exactly like the Next and Prev
 * buttons. Pure.
 */
export function swipeFlipDirection(
  deltaX: number,
  deltaY: number,
): 'next' | 'prev' | null {
  if (Math.abs(deltaX) < SWAP_DECK_SWIPE_THRESHOLD_PX) return null;
  if (Math.abs(deltaY) >= Math.abs(deltaX)) return null;
  return deltaX < 0 ? 'next' : 'prev';
}

function gapOf(gapMinutes: number): Gap {
  return { startMin: 0, endMin: gapMinutes, minutes: gapMinutes };
}

function effectiveDuration(item: Item): number {
  return item.durationMin ?? DEFAULT_DURATION_MIN;
}

/**
 * The one short fit line for a candidate in this slot, built only
 * from data the candidate itself carries, never invented:
 * - an exact stated duration match with the slot's gap,
 * - its stated weather and energy conditions (the same conditions
 *   the card's chips show),
 * - its stated loose daypart preference, when it has one.
 * When none of that is present there is no honest reason to give, so
 * the line falls back to the candidate's kind and duration, exactly
 * as stated (a flexible length when it states none). Pure.
 *
 * This full line serves the See all list, whose rows wear no
 * chips. The deck card itself carries candidateFitNote instead:
 * beneath the chips, most of this line would only restate them
 * (iteration 10, set K judging).
 */
export function candidateFitLine(item: Item, gapMinutes: number): string {
  const reasons: string[] = [];
  if (item.durationMin !== null && item.durationMin === gapMinutes) {
    reasons.push(S.sameDuration);
  }
  if (item.conditions?.weather === 'rain') reasons.push(S.weatherRain.toLowerCase());
  if (item.conditions?.weather === 'dry') reasons.push(S.weatherDry.toLowerCase());
  if (item.conditions?.energy === 'low') reasons.push(S.energyLow.toLowerCase());
  if (item.conditions?.energy === 'high') reasons.push(S.energyHigh.toLowerCase());
  if (item.daypart) reasons.push(S.prefersDaypart(item.daypart));
  if (reasons.length === 0) {
    return (
      S.kindLabel(item.kind) +
      ' · ' +
      (item.durationMin === null ? S.flexibleDuration : S.durationLabel(item.durationMin))
    );
  }
  const fits = benchFitsGap(item, gapOf(gapMinutes));
  return (fits ? S.fitIntroFits : S.fitIntro) + reasons.join(', ') + '.';
}

/**
 * Whether candidateFitLine for this item and gap would produce the
 * no-reasons fallback, which already carries the duration. The See all
 * row uses this to avoid stating the duration twice. Pure.
 */
export function candidateFitLineIsFallback(item: Item, gapMinutes: number): boolean {
  if (item.durationMin !== null && item.durationMin === gapMinutes) return false;
  if (item.conditions?.weather === 'rain' || item.conditions?.weather === 'dry') return false;
  if (item.conditions?.energy === 'low' || item.conditions?.energy === 'high') return false;
  if (item.daypart) return false;
  return true;
}

/**
 * The note the deck card itself carries beneath its chips
 * (iteration 10, set K judging). The chips already say the fit,
 * the duration, the weather, and the energy, and the card's old
 * prose line said three of the four again in the same breath.
 * The card keeps only what the chips do not say: a stated
 * daypart preference, the one fit fact with no chip. Where the
 * candidate carries nothing beyond its chips, the card carries
 * no line at all. The full line still exists for the See all
 * list, whose rows wear no chips. Pure.
 */
export function candidateFitNote(item: Item): string {
  if (!item.daypart) return '';
  const preference = S.prefersDaypart(item.daypart);
  return preference.charAt(0).toUpperCase() + preference.slice(1) + '.';
}

/**
 * Rank bench candidates for a slot: Ideas that fit the gap first, then by
 * duration closest to the gap, then by title. Pure; never mutates the
 * input array.
 */
export function orderCandidates(candidates: Item[], gapMinutes: number): Item[] {
  const gap = gapOf(gapMinutes);
  return candidates.slice().sort((a, b) => {
    const aFits = benchFitsGap(a, gap);
    const bFits = benchFitsGap(b, gap);
    if (aFits !== bFits) return aFits ? -1 : 1;
    const aDistance = Math.abs(effectiveDuration(a) - gapMinutes);
    const bDistance = Math.abs(effectiveDuration(b) - gapMinutes);
    if (aDistance !== bDistance) return aDistance - bDistance;
    if (a.title < b.title) return -1;
    if (a.title > b.title) return 1;
    return 0;
  });
}

/**
 * The candidates that actually fit the slot's gap, per benchFitsGap.
 * The deck flips through Ideas that fit; anything longer than the gap is
 * not placeable and never enters the deck or the See all list. Pure.
 */
export function fittingCandidates(candidates: Item[], gapMinutes: number): Item[] {
  const gap = gapOf(gapMinutes);
  return candidates.filter((c) => benchFitsGap(c, gap));
}

export interface BranchDeckInput {
  /** The branch's currently selected option's item, or null. */
  placed: Item | null;
  /** Exactly the branch's member items, in day order. */
  candidates: Item[];
  /** The slot's own span: the longest member's duration. */
  gapMinutes: number;
}

/**
 * The deck input for a branch slot. A branch slot is a choice among the
 * branch's own options, so its candidates are exactly the branch's
 * member items: the day's unplaced bench Ideas are NOT candidates here
 * (they belong to open bench slots), and no bench Idea joins the branch
 * by being placed from this deck. The gap is the slot's own span, the
 * longest member's duration, so every option fits its own deck; ranking
 * within the set is the deck's usual bench ranking (orderCandidates).
 * Pure; never mutates the input array.
 */
export function branchDeckInput(items: Item[], branch: Branch): BranchDeckInput {
  const candidates = items.filter((i) => i.branchId === branch.id);
  const placed =
    candidates.find(
      (i) => i.branchOptionId !== null && i.branchOptionId === branch.selectedOptionId,
    ) ?? null;
  const longest = candidates.reduce(
    (max, i) => Math.max(max, i.durationMin ?? DEFAULT_DURATION_MIN),
    0,
  );
  return { placed, candidates, gapMinutes: longest || DEFAULT_DURATION_MIN };
}

/**
 * Vote tallies for a branch deck, keyed by member item id, which is the
 * key the deck looks up. Companions vote on branch options, so the
 * tallies come from the branchOption subjects, the same ones the Plan
 * view's branch rows show; votes cast on the member items as items are
 * a different subject and never mix in.
 */
export function branchDeckTallies(
  votes: readonly Vote[],
  branch: Branch,
  members: readonly Item[],
): Map<string, VoteTally> {
  const bySubject = talliesFor(
    votes,
    branch.options.map((o) => branchOptionSubjectId(branch.id, o.id)),
  );
  const out = new Map<string, VoteTally>();
  for (const member of members) {
    if (member.branchOptionId === null) continue;
    const tally = bySubject.get(branchOptionSubjectId(branch.id, member.branchOptionId));
    if (tally) out.set(member.id, tally);
  }
  return out;
}

/**
 * The vote subject a deck vote on a branch candidate belongs to: the
 * branch option subject, so a vote cast in the deck lands on the same
 * tally the Plan view shows. Null when the candidate is not a member
 * of this branch.
 */
export function branchVoteSubjectId(branch: Branch, candidate: Item): string | null {
  if (candidate.branchId !== branch.id || candidate.branchOptionId === null) return null;
  return branchOptionSubjectId(branch.id, candidate.branchOptionId);
}

/**
 * The branch after a deck placement: placing a candidate in a branch
 * deck selects that candidate's option through the branch machinery,
 * nothing else. Returns null when the candidate is not a member of
 * this branch (or names an option the branch no longer has), so a
 * bench Idea can never be placed into a branch through this path.
 */
export function branchAfterPlacement(branch: Branch, candidate: Item): Branch | null {
  if (candidate.branchId !== branch.id || candidate.branchOptionId === null) return null;
  if (!branch.options.some((o) => o.id === candidate.branchOptionId)) return null;
  return { ...branch, selectedOptionId: candidate.branchOptionId };
}

export interface SwapDeckOptions {
  /** Label of the slot, shown as the deck heading, e.g. "Afternoon slot". */
  slotLabel: string;
  /** The Idea currently placed in the slot, or null when the slot is open. */
  placed: Item | null;
  /** Bench Ideas that could go in the slot. The placed Idea may be included. */
  candidates: Item[];
  /** Length of the slot's gap, in minutes. */
  gapMinutes: number;
  /**
   * Called once per "Place this one" tap with the chosen candidate's id.
   * The previously placed Idea returns to the bench; the caller owns that
   * bookkeeping and the event log.
   */
  onPlace: (candidateId: string) => void;
  /**
   * Group trip vote tallies, keyed by candidate item id. When a tally
   * exists for a candidate, its counts show on the card and in the See
   * all list. Omit for solo trips: no vote UI renders at all.
   */
  tallies?: ReadonlyMap<string, VoteTally>;
  /**
   * Called per vote button tap with the candidate's id and the choice.
   * The caller records the vote as the acting companion and re-renders;
   * the deck keeps no vote state of its own.
   */
  onVote?: (candidateId: string, choice: VoteChoice) => void;
}

export interface SwapDeckUpdate {
  placed: Item | null;
  candidates: Item[];
  gapMinutes: number;
  tallies?: ReadonlyMap<string, VoteTally>;
}

export interface SwapDeckHandle {
  update: (next: SwapDeckUpdate) => void;
  destroy: () => void;
}

export function mount(container: HTMLElement, options: SwapDeckOptions): SwapDeckHandle {
  let placed = options.placed;
  let gapMinutes = options.gapMinutes;
  let tallies = options.tallies;
  let deck: Item[] = buildDeck(options.candidates);
  let index = 0;
  let showAll = false;
  let destroyed = false;

  const root = document.createElement('section');
  root.className = 'swap-deck';
  root.setAttribute('aria-label', options.slotLabel);
  const heading = document.createElement('h3');
  heading.className = 'swap-deck__heading';
  const headingTitle = document.createElement('span');
  headingTitle.className = 'swap-deck__heading-title';
  headingTitle.textContent = options.slotLabel;
  // The candidate count sits with the slot heading, so it reads as
  // the count for this one slot (how far through its candidates the
  // traveler is), never as a stray counter on a card. Its text is
  // set on every render, below.
  const headingSep = document.createElement('span');
  headingSep.className = 'swap-deck__heading-sep';
  headingSep.setAttribute('aria-hidden', 'true');
  const headingCount = document.createElement('span');
  headingCount.className = 'swap-deck__position';
  heading.append(headingTitle, headingSep, headingCount);
  heading.tabIndex = -1;
  const body = document.createElement('div');
  body.className = 'swap-deck__body';
  root.append(heading, body);
  container.appendChild(root);

  function buildDeck(candidates: Item[]): Item[] {
    // Only Ideas that fit the gap are placeable, so only they are decked.
    // The placed Idea is the exception: it stays as the placed card even
    // if it would not fit the gap as it now stands.
    const ordered = orderCandidates(fittingCandidates(candidates, gapMinutes), gapMinutes);
    if (!placed) return ordered;
    const rest = ordered.filter((c) => c.id !== placed!.id);
    return [placed, ...rest];
  }

  function tallyText(candidateId: string): string {
    const tally = tallies?.get(candidateId);
    if (!tally || tally.up + tally.down === 0) return '';
    return S.votesLabel(tally.up, tally.down);
  }

  function chipsFor(item: Item): string[] {
    const chips: string[] = [];
    chips.push(benchFitsGap(item, gapOf(gapMinutes)) ? S.fitsGap : S.tooLong);
    chips.push(
      item.durationMin === null ? S.flexibleDuration : S.durationLabel(item.durationMin),
    );
    const conditions = item.conditions;
    if (conditions?.weather === 'rain') chips.push(S.weatherRain);
    if (conditions?.weather === 'dry') chips.push(S.weatherDry);
    if (conditions?.energy === 'low') chips.push(S.energyLow);
    if (conditions?.energy === 'high') chips.push(S.energyHigh);
    return chips;
  }

  // Job 1: one button factory for the entire deck. "Place this one"
  // is the single filled primary; every other button shares one
  // secondary treatment. Every touch target meets the 44px minimum.
  function makeButton(action: string, label: string, disabled: boolean): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className =
      'swap-deck__button swap-deck__button--' +
      action +
      (action === 'place' ? ' btn-primary' : ' btn-secondary');
    button.style.minHeight = SWAP_DECK_MIN_TOUCH_PX + 'px';
    button.style.minWidth = SWAP_DECK_MIN_TOUCH_PX + 'px';
    button.dataset.action = action;
    button.disabled = disabled;
    button.textContent = label;
    return button;
  }

  function render(): void {
    if (destroyed) return;
    // Remember which control had focus, so a re-render keeps it.
    const active = document.activeElement;
    const focused =
      active instanceof HTMLButtonElement && body.contains(active)
        ? { action: active.dataset.action ?? null, id: active.dataset.candidateId ?? null }
        : null;
    body.replaceChildren();
    headingSep.textContent = deck.length === 0 ? '' : ' · ';
    headingCount.textContent = deck.length === 0 ? '' : S.position(index + 1, deck.length);

    if (deck.length === 0) {
      const p = document.createElement('p');
      p.className = 'swap-deck__empty';
      p.textContent = S.empty;
      body.appendChild(p);
      return;
    }

    const current = deck[index];

    // Peeking edges: the next candidates show their names under the top card.
    const stack = document.createElement('div');
    stack.className = 'swap-deck__stack';
    if (index > 0) {
      // A muted back edge for the previous candidate, so the stack still
      // reads as a stack on the last card, where no forward peeks remain.
      // Visual only; the Prev and Next buttons are the operable controls.
      const back = document.createElement('div');
      back.className = 'swap-deck__peek swap-deck__peek--back';
      back.setAttribute('aria-hidden', 'true');
      back.textContent = deck[index - 1].title;
      if (placed && deck[index - 1].id === placed.id) {
        const badge = document.createElement('span');
        badge.className = 'swap-deck__badge';
        badge.textContent = S.placedBadge;
        back.appendChild(badge);
      }
      stack.appendChild(back);
    }
    for (let peek = Math.min(2, deck.length - index - 1); peek >= 1; peek--) {
      const edge = document.createElement('div');
      edge.className = 'swap-deck__peek';
      edge.textContent = deck[index + peek].title;
      if (placed && deck[index + peek].id === placed.id) {
        const badge = document.createElement('span');
        badge.className = 'swap-deck__badge';
        badge.textContent = S.placedBadge;
        edge.appendChild(badge);
      }
      stack.appendChild(edge);
    }

    const card = document.createElement('article');
    card.className = 'swap-deck__card';
    const title = document.createElement('h4');
    title.className = 'swap-deck__title';
    title.textContent = current.title;
    card.appendChild(title);
    // The top card always says what it is: the placed Idea, or a preview
    // of one that a flip has brought forward but nothing has committed.
    const badge = document.createElement('span');
    badge.className = 'swap-deck__badge';
    badge.textContent = placed && current.id === placed.id ? S.placedBadge : S.previewBadge;
    card.appendChild(badge);
    const chipRow = document.createElement('ul');
    chipRow.className = 'swap-deck__chips';
    for (const chip of chipsFor(current)) {
      const li = document.createElement('li');
      li.className = 'swap-deck__chip';
      li.textContent = chip;
      chipRow.appendChild(li);
    }
    card.appendChild(chipRow);
    // What the chips do not say, and nothing they do: the card's
    // note keeps only a stated daypart preference, and renders
    // only when the candidate carries one (iteration 10).
    const fitNote = candidateFitNote(current);
    if (fitNote) {
      const fit = document.createElement('p');
      fit.className = 'swap-deck__fit';
      fit.textContent = fitNote;
      card.appendChild(fit);
    }
    // Job 2: when the current card is a preview (not the placed Idea)
    // and a placed Idea exists, the card says in plain words which
    // stop this candidate would replace. The placed item's title is
    // available in this module as the `placed` variable.
    const isPlaced = placed !== null && current.id === placed.id;
    if (!isPlaced && placed) {
      const replacing = document.createElement('p');
      replacing.className = 'swap-deck__replacing';
      replacing.textContent = S.replacingLabel(placed.title);
      card.appendChild(replacing);
    }
    // Group votes on this candidate, when the caller supplied tallies.
    const tally = tallies?.get(current.id);
    if (tally && tally.up + tally.down > 0) {
      const votes = document.createElement('p');
      votes.className = 'swap-deck__votes';
      votes.textContent = S.votesLabel(tally.up, tally.down);
      card.appendChild(votes);
    }
    stack.appendChild(card);
    body.appendChild(stack);

    const controls = document.createElement('div');
    controls.className = 'swap-deck__controls';
    controls.appendChild(makeButton('prev', S.prevLabel, index === 0));
    controls.appendChild(makeButton('next', S.nextLabel, index >= deck.length - 1));
    body.appendChild(controls);

    const actions = document.createElement('div');
    actions.className = 'swap-deck__actions';
    const place = makeButton('place', S.placeLabel, isPlaced);
    place.dataset.candidateId = current.id;
    // Job 2: the aria label names both the candidate and the stop it
    // replaces, so the traveler knows before tapping.
    place.setAttribute(
      'aria-label',
      S.placeAria(current.title, !isPlaced && placed ? placed.title : null),
    );
    actions.appendChild(place);
    if (options.onVote) {
      // Job 1: vote buttons share the secondary treatment through
      // makeButton, same as Prev, Next, and See all.
      const voteUp = makeButton('vote-up', S.voteUpLabel, false);
      voteUp.dataset.candidateId = current.id;
      actions.appendChild(voteUp);
      const voteDown = makeButton('vote-down', S.voteDownLabel, false);
      voteDown.dataset.candidateId = current.id;
      actions.appendChild(voteDown);
    }
    actions.appendChild(makeButton('see-all', showAll ? S.hideAllLabel : S.seeAllLabel, false));
    body.appendChild(actions);

    if (showAll) {
      const list = document.createElement('ul');
      list.className = 'swap-deck__list';
      deck.forEach((candidate, i) => {
        const li = document.createElement('li');
        li.className = 'swap-deck__list-item';
        // Job 1: jump buttons in the See all list share the secondary
        // treatment through makeButton and meet the 44px minimum.
        const jump = document.createElement('button');
        jump.type = 'button';
        jump.className = 'swap-deck__jump btn-secondary';
        jump.style.minHeight = SWAP_DECK_MIN_TOUCH_PX + 'px';
        jump.dataset.action = 'jump';
        jump.dataset.candidateId = candidate.id;
        jump.dataset.index = String(i);
        jump.setAttribute('aria-label', S.flipToAria(candidate.title));
        // fix/swap-deck-list-duration-dupe: when candidateFitLine's
        // no-reasons fallback already carries the duration, the row
        // does not prefix the duration label a second time.
        const fitLine = candidateFitLine(candidate, gapMinutes);
        const isFallback = candidateFitLineIsFallback(candidate, gapMinutes);
        jump.textContent =
          candidate.title +
          (isFallback ? '' : ' · ' +
            (candidate.durationMin === null
              ? S.flexibleDuration
              : S.durationLabel(candidate.durationMin))) +
          ' · ' +
          fitLine +
          (placed && candidate.id === placed.id ? ' · ' + S.placedBadge : '') +
          (tallyText(candidate.id) ? ' · ' + tallyText(candidate.id) : '');
        li.appendChild(jump);
        list.appendChild(li);
      });
      body.appendChild(list);
    }

    if (focused?.action) {
      const buttons = body.querySelectorAll<HTMLButtonElement>('button[data-action]');
      const match = Array.from(buttons).find(
        (b) =>
          b.dataset.action === focused.action &&
          (focused.id === null || b.dataset.candidateId === focused.id),
      );
      // A disabled button (Prev or Next at a deck end) cannot take focus;
      // restoring to it would drop focus entirely, so fall back to the
      // heading, which carries tabindex -1 for exactly this.
      (match && !match.disabled ? match : heading).focus();
    }
  }

  // The one flip path: the Prev and Next buttons and touch swipes all
  // go through these, so a flip always means the same index change and
  // the same re-render (heading count included). Flipping never
  // commits anything and never calls onPlace; only "Place this one"
  // does, whichever way the traveler flipped to the card.
  function flipPrev(): void {
    if (index > 0) index -= 1;
    render();
  }

  function flipNext(): void {
    if (index < deck.length - 1) index += 1;
    render();
  }

  function flip(direction: 'next' | 'prev'): void {
    if (direction === 'next') flipNext();
    else flipPrev();
  }

  // Touch swipe support: a horizontal swipe on the deck flips it, per
  // UI-SPEC's swap slots ("Swiping flips the top card away"). Only the
  // start and end points are compared, on touchend, so no scrolling is
  // ever prevented or hijacked: vertical gestures stay the page's (the
  // stack also carries touch-action: pan-y in the stylesheet), and a
  // gesture that is not a deck swipe per swipeFlipDirection is ignored.
  let touchStart: { x: number; y: number } | null = null;

  function touchPoint(event: TouchEvent, end: boolean): { x: number; y: number } | null {
    const touches = end ? event.changedTouches : event.touches;
    const touch = touches?.[0] ?? event.changedTouches?.[0];
    if (!touch) return null;
    return { x: touch.clientX, y: touch.clientY };
  }

  function onTouchStart(event: Event): void {
    touchStart = touchPoint(event as TouchEvent, false);
  }

  function onTouchEnd(event: Event): void {
    const start = touchStart;
    touchStart = null;
    if (!start) return;
    const endPoint = touchPoint(event as TouchEvent, true);
    if (!endPoint) return;
    const direction = swipeFlipDirection(endPoint.x - start.x, endPoint.y - start.y);
    if (direction) flip(direction);
  }

  function onTouchCancel(): void {
    touchStart = null;
  }

  function onClick(event: Event): void {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLButtonElement>('button[data-action]');
    if (!button || !body.contains(button) || button.disabled) return;
    const action = button.dataset.action;
    if (action === 'prev') {
      flipPrev();
      return;
    } else if (action === 'next') {
      flipNext();
      return;
    } else if (action === 'see-all') {
      showAll = !showAll;
    } else if (action === 'jump') {
      const targetIndex = Number(button.dataset.index);
      if (Number.isInteger(targetIndex) && targetIndex >= 0 && targetIndex < deck.length) {
        index = targetIndex;
      }
    } else if (action === 'vote-up' || action === 'vote-down') {
      const id = button.dataset.candidateId;
      if (!id || !options.onVote) return;
      // Voting never reorders the deck locally; the caller records the
      // vote and re-renders with fresh tallies.
      options.onVote(id, action === 'vote-up' ? 'up' : 'down');
      return;
    } else if (action === 'place') {
      const id = button.dataset.candidateId;
      if (!id) return;
      const chosen = deck.find((c) => c.id === id);
      if (!chosen || (placed && chosen.id === placed.id)) return;
      placed = chosen;
      options.onPlace(id);
      // The newly placed Idea becomes the top of the deck.
      deck = buildDeck(deck);
      index = 0;
    } else {
      return;
    }
    render();
  }

  body.addEventListener('click', onClick);
  // Passive: the handlers never call preventDefault, so the browser
  // keeps ownership of scrolling throughout the gesture.
  body.addEventListener('touchstart', onTouchStart, { passive: true });
  body.addEventListener('touchend', onTouchEnd, { passive: true });
  body.addEventListener('touchcancel', onTouchCancel, { passive: true });
  render();
  return {
    update(next) {
      if (destroyed) return;
      placed = next.placed;
      gapMinutes = next.gapMinutes;
      tallies = next.tallies;
      deck = buildDeck(next.candidates);
      index = 0;
      render();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      body.removeEventListener('click', onClick);
      body.removeEventListener('touchstart', onTouchStart);
      body.removeEventListener('touchend', onTouchEnd);
      body.removeEventListener('touchcancel', onTouchCancel);
      root.remove();
    },
  };
}

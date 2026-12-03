// The pivot card's HTML for the Plan day card: a pure string
// builder in the day card's own idiom (the caller escapes nothing
// twice; every dynamic word passes esc here). The card is the
// control, as with the plain branch cards: while the fork is open,
// each side's face is its own choose button, and the flip button
// brings the peeking side to the front without choosing it.
//
// What each phase shows:
//   front / alternate  A kick naming the fork ("Choice · <label>"),
//                      a header that leads with the shared
//                      structure ("2:00 PM · Weather decides"),
//                      the front option's face with the other
//                      option peeking behind it, each side
//                      carrying its own legible summary (name,
//                      condition, length, and its stops where they
//                      say more than the name) so both plans can
//                      be weighed without a flip, the forecast's
//                      plain line, one contract line stating what
//                      happens if the traveler does nothing, a
//                      closed Choice details disclosure answering
//                      the automation questions (see
//                      PIVOT_CHOICE_DETAILS_LINES), and exactly two
//                      actions whose roles are named honestly: the
//                      front face's commit, the one filled button
//                      ("Choose this plan"), and a preview button
//                      that only brings the other face to the front
//                      ("Preview the other plan", outline only, no
//                      fill). The labels stay short because the face
//                      heading and the peek already name the options
//                      in full, conditions included (set J judging:
//                      long place names in the buttons risked
//                      wrapping, and the pair reads parallel without
//                      them). Flipping chooses nothing (the app
//                      handler and flipPivot agree: preference
//                      only, nothing on the day changes), so the
//                      pair never presents two rival choices: one
//                      button does something, the other only
//                      looks. The back face carries the same pair
//                      in the same roles when flipped to the
//                      front; there is no third way to choose.
//   resolving          The decided side settling in, with the note
//                      of what the weather (or the traveler) did.
//   resolved           A plain settled line: which plan, how it was
//                      chosen ("Weather settled — switched to …" /
//                      "kept …" / "You picked …"), the undo button
//                      while its window is open, and the conditions
//                      changed note when a settled forecast now
//                      points the other way.
//   expired            Amber: "We couldn't decide — pick one", both
//                      options side by side, each with its summary
//                      line (durations and stop descriptions,
//                      matching the open branch) and its Choose
//                      button. No auto choice is ever made here.

import {
  PIVOT_DEFERRAL_STEP_MIN,
  PIVOT_RESOLUTION_LEAD_MIN,
  PIVOT_UNDO_WINDOW_MIN,
  type ForecastAssessment,
  type PivotSides,
  type PivotState,
  type PivotWindow,
} from '../core/pivot';
import { durationWords, minutesToLabel } from '../core/time';
import type { Branch, Item } from '../core/types';

/**
 * The contract line, in the traveler's words, true to the engine:
 * core evaluatePivot auto resolves only when the forecast has
 * settled (two updates at least 15 minutes apart agree), and the
 * service applies that pick to the day; a manual pick locks the
 * fork at once and is never overridden. If the forecast never
 * settles, the card expires to a manual pick instead, so "picks"
 * here is exactly the settled path and nothing else.
 */
export const PIVOT_CONTRACT_LINE =
  'When the forecast settles, the app picks the side that fits and tells you. Pick a side yourself any time to lock it.';

/**
 * The Choice details lines: the four automation questions the
 * contract line cannot carry, answered from the engine's actual
 * behavior (core/pivot.ts evaluatePivot and the day card's render
 * loop that drives it), with the numbers taken from the engine's
 * own constants so the words cannot drift from the code.
 *   Checks: evaluation runs when the day card renders, first at
 *   the trigger (the fork's start minus the resolution lead) and
 *   then in deferral steps while the forecast is unsettled.
 *   Never settles: no path guesses; at the start the evaluation
 *   expires the fork to a manual pick, both sides side by side.
 *   Telling: a settled resolution is applied before the day
 *   renders, so the traveler is told after the pick, on this
 *   card's settled line, and the undo window then runs.
 *   Stopping it: a manual pick resolves at once through
 *   beginPivotResolution with source 'traveler', after which the
 *   evaluation returns 'none' for the fork forever; the app never
 *   overrides a traveler's pick.
 */
export const PIVOT_CHOICE_DETAILS_LINES: readonly string[] = [
  'Checks: the app checks the forecast each time this day is shown, starting ' +
    durationWords(PIVOT_RESOLUTION_LEAD_MIN) +
    ' before the fork, and every ' +
    durationWords(PIVOT_DEFERRAL_STEP_MIN) +
    ' after that while the forecast is unsettled.',
  'If the forecast never settles: the app never guesses. When the fork starts undecided, the choice is left to you, both plans side by side.',
  'Telling you: the app picks first, then tells you here, on this card. You then have ' +
    durationWords(PIVOT_UNDO_WINDOW_MIN) +
    ' to undo the pick.',
  'Stopping it: pick a side yourself at any time. Your pick locks the fork, and the app never overrides it.',
];

/**
 * The closed by default disclosure carrying the details lines.
 * Its summary wears the app's disclosure mark (a chevron span,
 * aria hidden, turning down as the section opens) and a control's
 * type and weight in the stylesheet, so the line reads as
 * something that opens, not as a caption (set K judging: as plain
 * muted text it barely read as interactive at all). The native
 * summary keeps its button semantics; the lines inside do not
 * change by a word.
 */
function choiceDetailsHtml(): string {
  return (
    '<details class="pivot-card__details"><summary>' +
    '<span class="pivot-card__details-mark" aria-hidden="true">›</span>' +
    'Choice details</summary>' +
    PIVOT_CHOICE_DETAILS_LINES.map(
      (line) => '<p class="pivot-card__details-line">' + esc(line) + '</p>',
    ).join('') +
    '</details>'
  );
}

/**
 * The fork's one name, the same word the day views tag it with
 * (JOURNEY_STRINGS.choiceTag in ui/journey.ts, the day list's
 * branch rows, the Plan branch cards). The pivot card replaces
 * the plain branch card for the day's weather fork, so without
 * this kick the fork lost its name on its own card (iteration 8,
 * vocabulary pass).
 */
export const PIVOT_KICK_TAG = 'Choice';

/** The card's kick: the fork's name and its label, above the header. */
function pivotKick(view: PivotCardView): string {
  return (
    '<p class="pivot-card__kick">' +
    esc(PIVOT_KICK_TAG) +
    ' · ' +
    esc(view.branch.label) +
    '</p>'
  );
}

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * One option's legible summary: the facts a traveler weighs a
 * side by, derived from the stops the option holds. The length
 * follows the plain list's rule for the same options (the span
 * of its timed stops, or the sum of its untimed stops' stated
 * durations; anything less complete states nothing, because a
 * fork option's length is never guessed from the fork's shared
 * window, the two sides can differ). The description is the
 * stops' own titles as one line, and it is null when the titles
 * only restate the option's name: then the option carries no
 * description beyond its name, and the card says so by omission.
 */
export interface PivotOptionSummary {
  /** The option's own length in words, or null when it cannot be stated. */
  durationText: string | null;
  /** The stops the option holds, one line, or null when they only restate its name. */
  description: string | null;
}

/** The option's name: its label without the condition suffix. */
function optionName(label: string): string {
  const suffix = /^(.*?)\s*(\(if [^()]*\))\s*$/.exec(label.trim());
  return suffix ? suffix[1] : label.trim();
}

function optionDurationText(members: readonly Item[]): string | null {
  if (members.length === 0) return null;
  if (members.every((m) => m.startMin !== null && m.endMin !== null)) {
    const span =
      Math.max(...members.map((m) => m.endMin as number)) -
      Math.min(...members.map((m) => m.startMin as number));
    return span > 0 ? durationWords(span) : null;
  }
  if (members.every((m) => m.durationMin !== null)) {
    const total = members.reduce((sum, m) => sum + (m.durationMin as number), 0);
    return total > 0 ? durationWords(total) : null;
  }
  return null;
}

function optionDescription(label: string, members: readonly Item[]): string | null {
  const titles = members
    .map((m) => m.title.trim())
    .filter((t) => t !== '')
    .join(', ');
  if (titles === '') return null;
  const squash = (s: string): string => s.toLowerCase().replace(/\s+/g, ' ');
  return squash(titles) === squash(optionName(label)) ? null : titles;
}

/** Every option's summary for the branch, keyed by option id. */
export function pivotOptionSummaries(
  branch: Branch,
  items: readonly Item[],
): Readonly<Record<string, PivotOptionSummary>> {
  const summaries: Record<string, PivotOptionSummary> = {};
  for (const option of branch.options) {
    const members = items.filter(
      (i) =>
        i.branchId === branch.id && i.branchOptionId === option.id && i.status !== 'dropped',
    );
    summaries[option.id] = {
      durationText: optionDurationText(members),
      description: optionDescription(option.label, members),
    };
  }
  return summaries;
}

/** The summary as one line: the length, then the description, either absent when unstated. */
function optionSummaryLine(summary: PivotOptionSummary | undefined): string {
  if (!summary) return '';
  return [summary.durationText, summary.description]
    .filter((part): part is string => part !== null && part !== '')
    .join(' · ');
}

export interface PivotCardView {
  branch: Branch;
  sides: PivotSides;
  state: PivotState;
  /** Each option's legible summary, from pivotOptionSummaries. */
  summaries: Readonly<Record<string, PivotOptionSummary>>;
  assessment: ForecastAssessment;
  window: PivotWindow | null;
  /** The weather warning line, when fetches keep failing. */
  warning: string | null;
  /** Undo availability from the core gate. */
  undoAvailable: boolean;
  /** Why undo is gone, when the window closed with a reason. */
  undoReason: string | null;
  /** Titles of bookings the resolution kept and flagged. */
  flaggedTitles: readonly string[];
  /** A settled forecast now recommends the other side. */
  conditionsChanged: boolean;
  /** A transient notice (a refused undo's reason, most often). */
  notice: string | null;
}

function optionLabel(branch: Branch, optionId: string): string {
  return branch.options.find((o) => o.id === optionId)?.label ?? '';
}

function chooseButton(branch: Branch, optionId: string, text: string): string {
  return (
    '<button class="btn-primary pivot-card__choose" data-action="pivot-choose" data-branch="' +
    esc(branch.id) +
    '" data-option="' +
    esc(optionId) +
    '">' +
    text +
    '</button>'
  );
}

/**
 * The card's header: fork time first, then the condition, the
 * shared structure every open fork leads with. Without a timed
 * window there is no honest time to lead with, so the condition
 * stands alone.
 */
function pivotHeader(view: PivotCardView): string {
  const text = view.window
    ? minutesToLabel(view.window.startMin) + ' · Weather decides'
    : 'Weather decides';
  return '<p class="pivot-card__header">' + esc(text) + '</p>';
}

/**
 * The forecast's one line. With no usable forecast the line is
 * exactly "Forecast unavailable" (or "Forecast out of date" when
 * stale snapshots are all there is): the phrase "weather
 * unavailable" behind a "Forecast:" label doubled the word and
 * read as a stutter in the judged set.
 */
function forecastLine(assessment: ForecastAssessment): string {
  if (assessment.recommendation === 'unknown') {
    return assessment.unknownReason === 'out-of-date'
      ? 'Forecast out of date.'
      : 'Forecast unavailable.';
  }
  return 'Forecast: ' + assessment.phrase + '.';
}

export function pivotCardHtml(view: PivotCardView): string {
  const { branch, sides, state, assessment, warning, notice } = view;
  const noticeHtml = notice
    ? '<p class="pivot-card__notice">' + esc(notice) + '</p>'
    : '';
  const warningHtml = warning
    ? '<p class="pivot-card__warning">' + esc(warning) + '</p>'
    : '';

  if (state.phase === 'resolved' && state.resolvedOptionId !== null) {
    const chosen = optionLabel(branch, state.resolvedOptionId);
    const other =
      state.resolvedOptionId === sides.dryOptionId ? sides.wetOptionId : sides.dryOptionId;
    const otherLabel = optionLabel(branch, other);
    const settledLine =
      state.resolutionSource === 'forecast'
        ? state.resolvedOptionId === sides.dryOptionId
          ? 'Weather settled — kept ' + chosen + '.'
          : 'Weather settled — switched to ' + chosen + '.'
        : state.resolutionSource === 'traveler'
          ? 'You picked ' + chosen + '.'
          : chosen + ' is the plan.';
    const flaggedHtml =
      view.flaggedTitles.length > 0
        ? '<p class="pivot-card__flagged">Kept and flagged: ' +
          view.flaggedTitles.map((t) => esc(t)).join(', ') +
          '. Each needs cancelling or reassigning if it is no longer needed.</p>'
        : '';
    const undoHtml = view.undoAvailable
      ? '<p><button class="btn-secondary" data-action="pivot-undo" data-branch="' +
        esc(branch.id) +
        '">Undo this choice</button>' +
        (view.flaggedTitles.length > 0
          ? ' <span class="muted">You may have bookings tied to ' +
            esc(otherLabel) +
            '. Undo will not cancel those.</span>'
          : '') +
        '</p>'
      : view.undoReason
        ? '<p class="muted">' + esc(view.undoReason) + '</p>'
        : '';
    const changedHtml = view.conditionsChanged
      ? '<p class="pivot-card__changed">Conditions changed — the forecast now points to ' +
        esc(otherLabel) +
        '. Your plan stays as it is unless you change it.</p>'
      : '';
    // The trigger, stated (iteration 11, leg A): an automatic
    // pick names the forecast fact that fired it, from the
    // engine's own assessment record, as its own line under the
    // settled line. A traveler's own pick needs none, and an
    // assessment that has not settled records no fact to state,
    // so the line is absent rather than invented.
    const triggerHtml =
      state.resolutionSource === 'forecast' && assessment.settled
        ? '<p class="pivot-card__forecast">' + esc(forecastLine(assessment)) + '</p>'
        : '';
    return (
      '<div class="pivot-card pivot-card--resolved"><p class="pivot-card__settled">' +
      esc(settledLine) +
      '</p>' +
      triggerHtml +
      flaggedHtml +
      changedHtml +
      undoHtml +
      noticeHtml +
      '</div>'
    );
  }

  if (state.phase === 'resolving' && state.pendingOptionId !== null) {
    const chosen = optionLabel(branch, state.pendingOptionId);
    return (
      '<div class="pivot-card pivot-card--resolving">' +
      pivotKick(view) +
      pivotHeader(view) +
      '<p class="pivot-card__settled">' +
      (state.resolutionSource === 'forecast'
        ? 'Weather settled — settling on ' + esc(chosen) + '…'
        : 'Settling on ' + esc(chosen) + '…') +
      '</p></div>'
    );
  }

  if (state.phase === 'expired') {
    const both = branch.options
      .map((o) => {
        const line = optionSummaryLine(view.summaries[o.id]);
        const lineHtml =
          line !== ''
            ? '<span class="pivot-card__side-line">' + esc(line) + '</span>'
            : '';
        return (
          '<div class="pivot-card__side"><span class="pivot-card__side-label">' +
          esc(o.label) +
          '</span>' +
          lineHtml +
          chooseButton(branch, o.id, 'Choose this plan') +
          '</div>'
        );
      })
      .join('');
    return (
      '<div class="pivot-card pivot-card--expired">' +
      pivotKick(view) +
      '<p class="pivot-card__expired-line">We couldn\'t decide — pick one.</p>' +
      '<div class="pivot-card__sides">' +
      both +
      '</div>' +
      warningHtml +
      noticeHtml +
      '</div>'
    );
  }

  // Open: front and alternate. The header leads with the fork
  // time and the condition; the front face carries its option's
  // summary line, the forecast line, the contract line, and
  // exactly two actions: its own commit (the one filled button)
  // and the preview that brings the other face forward without
  // choosing it. The Choice details disclosure sits under the
  // stack, closed. The peeking face carries the other side's
  // whole summary (its name and condition in the label, then its
  // length and its stops), so both plans can be weighed without
  // a flip (set K judging: a name alone on the peek left the
  // front's privilege unjustified on the card's face, above all
  // while the forecast is unavailable). The peek stays aria
  // hidden because it holds nothing the flip does not bring
  // forward in full: flipped to the front, the other face
  // carries the same summary line and the same two actions in
  // the same roles, with its own commit.
  const frontId = state.frontOptionId;
  const backId = frontId === sides.dryOptionId ? sides.wetOptionId : sides.dryOptionId;
  const frontLabel = optionLabel(branch, frontId);
  const backLabel = optionLabel(branch, backId);
  const frontLine = optionSummaryLine(view.summaries[frontId]);
  const backLine = optionSummaryLine(view.summaries[backId]);
  const peekLineHtml =
    backLine !== ''
      ? '<span class="pivot-card__peek-line">' + esc(backLine) + '</span>'
      : '';
  const faceLineHtml =
    frontLine !== ''
      ? '<p class="pivot-card__option-line">' + esc(frontLine) + '</p>'
      : '';
  return (
    '<div class="pivot-card pivot-card--open">' +
    pivotKick(view) +
    pivotHeader(view) +
    '<div class="pivot-card__stack">' +
    '<div class="pivot-card__peek" aria-hidden="true">' +
    '<span class="pivot-card__peek-label">' +
    esc(backLabel) +
    '</span>' +
    peekLineHtml +
    '</div>' +
    '<div class="pivot-card__face"><span class="pivot-card__face-label">' +
    esc(frontLabel) +
    '</span>' +
    faceLineHtml +
    '<p class="pivot-card__forecast">' +
    esc(forecastLine(assessment)) +
    '</p>' +
    '<p class="pivot-card__contract">' +
    esc(PIVOT_CONTRACT_LINE) +
    '</p>' +
    '<p class="pivot-card__actions">' +
    chooseButton(branch, frontId, 'Choose this plan') +
    ' <button class="btn-secondary pivot-card__flip" data-action="pivot-flip" data-branch="' +
    esc(branch.id) +
    '">Preview the other plan</button></p>' +
    '</div></div>' +
    choiceDetailsHtml() +
    warningHtml +
    noticeHtml +
    '</div>'
  );
}

/** The note a qualifying branch that is not the day's pivot wears. */
export const SECOND_PIVOT_NOTE =
  'Only one weather pivot runs on a day, so this one stays a plain choice for now.';

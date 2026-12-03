// Change review renderer: the shared legible presentation for
// every schedule change proposal (core/change-review.ts). Framework
// free; all text via textContent, because titles are user content.
//
// The element always carries its own readable colors through the
// .change-review rules in style.css (dark ink on the app's surface,
// never an inherited color): the stay longer preview once rendered
// in the Today shell's cream text on a cream card and was
// effectively invisible, and this component must never inherit
// that failure from any ancestor again.
import type { ChangeReview, ChangeReviewBeforeAfterRow, ChangeReviewEntry } from '../core/change-review';
import { primaryConfirmHaptic } from '../services/haptics-capacitor';
import { mascotFigure, mascotPoseFor } from './mascot';

export interface ChangeReviewRenderOptions {
  /** Render the applied state line instead of the proposal line. */
  applied?: boolean;
  /** Apply and Cancel actions for a proposal. Omit both for a
   *  read only review (the recovery sequence carries no apply). */
  onApply?: () => void;
  onCancel?: () => void;
  applyLabel?: string;
  cancelLabel?: string;
  /** The applied review's undo. When given with `applied`, the
   *  review renders it once: at primary weight pinned to the box's
   *  bottom edge as the sticky element itself (no wrapper), so the
   *  undo stays reachable however tall the review grows (iteration 7
   *  leg A, weighted in iteration 8, wrapper removed iteration 14).
   *  Callers pass their own label; the undo is the caller's, never
   *  the renderer's. */
  onUndo?: () => void;
  undoLabel?: string;
  /** The recap's link to the timeline (iteration 11, leg A):
   *  when given, and the review names the one item the change
   *  touched, the review renders a quiet "See it on the day"
   *  control that hands that item's id back to the caller, who
   *  scrolls the day view to its card and marks it. Rendered
   *  only with a target: a review that touched no single item
   *  offers no link. The renderer enforces the rest of the
   *  contract itself: the recap is the applied state, so without
   *  `applied` the control never renders, however the option is
   *  passed (slice 14b claim 6). */
  onSeeOnDay?: (itemId: string) => void;
}

/** The recap's timeline link label (iteration 11, leg A). */
export const CHANGE_REVIEW_SEE_ON_DAY_LABEL = 'See it on the day';

/** The badge every removal row carries. A removal is the one
 *  consequence in the review a traveler must never mistake for a
 *  move, so it is marked in the row itself, not only by the group
 *  heading above it. The word matches the group's own heading. */
export const CHANGE_REVIEW_REMOVAL_BADGE = 'Leaves';

// The applied review's disclosure label (iteration 12, set M
// judging, claim 5): the applied box is a receipt, and the full
// explanation stands behind this one disclosure, word for word.
export const CHANGE_REVIEW_DETAILS_LABEL = 'How the plan changed';

// Job 3: the four headed steps inside the disclosure, in order.
// Every word of the existing explanation is preserved, grouped
// under these headings so the traveler reads the receipt as a
// sequence of short steps instead of one undifferentiated block.
export const CHANGE_REVIEW_STEP_WHAT_YOU_ASKED = 'What you asked';
export const CHANGE_REVIEW_STEP_WHAT_CHANGED = 'What changed';
export const CHANGE_REVIEW_STEP_WHAT_DID_NOT_CHANGE = 'What did not change';
export const CHANGE_REVIEW_STEP_WHAT_STAYS = 'What stays';

// Job 3: the chevron characters for the disclosure toggle.
// Down when collapsed, up when expanded.
export const CHANGE_REVIEW_CHEVRON_DOWN = '\u25BE'; // ▾
export const CHANGE_REVIEW_CHEVRON_UP = '\u25B4'; // ▴

/**
 * The recap paragraph, split into its single fact lines (iteration
 * 8, shell and review leg): what changed, what moves, what leaves,
 * each stated reason, each on its own line with air between them,
 * instead of one bold block the eye has to unpack. The split is
 * presentational only: it breaks after each sentence end and each
 * clause break, the punctuation stays with its own line, and the
 * lines joined by single spaces reproduce the engine's summary
 * word for word, so no fact is added, dropped, or reworded.
 */
export function changeReviewSummaryLines(summaryLine: string): string[] {
  return summaryLine.split(/(?<=[.;])\s+/).filter((line) => line.length > 0);
}

function group(
  className: string,
  heading: string,
  entries: ChangeReviewEntry[],
  withReasons: boolean,
  markRemovals = false,
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'change-review__group ' + className;
  const h = document.createElement('h5');
  h.className = 'change-review__group-title';
  h.textContent = heading;
  wrap.appendChild(h);
  const list = document.createElement('ul');
  list.className =
    'change-review__list' + (markRemovals ? ' change-review__list--removals' : '');
  for (const entry of entries) {
    const li = document.createElement('li');
    const line = entry.line + (withReasons && entry.reason ? ' Why: ' + entry.reason : '');
    if (markRemovals) {
      li.className = 'change-review__entry change-review__entry--removal';
      const badge = document.createElement('span');
      badge.className = 'change-review__badge change-review__badge--removal';
      badge.textContent = CHANGE_REVIEW_REMOVAL_BADGE;
      const text = document.createElement('span');
      text.className = 'change-review__entry-line';
      text.textContent = line;
      li.append(badge, text);
    } else {
      li.textContent = line;
    }
    list.appendChild(li);
  }
  wrap.appendChild(list);
  return wrap;
}

/**
 * Build a headed step inside the disclosure: a wrapper with an h6
 * heading and one or more content elements beneath it. Returns null
 * when there is no content for this step, so the caller never
 * appends an empty heading. Framework free; all text via textContent.
 */
function disclosureStep(
  heading: string,
  contents: (HTMLElement | null)[],
): HTMLElement | null {
  const present = contents.filter((el): el is HTMLElement => el !== null);
  if (present.length === 0) return null;
  const step = document.createElement('div');
  step.className = 'change-review__step';
  const h = document.createElement('h6');
  h.className = 'change-review__step-title';
  h.textContent = heading;
  step.appendChild(h);
  for (const el of present) step.appendChild(el);
  return step;
}

/**
 * Build a before/after strip element from the review's rows.
 * Shared by both the above-the-fold placement and the disclosure
 * copy so neither duplicates the row formatting logic.
 */
function buildStripElement(rows: ChangeReviewBeforeAfterRow[]): HTMLElement {
  const strip = document.createElement('div');
  strip.className = 'change-review__group change-review__before-after';
  const list = document.createElement('ul');
  list.className = 'change-review__list';
  for (const row of rows) {
    const li = document.createElement('li');
    li.appendChild(document.createTextNode(row.label + ': '));
    const before = document.createElement('span');
    before.className = 'change-review__delta-before';
    before.textContent = row.before;
    li.appendChild(before);
    li.appendChild(document.createTextNode(' → '));
    const after = document.createElement('span');
    after.className = 'change-review__delta-after';
    after.textContent = row.after + '.';
    li.appendChild(after);
    list.appendChild(li);
  }
  strip.appendChild(list);
  return strip;
}

export function renderChangeReview(
  review: ChangeReview,
  options: ChangeReviewRenderOptions = {},
): HTMLElement {
  const box = document.createElement('div');
  box.className = 'change-review';
  box.dataset.state = options.applied ? 'applied' : 'proposed';
  box.dataset.kind = review.kind;

  const state = document.createElement('p');
  state.className = 'change-review__state';
  state.textContent = options.applied ? review.appliedStateLine : review.proposedStateLine;
  if (options.applied) {
    // The applied confirmation stands on its own line. Its one
    // undo lives as the sticky button at the box's bottom
    // edge (below), the placement that survives a tall review;
    // the quiet duplicate that sat beside this line in
    // iterations 7 and 8 is retired (iteration 10, leg A).
    box.appendChild(state);
  } else {
    // A proposal is the plans changing moment, the mascot's brand
    // signature pose: the traveler stands beside the state line in
    // the pivot pose, hand on hat, palm up. The pose carries tone
    // only; the state line above it carries the fact, and the
    // figure is aria-hidden like every mascot placement.
    const head = document.createElement('div');
    head.className = 'change-review__head';
    head.append(
      mascotFigure(mascotPoseFor({ dayPhase: 'inside', planChanging: true })),
      state,
    );
    box.appendChild(head);
  }

  // The trigger, stated (iteration 11, leg A): what caused the
  // change, as its own line ahead of the recap, in the review's
  // plain register. The core sets it only where a cause is
  // recorded, so its absence here is the honest case, never a
  // gap to fill.
  let trigger: HTMLElement | null = null;
  if (review.triggerLine) {
    trigger = document.createElement('p');
    trigger.className = 'change-review__trigger';
    trigger.textContent = review.triggerLine;
  }

  const summary = document.createElement('p');
  summary.className = 'change-review__summary';
  // One fact per line (see changeReviewSummaryLines): the lines
  // are spans inside the one summary paragraph, joined by the
  // original single spaces, so the paragraph's text is still the
  // engine's summary exactly, while each fact stands on its own
  // line with breathing room.
  changeReviewSummaryLines(review.summaryLine).forEach((line, index) => {
    if (index > 0) summary.appendChild(document.createTextNode(' '));
    const span = document.createElement('span');
    span.className = 'change-review__summary-line';
    span.textContent = line;
    summary.appendChild(span);
  });

  // Protected commitments, named (iteration 11, leg A): the
  // Fixed items the change was checked against and left
  // standing, as their own line under the summary, giving the
  // summary's "nothing else moves" sentence its evidence. The
  // core withholds the line where nothing was protected.
  let protectedEl: HTMLElement | null = null;
  if (review.protectedLine) {
    protectedEl = document.createElement('p');
    protectedEl.className = 'change-review__protected';
    protectedEl.textContent = review.protectedLine;
  }

  // The before and after strip (iteration 10, leg A): the stay
  // longer review's simple case carries two quiet rows under the
  // summary, the stayed item's end and the open span behind it,
  // before and after, in the review's own list type. The same
  // review object serves the preview and the applied state, so
  // the consequence is on the table before the change commits
  // as well as after. The core withholds the rows wherever the
  // case is not simple; the renderer shows what it is given.
  // Iteration 14: duration rows use → instead of "to".
  // Iteration 15: all before/after rows use → (the ends row's
  // "to" read as a range; a clock time change takes an arrow).
  let strip: HTMLElement | null = null;
  if (review.beforeAfter && review.beforeAfter.length > 0) {
    strip = buildStripElement(review.beforeAfter);
  }

  // A group section renders only when it holds entries (iteration
  // 9, leg A). The summary line already states each empty outcome
  // exactly once, in wording the core derives from which groups
  // are empty ("Nothing else moves and nothing leaves the plan."
  // when both are, the populated clause plus the one empty fact
  // when only one is), so an empty section beneath it said the
  // same fact a second and third time. Recovery reviews carry no
  // moves group at all: a recovery moves nothing on the plan, and
  // its steps render once as the numbered list right below the
  // review, so a "Moves later" group would contradict the summary
  // and duplicate them.
  const groups: HTMLElement[] = [];
  if (review.kind !== 'recovery' && review.moves.length > 0) {
    groups.push(
      group('change-review__group--moves', 'Moves later', review.moves, false),
    );
  }
  if (review.removals.length > 0) {
    groups.push(
      group(
        'change-review__group--removals',
        'Leaves the plan',
        review.removals,
        true,
        true,
      ),
    );
  }
  if (review.staysPut.length > 0) {
    groups.push(
      group('change-review__group--stays-put', 'Stays put', review.staysPut, false),
    );
  }
  let notes: HTMLElement | null = null;
  if (review.notes.length > 0) {
    notes = document.createElement('ul');
    notes.className = 'change-review__notes';
    for (const note of review.notes) {
      const li = document.createElement('li');
      li.textContent = note;
      notes.appendChild(li);
    }
  }

  let seeRow: HTMLElement | null = null;
  if (options.applied && options.onSeeOnDay && review.changedItemId) {
    // The recap's link to the timeline (iteration 11, leg A): a
    // quiet control in the review's secondary register, ahead of
    // the action rows. It is not an undo and never a second one:
    // it only takes the reader to the changed item's card. The
    // applied gate is the renderer's own: in proposal state the
    // change has not landed, so there is no day card to see yet
    // and the caller's mark handler must never be offered the
    // chance to mark an unchanged item (slice 14b claim 6).
    seeRow = document.createElement('p');
    seeRow.className = 'change-review__see';
    const see = document.createElement('button');
    see.type = 'button';
    see.className = 'change-review__see-button btn-secondary';
    see.textContent = CHANGE_REVIEW_SEE_ON_DAY_LABEL;
    const targetId = review.changedItemId;
    see.addEventListener('click', () => options.onSeeOnDay?.(targetId));
    seeRow.appendChild(see);
  }

  // Assembly (iteration 12, set M judging, claim 5). A proposal
  // keeps the flat layout it has always had: a decision still
  // being weighed reads in full, in the order above. The applied
  // review is a receipt instead: the state line (appended
  // first), one bold summary line carrying what changed, the
  // Undo, and the disclosure. The before and after strip, the
  // "See it on the day" link, the full explanation (trigger,
  // summary, protected line, groups, notes) all move behind the
  // disclosure labeled "How the plan changed", word for word,
  // none deleted. Duplication is removed by layering, never by
  // deleting facts.
  //
  // Iteration 14 tightening: the strip appears once (above the
  // fold in the old layout; now inside the disclosure since
  // iteration 15). The second copy that sat inside the
  // disclosure's "What changed" step is removed.
  //
  // Iteration 15 receipt tightening finish:
  //   (b) The summary stands once: it is the receipt line above
  //       the fold; the expanded "What changed" step carries only
  //       what the collapsed form omits (groups), never the
  //       summary verbatim.
  //   (d) The collapsed form is genuinely compact: status, one
  //       receipt line, Undo, and the disclosure row. The strip,
  //       the seeRow, and all detail move behind the disclosure.
  //
  // Job 3: the disclosure gains a visible chevron that points
  // down when collapsed and up when expanded, and groups the
  // explanation into four headed steps in this order:
  //   1. What you asked  (trigger)
  //   2. What changed    (strip, moves, removals)
  //   3. What did not change  (protected line)
  //   4. What stays      (staysPut group, notes)
  // Every word of the existing explanation is preserved inside
  // those steps; nothing is deleted.
  if (options.applied) {
    const lines = changeReviewSummaryLines(review.summaryLine);
    if (lines.length > 0) {
      const receipt = document.createElement('p');
      receipt.className = 'change-review__receipt';
      receipt.textContent = lines[0];
      box.appendChild(receipt);
    }
    const details = document.createElement('details');
    details.className = 'change-review__details';
    const disclosure = document.createElement('summary');
    disclosure.className = 'change-review__disclosure';

    // Job 3: visible chevron. A span inside the summary element
    // carries the chevron character; a toggle listener flips it
    // from down (collapsed) to up (expanded) whenever the native
    // <details> element opens or closes.
    const disclosureText = document.createElement('span');
    disclosureText.className = 'change-review__disclosure-text';
    disclosureText.textContent = CHANGE_REVIEW_DETAILS_LABEL;
    const chevron = document.createElement('span');
    chevron.className = 'change-review__chevron';
    chevron.setAttribute('aria-hidden', 'true');
    chevron.textContent = CHANGE_REVIEW_CHEVRON_DOWN;
    disclosure.append(disclosureText, chevron);
    details.appendChild(disclosure);

    details.addEventListener('toggle', () => {
      chevron.textContent = details.open
        ? CHANGE_REVIEW_CHEVRON_UP
        : CHANGE_REVIEW_CHEVRON_DOWN;
    });

    // Iteration 20: intercept the summary activation so the native
    // disclosure state can change while its measured height moves
    // between the summary-only and fully expanded dimensions. The
    // final layout is left to <details> once the transition settles.
    disclosure.addEventListener('click', (event) => {
      event.preventDefault();
      const opening = !details.open;
      const reduceMotion =
        typeof window !== 'undefined' &&
        !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (reduceMotion) {
        details.open = opening;
        return;
      }

      const startHeight = details.getBoundingClientRect().height;
      if (opening) {
        details.className = details.className
          .replace(/\s*change-review__details--animating-closed\b/, '')
          .trim();
      } else {
        // Keep the step content rendered while the closed details
        // element is being clipped down to its summary row.
        details.className += ' change-review__details--animating-closed';
      }
      details.open = opening;
      const endHeight = opening
        ? details.scrollHeight
        : disclosure.getBoundingClientRect().height;
      if (Math.abs(startHeight - endHeight) < 1) {
        details.style.height = '';
        details.style.overflow = '';
        details.className = details.className
          .replace(/\s*change-review__details--animating-closed\b/, '')
          .trim();
        return;
      }
      details.style.height = `${startHeight}px`;
      details.style.overflow = 'hidden';
      details.getBoundingClientRect();
      details.addEventListener(
        'transitionend',
        (transitionEvent) => {
          if (transitionEvent.target !== details || transitionEvent.propertyName !== 'height') return;
          details.style.height = '';
          details.style.overflow = '';
          details.className = details.className
            .replace(/\s*change-review__details--animating-closed\b/, '')
            .trim();
        },
        { once: true },
      );
      window.requestAnimationFrame(() => {
        details.style.height = `${endHeight}px`;
      });
    });

    // Job 3: group the explanation into headed steps. Each step
    // renders only when it carries content, so an empty heading
    // never appears. The order is: what you asked, what changed,
    // what did not change, what stays.

    // Step 1 — What you asked: the trigger line.
    const step1 = disclosureStep(CHANGE_REVIEW_STEP_WHAT_YOU_ASKED, [trigger]);
    if (step1) details.appendChild(step1);

    // Step 2 — What changed: the full summary, the strip, the
    // seeRow, the moves group, and the removals group. These are
    // the elements that describe what the change actually did.
    // Iteration 15: the summary element is excluded from step 2
    // because the receipt line above the fold already carries the
    // head statement; the expanded view carries only what the
    // collapsed form omits. The strip and seeRow move here from
    // above the fold so the collapsed form is genuinely compact.
    // Collect the "what changed" groups: moves and removals.
    // Class membership is read from className, not classList:
    // this module sets className strings throughout, and the
    // test fake DOM implements className only.
    const changedGroups: (HTMLElement | null)[] = [strip, seeRow];
    for (const g of groups) {
      if (
        g.className.split(' ').includes('change-review__group--moves') ||
        g.className.split(' ').includes('change-review__group--removals')
      ) {
        changedGroups.push(g);
      }
    }
    const step2 = disclosureStep(CHANGE_REVIEW_STEP_WHAT_CHANGED, changedGroups);
    if (step2) details.appendChild(step2);

    // Step 3 — What did not change: the protected commitments line.
    const step3 = disclosureStep(CHANGE_REVIEW_STEP_WHAT_DID_NOT_CHANGE, [protectedEl]);
    if (step3) details.appendChild(step3);

    // Step 4 — What stays: the stays-put group and the notes.
    const staysContents: (HTMLElement | null)[] = [];
    for (const g of groups) {
      if (g.className.split(' ').includes('change-review__group--stays-put')) {
        staysContents.push(g);
      }
    }
    staysContents.push(notes);
    const step4 = disclosureStep(CHANGE_REVIEW_STEP_WHAT_STAYS, staysContents);
    if (step4) details.appendChild(step4);

    box.appendChild(details);
  } else {
    if (trigger) box.appendChild(trigger);
    box.appendChild(summary);
    if (protectedEl) box.appendChild(protectedEl);
    if (strip) box.appendChild(strip);
    for (const entry of groups) box.appendChild(entry);
    if (notes) box.appendChild(notes);
    if (seeRow) box.appendChild(seeRow);
  }

  if (options.onApply || options.onCancel) {
    const actions = document.createElement('p');
    actions.className = 'change-review__actions';
    if (options.onApply) {
      const apply = document.createElement('button');
      apply.type = 'button';
      apply.className = 'change-review__apply btn-primary';
      apply.textContent = options.applyLabel ?? 'Apply';
      // Double submit guard (fix/apply-actions-double-submit):
      // the Apply button disables itself synchronously on the
      // first activation. A second tap while the first is in
      // flight hits the disabled check and does nothing. The
      // caller's onApply runs at most once per render.
      let applyInFlight = false;
      apply.addEventListener('click', () => {
        if (applyInFlight) return;
        applyInFlight = true;
        apply.disabled = true;
        void primaryConfirmHaptic();
        options.onApply?.();
      });
      actions.appendChild(apply);
    }
    if (options.onCancel) {
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'change-review__cancel btn-secondary';
      cancel.textContent = options.cancelLabel ?? 'Cancel';
      cancel.addEventListener('click', () => options.onCancel?.());
      actions.append(document.createTextNode(' '), cancel);
    }
    box.appendChild(actions);
  }

  if (options.applied && options.onUndo) {
    // Iteration 14 tightening: the undo button stands as the
    // review's pinned action directly, without the <p> wrapper
    // that carried change-review__actions--sticky. The button
    // itself is the sticky element, keeping its pinned-to-bottom
    // placement, its 44px floor, and its primary treatment.
    const undo = document.createElement('button');
    undo.type = 'button';
    // Primary weight (iteration 8, shell and review leg): undoing
    // an applied change is the one action this box exists to make
    // safe, so the pinned button carries the system's strongest
    // treatment instead of the quiet outline it wore before. It
    // is the review's only undo (iteration 10, leg A): one
    // outcome sentence, one way back.
    undo.className = 'change-review__undo change-review__undo--sticky btn-primary';
    undo.textContent = options.undoLabel ?? 'Undo';
    undo.addEventListener('click', () => options.onUndo?.());
    box.appendChild(undo);
  }
  return box;
}

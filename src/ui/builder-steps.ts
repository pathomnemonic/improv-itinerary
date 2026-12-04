// Trip builder step progression. Presentation only: the builder is
// four steps on one page (src/ui/app.ts renderBuilder), and this
// module names them, labels them the way the startup flow labels its
// steps (a step label plus the named step: "Step 1 of 4 · Where and
// when"), and gives each step exactly one obvious continuation.
// Steps 1 to 3 continue to the next step's section on the same page;
// step 4's continuation is the form's own submit, "Build the trip".
// No builder logic lives here: clustering, placement and overflow in
// src/core/builder.ts are untouched by anything in this file.

export interface BuilderStep {
  /** 1 based step number. */
  n: number;
  /** The named step, as shown in its heading. */
  name: string;
  /** Id of the step's section element in the builder page. */
  anchorId: string;
  /** The one continuation action for this step. */
  continueLabel: string;
  /** Anchor the continuation points at, or null for the final step,
   * whose continuation is the submit button itself. */
  continueTargetId: string | null;
}

export const BUILDER_STEPS: readonly BuilderStep[] = [
  {
    n: 1,
    name: 'Where and when',
    anchorId: 'builder-step-1',
    continueLabel: 'Continue to sights and dishes',
    continueTargetId: 'builder-step-2',
  },
  {
    n: 2,
    name: 'Sights and dishes',
    anchorId: 'builder-step-2',
    continueLabel: 'Continue to where to stay',
    continueTargetId: 'builder-step-3',
  },
  {
    n: 3,
    name: 'Where to stay',
    anchorId: 'builder-step-3',
    continueLabel: 'Continue to build it',
    continueTargetId: 'builder-step-4',
  },
  {
    n: 4,
    name: 'Build it',
    anchorId: 'builder-step-4',
    continueLabel: 'Build the trip',
    continueTargetId: null,
  },
];

export const BUILDER_STEP_COUNT = BUILDER_STEPS.length;

/** "Step 1 of 4 · Where and when": which step, of how many, named.
 * Matches the startup flow's general approach (step label plus named
 * step, see STARTUP_STRINGS.stepOf and its "Step 1 of 2" kickers). */
export function builderStepLabel(step: BuilderStep): string {
  return 'Step ' + step.n + ' of ' + BUILDER_STEP_COUNT + ' · ' + step.name;
}

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** The step's heading: the progression label as the visible heading,
 * so the traveler always reads which step this is, of how many, and
 * what it is called, before the step's own content. */
export function builderStepHeadingHtml(step: BuilderStep): string {
  return (
    '<p class="builder-step-label">' +
    esc(builderStepLabel(step)) +
    '</p><h2>' +
    esc(step.name) +
    '</h2>'
  );
}

/** The step's one continuation, as HTML. Steps 1 to 3 get a single
 * button (never a link: this app routes on the URL hash, so an
 * in-page anchor href would be read as a route) carrying the target
 * step's section id; renderBuilder wires it to scroll and focus that
 * section. The final step returns an empty string: its continuation
 * is the submit button the builder form already carries ("Build the
 * trip"), and a second action beside it would be a second
 * continuation, not one obvious one. */
export function builderContinueHtml(step: BuilderStep): string {
  if (step.continueTargetId === null) return '';
  return (
    '<p class="builder-continue-row"><button type="button" class="builder-continue btn-secondary" data-builder-continue="' +
    esc(step.anchorId) +
    '" data-builder-target="' +
    esc(step.continueTargetId) +
    '">' +
    esc(step.continueLabel) +
    '</button></p>'
  );
}

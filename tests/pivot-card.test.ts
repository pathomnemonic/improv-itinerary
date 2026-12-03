// The pivot card's HTML per phase: the open stack (header with
// fork time and condition, front face, peeking other plan,
// forecast line, contract line, exactly two actions), the
// resolved line with its undo while the gate is open, and the
// expired state's two plain choices with their summary lines.

import {
  PIVOT_CHOICE_DETAILS_LINES,
  PIVOT_CONTRACT_LINE,
  pivotCardHtml,
  pivotOptionSummaries,
  type PivotCardView,
} from '../src/ui/pivot-card';
import {
  PIVOT_DEFERRAL_STEP_MIN,
  PIVOT_RESOLUTION_LEAD_MIN,
  PIVOT_UNDO_WINDOW_MIN,
  flipPivot,
  initialPivotState,
  pivotSides,
  pivotWindow,
  resolvePivotNow,
  type PivotState,
} from '../src/core/pivot';
import type { ForecastAssessment } from '../src/core/pivot';
import type { Branch, Item } from '../src/core/types';
import { it as test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function item(partial: Partial<Item> & Pick<Item, 'id' | 'title'>): Item {
  return {
    tripId: 'trip1',
    dayId: 'day1',
    kind: 'anchor',
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'u1',
    visibility: 'private',
    createdAtISO: '2027-05-01T00:00:00.000Z',
    ...partial,
  };
}

const ITEMS = [
  item({
    id: 'walk',
    title: 'Old town walk',
    startMin: 840,
    endMin: 960,
    branchId: 'fork',
    branchOptionId: 'opt-walk',
    conditions: { weather: 'dry' },
  }),
  item({
    id: 'museum',
    title: 'Maritime museum',
    kind: 'bench',
    startMin: 840,
    endMin: 960,
    branchId: 'fork',
    branchOptionId: 'opt-museum',
    conditions: { weather: 'rain' },
  }),
];

const BRANCH: Branch = {
  id: 'fork',
  tripId: 'trip1',
  dayId: 'day1',
  label: 'Good weather or rain',
  options: [
    { id: 'opt-walk', label: 'Walk the old town' },
    { id: 'opt-museum', label: 'Maritime museum' },
  ],
  scope: 'day',
  selectedOptionId: null,
  createdBy: 'u1',
};

const SIDES = pivotSides(BRANCH, ITEMS)!;
const WINDOW = pivotWindow(BRANCH, ITEMS, SIDES);

const UNSETTLED: ForecastAssessment = {
  recommendation: 'unsettled',
  settled: false,
  unknownReason: null,
  phrase: 'too close to call',
};

function view(state: PivotState, extra: Partial<PivotCardView> = {}): PivotCardView {
  return {
    branch: BRANCH,
    sides: SIDES,
    state,
    summaries: pivotOptionSummaries(BRANCH, ITEMS),
    assessment: UNSETTLED,
    window: WINDOW,
    warning: null,
    undoAvailable: false,
    undoReason: null,
    flaggedTitles: [],
    conditionsChanged: false,
    notice: null,
    ...extra,
  };
}

test('open card: header leads with fork time and condition, no Your call heading', () => {
  const html = pivotCardHtml(view(initialPivotState(BRANCH, SIDES)));
  assert.match(html, /pivot-card__header">2:00 PM · Weather decides</);
  assert.doesNotMatch(html, /Your call:/);
  assert.doesNotMatch(html, /Plan forks at/);
});

test('open card: front face, peeking other plan, forecast and contract lines', () => {
  const html = pivotCardHtml(view(initialPivotState(BRANCH, SIDES)));
  assert.match(html, /Walk the old town/);
  assert.match(html, /Maritime museum/);
  assert.match(html, /Forecast: too close to call\./);
  assert.ok(html.includes(PIVOT_CONTRACT_LINE));
});

test('open card: exactly two actions, one commit for the front face only', () => {
  const html = pivotCardHtml(view(initialPivotState(BRANCH, SIDES)));
  const chooses = html.match(/data-action="pivot-choose"/g) ?? [];
  assert.equal(chooses.length, 1);
  assert.match(html, /data-action="pivot-choose" data-branch="fork" data-option="opt-walk"/);
  assert.doesNotMatch(html, /data-option="opt-museum"/);
  // The one view action is a preview, named as one: flipping
  // brings the other face forward and chooses nothing, so the
  // label says Preview, never See (which read as a second,
  // quieter way to choose). The old third action (the "Choose
  // ... instead" link) stays gone.
  assert.match(
    html,
    /class="btn-secondary pivot-card__flip" data-action="pivot-flip" data-branch="fork">Preview the other plan</,
  );
  assert.doesNotMatch(html, /See the/);
  assert.doesNotMatch(html, /instead/);
  // Iteration 9, leg D: the pair is short and parallel ("Choose
  // this plan" / "Preview the other plan"). The face heading and
  // the peek already name the options in full, so the buttons no
  // longer carry long place names that risk wrapping (set J
  // judging). The commit still names its target by position:
  // data-option carries the front face's option id.
  assert.match(
    html,
    /data-action="pivot-choose" data-branch="fork" data-option="opt-walk">Choose this plan</,
  );
  assert.doesNotMatch(html, /Choose the/);
  assert.doesNotMatch(html, /Preview the Maritime/);
});

test('flipped card: the back face carries its own single commit action', () => {
  const flipped = flipPivot(initialPivotState(BRANCH, SIDES), BRANCH);
  const html = pivotCardHtml(view(flipped));
  const chooses = html.match(/data-action="pivot-choose"/g) ?? [];
  assert.equal(chooses.length, 1);
  assert.match(html, /data-action="pivot-choose" data-branch="fork" data-option="opt-museum"/);
  assert.doesNotMatch(html, /data-option="opt-walk"/);
  assert.match(html, /class="btn-secondary pivot-card__flip" data-action="pivot-flip" data-branch="fork">Preview the other plan</);
  // The flipped face's pair is the same short pair; its commit
  // targets the museum option by id, not by a long label.
  assert.match(
    html,
    /data-action="pivot-choose" data-branch="fork" data-option="opt-museum">Choose this plan</,
  );
  assert.ok(html.includes(PIVOT_CONTRACT_LINE));
});

test('condition labels: headings carry the condition, buttons stay short', () => {
  // The shipped sample's labels end with their condition
  // ("Riverside walk (if dry)"). The face heading and the peek
  // print the full labels; the two actions are the short pair
  // (iteration 9, leg D), so no button sentence swallows a
  // parenthesis or a long place name.
  const conditioned: Branch = {
    ...BRANCH,
    options: [
      { id: 'opt-walk', label: 'Riverside walk (if dry)' },
      { id: 'opt-museum', label: 'MAAT museum (if wet)' },
    ],
  };
  const sides = pivotSides(conditioned, ITEMS)!;
  const front = pivotCardHtml({
    ...view(initialPivotState(conditioned, sides)),
    branch: conditioned,
    sides,
  });
  assert.match(front, /pivot-card__face-label">Riverside walk \(if dry\)</);
  assert.match(
    front,
    /pivot-card__peek" aria-hidden="true"><span class="pivot-card__peek-label">MAAT museum \(if wet\)<\/span>/,
  );
  assert.match(front, />Choose this plan</);
  assert.match(front, />Preview the other plan</);
  assert.doesNotMatch(front, /Choose the Riverside/);
  assert.doesNotMatch(front, /Preview the MAAT/);
  const flipped = pivotCardHtml({
    ...view(flipPivot(initialPivotState(conditioned, sides), conditioned)),
    branch: conditioned,
    sides,
  });
  assert.match(flipped, />Choose this plan</);
  assert.match(flipped, />Preview the other plan</);
});

test('open card: no forecast reads exactly Forecast unavailable', () => {
  const html = pivotCardHtml(
    view(initialPivotState(BRANCH, SIDES), {
      assessment: {
        recommendation: 'unknown',
        settled: false,
        unknownReason: 'none-available',
        phrase: 'weather unavailable',
      },
    }),
  );
  assert.match(html, /Forecast unavailable\./);
  assert.doesNotMatch(html, /weather unavailable/);
});

test('open card: the weather warning shows after repeated failures', () => {
  const html = pivotCardHtml(
    view(initialPivotState(BRANCH, SIDES), {
      warning: 'Weather data unavailable — you may want to pick manually.',
    }),
  );
  assert.match(html, /Weather data unavailable/);
});

test('resolved card: the settled line names how it was chosen, undo while open', () => {
  const state = resolvePivotNow(
    initialPivotState(BRANCH, SIDES),
    'opt-museum',
    'forecast',
    '2027-05-15T12:35:00Z',
    755,
  );
  const html = pivotCardHtml(view(state, { undoAvailable: true }));
  assert.match(html, /Weather settled — switched to Maritime museum\./);
  assert.match(html, /data-action="pivot-undo"/);
  const manual = pivotCardHtml(
    view(
      resolvePivotNow(
        initialPivotState(BRANCH, SIDES),
        'opt-walk',
        'traveler',
        '2027-05-15T12:35:00Z',
        755,
      ),
    ),
  );
  assert.match(manual, /You picked Walk the old town\./);
  assert.doesNotMatch(manual, /pivot-undo/);
});

test('resolved card: flagged bookings and the conditions changed note', () => {
  const state = resolvePivotNow(
    initialPivotState(BRANCH, SIDES),
    'opt-walk',
    'forecast',
    '2027-05-15T12:35:00Z',
    755,
  );
  const html = pivotCardHtml(
    view(state, {
      undoAvailable: true,
      flaggedTitles: ['Old town walk'],
      conditionsChanged: true,
    }),
  );
  assert.match(html, /Kept and flagged: Old town walk/);
  assert.match(html, /Undo will not cancel those/);
  assert.match(html, /Conditions changed — the forecast now points to Maritime museum/);
  assert.match(html, /Your plan stays as it is/);
});

test('expired card: both plans side by side, no auto choice', () => {
  const state = { ...initialPivotState(BRANCH, SIDES), phase: 'expired' as const };
  const html = pivotCardHtml(view(state));
  assert.match(html, /We couldn't decide — pick one\./);
  assert.match(html, /data-option="opt-walk"/);
  assert.match(html, /data-option="opt-museum"/);
  // The expired phase's commit already speaks the short label
  // the open pair adopted in iteration 9, leg D: one per side.
  assert.equal((html.match(/>Choose this plan</g) ?? []).length, 2);
});

test('expired card: each option carries its summary line (durations and stop descriptions)', () => {
  // GPT 9 fix: the expired branch renders each option's summary
  // line (optionSummaryLine over view.summaries) beside its label,
  // matching the open branch, so the manual pick keeps the durations
  // and stop descriptions the open card showed.
  const state = { ...initialPivotState(BRANCH, SIDES), phase: 'expired' as const };
  const html = pivotCardHtml(view(state));
  // The walk's summary: 2 hours · Old town walk (duration + description,
  // because the stop title says more than the option name).
  assert.match(html, /pivot-card__side-line">2 hours · Old town walk</);
  // The museum's summary: 2 hours alone (the stop title restates
  // the option name, so the description is absent).
  assert.match(html, /pivot-card__side-line">2 hours</);
  assert.doesNotMatch(html, /pivot-card__side-line">2 hours · Maritime museum</);
});

test('expired card: summary lines absent when summaries have no data', () => {
  // When an option has no statable length or description, the
  // expired side omits the line element entirely rather than
  // rendering an empty span.
  const emptySummaries: Record<string, { durationText: string | null; description: string | null }> = {
    'opt-walk': { durationText: null, description: null },
    'opt-museum': { durationText: null, description: null },
  };
  const state = { ...initialPivotState(BRANCH, SIDES), phase: 'expired' as const };
  const html = pivotCardHtml(view(state, { summaries: emptySummaries }));
  assert.doesNotMatch(html, /pivot-card__side-line/);
  // Labels and buttons are still present.
  assert.match(html, /pivot-card__side-label/);
  assert.equal((html.match(/>Choose this plan</g) ?? []).length, 2);
});

test('open card: the Choice details disclosure is present and closed', () => {
  const html = pivotCardHtml(view(initialPivotState(BRANCH, SIDES)));
  // A native details element with no open attribute: closed by
  // default, titled "Choice details". Its summary wears the
  // disclosure mark (iteration 10: a chevron span ahead of the
  // words, the stylesheet giving the line a control's type and
  // weight), so the line reads as something that opens.
  assert.match(
    html,
    /<details class="pivot-card__details"><summary><span class="pivot-card__details-mark" aria-hidden="true">›<\/span>Choice details<\/summary>/,
  );
  assert.doesNotMatch(html, /<details[^>]*\sopen/);
  for (const line of PIVOT_CHOICE_DETAILS_LINES) {
    assert.ok(html.includes(line), 'details carry the line: ' + line.slice(0, 40));
  }
  // The flipped face carries it too: the disclosure belongs to
  // the open fork, not to one side.
  const flipped = pivotCardHtml(view(flipPivot(initialPivotState(BRANCH, SIDES), BRANCH)));
  assert.match(flipped, /Choice details<\/summary>/);
});

test('choice details lines state the engine numbers and the four answers', () => {
  // The numbers in the words are the engine's own constants, so
  // the disclosure cannot promise a cadence the code does not
  // run: checks begin one resolution lead before the fork, defer
  // in steps, and the undo window is the gate's own.
  assert.equal(PIVOT_CHOICE_DETAILS_LINES.length, 4);
  const [checks, never, telling, stopping] = PIVOT_CHOICE_DETAILS_LINES;
  assert.ok(checks.includes('starting 1 hour 30 minutes before the fork'));
  assert.ok(checks.includes('every 15 minutes'));
  assert.equal(PIVOT_RESOLUTION_LEAD_MIN, 90);
  assert.equal(PIVOT_DEFERRAL_STEP_MIN, 15);
  assert.ok(never.includes('never guesses'));
  assert.ok(never.includes('left to you'));
  assert.ok(telling.includes('picks first, then tells you'));
  assert.ok(telling.includes('15 minutes to undo'));
  assert.equal(PIVOT_UNDO_WINDOW_MIN, 15);
  assert.ok(stopping.includes('locks the fork'));
  assert.ok(stopping.includes('never overrides'));
});

test('open card: both options are legible without a flip', () => {
  // Iteration 10, fork parity. Each side shows its name, its
  // condition, and its length on the card's face: the front on
  // its option line, the back on the peek's line, at reading
  // size in the stylesheet. The walk's stops say more than its
  // name, so they ride its line as its description; the museum's
  // one stop only restates its name, so its line is the length
  // alone and the name is not said twice.
  const html = pivotCardHtml(view(initialPivotState(BRANCH, SIDES)));
  assert.match(html, /pivot-card__option-line">2 hours · Old town walk</);
  assert.match(html, /pivot-card__peek-line">2 hours</);
  assert.doesNotMatch(html, /pivot-card__peek-line">2 hours · Maritime museum</);
});

test('flipped card: the same summaries ride the other face and peek', () => {
  // Flipping changes which side is front, never what a side
  // says: the museum's face carries its length, and the walk
  // peeks with its length and its stops.
  const html = pivotCardHtml(view(flipPivot(initialPivotState(BRANCH, SIDES), BRANCH)));
  assert.match(html, /pivot-card__option-line">2 hours</);
  assert.match(html, /pivot-card__peek-line">2 hours · Old town walk</);
});

test('option summaries: the length is the option’s own, never the shared window', () => {
  // The two sides can differ, so each length comes from its own
  // stops: the span of timed stops, or the sum of stated
  // durations for untimed ones. Anything less complete states
  // nothing.
  const loose = [
    item({
      id: 'a',
      title: 'Gallery rooms',
      durationMin: 45,
      branchId: 'fork',
      branchOptionId: 'opt-walk',
    }),
    item({
      id: 'b',
      title: 'Courtyard café',
      durationMin: 30,
      branchId: 'fork',
      branchOptionId: 'opt-walk',
    }),
    item({
      id: 'c',
      title: 'Harbor stroll',
      startMin: 600,
      branchId: 'fork',
      branchOptionId: 'opt-museum',
    }),
  ];
  const summaries = pivotOptionSummaries(BRANCH, loose);
  assert.equal(summaries['opt-walk'].durationText, '1 hour 15 minutes');
  assert.equal(summaries['opt-museum'].durationText, null);
  // A dropped stop is not part of the plan and lends no length.
  const withDropped = pivotOptionSummaries(BRANCH, [
    ...ITEMS,
    item({
      id: 'gone',
      title: 'Dropped long stop',
      startMin: 600,
      endMin: 1400,
      branchId: 'fork',
      branchOptionId: 'opt-walk',
      status: 'dropped',
    }),
  ]);
  assert.equal(withDropped['opt-walk'].durationText, '2 hours');
});

test('option summaries: the description is the stops, unless they restate the name', () => {
  const summaries = pivotOptionSummaries(BRANCH, ITEMS);
  assert.equal(summaries['opt-walk'].description, 'Old town walk');
  assert.equal(summaries['opt-museum'].description, null);
  // The condition suffix is not part of the name the titles are
  // weighed against.
  const conditioned: Branch = {
    ...BRANCH,
    options: [
      { id: 'opt-walk', label: 'Riverside walk (if dry)' },
      { id: 'opt-museum', label: 'MAAT museum (if wet)' },
    ],
  };
  const fixtureLike = [
    item({
      id: 'w',
      title: 'Riverside walk to the tower',
      durationMin: 120,
      branchId: 'fork',
      branchOptionId: 'opt-walk',
    }),
    item({
      id: 'm',
      title: 'MAAT museum',
      durationMin: 120,
      branchId: 'fork',
      branchOptionId: 'opt-museum',
    }),
  ];
  const cs = pivotOptionSummaries(conditioned, fixtureLike);
  assert.equal(cs['opt-walk'].description, 'Riverside walk to the tower');
  assert.equal(cs['opt-walk'].durationText, '2 hours');
  assert.equal(cs['opt-museum'].description, null);
});

test('settled and expired cards carry no Choice details disclosure', () => {
  const resolved = pivotCardHtml(
    view(
      resolvePivotNow(
        initialPivotState(BRANCH, SIDES),
        'opt-walk',
        'forecast',
        '2027-05-15T12:35:00Z',
        755,
      ),
    ),
  );
  assert.doesNotMatch(resolved, /Choice details/);
  const expired = pivotCardHtml(
    view({ ...initialPivotState(BRANCH, SIDES), phase: 'expired' as const }),
  );
  assert.doesNotMatch(expired, /Choice details/);
});

test('attribute ids are escaped: a quote in a branch or option id cannot break out', () => {
  // Ids minted inside the app are safe, but branch records also
  // arrive through import and shared trips and nothing validates
  // them. The choose, flip, and undo buttons interpolate branch.id
  // (and the choose button the option id) into data attributes;
  // those values go through esc like the visible text does.
  const quoted: Branch = {
    ...BRANCH,
    id: 'fo"rk',
    options: [
      { id: 'opt-"walk', label: 'Walk the old town' },
      { id: 'opt-museum', label: 'Maritime museum' },
    ],
  };
  const quotedItems = [
    item({
      id: 'walk',
      title: 'Old town walk',
      startMin: 840,
      endMin: 960,
      branchId: 'fo"rk',
      branchOptionId: 'opt-"walk',
      conditions: { weather: 'dry' },
    }),
    item({
      id: 'museum',
      title: 'Maritime museum',
      kind: 'bench',
      startMin: 840,
      endMin: 960,
      branchId: 'fo"rk',
      branchOptionId: 'opt-museum',
      conditions: { weather: 'rain' },
    }),
  ];
  const sides = pivotSides(quoted, quotedItems)!;
  const quotedView = (state: PivotState, extra: Partial<PivotCardView> = {}): PivotCardView => ({
    ...view(state, extra),
    branch: quoted,
    sides,
    summaries: pivotOptionSummaries(quoted, quotedItems),
    window: pivotWindow(quoted, quotedItems, sides),
  });
  const open = pivotCardHtml(quotedView(initialPivotState(quoted, sides)));
  assert.match(open, /data-branch="fo&quot;rk"/);
  assert.match(open, /data-option="opt-&quot;walk"/);
  assert.doesNotMatch(open, /data-branch="fo"rk"/);
  const resolved = pivotCardHtml(
    quotedView(
      resolvePivotNow(
        initialPivotState(quoted, sides),
        'opt-museum',
        'forecast',
        '2027-05-15T12:35:00Z',
        755,
      ),
      { undoAvailable: true },
    ),
  );
  assert.match(resolved, /data-action="pivot-undo" data-branch="fo&quot;rk"/);
  assert.doesNotMatch(resolved, /data-branch="fo"rk"/);
});

test('open pivot card: teal shell and on-teal registers are pinned in CSS', () => {
  const css = readFileSync('src/style.css', 'utf8');
  const openGround = /\.pivot-card--open\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
  assert.match(openGround, /background:\s*linear-gradient\(180deg,\s*var\(--teal-panel\),\s*var\(--teal-deep\)\)/);
  assert.match(openGround, /padding:\s*12px/);
  assert.match(openGround, /border-radius:\s*18px/);
  assert.match(openGround, /color:\s*var\(--cream\)/);

  const kick = /\.pivot-card--open\s+\.pivot-card__kick\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
  assert.match(kick, /color:\s*var\(--amber-bright\)/);
  assert.match(kick, /font-size:\s*var\(--type-label\)/);
  assert.match(kick, /font-weight:\s*800/);
  assert.match(kick, /letter-spacing:\s*1\.5px/);
  assert.match(kick, /text-transform:\s*uppercase/);

  const header = /\.pivot-card--open\s+\.pivot-card__header\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
  assert.match(header, /color:\s*var\(--cream\)/);

  const details = /\.pivot-card--open\s+\.pivot-card__details\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
  assert.match(details, /color:\s*var\(--cream\)/);
  const summary = /\.pivot-card--open\s+\.pivot-card__details\s+summary\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
  assert.match(summary, /color:\s*var\(--cream\)/);

  const warning = /\.pivot-card--open\s+\.pivot-card__warning\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
  assert.match(warning, /color:\s*var\(--amber-bright\)/);
});

test('Choice details mark uses the disclosure chevron size', () => {
  const css = readFileSync('src/style.css', 'utf8');
  const mark = /\.pivot-card__details-mark \{([^}]*)\}/.exec(css)?.[1] ?? '';
  assert.match(mark, /font-size:\s*1\.25em/);
});

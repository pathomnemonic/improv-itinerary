// The departure horizon: phase boundaries, the continuous
// interpolation (monotonic width and color as the leave by moment
// approaches), the overdue arithmetic, and the honest unknown
// state (no invented leave by, a calm bar, an explicit action).
// Plus the mount's phase announcements and action buttons against
// the fake DOM. Iteration 6, leg A adds the unknown state's block
// layout (wrapping, never clipped, the only departure surface on
// Today now that the large Next card no longer renders there).

import {
  departureHorizon,
  openMinutesBeforeStop,
  type HorizonInput,
} from '../src/core/departure-horizon';
import { allInLeaveByBreakdown } from '../src/core/leaveby';
import { visibleUnderBranch } from '../src/core/derive';
import { buildSampleLisbonPorto } from '../src/data/fixture-samples';
import type { Item } from '../src/core/types';
import { mount, shouldAnnouncePhase } from '../src/ui/departure-horizon';
import { FakeElement, installFakeDocument } from './fake-dom';
import { it as test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

function input(partial: Partial<HorizonInput>): HorizonInput {
  return {
    targetTitle: 'Harbor tour',
    startMin: 600,
    travelMin: 20,
    bufferMin: 10,
    nowMin: 480,
    ...partial,
  };
}
// Default fixture: start 10:00, travel 20, cushion 10, so the
// leave by is 9:30 (570) and the default now (480) leaves 90
// minutes, exactly the window's edge.

test('dormant: nothing next, already started, or beyond the window', () => {
  assert.equal(departureHorizon(input({ targetTitle: null })).phase, 'dormant');
  assert.equal(departureHorizon(input({ startMin: null })).phase, 'dormant');
  assert.equal(departureHorizon(input({ nowMin: 601 })).phase, 'dormant');
  assert.equal(departureHorizon(input({ nowMin: 470 })).phase, 'dormant');
});

test('input contract: unusable numbers resolve to dormant, never a confident state', () => {
  // Code pass round 2, slice 2 core addendum (Claude 17; GPT 5
  // and 6): the function validated nothing. A NaN travel time
  // failed the null test and every comparison on remaining, so
  // it landed in the hot branch carrying NaN fraction, width,
  // and color values; a zero awareness window divided by zero
  // in the same fraction. Unusable numbers now resolve to
  // dormant instead of rendering confident nonsense.
  const bad: Array<Partial<HorizonInput>> = [
    { travelMin: Number.NaN },
    { travelMin: Number.POSITIVE_INFINITY },
    { travelMin: Number.NEGATIVE_INFINITY },
    { travelMin: -1 },
    { bufferMin: Number.NaN },
    { bufferMin: Number.POSITIVE_INFINITY },
    { bufferMin: -1 },
    { startMin: Number.NaN },
    { startMin: Number.POSITIVE_INFINITY },
    { startMin: -1 },
    { nowMin: Number.NaN },
    { nowMin: Number.POSITIVE_INFINITY },
    { nowMin: -1 },
    { awarenessWindowMin: 0 },
    { awarenessWindowMin: -30 },
    { awarenessWindowMin: Number.NaN },
    { awarenessWindowMin: Number.POSITIVE_INFINITY },
  ];
  for (const partial of bad) {
    const result = departureHorizon(input(partial));
    assert.equal(result.phase, 'dormant', JSON.stringify(partial));
    assert.equal(result.label, '', JSON.stringify(partial));
    assert.ok(Number.isFinite(result.fraction), JSON.stringify(partial));
    assert.ok(Number.isFinite(result.widthPercent), JSON.stringify(partial));
  }
  // A NaN travel time is corruption, not missing travel: it must
  // not select the unknown state, which is reserved for the null
  // the callers actually produce for unknown travel.
  assert.notEqual(departureHorizon(input({ travelMin: Number.NaN })).phase, 'unknown');
  assert.equal(departureHorizon(input({ travelMin: null, nowMin: 540 })).phase, 'unknown');
});

test('input contract: a valid window override still resolves real states', () => {
  // The contract rejects only unusable windows; a positive
  // finite override keeps working. Leave by 570, now 560: 10
  // minutes remain inside a 30 minute window, the warm band.
  const result = departureHorizon(input({ awarenessWindowMin: 30, nowMin: 560 }));
  assert.equal(result.phase, 'warm');
  assert.ok(Number.isFinite(result.fraction));
});

test('dormant: every dormant path hands back a fresh result', () => {
  // Code pass round 2, slice 2 core addendum, Claude 10 and
  // GPT 7: the dormant state used to be one shared object
  // returned by reference, so a consumer mutating its result
  // corrupted every later dormant result. Each dormant path
  // (no target, already started, unknown travel beyond the
  // window, known travel beyond the window) must return its own
  // object, and mutating one must leave the next call's result
  // pristine.
  const paths: Array<Partial<HorizonInput>> = [
    { targetTitle: null },
    { nowMin: 601 },
    { travelMin: null, nowMin: 400 },
    { nowMin: 470 },
  ];
  for (const partial of paths) {
    const first = departureHorizon(input(partial));
    assert.equal(first.phase, 'dormant');
    first.label = 'corrupted';
    first.phase = 'hot';
    first.action = 'skip';
    const second = departureHorizon(input(partial));
    assert.notEqual(second, first);
    assert.equal(second.phase, 'dormant');
    assert.equal(second.label, '');
    assert.equal(second.action, null);
  }
});

test('boundary: the start minute itself is still the horizon\'s', () => {
  // Code pass slice 5, verified claim 1: the bar used to go
  // dormant at nowMin === startMin, vanishing at the exact minute
  // the stop starts even for a traveler still in transit. A point
  // stop counts as current until a minute past its start, so the
  // start minute still resolves a state; only the minute after
  // hands the stop over to dormant.
  const known = departureHorizon(input({ nowMin: 600 }));
  assert.equal(known.phase, 'overdue'); // the 9:30 leave by passed unleft
  assert.equal(known.overdueMin, 30);
  assert.equal(departureHorizon(input({ nowMin: 601 })).phase, 'dormant');
  // Unknown travel time at the start minute: the calm block, not
  // silence; a minute later the stop is under way and dormant.
  assert.equal(departureHorizon(input({ travelMin: null, nowMin: 600 })).phase, 'unknown');
  assert.equal(departureHorizon(input({ travelMin: null, nowMin: 601 })).phase, 'dormant');
});

test('boundary: zero minutes remaining is "Leave now", not a missed departure', () => {
  // Code pass slice 5, verified claim 2: at nowMin === leaveByMin
  // the overdue branch used to fire with "You needed to leave 0
  // minutes ago", the red bar, and the skip action. Zero
  // remaining is precisely on time; overdue is strictly negative.
  const r = departureHorizon(input({ nowMin: 570 }));
  assert.equal(r.phase, 'hot');
  assert.equal(r.label, 'Leave now for Harbor tour');
  assert.equal(r.ariaLabel, 'Next stop Harbor tour. Leave now for Harbor tour, by 9:30 AM.');
  assert.equal(r.remainingMin, 0);
  assert.equal(r.overdueMin, 0);
  assert.equal(r.action, null);
  // One minute later the departure really has been missed.
  const missed = departureHorizon(input({ nowMin: 571 }));
  assert.equal(missed.phase, 'overdue');
  assert.equal(missed.overdueMin, 1);
  assert.equal(missed.action, 'skip');
});

test('leave now parity: label and ariaLabel agree at the threshold', () => {
  // Code pass round 2, slice 2 core (Claude 5 and 11; GPT 9): at
  // remaining 0 and 1 the visual label said "Leave now" while the
  // ariaLabel still announced "approximately 0/1 minutes", so a
  // screen reader user heard a different instruction than a
  // sighted user saw. Both surfaces now derive from one shared
  // instruction.
  const one = departureHorizon(input({ nowMin: 569 }));
  assert.equal(one.remainingMin, 1);
  assert.equal(one.label, 'Leave now for Harbor tour');
  assert.equal(one.ariaLabel, 'Next stop Harbor tour. Leave now for Harbor tour, by 9:30 AM.');
  // Just above the threshold both surfaces count minutes again.
  const two = departureHorizon(input({ nowMin: 568 }));
  assert.equal(two.remainingMin, 2);
  assert.equal(two.label, 'Leave in 2 minutes for Harbor tour');
  assert.equal(
    two.ariaLabel,
    'Next stop Harbor tour. Leave in approximately 2 minutes, by 9:30 AM.',
  );
});

test('phases by time remaining: cool, warm, hot', () => {
  assert.equal(departureHorizon(input({ nowMin: 500 })).phase, 'cool'); // 70 left
  assert.equal(departureHorizon(input({ nowMin: 520 })).phase, 'warm'); // 50 left
  assert.equal(departureHorizon(input({ nowMin: 555 })).phase, 'hot'); // 15 left
  assert.equal(departureHorizon(input({ nowMin: 560 })).phase, 'hot'); // 10 left
});

test('interpolation: width grows and color warms monotonically', () => {
  let lastWidth = -1;
  let lastHue = Infinity;
  let lastFraction = -1;
  for (let remaining = 90; remaining >= 0; remaining -= 5) {
    const r = departureHorizon(input({ nowMin: 570 - remaining }));
    assert.ok(r.widthPercent > lastWidth, 'width grows at ' + remaining);
    assert.ok(r.hue < lastHue, 'hue warms at ' + remaining);
    assert.ok(r.fraction > lastFraction, 'fraction grows at ' + remaining);
    lastWidth = r.widthPercent;
    lastHue = r.hue;
    lastFraction = r.fraction;
  }
  const atLeaveBy = departureHorizon(input({ nowMin: 570 }));
  assert.equal(atLeaveBy.widthPercent, 100);
  assert.equal(atLeaveBy.leaveByMin, 570);
});

test('pulse and height follow the phase', () => {
  assert.equal(departureHorizon(input({ nowMin: 500 })).pulseSeconds, null);
  assert.equal(departureHorizon(input({ nowMin: 520 })).pulseSeconds, 4);
  assert.equal(departureHorizon(input({ nowMin: 560 })).pulseSeconds, 2);
  assert.equal(departureHorizon(input({ nowMin: 500 })).heightPx, 28);
  assert.equal(departureHorizon(input({ nowMin: 520 })).heightPx, 36);
  assert.equal(departureHorizon(input({ nowMin: 560 })).heightPx, 44);
});

test('overdue: how late, net of the cushion', () => {
  const r = departureHorizon(input({ nowMin: 580 }));
  assert.equal(r.phase, 'overdue');
  assert.equal(r.overdueMin, 10);
  assert.equal(r.lateByMin, 0); // the cushion absorbs the first 10
  const later = departureHorizon(input({ nowMin: 595 }));
  assert.equal(later.lateByMin, 15);
  assert.match(later.label, /needed to leave 25 minutes ago/);
  assert.match(later.label, /about 15 minutes late/);
  assert.equal(later.action, 'skip');
  assert.equal(later.pulseSeconds, null);
});

test('result contract: remainingMin, overdueMin, and fraction match their docs', () => {
  // Code pass round 2, slice 2 core addendum, claims 6 and 7 and
  // claim 15's residue: the overdue result used to expose its
  // negative remaining as remainingMin, against the field's own
  // doc ("known path only"). The contract the docs now state:
  // remainingMin counts down on the known path and is null in
  // overdue, whose overrun overdueMin carries; overdueMin is
  // positive only in the overdue result, with 0 as the not
  // overdue sentinel everywhere else; fraction is a bar layout
  // field the block result does not carry.
  const overdue = departureHorizon(input({ nowMin: 580 }));
  assert.equal(overdue.phase, 'overdue');
  assert.equal(overdue.remainingMin, null);
  assert.ok(overdue.overdueMin > 0);
  const known = departureHorizon(input({ nowMin: 500 }));
  assert.equal(known.remainingMin, 70);
  assert.equal(known.overdueMin, 0);
  const unknown = departureHorizon(input({ travelMin: null, nowMin: 540 }));
  assert.equal(unknown.layout, 'block');
  assert.equal(unknown.remainingMin, null);
  assert.equal(unknown.overdueMin, 0);
  assert.equal(unknown.fraction, 0);
  const dormant = departureHorizon(input({ targetTitle: null }));
  assert.equal(dormant.remainingMin, null);
  assert.equal(dormant.overdueMin, 0);
});

test('unknown: no invented leave by, a calm bar, an explicit action', () => {
  const r = departureHorizon(input({ travelMin: null, nowMin: 540 }));
  assert.equal(r.phase, 'unknown');
  assert.equal(r.leaveByMin, null);
  assert.equal(r.label, 'Travel time unknown');
  assert.match(r.detail ?? '', /Harbor tour/);
  assert.equal(r.action, 'check-travel-time');
  // Outside the window or already started, unknown stays dormant:
  // the bar never nags about a stop that is not next.
  assert.equal(departureHorizon(input({ travelMin: null, nowMin: 400 })).phase, 'dormant');
  assert.equal(departureHorizon(input({ travelMin: null, nowMin: 610 })).phase, 'dormant');
});

test('layout: only the unknown state is a block; every other state is the bar', () => {
  assert.equal(departureHorizon(input({ travelMin: null, nowMin: 540 })).layout, 'block');
  assert.equal(departureHorizon(input({ targetTitle: null })).layout, 'bar'); // dormant
  assert.equal(departureHorizon(input({ nowMin: 500 })).layout, 'bar'); // cool
  assert.equal(departureHorizon(input({ nowMin: 520 })).layout, 'bar'); // warm
  assert.equal(departureHorizon(input({ nowMin: 560 })).layout, 'bar'); // hot
  assert.equal(departureHorizon(input({ nowMin: 580 })).layout, 'bar'); // overdue
});

test('unknown: the reason line names the next stop, its fixed start, and the buffer it holds', () => {
  // Iteration 10: the line names the stop's start as fixed against
  // the unknown travel time, so the banner and the stop's Fixed
  // badge stop reading as a contradiction.
  // Iteration 14: the buffer is no longer called a "cushion" while
  // travel time is unknown.
  const r = departureHorizon(input({ travelMin: null, nowMin: 540, bufferMin: 30 }));
  assert.equal(
    r.detail,
    'Harbor tour is next. Its start, 10:00 AM, is fixed. ' +
      'The plan holds a buffer of 30 minutes for getting there.',
  );
  assert.equal(
    r.ariaLabel,
    'Departure time unavailable for Harbor tour. Its start, 10:00 AM, is fixed; ' +
      'the travel time to reach it is unknown, so no leave by time has been worked out. ' +
      'The plan holds a buffer of 30 minutes for getting there.',
  );
  const noCushion = departureHorizon(input({ travelMin: null, nowMin: 540, bufferMin: 0 }));
  assert.equal(noCushion.detail, 'Harbor tour is next. Its start, 10:00 AM, is fixed.');
});

test('aria completeness: the announced sentences carry what the detail carries', () => {
  // Code pass round 2, slice 2 core addendum, claims 12 and 14
  // (GPT 10): the ariaLabel is the sentence the live region
  // announces on entering overdue or unknown, and it used to
  // omit facts the visual detail states: the stop's start in
  // the overdue state, and the unscheduled span plus buffer in the
  // unknown state. Both are pinned present when the detail
  // carries them and absent when it does not.
  const overdue = departureHorizon(input({ nowMin: 580 }));
  assert.equal(overdue.detail, 'For Harbor tour, which starts 10:00 AM.');
  assert.equal(
    overdue.ariaLabel,
    'You needed to leave 10 minutes ago for Harbor tour, which starts 10:00 AM.',
  );
  const overdueLate = departureHorizon(input({ nowMin: 595 }));
  assert.equal(
    overdueLate.ariaLabel,
    'You needed to leave 25 minutes ago for Harbor tour, which starts 10:00 AM. ' +
      'Leaving now, you would arrive about 15 minutes late.',
  );
  // Unknown with both intervals: the aria sentence ends with the
  // same unscheduled span and buffer wording the detail carries.
  // Iteration 14: the wording says "unscheduled" (not "open") and
  // "buffer" (not "cushion") while travel time is unknown.
  const unknown = departureHorizon(
    input({ travelMin: null, nowMin: 540, bufferMin: 30, openBeforeMin: 45 }),
  );
  assert.ok(unknown.detail?.endsWith('There are 45 minutes unscheduled before it, ' +
    '30 minutes of which the plan holds as a buffer for getting there.'));
  assert.ok(unknown.ariaLabel.endsWith('There are 45 minutes unscheduled before it, ' +
    '30 minutes of which the plan holds as a buffer for getting there.'));
  // Unknown with neither: no invented context in either surface.
  const bare = departureHorizon(input({ travelMin: null, nowMin: 540, bufferMin: 0 }));
  assert.equal(bare.detail, 'Harbor tour is next. Its start, 10:00 AM, is fixed.');
  assert.equal(
    bare.ariaLabel,
    'Departure time unavailable for Harbor tour. Its start, 10:00 AM, is fixed; ' +
      'the travel time to reach it is unknown, so no leave by time has been worked out.',
  );
});

test('announcements fire only on arrival at hot, overdue, or unknown', () => {
  assert.equal(shouldAnnouncePhase('warm', 'hot'), true);
  assert.equal(shouldAnnouncePhase('hot', 'overdue'), true);
  assert.equal(shouldAnnouncePhase('cool', 'unknown'), true);
  assert.equal(shouldAnnouncePhase('cool', 'warm'), false);
  assert.equal(shouldAnnouncePhase('hot', 'hot'), false);
  assert.equal(shouldAnnouncePhase(null, 'cool'), false);
});

test('announcements: an urgent phase resolving to cool or warm speaks the all clear', () => {
  // Code pass round 2, slice 2, Claude 13: a traveler who heard
  // "overdue" and then recovers must hear the recovery too.
  assert.equal(shouldAnnouncePhase('overdue', 'warm'), true);
  assert.equal(shouldAnnouncePhase('overdue', 'cool'), true);
  assert.equal(shouldAnnouncePhase('hot', 'cool'), true);
  assert.equal(shouldAnnouncePhase('unknown', 'warm'), true);
  // Resolving into dormant stays silent (no words to speak), and
  // calm to calm was never an announcement.
  assert.equal(shouldAnnouncePhase('overdue', 'dormant'), false);
  assert.equal(shouldAnnouncePhase('hot', 'dormant'), false);
  assert.equal(shouldAnnouncePhase('warm', 'cool'), false);
});

test('mount: the unknown state offers its action and the click reaches the caller', () => {
  installFakeDocument();
  const container = new FakeElement('div');
  const actions: string[] = [];
  const handle = mount(container as unknown as HTMLElement, {
    targetTitle: 'Harbor tour',
    startMin: 600,
    travelMin: null,
    bufferMin: 10,
    nowMin: 540,
    onAction: (a) => actions.push(a),
  });
  const root = container.children[0] as unknown as FakeElement;
  assert.equal(root.dataset.phase, 'unknown');
  const fill = root.children[0] as unknown as FakeElement;
  const actionsEl = fill.children[2] as unknown as FakeElement;
  const button = actionsEl.children[0] as unknown as FakeElement;
  assert.equal(button.textContent, 'Check the travel time');
  button.dispatch('click', {});
  assert.deepEqual(actions, ['check-travel-time']);
  handle.destroy();
  assert.equal(container.children.length, 0);
});

test('mount: the root carries its name on a group role, so the name is exposed', () => {
  // Code pass round 2, slice 2, Claude 12: an aria-label on a
  // plain div reaches no one; the group role carries the name.
  installFakeDocument();
  const container = new FakeElement('div');
  const handle = mount(container as unknown as HTMLElement, {
    targetTitle: 'Harbor tour',
    startMin: 600,
    travelMin: 20,
    bufferMin: 10,
    nowMin: 500,
  });
  const root = container.children[0] as unknown as FakeElement;
  assert.equal(root.getAttribute('role'), 'group');
  assert.equal(
    root.getAttribute('aria-label'),
    departureHorizon({
      targetTitle: 'Harbor tour',
      startMin: 600,
      travelMin: 20,
      bufferMin: 10,
      nowMin: 500,
    }).ariaLabel,
  );
  assert.notEqual(root.getAttribute('aria-label'), '');
  handle.destroy();
});

test('mount: a first render already overdue or unknown announces; calmer phases stay silent', () => {
  // Code pass round 2, slice 2, Claude 11: the bar is not
  // focusable, so a missed or unknowable departure present on
  // arrival must be spoken, not only seen.
  installFakeDocument();
  const announcerOf = (handle: { destroy: () => void }, container: FakeElement) => {
    const root = container.children[0] as unknown as FakeElement;
    const announcer = root.children[1] as unknown as FakeElement;
    handle.destroy();
    return announcer.textContent;
  };
  const overdueContainer = new FakeElement('div');
  const overdueText = announcerOf(
    mount(overdueContainer as unknown as HTMLElement, {
      targetTitle: 'Harbor tour',
      startMin: 600,
      travelMin: 20,
      bufferMin: 10,
      nowMin: 580, // leave by was 570: already missed
    }),
    overdueContainer,
  );
  assert.match(overdueText, /needed to leave/);
  const unknownContainer = new FakeElement('div');
  const unknownText = announcerOf(
    mount(unknownContainer as unknown as HTMLElement, {
      targetTitle: 'Harbor tour',
      startMin: 600,
      travelMin: null,
      bufferMin: 10,
      nowMin: 540,
    }),
    unknownContainer,
  );
  assert.match(unknownText, /Departure time unavailable/);
  const hotContainer = new FakeElement('div');
  const hotText = announcerOf(
    mount(hotContainer as unknown as HTMLElement, {
      targetTitle: 'Harbor tour',
      startMin: 600,
      travelMin: 20,
      bufferMin: 10,
      nowMin: 560, // hot, but the traveler just opened the view
    }),
    hotContainer,
  );
  assert.equal(hotText, '');
  const coolContainer = new FakeElement('div');
  const coolText = announcerOf(
    mount(coolContainer as unknown as HTMLElement, {
      targetTitle: 'Harbor tour',
      startMin: 600,
      travelMin: 20,
      bufferMin: 10,
      nowMin: 500,
    }),
    coolContainer,
  );
  assert.equal(coolText, '');
});

test('mount: action buttons are stable nodes while the action set is unchanged', () => {
  // Code pass round 2, slice 2, GPT 12: a per minute render used
  // to destroy and recreate the buttons, dropping the node from
  // under a focused keyboard or assistive technology user.
  installFakeDocument();
  const container = new FakeElement('div');
  const actions: string[] = [];
  const base = {
    targetTitle: 'Harbor tour',
    startMin: 600,
    bufferMin: 10,
    onAction: (a: string) => actions.push(a),
  };
  const handle = mount(container as unknown as HTMLElement, {
    ...base,
    travelMin: null,
    nowMin: 540,
  });
  const root = container.children[0] as unknown as FakeElement;
  const fill = root.children[0] as unknown as FakeElement;
  const actionsEl = fill.children[2] as unknown as FakeElement;
  const checkButton = actionsEl.children[0] as unknown as FakeElement;
  checkButton.focus();
  handle.update({ ...base, travelMin: null, nowMin: 545 });
  assert.equal(actionsEl.children[0], checkButton);
  assert.equal(
    (globalThis as { document?: { activeElement?: unknown } }).document
      ?.activeElement,
    checkButton,
  );
  // A changed action set swaps the buttons, once.
  handle.update({ ...base, travelMin: 20, nowMin: 580 }); // overdue: skip
  assert.equal(actionsEl.children.length, 2);
  const skipButton = actionsEl.children[0] as unknown as FakeElement;
  const redoButton = actionsEl.children[1] as unknown as FakeElement;
  assert.equal(skipButton.textContent, 'Skip this stop');
  assert.equal(redoButton.textContent, 'Work it out again');
  handle.update({ ...base, travelMin: 20, nowMin: 585 });
  assert.equal(actionsEl.children[0], skipButton);
  assert.equal(actionsEl.children[1], redoButton);
  skipButton.dispatch('click', {});
  assert.deepEqual(actions, ['skip']);
  // Destroy removes the pooled listeners explicitly (Claude 15):
  // a detached button can no longer reach the caller.
  handle.destroy();
  skipButton.dispatch('click', {});
  assert.deepEqual(actions, ['skip']);
});

test('mount: recovering from hot to warm announces the all clear', () => {
  // Code pass round 2, slice 2, Claude 13, end to end: the
  // recovery is spoken in the new phase's own words.
  installFakeDocument();
  const container = new FakeElement('div');
  const base = { targetTitle: 'Harbor tour', startMin: 600, bufferMin: 10 };
  const handle = mount(container as unknown as HTMLElement, {
    ...base,
    travelMin: 20,
    nowMin: 520, // warm: silent first render
  });
  const root = container.children[0] as unknown as FakeElement;
  const announcer = root.children[1] as unknown as FakeElement;
  assert.equal(announcer.textContent, '');
  handle.update({ ...base, travelMin: 20, nowMin: 560 }); // hot
  assert.equal(
    announcer.textContent,
    departureHorizon({ ...base, travelMin: 20, nowMin: 560 }).ariaLabel,
  );
  // The travel time improves; the phase cools to warm and the
  // traveler hears that it did.
  handle.update({ ...base, travelMin: 5, nowMin: 560 });
  assert.equal(
    announcer.textContent,
    departureHorizon({ ...base, travelMin: 5, nowMin: 560 }).ariaLabel,
  );
  handle.destroy();
});

test('mount: reannouncing identical words clears the live region first', () => {
  // Code pass round 2, slice 2, GPT 13: leaving an urgent phase
  // through a silent one (dormant) and returning with the same
  // words must still produce a real change in the region, not an
  // identical assignment a reader may treat as no change.
  installFakeDocument();
  const container = new FakeElement('div');
  const base = { targetTitle: 'Harbor tour', startMin: 600, bufferMin: 10 };
  const handle = mount(container as unknown as HTMLElement, {
    ...base,
    travelMin: 20,
    nowMin: 520, // warm: silent first render
  });
  const root = container.children[0] as unknown as FakeElement;
  const announcer = root.children[1] as unknown as FakeElement;
  const descriptor = Object.getOwnPropertyDescriptor(
    FakeElement.prototype,
    'textContent',
  ) as PropertyDescriptor;
  const seen: string[] = [];
  Object.defineProperty(announcer, 'textContent', {
    configurable: true,
    get() {
      return descriptor.get?.call(announcer);
    },
    set(value: string) {
      seen.push(value);
      descriptor.set?.call(announcer, value);
    },
  });
  const hot = { ...base, travelMin: 20, nowMin: 560 };
  handle.update(hot);
  const hotLabel = departureHorizon(hot).ariaLabel;
  handle.update({ ...base, targetTitle: null, startMin: null, travelMin: 20, nowMin: 560 });
  handle.update(hot);
  assert.deepEqual(seen, [hotLabel, '', hotLabel]);
  handle.destroy();
});

test('mount: a hot bar renders its fill from the core interpolation', () => {
  installFakeDocument();
  const container = new FakeElement('div');
  const handle = mount(container as unknown as HTMLElement, {
    targetTitle: 'Harbor tour',
    startMin: 600,
    travelMin: 20,
    bufferMin: 10,
    nowMin: 560,
  });
  const root = container.children[0] as unknown as FakeElement;
  assert.equal(root.dataset.phase, 'hot');
  const fill = root.children[0] as unknown as FakeElement;
  assert.match(String(fill.style.width), /%$/);
  assert.match(String(fill.style.background), /^hsl\(/);
  const label = fill.children[0] as unknown as FakeElement;
  assert.match(label.textContent, /Leave in 10 minutes for Harbor tour/);
  handle.destroy();
});

test('mount: the unknown state renders the wrapping block, not the strip', () => {
  installFakeDocument();
  const container = new FakeElement('div');
  const handle = mount(container as unknown as HTMLElement, {
    targetTitle: 'Tram or train to Belém',
    startMin: 630,
    travelMin: null,
    bufferMin: 30,
    nowMin: 560,
  });
  const root = container.children[0] as unknown as FakeElement;
  assert.equal(root.dataset.phase, 'unknown');
  assert.match(root.className, /horizon--block/);
  // No fixed track height: the block sizes to its wrapped content,
  // so a long stop name can never be clipped by the container.
  assert.equal((root.style as unknown as Record<string, string>).height, '');
  const fill = root.children[0] as unknown as FakeElement;
  assert.match(fill.className, /horizon__fill--block/);
  const label = fill.children[0] as unknown as FakeElement;
  assert.equal(label.textContent, 'Travel time unknown');
  // The reason line carries the full event name, untruncated, with
  // the buffer the plan holds named in the same line.
  const detail = fill.children[1] as unknown as FakeElement;
  assert.equal(
    detail.textContent,
    'Tram or train to Belém is next. Its start, 10:30 AM, is fixed. ' +
      'The plan holds a buffer of 30 minutes for getting there.',
  );
  const actionsEl = fill.children[2] as unknown as FakeElement;
  const button = actionsEl.children[0] as unknown as FakeElement;
  assert.equal(button.textContent, 'Check the travel time');
  handle.destroy();
});

test('mount: a timed bar carries its state in words, not color alone', () => {
  installFakeDocument();
  const container = new FakeElement('div');
  const handle = mount(container as unknown as HTMLElement, {
    targetTitle: 'Harbor tour',
    startMin: 600,
    travelMin: 20,
    bufferMin: 10,
    nowMin: 500, // cool: 70 minutes before the 9:30 leave by
  });
  const root = container.children[0] as unknown as FakeElement;
  assert.equal(root.dataset.phase, 'cool');
  assert.doesNotMatch(root.className, /horizon--block/);
  assert.equal((root.style as unknown as Record<string, string>).height, '28px');
  const fill = root.children[0] as unknown as FakeElement;
  const label = fill.children[0] as unknown as FakeElement;
  assert.equal(label.textContent, 'Leave in 1 hour 10 minutes for Harbor tour');
  const detail = fill.children[1] as unknown as FakeElement;
  assert.match(detail.textContent, /^Leave by /);
  handle.destroy();
});

const css = readFileSync(join(process.cwd(), 'src/style.css'), 'utf8');

function cssRule(selectorWithBrace: string): string {
  const at = css.indexOf(selectorWithBrace);
  assert.ok(at >= 0, selectorWithBrace + ' exists in style.css');
  return css.slice(at, css.indexOf('}', at));
}

test('css: the block layout wraps; no single line truncation', () => {
  const block = cssRule('.horizon__fill--block {');
  assert.match(block, /flex-direction:\s*column/);
  assert.match(block, /white-space:\s*normal/);
  assert.doesNotMatch(block, /nowrap/);
  assert.doesNotMatch(block, /text-overflow/);
  const lines = cssRule('.horizon__fill--block .horizon__label,');
  assert.match(lines, /white-space:\s*normal/);
  assert.match(lines, /overflow-wrap:\s*break-word/);
});

test('css: the block action is a full 44px target', () => {
  const action = cssRule('.horizon--block .horizon__action {');
  assert.match(action, /min-height:\s*44px/);
});

test('today: the large Next card no longer renders on Today', () => {
  // The orange alert card ("LEAVE FOR <event> / Check the travel
  // time / A 30 min cushion is selected / Starts in 70 min · Starts
  // 10:30 AM", set G frame 17) was the Next card mounted into
  // #today-next. The horizon block is the single departure surface
  // now, so neither the mount point nor the mount call may return.
  const appSource = readFileSync(join(process.cwd(), 'src/ui/app.ts'), 'utf8');
  assert.equal(appSource.includes('id="today-next"'), false);
  assert.equal(appSource.includes('mountNextCard('), false);
});

test('unknown: the unscheduled span and buffer are stated without cushion or open wording', () => {
  // Iteration 14 cushion wording fix: the line states the
  // unscheduled span once and names the buffer as the plan's
  // allowance, never calling the span "open" or the buffer a
  // "cushion" while travel time is unknown.
  const apart = departureHorizon(
    input({ travelMin: null, nowMin: 540, bufferMin: 30, openBeforeMin: 45 }),
  );
  assert.equal(
    apart.detail,
    'Harbor tour is next. Its start, 10:00 AM, is fixed. There are 45 minutes unscheduled before it, ' +
      '30 minutes of which the plan holds as a buffer for getting there.',
  );
  // A buffer the size of the whole span: the plan holds that
  // entire span as a buffer, stated once.
  const whole = departureHorizon(
    input({ travelMin: null, nowMin: 540, bufferMin: 30, openBeforeMin: 30 }),
  );
  assert.equal(
    whole.detail,
    'Harbor tour is next. Its start, 10:00 AM, is fixed. There are 30 minutes unscheduled before it, ' +
      'and the plan holds that as a buffer for getting there.',
  );
  // An unscheduled span with no buffer: the span stands alone.
  const noCushion = departureHorizon(
    input({ travelMin: null, nowMin: 540, bufferMin: 0, openBeforeMin: 45 }),
  );
  assert.equal(
    noCushion.detail,
    'Harbor tour is next. Its start, 10:00 AM, is fixed. There are 45 minutes unscheduled before it.',
  );
  // No derived unscheduled span: the line names only the buffer,
  // and invents no span.
  const underived = departureHorizon(input({ travelMin: null, nowMin: 540, bufferMin: 30 }));
  assert.equal(
    underived.detail,
    'Harbor tour is next. Its start, 10:00 AM, is fixed. ' +
      'The plan holds a buffer of 30 minutes for getting there.',
  );
  // An empty unscheduled span is no span.
  const none = departureHorizon(
    input({ travelMin: null, nowMin: 540, bufferMin: 30, openBeforeMin: 0 }),
  );
  assert.equal(none.detail, underived.detail);
});

test('openMinutesBeforeStop: the span after the previous timed stop', () => {
  const mk = (partial: Partial<Item> & Pick<Item, 'id' | 'title'>): Item => ({
    tripId: 't',
    dayId: 'd',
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
    createdBy: 'u',
    visibility: 'private',
    createdAtISO: '2027-05-01T00:00:00.000Z',
    ...partial,
  });
  const market = mk({ id: 'm', title: 'Market', kind: 'bench', startMin: 540, endMin: 600 });
  const tram = mk({ id: 't', title: 'Tram', startMin: 630 });
  const later = mk({ id: 'l', title: 'Later', startMin: 660, endMin: 750 });
  assert.equal(openMinutesBeforeStop([market, tram, later], tram), 30);
  // The day's first timed stop has no bounded open span before it.
  assert.equal(openMinutesBeforeStop([market, tram], market), null);
  // A dropped stop is off the day and bounds nothing.
  const dropped = { ...market, status: 'dropped' as const };
  assert.equal(openMinutesBeforeStop([dropped, tram], tram), null);
  // Back to back stops leave no open span.
  const tight = mk({ id: 'x', title: 'Tight', startMin: 600, endMin: 630 });
  assert.equal(openMinutesBeforeStop([tight, tram], tram), null);
});

test('openMinutesBeforeStop: an item covering the start closes the span at its own start', () => {
  // Code pass slice 5, verified claim 7, the panel's worked
  // example: a stop ending at 10:00, another running 10:30 to
  // 12:00, and a target at 11:00. The covering item used to be
  // skipped entirely (its end is after the start), so the helper
  // reported the full hour open; the half hour immediately
  // before the target is occupied, and the open span is the
  // free stretch before the covering item begins: 30 minutes.
  const mk = (partial: Partial<Item> & Pick<Item, 'id' | 'title'>): Item => ({
    tripId: 't',
    dayId: 'd',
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
    createdBy: 'u',
    visibility: 'private',
    createdAtISO: '2027-05-01T00:00:00.000Z',
    ...partial,
  });
  const ends10 = mk({ id: 'a', title: 'Ends 10:00', startMin: 540, endMin: 600 });
  const cover = mk({ id: 'c', title: 'Covering', startMin: 630, endMin: 720 });
  const target = mk({ id: 't', title: 'Target', startMin: 660 });
  assert.equal(openMinutesBeforeStop([ends10, cover, target], target), 30);
  // The covering item alone bounds nothing: no earlier stop ends
  // before it begins, so there is no bounded open span to report.
  assert.equal(openMinutesBeforeStop([cover, target], target), null);
  // A stop inside the gap shortens the span to the contiguous
  // free stretch: 10:20 to 10:30, not 10:00 to 10:30.
  const inside = mk({ id: 'i', title: 'Inside', startMin: 610, endMin: 620 });
  assert.equal(openMinutesBeforeStop([ends10, inside, cover, target], target), 10);
});

test('sample day: the warning states the tram day unscheduled span once, buffer inside it', () => {
  // The shipped sample day (Sat May 15, 2027): the flea market
  // ends at 10:00, the tram to Belém starts at 10:30 with no
  // travel time, and the monastery follows at 11:00. The day
  // shows 30 minutes unscheduled before the tram; the plan's
  // buffer for the tram is the default 30 (the tram carries no
  // buffer of its own). Same size, and since iteration 14 the
  // line states the one span once, with the buffer named as the
  // plan's allowance for that span, never calling it a cushion
  // or the span open.
  const fixture = buildSampleLisbonPorto();
  const day2 = fixture.days.find((d) => d.date === '2027-05-15')!;
  const dayItems = fixture.items.filter((i) => i.dayId === day2.id);
  const selections = new Map(
    fixture.branches.map((b) => [b.id, b.selectedOptionId] as const),
  );
  const visible = visibleUnderBranch(dayItems, selections);
  const tram = visible.find((i) => i.title === 'Tram or train to Belém')!;
  assert.equal(tram.startMin, 630);
  const bufferMin = allInLeaveByBreakdown(tram, 30, 'balanced').bufferMin;
  assert.equal(bufferMin, 30);
  const openBeforeMin = openMinutesBeforeStop(visible, tram);
  assert.equal(openBeforeMin, 30);
  const r = departureHorizon({
    targetTitle: tram.title,
    startMin: tram.startMin,
    travelMin: null,
    bufferMin,
    openBeforeMin,
    nowMin: 560, // the capture clock: 9:20 AM
  });
  assert.equal(r.phase, 'unknown');
  assert.equal(
    r.detail,
    'Tram or train to Belém is next. Its start, 10:30 AM, is fixed. ' +
      'There are 30 minutes unscheduled before it, ' +
      'and the plan holds that as a buffer for getting there.',
  );
});

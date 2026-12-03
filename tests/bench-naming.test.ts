// The bench destination's one name (iteration 9, leg D): the
// buttons that send an item to the bench and the sections the
// item lands in must share one name, so a traveler who taps
// "Move to Ideas" finds a place called Ideas. The survey behind
// the pairing: the Plan day card heads its bench section with
// strings.bench; the plain day list heads its bench section
// with DAY_LIST_STRINGS.ideasHeading; the item tag is "Idea"
// (JOURNEY_STRINGS.kindLabel); the dormant fit string says "From your Ideas, fitting the
// available time". "Ideas" is
// the name every destination surface already used; these tests
// pin the titled surfaces and the buttons to it so the pairing
// cannot drift apart again.

import { strings } from '../src/i18n/en';
import { BENCH_REASON_TEXT } from '../src/core/bench';
import { DAY_LIST_STRINGS } from '../src/ui/day-list';
import { JOURNEY_STRINGS } from '../src/ui/journey';
import { it as test } from 'vitest';
import assert from 'node:assert/strict';

test('the destination name is Ideas on every titled bench surface', () => {
  assert.equal(strings.bench, 'Ideas');
  assert.equal(DAY_LIST_STRINGS.ideasHeading, 'Ideas');
  assert.equal(DAY_LIST_STRINGS.ideasHeading, strings.bench);
});

test('both buttons that send an item to the bench name the destination', () => {
  // The demote on a scheduled item and the add form's bench
  // button are the two ways in; both read "Move to " plus the
  // destination's name, word for word.
  assert.equal(strings.demote, 'Move to ' + strings.bench);
  assert.equal(strings.benchIt, 'Move to ' + strings.bench);
});

test('the item tag is the same name in the singular', () => {
  assert.equal(JOURNEY_STRINGS.kindLabel('bench'), 'Idea');
});

test('the dormant bench fit copy uses available-time wording', () => {
  assert.equal(strings.fitsThisGap, 'From your Ideas, fitting the available time');
});

test('the dormant bench fit reasons use available-time wording', () => {
  assert.equal(BENCH_REASON_TEXT['bench.fits'], 'Fits the available time.');
  assert.equal(BENCH_REASON_TEXT['bench.gap.too-long'], 'Longer than the available time.');
  assert.equal(
    BENCH_REASON_TEXT['bench.gap.duration-unstated'],
    'No duration set; less than an hour available.',
  );
});

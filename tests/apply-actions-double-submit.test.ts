// fix/apply-actions-double-submit: the change review's Apply button
// must fire onApply at most once per render. A double tap used to
// double save, double log, and record a second unified history entry
// for the stay, disruption, and weather swap applies, all of which
// render through this one button. The app level in flight fields
// (stayApplyInFlight, disruptionApplyInFlight,
// weatherSwapApplyInFlight, refillAddInFlight) guard the handlers
// behind the button; the button's own claim is the seam reachable in
// this suite, and it is pinned here.

import { describe, expect, it } from 'vitest';
import type { ChangeReview } from '../src/core/change-review';
import { renderChangeReview } from '../src/ui/change-review';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

function installFakeDom(): void {
  installFakeDocument();
  const g = globalThis as { HTMLButtonElement?: unknown; HTMLAnchorElement?: unknown };
  g.HTMLButtonElement = FakeElement;
  g.HTMLAnchorElement = FakeElement;
}

function review(): ChangeReview {
  return {
    kind: 'stay-longer',
    proposedStateLine: 'Stay longer at the museum?',
    appliedStateLine: 'You stayed longer at the museum.',
    summaryLine: 'The museum runs 30 minutes longer. Nothing else moves.',
    moves: [],
    removals: [],
    staysPut: [],
    notes: [],
  };
}

function applyButton(el: FakeElement): FakeElement {
  const btn = findAll(el, 'button').find((b) => b.className.includes('change-review__apply'));
  if (!btn) throw new Error('no Apply button rendered');
  return btn;
}

describe('change review Apply double submit guard', () => {
  it('fires onApply once when the Apply button is tapped twice', () => {
    installFakeDom();
    let calls = 0;
    const el = renderChangeReview(review(), {
      onApply: () => {
        calls++;
      },
      onCancel: () => {},
    }) as unknown as FakeElement;
    const btn = applyButton(el);
    btn.dispatch('click', {});
    btn.dispatch('click', {});
    expect(calls).toBe(1);
  });

  it('disables the Apply button on the first tap', () => {
    installFakeDom();
    const el = renderChangeReview(review(), {
      onApply: () => {},
      onCancel: () => {},
    }) as unknown as FakeElement;
    const btn = applyButton(el);
    expect(btn.disabled).toBe(false);
    btn.dispatch('click', {});
    expect(btn.disabled).toBe(true);
  });

  it('a fresh render has a live Apply button again', () => {
    installFakeDom();
    let calls = 0;
    const onApply = (): void => {
      calls++;
    };
    const first = renderChangeReview(review(), { onApply, onCancel: () => {} }) as unknown as FakeElement;
    applyButton(first).dispatch('click', {});
    const second = renderChangeReview(review(), { onApply, onCancel: () => {} }) as unknown as FakeElement;
    const btn = applyButton(second);
    expect(btn.disabled).toBe(false);
    btn.dispatch('click', {});
    expect(calls).toBe(2);
  });

  it('Cancel still fires after Apply was tapped', () => {
    installFakeDom();
    let cancels = 0;
    const el = renderChangeReview(review(), {
      onApply: () => {},
      onCancel: () => {
        cancels++;
      },
    }) as unknown as FakeElement;
    applyButton(el).dispatch('click', {});
    const cancel = findAll(el, 'button').find((b) => b.className.includes('change-review__cancel'));
    if (!cancel) throw new Error('no Cancel button rendered');
    cancel.dispatch('click', {});
    expect(cancels).toBe(1);
  });
});
